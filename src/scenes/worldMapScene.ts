import type { Scene, WorldId } from '../engine/types'
import type { SceneManager } from './sceneManager'
import type { AppContext } from '../main'
import { LevelSelectScene, drawPadlock } from './levelSelectScene'
import { StartMenuScene } from './startMenuScene'
import { worldProgress } from '../storage/levelProgress'
import { runMiningAnimation, type MiningState } from '../render/miningAnimation'
import { drawWall, drawEmpty, drawPurpleDiamond, drawFire, drawBoulder, setTileOrigin, WALL_N, WALL_E, WALL_S, WALL_W } from '../render/sprites'
import { menuBackdrop } from '../render/pixel/menuBackdrop'
import {
  pxText, drawCard, drawGemIcon, drawPointer, drawDivider, unitFor, approach, easeOutCubic, inRect, fitSize,
  GOLD_LIGHT, INK, TONES,
} from '../render/pixel/ui'

const WORLDS: { id: WorldId; label: string; theme: string; gem: string }[] = [
  { id: 'angkor',  label: 'ANGKOR',  theme: 'JUNGLE RUINS',    gem: '#4cd964' },
  { id: 'bavaria', label: 'BAVARIA', theme: 'CASTLE DUNGEONS', gem: '#5ab0ff' },
  { id: 'tibet',   label: 'TIBET',   theme: 'FROZEN CAVES',    gem: '#d79bff' },
]

/** A 4x2 window onto the world's own tile art (wall row over a floor row with props). */
export function drawWorldPreview(c: CanvasRenderingContext2D, x: number, y: number, k: number, world: WorldId, t: number, cols = 4) {
  const ts = 16 * k
  setTileOrigin(x, y)   // keep per-tile texture variation stable while the card moves
  const all = WALL_N | WALL_E | WALL_S | WALL_W
  for (let i = 0; i < cols; i++) {
    drawWall(c, x + i * ts, y, ts, world, all, t)
    drawEmpty(c, x + i * ts, y + ts, ts, world)
  }
  const wide = cols > 3
  drawFire(c, x + (wide ? ts : 0), y + ts, ts, world, t)
  drawPurpleDiamond(c, x + (wide ? 2 : 1) * ts, y + ts, ts, world, t)
  if (wide) drawBoulder(c, x + 3 * ts, y + ts, ts, world, 'idle')
  // darker band at the bottom so the card text below stays readable
  c.fillStyle = INK
  c.fillRect(x, y + 2 * ts, cols * ts, k)
}

export class WorldMapScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _t = 0
  private _cursor = 0
  private _animating = false
  private _sel = [1, 0, 0]
  private _press = [0, 0, 0]
  private _pressed = -1
  private _fx: MiningState | null = null
  private _fxIndex = -1
  private _startWorld: WorldId | undefined
  private _shake = -1
  private _shakeT = 0
  private _msg = ''
  private _worldRects: { x: number; y: number; w: number; h: number }[] = []

  constructor(sm: SceneManager, app: AppContext, startWorld?: WorldId) {
    this._sm = sm
    this._app = app
    this._startWorld = startWorld
  }

  enter() {
    this._t = 0
    this._cursor = Math.max(0, WORLDS.findIndex(w => w.id === this._startWorld))
    this._sel = WORLDS.map((_, i) => (i === this._cursor ? 1 : 0))
    this._msg = ''
    menuBackdrop.setWorld(WORLDS[this._cursor].id)

    const handler = (evt: { kind: string; dir?: string }) => {
      if (this._animating) return
      if (evt.kind === 'move') {
        const prev = this._cursor
        if (evt.dir === 'right' || evt.dir === 'down') this._cursor = Math.min(WORLDS.length - 1, this._cursor + 1)
        if (evt.dir === 'left' || evt.dir === 'up')    this._cursor = Math.max(0, this._cursor - 1)
        if (prev !== this._cursor) this._msg = ''
        if (prev !== this._cursor) menuBackdrop.setWorld(WORLDS[this._cursor].id)
      }
      if (evt.kind === 'action') this._selectWorld(this._cursor)
      if (evt.kind === 'menu')   this._sm.replace(new StartMenuScene(this._sm, this._app))
    }
    this._app.input.on(handler as Parameters<typeof this._app.input.on>[0])
    this._cleanup = () => this._app.input.off(handler as Parameters<typeof this._app.input.on>[0])
  }

  private _cleanup: () => void = () => {}
  exit() { this._cleanup() }

  update(dt: number) {
    this._t += dt
    WORLDS.forEach((_, i) => {
      this._sel[i] = approach(this._sel[i], i === this._cursor ? 1 : 0, 9, dt)
      this._press[i] = approach(this._press[i], this._pressed === i ? 1 : 0, 14, dt)
    })
    if (this._shake >= 0) {
      this._shakeT += dt
      if (this._shakeT > 0.4) this._shake = -1
    }
  }

  private _progress(world: WorldId) {
    return worldProgress(this._app.levels, world, this._app.saveRepo.load())
  }

  private _layout(w: number, h: number, u: number) {
    const stacked = w < 720
    if (stacked) {
      const cw = Math.min(w - 12 * u, 380)
      const ch = 40 * u
      const gap = 6 * u
      const top = Math.round(Math.max(h * 0.2, 28 * u))
      return WORLDS.map((_, i) => ({ x: Math.round(w / 2 - cw / 2), y: top + i * (ch + gap), w: cw, h: ch }))
    }
    const gap = 8 * u
    const cw = Math.min(250, Math.floor((w - 16 * u - 2 * gap) / 3))
    const ch = Math.min(280, Math.round(h * 0.5))
    const total = cw * 3 + gap * 2
    const top = Math.round(h * 0.5 - ch / 2 + h * 0.02)
    return WORLDS.map((_, i) => ({ x: Math.round(w / 2 - total / 2) + i * (cw + gap), y: top, w: cw, h: ch }))
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const u = unitFor(w)
    const cx = Math.round(w / 2)
    const stacked = w < 720
    const rects = this._layout(w, h, u)
    const titleSize = fitSize('SELECT WORLD', w - 8 * u, [32, 24, 16])
    const ty = Math.round(rects[0].y - titleSize - 14 * u)
    pxText(ctx, 'SELECT WORLD', cx, ty, { size: titleSize, color: GOLD_LIGHT, align: 'center', outline: INK, shadow: '#5a3a14' })
    drawDivider(ctx, cx, ty + titleSize + 5 * u, 24 * u, u)

    this._worldRects = []
    WORLDS.forEach((world, i) => {
      const r = rects[i]
      this._worldRects.push(r)
      const fx = this._fxIndex === i ? this._fx : null
      if (fx?.shattered) return
      const sel = this._sel[i], press = this._press[i]
      const t = this._t
      const enter = easeOutCubic((t - 0.1 * i) / 0.45)
      const tone = TONES[world.id]
      const card = drawCard(ctx, r.x, r.y, r.w, r.h, u, world.id, {
        sel, press: Math.max(press, fx ? fx.squash : 0), t, flash: fx?.flash ?? 0,
        dx: (fx?.shakeX ?? 0) + (this._shake === i ? Math.round(Math.sin(this._shakeT * 55) * (1 - this._shakeT / 0.4) * 3) * u : 0), dy: (1 - enter) * 50 * u + (fx?.shakeY ?? 0),
      })
      const { done, total, unlocked } = this._progress(world.id)

      // preview window of the world's tiles
      const k = stacked ? 2 : Math.max(2, Math.min(3, Math.floor((card.w - 14 * u) / 64)))
      const cols = stacked ? 2 : 4
      const pw = cols * 16 * k, ph = 2 * 16 * k
      const px = stacked ? card.x + 6 * u : Math.round(card.x + card.w / 2 - pw / 2)
      const py = stacked ? Math.round(card.y + card.h / 2 - ph / 2) : card.y + 7 * u
      drawWorldPreview(ctx, px, py, k, world.id, t + (sel > 0.5 ? 0 : 0), cols)
      ctx.fillStyle = tone.outline
      ctx.fillRect(px - u, py - u, pw + 2 * u, u); ctx.fillRect(px - u, py + ph, pw + 2 * u, u)
      ctx.fillRect(px - u, py - u, u, ph + 2 * u); ctx.fillRect(px + pw, py - u, u, ph + 2 * u)

      const tx = stacked ? px + pw + 7 * u : card.x + card.w / 2
      const maxW = stacked ? card.x + card.w - tx - 5 * u : card.w - 10 * u
      const align = stacked ? 'left' : 'center'
      const ls = fitSize(world.label, maxW, stacked ? [16, 8] : [24, 16, 8])
      const ly = stacked ? card.y + 6 * u : py + ph + 8 * u
      pxText(ctx, world.label, tx, ly, { size: ls, color: sel > 0.5 ? '#fff' : tone.accent, align, outline: INK, shadow: '#000' })
      pxText(ctx, world.theme, tx, ly + ls + 4 * u, { size: 8, color: '#cfc2a0', align, outline: INK })

      // progress: one gem per level + count
      const gu = Math.max(2, u - (stacked ? 1 : 0))
      const gemW = 8 * gu
      const gy = ly + ls + 4 * u + 8 + 6 * u
      const rowW = total * gemW
      const gx0 = stacked ? tx : Math.round(tx - rowW / 2)
      for (let g = 0; g < total; g++) {
        drawGemIcon(ctx, gx0 + g * gemW, gy, gu, g < done ? world.gem : null, g < done && ((Math.floor(t * 2) + g) % 5 === 0))
      }
      pxText(ctx, `${done}/${total}`, stacked ? gx0 + rowW + 3 * u : tx, stacked ? gy + 1 : gy + 6 * gu + 3 * u,
        { size: 8, color: done === total && total > 0 ? '#ffe066' : '#fff', align: stacked ? 'left' : 'center', outline: INK })

      if (!unlocked) {
        ctx.fillStyle = 'rgba(8,6,10,0.6)'
        ctx.fillRect(card.x + u, card.y + u, card.w - 2 * u, card.h - 2 * u)
        ctx.fillRect(px, py, pw, ph)
        const pk = stacked ? 2 : 4
        drawPadlock(ctx, Math.round(px + pw / 2 - 3.5 * pk), Math.round(py + ph / 2 - 4 * pk) - 5, pk)
        pxText(ctx, 'LOCKED', px + pw / 2, Math.round(py + ph / 2 + 4 * pk) - 1, { size: 8, color: '#ffb0a0', align: 'center', outline: INK })
      }

      if (sel > 0.3 && !fx) {
        const nudge = Math.round(Math.sin(t * 8)) * u
        drawPointer(ctx, card.x - 5 * u + nudge, card.y + Math.round(card.h / 2), u, 1)
      }
    })

    const hint = w < 560 ? ['TAP OR ARROWS TO CHOOSE', 'OK SELECT   ESC BACK'] : ['ARROWS NAVIGATE    SPACE / ENTER / CLICK SELECT    ESC BACK']
    const last = rects[rects.length - 1]
    if (this._msg) pxText(ctx, this._msg, cx, Math.round(last.y + last.h + 6 * u), { size: 8, color: '#ff8a7a', align: 'center', outline: INK })
    const hy = Math.round(Math.min(h - 8 * u - hint.length * 14, last.y + last.h + 14 * u + (this._msg ? 8 * u : 0)))
    hint.forEach((ln, i) => pxText(ctx, ln, cx, hy + i * 14, { size: 8, color: '#e8dcb8', align: 'center', outline: INK }))
  }

  private _hit(mx: number, my: number) { return this._worldRects.findIndex(r => inRect(mx, my, r)) }

  handleHover(mx: number, my: number): boolean {
    if (this._animating) return false
    const i = this._hit(mx, my)
    if (i >= 0 && i !== this._cursor) { this._cursor = i; menuBackdrop.setWorld(WORLDS[i].id) }
    return i >= 0
  }

  handlePress(mx: number, my: number) {
    if (this._animating) return
    this._pressed = this._hit(mx, my)
    if (this._pressed >= 0 && this._pressed !== this._cursor) { this._cursor = this._pressed; menuBackdrop.setWorld(WORLDS[this._cursor].id) }
  }

  handleRelease() { this._pressed = -1 }

  handleClick(mx: number, my: number) {
    this._pressed = -1
    const i = this._hit(mx, my)
    if (i >= 0) this._selectWorld(i)
  }

  private _selectWorld(worldIndex: number) {
    if (this._animating) return
    const world = WORLDS[worldIndex]
    const rect = this._worldRects[worldIndex]
    if (!rect) return
    this._cursor = worldIndex

    if (!this._progress(world.id).unlocked) {
      this._shake = worldIndex
      this._shakeT = 0
      this._msg = 'LOCKED - FINISH THE PREVIOUS WORLD'
      return
    }

    this._animating = true
    this._fxIndex = worldIndex
    const tone = TONES[world.id]
    const ctx = this._app.gameCanvas.getContext('2d')!
    runMiningAnimation(ctx, rect, () => {
      this._animating = false
      this._sm.replace(new LevelSelectScene(this._sm, this._app, world.id))
    }, {
      colors: [tone.light, tone.accent, '#ffffff', world.gem],
      onFrame: s => { this._fx = s },
    })
  }
}
