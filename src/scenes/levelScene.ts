import type { Scene, LevelDef, ScoreRecord, EngineState } from '../engine/types'
import { Tile } from '../engine/types'
import type { SceneManager } from './sceneManager'
import type { AppContext } from '../main'
import { TileEngine, computeScore } from '../engine/tileEngine'
import { Renderer, setPlayerPose } from '../render/renderer'
import { ExplorerAnimator } from '../render/smooth/animator'
import { atlas } from '../render/smooth/atlas'
import { smoothPalette } from '../render/smooth/palette'
import { radial, lighten, rgba } from '../render/smooth/paint'
import { computeLevelLayout } from '../render/layout'
import { LevelSelectScene } from './levelSelectScene'
import { WorldMapScene } from './worldMapScene'
import { PopupManager, popupTextFor } from './popups'

const MOVE_INTERVAL_MS = 150   // one tile step (also the slide duration)
const HUD_H = 56

interface Particle {
  x: number; y: number
  vx: number; vy: number
  size: number; alpha: number
  life: number; maxLife: number
  color: string
}

export class LevelScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _level: LevelDef
  private _engine!: TileEngine
  private _renderer!: Renderer
  private _timeSinceMove = 0
  private _pendingDir: import('../engine/types').Direction | null = null
  private _startTime = 0
  private _inputCleanup: () => void = () => {}

  private _anim = new ExplorerAnimator()
  private _moveChain  = 0

  // Death sequencing — show fall anim before restarting
  private _deathPending = false
  private _deathTimer   = 0
  private static readonly DEATH_DELAY = 0.7

  // Screen flash on death/collect
  private _flashAlpha = 0
  private _flashColor = '#fff'

  private _particles: Particle[] = []
  private _popups = new PopupManager()
  private _lastGates = false
  private _lastDoorOpen = false

  // Smooth movement: explorer slides from _visFrom to its grid cell over one step
  private _visFrom = { x: 0, y: 0 }
  private _moveT = 1            // 0..1 progress of the current slide
  private _push: { x: number; y: number; dx: number } | null = null
  // Smoothed camera (grid units)
  private _cam = { x: 0, y: 0 }
  private _camInit = false
  private _lastRenderAt = performance.now()
  private _ts = 48

  constructor(sm: SceneManager, app: AppContext, level: LevelDef) {
    this._sm  = sm
    this._app = app
    this._level = level
  }

  enter() {
    this._engine    = new TileEngine(this._level)
    this._renderer  = new Renderer(this._app.gameCanvas)
    this._startTime = performance.now()
    this._timeSinceMove = 0
    this._pendingDir    = null
    this._anim          = new ExplorerAnimator()
    this._moveChain     = 0
    this._deathPending  = false
    this._deathTimer    = 0
    this._flashAlpha    = 0
    this._particles     = []
    this._popups        = new PopupManager()
    this._lastGates     = this._engine.state.gatesOpen
    this._lastDoorOpen  = this._engine.state.doorOpen
    this._visFrom       = { ...this._engine.state.player }
    this._moveT         = 1
    this._push          = null
    this._camInit       = false
    this._lastRenderAt  = performance.now()
    this._hintT         = 7

    this._app.bgCanvas.classList.add('play-mode')
    this._app.gameCanvas.classList.add('play-smooth')

    const handler = (evt: { kind: string; dir?: import('../engine/types').Direction }) => {
      if (this._deathPending) return   // ignore input during death anim
      if (evt.kind === 'move' && evt.dir) this._pendingDir = evt.dir
      if (evt.kind === 'menu') this._exitToMap()
      if (evt.kind === 'restart') this._sm.replace(new LevelScene(this._sm, this._app, this._level))
      if (evt.kind === 'hint') this._hintT = 7
    }
    this._app.input.on(handler as Parameters<typeof this._app.input.on>[0])
    this._inputCleanup = () => this._app.input.off(handler as Parameters<typeof this._app.input.on>[0])
  }

  exit() {
    this._inputCleanup()
    this._app.bgCanvas.classList.remove('play-mode')
    this._app.gameCanvas.classList.remove('play-smooth')
  }

  update(dtSec: number) {
    this._hintT = Math.max(0, this._hintT - dtSec)
    // ── Death animation delay ───────────────────────────────────────────────
    if (this._deathPending) {
      this._deathTimer += dtSec
      this._anim.update(dtSec * 1000)
      this._publishPose()
      if (this._deathTimer >= LevelScene.DEATH_DELAY) {
        const st = this._engine.state
        if (st.status === 'dead') {
          this._exitToMap()
        } else {
          // Respawned (had hearts left) — resume play from the checkpoint
          this._deathPending = false
          this._visFrom = { ...st.player }
          this._moveT = 1
          this._push = null
          this._anim.reset()
        }
      }
      this._updateParticles(dtSec)
      this._popups.update(dtSec)
      this._flashAlpha = Math.max(0, this._flashAlpha - dtSec * 3)
      return
    }

    const state = this._engine.state

    if (state.status === 'complete') {
      this._handleComplete()
      return
    }

    // ── Tick engine (gravity etc.) ──────────────────────────────────────────
    this._engine.tick(dtSec * 1000)

    // A falling boulder or a trap killed the player THIS tick
    if (state.boulderKilledThisTick) { this._startDeath('boulder', dtSec); return }
    if (state.trapKilledThisTick) { this._startDeath('killed', dtSec); return }
    this._watchWorldFlags(state)

    // ── Process pending input ───────────────────────────────────────────────
    this._timeSinceMove += dtSec * 1000
    this._moveT = Math.min(1, this._moveT + dtSec * 1000 / MOVE_INTERVAL_MS)
    if (this._moveT >= 1) this._push = null
    const input = this._app.input as { heldDirection?: () => import('../engine/types').Direction | null }
    const tapped = this._pendingDir
    let wantDir = tapped ?? input.heldDirection?.() ?? null
    // Holding a key never walks you into spikes or fire; it takes a fresh tap to do that.
    if (wantDir && !tapped && this._isHazardAhead(state, wantDir)) wantDir = null
    if (this._timeSinceMove >= MOVE_INTERVAL_MS && wantDir) {
      const dir = wantDir
      this._pendingDir    = null
      // moves that follow each other without a pause form a run (hold-to-walk)
      this._moveChain = this._timeSinceMove <= MOVE_INTERVAL_MS + 60 ? this._moveChain + 1 : 0
      this._timeSinceMove = 0

      const before = { ...state.player }
      const tdx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0
      const tdy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0
      const result = this._engine.requestMove(dir)
      const after = state.player
      const moved = result.kind !== 'killed' && (after.x !== before.x || after.y !== before.y)
      if (moved) {
        this._visFrom = before
        this._moveT = 0
        if (result.kind === 'pushed') {
          const dx = after.x - before.x
          this._push = { x: after.x + dx, y: after.y, dx }
        }
      }

      this._anim.onMove(result.kind, dir, this._moveChain, MOVE_INTERVAL_MS, moved)

      const spec = popupTextFor(result)
      if (spec) {
        // pickups and unlocks show at the player's new cell, bumps at the target cell
        const atTarget = result.kind === 'opened' || result.kind === 'toggled' || result.kind === 'exit_locked'
        const gx = atTarget ? before.x + tdx : after.x
        const gy = atTarget ? before.y + tdy : after.y
        this._popups.add(spec.text, gx, gy, spec.color)
        if (spec.banner) this._popups.banner(spec.text, spec.color)
      }

      switch (result.kind) {
        case 'dug':
          this._spawnLeafParticles(state)
          break
        case 'pushed':
          break
        case 'opened':
          this._flashColor = result.contents === 'key' ? '#f2c94c' : '#ff4d4d'
          this._flashAlpha = 0.25
          break
        case 'toggled':
          this._flashColor = result.on ? '#4aa3ff' : '#ff9d2e'
          this._flashAlpha = 0.2
          break
        case 'unlocked':
          this._flashColor = '#f2c94c'
          this._flashAlpha = 0.25
          break
        case 'moved':
        case 'collected':
          if (result.kind === 'collected') {
            this._flashColor = '#cc88ff'
            this._flashAlpha = 0.18
          }
          break
        case 'killed':
          this._flashColor = '#ff0000'
          this._flashAlpha = 0.5
          this._deathPending = true
          this._deathTimer   = 0
          break
      }
    } else if (!wantDir && this._moveT >= 1 && (this._anim.state === 'walk' || this._anim.state === 'run')) {
      this._moveChain = 0
    }

    this._anim.update(dtSec * 1000, this._moveT)
    this._updateParticles(dtSec)
    this._popups.update(dtSec)
    this._flashAlpha = Math.max(0, this._flashAlpha - dtSec * 2.5)
    this._publishPose()
  }

  private _startDeath(kind: 'boulder' | 'killed', dtSec: number) {
    this._anim.onMove(kind, null, 0)
    this._flashColor = '#ff0000'
    this._flashAlpha = 0.5
    this._deathPending = true
    this._deathTimer   = 0
    this._anim.update(dtSec * 1000)
    this._publishPose()
  }

  /** Gate and exit opening are state changes, not move results: detect them frame to frame. */
  private _watchWorldFlags(state: EngineState) {
    if (state.gatesOpen && !this._lastGates) {
      const g = this._findTile(state, Tile.Gate) ?? this._findTile(state, Tile.GateOpen)
      if (g) this._popups.add('GATE OPEN', g.x, g.y, '#9fe08a')
    }
    if (state.doorOpen && !this._lastDoorOpen) {
      const d = this._findTile(state, Tile.DoorOpen) ?? this._findTile(state, Tile.DoorClosed)
      if (d) this._popups.add('EXIT OPEN', d.x, d.y, '#9fe08a')
      this._popups.banner('EXIT OPEN', '#9fe08a')
    }
    this._lastGates = state.gatesOpen
    this._lastDoorOpen = state.doorOpen
  }

  private _findTile(state: EngineState, t: Tile): { x: number; y: number } | null {
    for (let y = 0; y < state.grid.length; y++) {
      const x = state.grid[y].indexOf(t)
      if (x >= 0) return { x, y }
    }
    return null
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    this._renderInner(ctx, w, h)
  }

  private _renderInner(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const state = this._engine.state
    const rows  = state.grid.length
    const cols  = state.grid[0]?.length ?? 1
    const mapH  = Math.max(1, h - HUD_H)
    const { ts, ox, oy, scrollX, scrollY } = computeLevelLayout(w, h, cols, rows, HUD_H)
    this._ts = ts

    // Explorer's interpolated position (ease-out slide)
    const e = 1 - (1 - this._moveT) * (1 - this._moveT)
    const vx = this._visFrom.x + (state.player.x - this._visFrom.x) * e
    const vy = this._visFrom.y + (state.player.y - this._visFrom.y) * e

    // Centre the map when it fits; otherwise follow the explorer with a smoothed camera
    const viewCols = w / ts, viewRows = mapH / ts
    let tx = 0, ty = 0
    if (scrollX) tx = Math.max(0, Math.min(vx + 0.5 - viewCols / 2, cols - viewCols))
    if (scrollY) ty = Math.max(0, Math.min(vy + 0.5 - viewRows / 2, rows - viewRows))
    const now = performance.now()
    const dt = Math.min(0.1, Math.max(0, (now - this._lastRenderAt) / 1000))
    this._lastRenderAt = now
    if (!this._camInit) { this._cam = { x: tx, y: ty }; this._camInit = true }
    const k = 1 - Math.pow(0.8, dt * 60)
    this._cam.x += (tx - this._cam.x) * k
    this._cam.y += (ty - this._cam.y) * k
    const camX = this._cam.x, camY = this._cam.y

    ctx.imageSmoothingEnabled = false
    this._renderer.setViewport(w, h)
    this._renderer.clear('#0b0804')
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, HUD_H, w, mapH)
    ctx.clip()
    this._renderer.drawLevel(state, this._level.world, ts, camX, camY, {
      ox, oy, hidePlayer: true,
      pushed: this._push ? { x: this._push.x, y: this._push.y, offX: -this._push.dx * (1 - e) } : null,
    })
    if (state.status !== 'dead' || this._deathPending) {
      this._renderer.drawPlayerAt(vx, vy, ts, camX, camY, ox, oy)
    }
    this._drawParticles(ctx, camX, camY, ts, ox, oy)
    this._drawPopups(ctx, w, camX, camY, ts, ox, oy)

    // Screen flash
    if (this._flashAlpha > 0) {
      ctx.globalAlpha = this._flashAlpha
      ctx.fillStyle   = this._flashColor
      ctx.fillRect(0, HUD_H, w, mapH)
      ctx.globalAlpha = 1
    }
    ctx.restore()

    this._drawHUD(ctx, w, state)
    this._drawBanner(ctx, w)
    this._drawHint(ctx, w, h)
  }

  // ── Level tip: shown for a few seconds at the start (H shows it again) ─────
  private _hintT = 0
  private _drawHint(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const text = this._level.hint
    if (!text || this._hintT <= 0) return
    const alpha = Math.min(1, this._hintT)
    const size = Math.max(7, Math.min(10, Math.floor(w / 110)))
    ctx.save()
    ctx.font = `${size}px 'Press Start 2P', monospace`
    // wrap to the box width
    const maxW = Math.min(w - 40, 760)
    const words = ('TIP: ' + text + '   R = RESTART').split(' ')
    const lines: string[] = []
    let line = ''
    for (const wd of words) {
      const t = line ? line + ' ' + wd : wd
      if (ctx.measureText(t).width > maxW - 24 && line) { lines.push(line); line = wd } else line = t
    }
    if (line) lines.push(line)
    const lh = size * 1.8
    const boxH = lines.length * lh + 18
    const bx = (w - maxW) / 2, by = h - boxH - 12
    ctx.globalAlpha = alpha * 0.9
    ctx.fillStyle = '#120c04'
    ctx.fillRect(bx, by, maxW, boxH)
    ctx.strokeStyle = '#e2b96f'
    ctx.lineWidth = 2
    ctx.strokeRect(bx, by, maxW, boxH)
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#f5dfa8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    lines.forEach((l, i) => ctx.fillText(l, w / 2, by + 10 + i * lh))
    ctx.restore()
  }

  private _isHazardAhead(state: EngineState, dir: import('../engine/types').Direction): boolean {
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0
    const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0
    const t = state.grid[state.player.y + dy]?.[state.player.x + dx]
    if (t === Tile.Spikes || t === Tile.Fire) return true
    if (t === Tile.Vent || t === Tile.SpikeTrap) {
      return this._engine.isCellLethalWithin(state.player.x + dx, state.player.y + dy, MOVE_INTERVAL_MS)
    }
    return false
  }

  // ── Popups and banner ──────────────────────────────────────────────────────
  private _drawPopups(c: CanvasRenderingContext2D, w: number, camX: number, camY: number, ts: number, ox: number, oy: number) {
    if (!this._popups.popups.length) return
    const size = Math.max(8, Math.min(14, Math.round(ts * 0.24)))
    c.save()
    c.font = `${size}px 'Press Start 2P', monospace`
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = Math.max(3, size * 0.4)
    for (const p of this._popups.popups) {
      const k = p.age / p.life
      const tw = c.measureText(p.text).width
      const cx = ox + (p.gx - camX + 0.5) * ts
      const x = Math.max(6, Math.min(w - 6 - tw, cx - tw / 2))
      const y = oy + (p.gy - camY + 0.1 - k - p.nudge) * ts
      c.globalAlpha = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4)
      c.strokeStyle = '#0b0804'
      c.strokeText(p.text, x, y)
      c.fillStyle = p.color
      c.fillText(p.text, x, y)
    }
    c.restore()
  }

  private _drawBanner(c: CanvasRenderingContext2D, w: number) {
    const b = this._popups.currentBanner
    if (!b) return
    const size = w < 560 ? 9 : 12
    c.save()
    c.font = `${size}px 'Press Start 2P', monospace`
    const tw = c.measureText(b.text).width
    const bw = Math.min(w - 12, tw + 28), bh = size + 18
    const bx = (w - bw) / 2, by = HUD_H + 8
    const fade = Math.min(1, (b.life - b.age) / 0.3, b.age / 0.12 + 0.2)
    c.globalAlpha = Math.max(0, fade)
    c.fillStyle = 'rgba(18,12,4,0.92)'
    c.fillRect(bx, by, bw, bh)
    c.strokeStyle = '#e2b96f'
    c.lineWidth = 2
    c.strokeRect(bx, by, bw, bh)
    c.fillStyle = b.color
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(b.text, w / 2, by + bh / 2 + 1)
    c.restore()
  }

  // ── Animation ──────────────────────────────────────────────────────────────
  private _publishPose() {
    const a = this._anim
    setPlayerPose({ facing: a.facing, state: a.state, frame: a.frame(), phase: a.phase })
  }

  // ── Particles ──────────────────────────────────────────────────────────────
  private _spawnLeafParticles(state: EngineState) {
    const { x, y } = state.player
    const sp = smoothPalette(this._level.world)
    // Angkor leaves, Bavaria dirt and rubble, Tibet snow and ice
    const colors = this._level.world === 'angkor' ? [sp.leaf[1], sp.leaf[2], sp.leaf[3], sp.leaf[2], sp.leaf[1]]
      : this._level.world === 'bavaria' ? [sp.earth[1], sp.earth[2], sp.earth[3], sp.stone[3], sp.earth[0]]
      : ['#ffffff', '#e6f4fc', sp.floorLight, '#ffffff', '#cfe9f7']
    for (let i = 0; i < 7; i++) {
      const ang = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8
      const spd = 50 + Math.random() * 90
      this._particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        size: 1 + Math.random(),
        alpha: 1,
        life: 0.35, maxLife: 0.35,
        color: colors[i % colors.length],
      })
    }
  }

  private _updateParticles(dt: number) {
    for (const p of this._particles) {
      // velocities are authored in px at a 24px tile; positions are in grid units
      p.x += p.vx * dt / 24
      p.y += p.vy * dt / 24
      p.vy += 220 * dt
      p.life -= dt
      p.alpha = Math.max(0, p.life / p.maxLife)
    }
    this._particles = this._particles.filter(p => p.life > 0)
  }

  private _drawParticles(c: CanvasRenderingContext2D, camX: number, camY: number, ts: number, ox: number, oy: number) {
    c.save()
    c.imageSmoothingEnabled = true
    for (const p of this._particles) {
      const sx = ox + (p.x - camX + 0.5) * ts
      const sy = oy + (p.y - camY + 0.5) * ts
      const name = `puff:${p.color}`
      atlas.bake(name, ts, (cc, t) => {
        cc.fillStyle = radial(cc, t / 2, t / 2, 0, t / 2, [[0, lighten(p.color, 0.35)], [0.55, p.color], [1, rgba(p.color, 0)]])
        cc.beginPath(); cc.arc(t / 2, t / 2, t / 2, 0, Math.PI * 2); cc.fill()
      })
      atlas.drawScaled(c, name, sx, sy, p.size * ts * 0.1, p.alpha)
    }
    c.restore()
  }

  // ── HUD ────────────────────────────────────────────────────────────────────
  private _drawHUD(ctx: CanvasRenderingContext2D, w: number, state: EngineState) {
    const H = HUD_H
    // Stone HUD bar matching game screenshot
    ctx.fillStyle = '#1a1208'
    ctx.fillRect(0, 0, w, H)
    // Gold border bottom
    ctx.fillStyle = '#8a6a20'
    ctx.fillRect(0, H - 2, w, 2)
    ctx.fillStyle = '#c8a040'
    ctx.fillRect(0, H - 3, w, 1)

    ctx.font = `8px 'Press Start 2P', monospace`
    ctx.textBaseline = 'middle'
    const my = 20

    // Hearts: full vs empty out of the starting 3; a lost heart flashes and shakes
    const HEART_MAX = 3
    const now = performance.now()
    if (this._lastHearts < 0) this._lastHearts = state.hearts
    if (state.hearts < this._lastHearts) { this._heartLostAt = now; this._heartLostIdx = state.hearts }
    this._lastHearts = state.hearts
    const lostAge = (now - this._heartLostAt) / 1000
    const HS = 3, HW = 9 * HS, HG = 4
    for (let i = 0; i < HEART_MAX; i++) {
      let hx = 8 + i * (HW + HG), hy = Math.round((40 - 3 - 8 * HS) / 2)
      const full = i < state.hearts
      let flash = false
      if (i === this._heartLostIdx && lostAge < 0.7) {
        hx += Math.round(Math.sin(lostAge * 70) * 3 * (1 - lostAge / 0.7))
        flash = Math.floor(lostAge * 14) % 2 === 0
      }
      this._drawHeart(ctx, hx, hy, HS, full, flash)
    }
    let nextX = 8 + HEART_MAX * (HW + HG) + 10

    // Gem counter (required gems), with a small smooth blue gem icon
    const gi = 22
    atlas.bake('hudgem', this._ts, paintHudGem)
    atlas.drawScaled(ctx, 'hudgem', nextX + gi / 2, my - 1, gi, 1)
    nextX += gi + 4
    const dStr = `GEMS ${state.red}/${this._level.required}`
    ctx.textAlign = 'left'
    ctx.fillStyle = '#06143a'
    ctx.fillText(dStr, nextX + 1, my + 1)
    ctx.fillStyle = '#6fd0ff'
    ctx.fillText(dStr, nextX, my)
    nextX += ctx.measureText(dStr).width + 12

    // Keys carried
    if (state.keys > 0) {
      const kStr = `KEY x${state.keys}`
      ctx.fillStyle = '#3a2a00'
      ctx.fillText(kStr, nextX + 1, my + 1)
      ctx.fillStyle = '#f2c94c'
      ctx.fillText(kStr, nextX, my)
      nextX += ctx.measureText(kStr).width + 12
    }

    // Right side: keep clear of the DOM "CLASSIC MODE" link (fixed, top right, ~140px wide)
    const rightEdge = w - 150
    const secs = Math.floor((performance.now() - this._startTime) / 1000)
    const tStr  = `${String(secs).padStart(3, '0')}s`
    const tW = ctx.measureText(tStr).width
    ctx.textAlign = 'right'
    if (rightEdge - tW > nextX) {
      ctx.fillStyle = '#1a1208'
      ctx.fillText(tStr, rightEdge + 1, my + 1)
      ctx.fillStyle = '#e2b96f'
      ctx.fillText(tStr, rightEdge, my)
    }
    const num = this._app.levels.filter(l => l.world === this._level.world).findIndex(l => l.id === this._level.id) + 1
    const name = `${this._level.world.toUpperCase()} ${num || ''}  ${this._level.title.toUpperCase()}`
    const nW = ctx.measureText(name).width
    const nameRight = rightEdge - tW - 16
    if (nameRight - nW > nextX) {
      ctx.fillStyle = '#1a1208'
      ctx.fillText(name, nameRight + 1, my + 1)
      ctx.fillStyle = '#9fd3ff'
      ctx.fillText(name, nameRight, my)
    }
    this._drawObjective(ctx, w, state)
  }

  /** Objective text on the second HUD row; picks the longest wording that fits. */
  private _drawObjective(ctx: CanvasRenderingContext2D, w: number, state: EngineState) {
    const req = this._level.required
    const done = state.red >= req
    const options = done
      ? ['EXIT IS OPEN - GO!', 'EXIT OPEN - GO!']
      : [`COLLECT ALL GEMS TO OPEN THE EXIT  ${state.red}/${req}`, `GEMS TO OPEN EXIT ${state.red}/${req}`, `EXIT: ${state.red}/${req} GEMS`]
    ctx.font = `8px 'Press Start 2P', monospace`
    const maxW = w - 16
    const text = options.find(o => ctx.measureText(o).width <= maxW) ?? options[options.length - 1]
    const y = HUD_H - 3 - 8
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#000000'
    ctx.fillText(text, 9, y + 1)
    ctx.fillStyle = done ? '#9fe08a' : '#f5dfa8'
    ctx.fillText(text, 8, y)
  }

  private _lastHearts = -1
  private _heartLostAt = -1e9
  private _heartLostIdx = -1

  /** Pixel heart, 9x8 cells scaled by `s`. Full = red with shine, empty = dark hollow. */
  private _drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, full: boolean, flash: boolean) {
    const rows = [
      '.BB...BB.',
      'BRRB.BRRB',
      'BRwRBRRRB',
      'BRRRRRRRB',
      '.BRRRRRB.',
      '..BRRRB..',
      '...BRB...',
      '....B....',
    ]
    const col: Record<string, string> = full
      ? { B: '#2a0610', R: flash ? '#ffffff' : '#ff3b4d', w: '#ffc4cc' }
      : { B: '#2a1a1a', R: flash ? '#ff9a9a' : '#3a2a2a', w: '#3a2a2a' }
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < 9; i++) {
      const ch = rows[j][i]
      if (ch === '.') continue
      ctx.fillStyle = col[ch]
      ctx.fillRect(x + i * s, y + j * s, s, s)
    }
    if (full && !flash) { // darker lower-right shade
      ctx.fillStyle = '#b01830'
      for (const [i, j] of [[6, 3], [5, 4], [6, 4], [4, 5], [5, 5]]) ctx.fillRect(x + i * s, y + j * s, s, s)
    }
  }

  private _handleComplete() {
    const state = this._engine.state
    const secs  = Math.floor((performance.now() - this._startTime) / 1000)
    const score = computeScore(state.red + state.purple, secs, state.deaths)
    const rec: ScoreRecord = {
      levelId: this._level.id, score,
      diamonds: state.red + state.purple,
      deaths: state.deaths, seconds: secs,
      at: new Date().toISOString(),
    }
    this._app.saveRepo.recordCompletion(this._level.id, rec, this._level.unlocksEntryId)
    showToast(`★ UNLOCKED: ${this._level.title.toUpperCase()}`)
    // Back to this world's level list with the next level focused; when the world is
    // finished, go to the world map where the next world has just opened.
    const all = this._app.levels
    const next = all[all.findIndex(l => l.id === this._level.id) + 1]
    if (next && next.world === this._level.world) this._exitToMap(next.id)
    else if (next) this._sm.replace(new WorldMapScene(this._sm, this._app, next.world))
    else this._exitToMap()
  }

  private _exitToMap(focusId?: string) {
    this._sm.replace(new LevelSelectScene(this._sm, this._app, this._level.world, focusId ?? this._level.id))
  }
}

function paintHudGem(c: CanvasRenderingContext2D, t: number) {
  const m = t / 2
  const path = () => {
    c.beginPath()
    c.moveTo(m, t * 0.08); c.lineTo(t * 0.88, m * 0.95); c.lineTo(m, t * 0.94); c.lineTo(t * 0.12, m * 0.95)
    c.closePath()
  }
  path()
  c.fillStyle = radial(c, m * 0.8, t * 0.35, 0, t * 0.7, [[0, '#c9efff'], [0.35, '#2f8dff'], [1, '#082a7c']])
  c.fill()
  c.lineWidth = Math.max(1, t * 0.06)
  c.strokeStyle = '#06143a'
  c.stroke()
  c.fillStyle = rgba('#ffffff', 0.7)
  c.beginPath(); c.moveTo(m, t * 0.18); c.lineTo(t * 0.6, m * 0.8); c.lineTo(m, m * 0.85); c.lineTo(t * 0.34, m * 0.8); c.closePath(); c.fill()
}

function showToast(msg: string) {
  const el    = document.createElement('div')
  el.className = 'toast'
  el.textContent = msg
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 3200)
}
