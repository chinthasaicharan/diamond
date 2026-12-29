import type { Scene, WorldId } from '../engine/types'
import type { SceneManager } from './sceneManager'
import type { AppContext } from '../main'
import { LevelScene } from './levelScene'
import { WorldMapScene } from './worldMapScene'
import { runMiningAnimation, type MiningState } from '../render/miningAnimation'
import { menuBackdrop } from '../render/pixel/menuBackdrop'
import { levelStatuses, type LevelStatus } from '../storage/levelProgress'
import {
  pxText, drawCard, drawPointer, drawDivider, unitFor, approach, easeOutCubic, inRect, fitSize, wrapText,
  GOLD_LIGHT, INK, TONES,
} from '../render/pixel/ui'

const THEMES: Record<WorldId, string> = {
  angkor: 'JUNGLE RUINS',
  bavaria: 'CASTLE DUNGEONS',
  tibet: 'FROZEN CAVES',
}

const PADLOCK = [
  '..sss..',
  '.s...s.',
  '.s...s.',
  'ooooooo',
  'oyyyyyo',
  'oyykyyo',
  'oyykyyo',
  'ooooooo',
]
const CHECK = [
  '.....gg',
  '....gg.',
  'gg.gg..',
  '.ggg...',
  '..g....',
]
const PAD_COL: Record<string, string> = { s: '#b8b8c4', o: '#1a0d14', y: '#e0a82e', k: '#3a2606', g: '#7dff8a' }

function drawMap(c: CanvasRenderingContext2D, map: string[], x: number, y: number, u: number, dim = 1) {
  c.save()
  c.globalAlpha = dim
  for (let j = 0; j < map.length; j++) {
    for (let i = 0; i < map[j].length; i++) {
      const ch = map[j][i]
      if (ch === '.') continue
      if (map === CHECK) { c.fillStyle = INK; c.fillRect(x + i * u + u, y + j * u + u, u, u) }
      c.fillStyle = PAD_COL[ch]
      c.fillRect(x + i * u, y + j * u, u, u)
    }
  }
  c.restore()
}

export function drawPadlock(c: CanvasRenderingContext2D, x: number, y: number, u: number) { drawMap(c, PADLOCK, x, y, u) }

type Rect = { x: number; y: number; w: number; h: number }

/** Lists the levels of one world with their lock / completion state. */
export class LevelSelectScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _world: WorldId
  private _focusId?: string
  private _t = 0
  private _cursor = 0
  private _animating = false
  private _sel: number[] = []
  private _press: number[] = []
  private _pressed = -1
  private _shake = -1
  private _shakeT = 0
  private _msg = ''
  private _fx: MiningState | null = null
  private _fxIndex = -1
  private _rects: Rect[] = []
  private _backRect: Rect | null = null
  private _backSel = 0

  constructor(sm: SceneManager, app: AppContext, world: WorldId, focusLevelId?: string) {
    this._sm = sm
    this._app = app
    this._world = world
    this._focusId = focusLevelId
  }

  private _statuses(): LevelStatus[] {
    return levelStatuses(this._app.levels, this._app.saveRepo.load()).filter(s => s.level.world === this._world)
  }

  enter() {
    this._t = 0
    this._animating = false
    const list = this._statuses()
    this._sel = list.map(() => 0)
    this._press = list.map(() => 0)
    // Start on the requested level, else the first unlocked level that is not completed yet
    let start = this._focusId ? list.findIndex(s => s.level.id === this._focusId) : -1
    if (start < 0) start = list.findIndex(s => s.unlocked && !s.completed)
    this._cursor = Math.max(0, start)
    this._sel[this._cursor] = 1
    menuBackdrop.setWorld(this._world)

    const handler = (evt: { kind: string; dir?: string }) => {
      if (this._animating) return
      const n = this._statuses().length
      if (evt.kind === 'move') {
        if (evt.dir === 'down' || evt.dir === 'right') this._cursor = Math.min(n - 1, this._cursor + 1)
        if (evt.dir === 'up' || evt.dir === 'left') this._cursor = Math.max(0, this._cursor - 1)
        this._msg = ''
      }
      if (evt.kind === 'action') this._choose(this._cursor)
      if (evt.kind === 'menu') this._back()
    }
    this._app.input.on(handler as Parameters<typeof this._app.input.on>[0])
    this._cleanup = () => this._app.input.off(handler as Parameters<typeof this._app.input.on>[0])
  }

  private _cleanup: () => void = () => {}
  exit() { this._cleanup() }

  update(dt: number) {
    this._t += dt
    this._press.forEach((_, i) => {
      this._sel[i] = approach(this._sel[i], i === this._cursor ? 1 : 0, 9, dt)
      this._press[i] = approach(this._press[i], this._pressed === i ? 1 : 0, 14, dt)
    })
    this._backSel = approach(this._backSel, this._pressed === -2 ? 1 : 0, 14, dt)
    if (this._shake >= 0) {
      this._shakeT += dt
      if (this._shakeT > 0.4) this._shake = -1
    }
  }

  private _layout(w: number, h: number, u: number, n: number) {
    const rw = Math.min(w - 12 * u, 460)
    const rh = 28 * u
    const gap = 6 * u
    const top = Math.round(Math.max(h * 0.2, 36 * u))
    return Array.from({ length: n }, (_, i) => ({ x: Math.round(w / 2 - rw / 2), y: top + i * (rh + gap), w: rw, h: rh }))
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const u = unitFor(w)
    const cx = Math.round(w / 2)
    const list = this._statuses()
    const rects = this._layout(w, h, u, list.length)
    const tone = TONES[this._world]

    const name = this._world.toUpperCase()
    const titleSize = fitSize(name, w - 8 * u, [32, 24, 16])
    const ty = Math.round(Math.max(6 * u, (rects[0]?.y ?? h * 0.3) - titleSize - 22 * u))
    pxText(ctx, name, cx, ty, { size: titleSize, color: GOLD_LIGHT, align: 'center', outline: INK, shadow: '#5a3a14' })
    pxText(ctx, THEMES[this._world], cx, ty + titleSize + 4 * u, { size: 8, color: '#cfc2a0', align: 'center', outline: INK })
    drawDivider(ctx, cx, ty + titleSize + 8 * u + 8, 24 * u, u)

    this._rects = []
    list.forEach((st, i) => {
      const r = rects[i]
      this._rects.push(r)
      const fx = this._fxIndex === i ? this._fx : null
      if (fx?.shattered) return
      const sel = this._sel[i] ?? 0, press = this._press[i] ?? 0
      const t = this._t
      const enter = easeOutCubic((t - 0.1 * i) / 0.4)
      const shakeX = this._shake === i ? Math.round(Math.sin(this._shakeT * 55) * (1 - this._shakeT / 0.4) * 3) * u : 0
      const card = drawCard(ctx, r.x, r.y, r.w, r.h, u, this._world, {
        sel, press: Math.max(press, fx ? fx.squash : 0), t, flash: fx?.flash ?? 0,
        dx: (fx?.shakeX ?? 0) + shakeX, dy: (1 - enter) * 40 * u + (fx?.shakeY ?? 0),
      })
      if (!st.unlocked) {
        ctx.fillStyle = 'rgba(8,6,10,0.55)'
        ctx.fillRect(card.x + u, card.y + u, card.w - 2 * u, card.h - 2 * u)
      }

      // badge with lock / check / number
      const bs = 16 * u
      const bx = card.x + 5 * u, by = Math.round(card.y + card.h / 2 - bs / 2)
      ctx.fillStyle = INK; ctx.fillRect(bx - u, by - u, bs + 2 * u, bs + 2 * u)
      ctx.fillStyle = st.completed ? '#1d4a26' : st.unlocked ? tone.dark : '#26222a'
      ctx.fillRect(bx, by, bs, bs)
      const ku = Math.max(1, u - (u > 2 ? 1 : 0)) + (u > 2 ? 1 : 0)
      if (!st.unlocked) drawMap(ctx, PADLOCK, bx + Math.round((bs - 7 * ku) / 2), by + Math.round((bs - 8 * ku) / 2), ku)
      else if (st.completed) drawMap(ctx, CHECK, bx + Math.round((bs - 7 * ku) / 2), by + Math.round((bs - 5 * ku) / 2), ku)
      else pxText(ctx, String(i + 1), bx + bs / 2, by + Math.round((bs - 16) / 2), { size: 16, color: '#fff', align: 'center', outline: INK })

      // title + status
      const tx = bx + bs + 6 * u
      const maxW = card.x + card.w - tx - 5 * u
      let title = st.level.title.toUpperCase()
      const ts = fitSize(title, maxW, [16, 8])
      const maxCh = Math.floor(maxW / ts)
      if (title.length > maxCh) title = title.slice(0, Math.max(1, maxCh - 1)) + '.'
      const num = i + 1
      const ty2 = card.y + Math.round((card.h - ts - 8 - 5 * u) / 2)
      pxText(ctx, title, tx, ty2, { size: ts, color: !st.unlocked ? '#8a8494' : sel > 0.5 ? '#fff' : tone.accent, outline: INK, shadow: '#000' })
      const status = !st.unlocked ? `LOCKED - LEVEL ${num}`
        : st.completed ? (st.best !== null ? `DONE  BEST ${st.best}` : 'DONE')
        : `LEVEL ${num} - READY`
      pxText(ctx, status, tx, ty2 + ts + 5 * u, { size: 8, color: !st.unlocked ? '#9a8f7a' : st.completed ? '#9dff9d' : '#cfc2a0', outline: INK })

      if (sel > 0.3 && !fx) {
        const nudge = Math.round(Math.sin(t * 8)) * u
        drawPointer(ctx, card.x - 5 * u + nudge, card.y + Math.round(card.h / 2), u, 1)
      }
    })

    // feedback line
    const last = rects[rects.length - 1] ?? { y: 0, h: 0 }
    let y = last.y + last.h + 10 * u
    if (this._msg) {
      const maxChars = Math.max(10, Math.floor((w - 8 * u) / 8))
      wrapText(this._msg, maxChars, 3).forEach((ln, i) =>
        pxText(ctx, ln, cx, y + i * 12, { size: 8, color: '#ff8a7a', align: 'center', outline: INK }))
      y += 40
    }

    // back button
    const bw = Math.min(w - 12 * u, 120 + 40), bh = 14 * u
    const by = Math.round(Math.min(h - bh - 6 * u - 40, y + 6 * u))
    this._backRect = { x: cx - Math.round(bw / 2), y: by, w: bw, h: bh }
    const back = drawCard(ctx, this._backRect.x, by, bw, bh, u, 'bavaria', { sel: this._backSel, press: this._backSel, t: this._t })
    pxText(ctx, 'BACK', back.x + back.w / 2, back.y + Math.round((back.h - 16) / 2), { size: 16, color: '#fff', align: 'center', outline: INK, shadow: '#000' })

    const hint = w < 560 ? ['TAP A LEVEL OR USE ARROWS', 'OK START   ESC BACK'] : ['ARROWS NAVIGATE    SPACE / ENTER / CLICK START    ESC BACK']
    const hy = Math.round(Math.min(h - hint.length * 14 - 4 * u, by + bh + 8 * u))
    hint.forEach((ln, i) => pxText(ctx, ln, cx, hy + i * 14, { size: 8, color: '#e8dcb8', align: 'center', outline: INK }))
  }

  // ── Interaction ───────────────────────────────────────────────────────────
  private _hit(mx: number, my: number) { return this._rects.findIndex(r => inRect(mx, my, r)) }
  private _hitBack(mx: number, my: number) { return !!this._backRect && inRect(mx, my, this._backRect) }

  handleHover(mx: number, my: number): boolean {
    if (this._animating) return false
    const i = this._hit(mx, my)
    if (i >= 0 && i !== this._cursor) { this._cursor = i; this._msg = '' }
    return i >= 0 || this._hitBack(mx, my)
  }

  handlePress(mx: number, my: number) {
    if (this._animating) return
    const i = this._hit(mx, my)
    this._pressed = i >= 0 ? i : this._hitBack(mx, my) ? -2 : -1
    if (i >= 0) this._cursor = i
  }

  handleRelease() { this._pressed = -1 }

  handleClick(mx: number, my: number) {
    this._pressed = -1
    if (this._animating) return
    const i = this._hit(mx, my)
    if (i >= 0) this._choose(i)
    else if (this._hitBack(mx, my)) this._back()
  }

  private _back() {
    if (this._animating) return
    this._sm.replace(new WorldMapScene(this._sm, this._app, this._world))
  }

  private _choose(i: number) {
    if (this._animating) return
    const list = this._statuses()
    const st = list[i]
    const r = this._rects[i]
    if (!st || !r) return
    this._cursor = i
    if (!st.unlocked) {
      const prev = this._app.levels[st.index - 1]
      this._msg = `LOCKED - COMPLETE ${prev ? prev.title.toUpperCase() : 'THE PREVIOUS LEVEL'} FIRST`
      this._shake = i
      this._shakeT = 0
      return
    }
    this._animating = true
    this._fxIndex = i
    const ctx = this._app.gameCanvas.getContext('2d')!
    const tone = TONES[this._world]
    runMiningAnimation(ctx, r, () => {
      this._animating = false
      this._sm.replace(new LevelScene(this._sm, this._app, st.level))
    }, {
      colors: [tone.light, tone.accent, '#ffffff', tone.fill],
      onFrame: s => { this._fx = s },
    })
  }
}
