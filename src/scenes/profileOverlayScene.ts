import type { Scene, WorldId } from '../engine/types'
import type { SceneManager } from './sceneManager'
import type { AppContext } from '../main'
import { StartMenuScene } from './startMenuScene'
import { runMiningAnimation, type MiningState } from '../render/miningAnimation'
import { drawWorldPreview } from './worldMapScene'
import { menuBackdrop } from '../render/pixel/menuBackdrop'
import {
  pxText, drawCard, drawGemIcon, drawPointer, drawDivider, unitFor, approach, easeOutCubic, inRect,
  fitSize, wrapText, GOLD_LIGHT, INK, TONES,
} from '../render/pixel/ui'

const WORLD_LABELS: Record<WorldId, string> = {
  angkor:  'ABOUT & CONTACT',
  bavaria: 'PROJECTS',
  tibet:   'EXPERIENCE & ACHIEVEMENTS',
}
const WORLD_IDS: WorldId[] = ['angkor', 'bavaria', 'tibet']
const GEM: Record<WorldId, string> = { angkor: '#4cd964', bavaria: '#5ab0ff', tibet: '#d79bff' }

export class ProfileOverlayScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _world: WorldId | null
  private _animating = false
  private _t = 0
  private _viewT = 0           // time since the current view (picker / section) appeared
  private _cursor = 0
  private _sel = [1, 0, 0]
  private _press = [0, 0, 0]
  private _pressed = -1
  private _fx: MiningState | null = null
  private _fxIndex = -1
  private _sectionRects: { world: WorldId; x: number; y: number; w: number; h: number }[] = []

  constructor(sm: SceneManager, app: AppContext, world: WorldId | null) {
    this._sm = sm
    this._app = app
    this._world = world
  }

  enter() {
    this._t = 0
    this._viewT = 0
    menuBackdrop.setWorld(this._world ?? 'angkor')
    const handler = (evt: { kind: string; dir?: string }) => {
      if (evt.kind === 'menu') { this._sm.replace(new StartMenuScene(this._sm, this._app)); return }
      if (this._animating) return
      if (this._world === null) {
        if (evt.kind === 'move') {
          const prev = this._cursor
          if (evt.dir === 'right' || evt.dir === 'down') this._cursor = Math.min(2, this._cursor + 1)
          if (evt.dir === 'left' || evt.dir === 'up') this._cursor = Math.max(0, this._cursor - 1)
          if (prev !== this._cursor) menuBackdrop.setWorld(WORLD_IDS[this._cursor])
        }
        if (evt.kind === 'action') this._open(this._cursor)
      } else if (evt.kind === 'action') {
        this._back()
      }
    }
    this._app.input.on(handler as Parameters<typeof this._app.input.on>[0])
    this._cleanup = () => this._app.input.off(handler as Parameters<typeof this._app.input.on>[0])
  }

  private _cleanup: () => void = () => {}
  exit() { this._cleanup() }

  update(dt: number) {
    this._t += dt
    this._viewT += dt
    for (let i = 0; i < 3; i++) {
      this._sel[i] = approach(this._sel[i], i === this._cursor ? 1 : 0, 9, dt)
      this._press[i] = approach(this._press[i], this._pressed === i ? 1 : 0, 14, dt)
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (this._world === null) this._renderSectionPicker(ctx, w, h)
    else this._renderSection(ctx, w, h, this._world)
  }

  private _progress(world: WorldId) {
    const save = this._app.saveRepo.load()
    const entries = this._app.entries.filter(e => e.world === world)
    const unlocked = entries.filter(e => save.unlockedEntries.includes(e.id))
    return { done: unlocked.length, total: entries.length }
  }

  // ── Section picker (three world tiles) ───────────────────────────────────
  private _renderSectionPicker(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const u = unitFor(w)
    const cx = Math.round(w / 2)
    const stacked = w < 720

    let rects: { x: number; y: number; w: number; h: number }[]
    if (stacked) {
      const cw = Math.min(w - 12 * u, 380), ch = 40 * u, gap = 6 * u
      const top = Math.round(Math.max(h * 0.2, 28 * u))
      rects = WORLD_IDS.map((_, i) => ({ x: Math.round(w / 2 - cw / 2), y: top + i * (ch + gap), w: cw, h: ch }))
    } else {
      const gap = 8 * u
      const cw = Math.min(250, Math.floor((w - 16 * u - 2 * gap) / 3))
      const ch = Math.min(260, Math.round(h * 0.46))
      const total = cw * 3 + gap * 2
      const top = Math.round(h * 0.5 - ch / 2 + h * 0.02)
      rects = WORLD_IDS.map((_, i) => ({ x: Math.round(w / 2 - total / 2) + i * (cw + gap), y: top, w: cw, h: ch }))
    }

    const titleSize = fitSize('CHOOSE SECTION', w - 8 * u, [32, 24, 16])
    const ty = Math.round(rects[0].y - titleSize - 14 * u)
    pxText(ctx, 'CHOOSE SECTION', cx, ty, { size: titleSize, color: GOLD_LIGHT, align: 'center', outline: INK, shadow: '#5a3a14' })
    drawDivider(ctx, cx, ty + titleSize + 5 * u, 24 * u, u)

    this._sectionRects = []
    WORLD_IDS.forEach((world, i) => {
      const r = rects[i]
      this._sectionRects.push({ world, ...r })
      const fx = this._fxIndex === i ? this._fx : null
      if (fx?.shattered) return
      const sel = this._sel[i], press = this._press[i], t = this._t
      const tone = TONES[world]
      const enter = easeOutCubic((this._viewT - 0.1 * i) / 0.45)
      const card = drawCard(ctx, r.x, r.y, r.w, r.h, u, world, {
        sel, press: Math.max(press, fx ? fx.squash : 0), t, flash: fx?.flash ?? 0,
        dx: fx?.shakeX ?? 0, dy: (1 - enter) * 50 * u + (fx?.shakeY ?? 0),
      })
      const { done, total } = this._progress(world)

      const k = stacked ? 2 : Math.max(2, Math.min(3, Math.floor((card.w - 14 * u) / 64)))
      const cols = stacked ? 2 : 4
      const pw = cols * 16 * k, ph = 2 * 16 * k
      const px = stacked ? card.x + 6 * u : Math.round(card.x + card.w / 2 - pw / 2)
      const py = stacked ? Math.round(card.y + card.h / 2 - ph / 2) : card.y + 7 * u
      drawWorldPreview(ctx, px, py, k, world, t, cols)
      ctx.fillStyle = tone.outline
      ctx.fillRect(px - u, py - u, pw + 2 * u, u); ctx.fillRect(px - u, py + ph, pw + 2 * u, u)
      ctx.fillRect(px - u, py - u, u, ph + 2 * u); ctx.fillRect(px + pw, py - u, u, ph + 2 * u)

      const tx = stacked ? px + pw + 7 * u : card.x + card.w / 2
      const maxW = stacked ? card.x + card.w - tx - 5 * u : card.w - 10 * u
      const align = stacked ? 'left' : 'center'
      const lines = wrapText(WORLD_LABELS[world], Math.max(8, Math.floor(maxW / 8)), 3)
      const ly = stacked ? card.y + 6 * u : py + ph + 8 * u
      lines.forEach((ln, li) => pxText(ctx, ln, tx, ly + li * 12, {
        size: 8, color: sel > 0.5 ? '#fff' : tone.accent, align, outline: INK, shadow: '#000' }))
      const gy = ly + lines.length * 12 + 4 * u
      const gu = 2
      const gemW = 8 * gu
      const rowW = total * gemW
      const gx0 = stacked ? tx : Math.round(tx - rowW / 2)
      for (let g = 0; g < total; g++) drawGemIcon(ctx, gx0 + g * gemW, gy, gu, g < done ? GEM[world] : null, g < done && ((Math.floor(t * 2) + g) % 5 === 0))
      pxText(ctx, `${done}/${total} UNLOCKED`, tx, gy + 6 * gu + 3 * u, { size: 8, color: '#e8dcb8', align, outline: INK })

      if (sel > 0.3 && !fx) {
        const nudge = Math.round(Math.sin(t * 8)) * u
        drawPointer(ctx, card.x - 5 * u + nudge, card.y + Math.round(card.h / 2), u, 1)
      }
    })

    const hint = w < 560 ? ['TAP OR ARROWS TO CHOOSE', 'OK OPEN   ESC BACK'] : ['ARROWS CHOOSE    SPACE / ENTER / CLICK OPEN    ESC BACK']
    const last = rects[rects.length - 1]
    const hy = Math.round(Math.min(h - 8 * u - hint.length * 14, last.y + last.h + 14 * u))
    hint.forEach((ln, i) => pxText(ctx, ln, cx, hy + i * 14, { size: 8, color: '#e8dcb8', align: 'center', outline: INK }))
  }

  // ── Section content ───────────────────────────────────────────────────────
  private _renderSection(ctx: CanvasRenderingContext2D, w: number, h: number, world: WorldId) {
    const u = unitFor(w)
    const cx = Math.round(w / 2)
    const tone = TONES[world]
    const save = this._app.saveRepo.load()
    const entries = this._app.entries.filter(e => e.world === world)
    this._sectionRects = []

    // Header banner
    const top0 = w < 520 ? 18 * u : 5 * u   // clear of the CLASSIC MODE button on phones
    const hw = Math.min(w - 8 * u, 460)
    const hh = 22 * u
    const enterH = easeOutCubic(this._viewT / 0.3)
    drawCard(ctx, Math.round(cx - hw / 2), top0, hw, hh, u, world, { sel: 0, press: 0, t: this._t, dy: (1 - enterH) * -30 * u })
    const label = WORLD_LABELS[world]
    const hs = fitSize(label, hw - 16 * u, [16, 8])
    pxText(ctx, label, cx, top0 + Math.round((hh - hs) / 2) - u, { size: hs, color: tone.accent, align: 'center', outline: INK, shadow: '#000' })

    const cardW = Math.min(420, w - 8 * u)
    const startX = Math.round(cx - cardW / 2)
    const maxChars = Math.max(10, Math.floor((cardW - 14 * u) / 8))
    const bodyLines = h < 520 ? 2 : 3
    let y = top0 + hh + 8 * u

    entries.forEach((entry, idx) => {
      const isUnlocked = save.unlockedEntries.includes(entry.id)
      const body = (entry.body ?? '')
      const lines = isUnlocked ? wrapText(body, maxChars, bodyLines) : []
      const title = isUnlocked ? (entry.title ?? '') : '??? LOCKED'
      const ts = fitSize(title, cardW - 14 * u, [16, 8])
      let ch = 7 * u + ts + 4 * u
      if (isUnlocked) { ch += lines.length * 12 + (entry.link ? 14 : 0) } else { ch += 12 }
      ch += 6 * u
      if (y + ch > h - 20 * u) return    // simple clipping
      const enter = easeOutCubic((this._viewT - 0.08 * idx - 0.1) / 0.35)
      const card = drawCard(ctx, startX, y, cardW, ch, u, isUnlocked ? world : 'locked', { sel: 0, press: 0, t: this._t, dy: (1 - enter) * 40 * u })
      let ty = card.y + 7 * u
      const tx = card.x + 7 * u
      if (isUnlocked) {
        pxText(ctx, title, tx, ty, { size: ts, color: GOLD_LIGHT, outline: INK, shadow: '#000' })
        ty += ts + 4 * u
        for (const ln of lines) { pxText(ctx, ln, tx, ty, { size: 8, color: '#e8dcb8', outline: INK }); ty += 12 }
        if (entry.link) pxText(ctx, '> ' + entry.link.slice(0, maxChars - 2), tx, ty + 2, { size: 8, color: '#7ecfee', outline: INK })
      } else {
        pxText(ctx, title, tx, ty, { size: ts, color: '#8a8478', outline: INK })
        ty += ts + 4 * u
        const level = this._app.levels.find(l => l.unlocksEntryId === entry.id)
        const hint = level ? `DIG IT UP IN ${level.world.toUpperCase()} LEVEL ${level.id}` : 'PLAY TO UNLOCK'
        pxText(ctx, wrapText(hint, maxChars, 1)[0], tx, ty, { size: 8, color: '#a39c8a', outline: INK })
      }
      y += ch + 7 * u
    })

    const hint = 'CLICK / SPACE: BACK    ESC: MENU'
    pxText(ctx, w < 560 ? 'TAP / OK: BACK   ESC: MENU' : hint, cx, h - 14 * u, { size: 8, color: '#e8dcb8', align: 'center', outline: INK })
  }

  // ── Interaction ───────────────────────────────────────────────────────────
  private _hit(mx: number, my: number) { return this._sectionRects.findIndex(r => inRect(mx, my, r)) }

  handleHover(mx: number, my: number): boolean {
    if (this._animating) return false
    if (this._world !== null) return true      // any click goes back
    const i = this._hit(mx, my)
    if (i >= 0 && i !== this._cursor) { this._cursor = i; menuBackdrop.setWorld(WORLD_IDS[i]) }
    return i >= 0
  }

  handlePress(mx: number, my: number) {
    if (this._animating || this._world !== null) return
    this._pressed = this._hit(mx, my)
    if (this._pressed >= 0 && this._pressed !== this._cursor) { this._cursor = this._pressed; menuBackdrop.setWorld(WORLD_IDS[this._cursor]) }
  }

  handleRelease() { this._pressed = -1 }

  handleClick(mx: number, my: number) {
    this._pressed = -1
    if (this._animating) return

    if (this._world !== null) { this._back(); return }
    const i = this._hit(mx, my)
    if (i >= 0) this._open(i)
  }

  private _back() {
    this._world = null
    this._viewT = 0
    this._fx = null
    this._fxIndex = -1
    menuBackdrop.setWorld(WORLD_IDS[this._cursor])
  }

  private _open(i: number) {
    if (this._animating) return
    const rect = this._sectionRects[i]
    if (!rect) return
    this._animating = true
    this._fxIndex = i
    const tone = TONES[rect.world]
    const ctx = this._app.gameCanvas.getContext('2d')!
    runMiningAnimation(ctx, rect, () => {
      this._animating = false
      this._world = rect.world
      this._viewT = 0
      this._fx = null
      this._fxIndex = -1
      menuBackdrop.setWorld(rect.world)
    }, {
      colors: [tone.light, tone.accent, '#ffffff', GEM[rect.world]],
      onFrame: s => { this._fx = s },
    })
  }
}
