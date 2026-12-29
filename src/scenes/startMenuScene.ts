import type { Scene } from '../engine/types'
import type { SceneManager } from './sceneManager'
import type { AppContext } from '../main'
import { WorldMapScene } from './worldMapScene'
import { TitleScene } from './titleScene'
import { ProfileOverlayScene } from './profileOverlayScene'
import { ContactScene } from './contactScene'
import { runMiningAnimation, type MiningState } from '../render/miningAnimation'
import { drawPurpleDiamond, drawChest, drawLetter } from '../render/sprites'
import { menuBackdrop } from '../render/pixel/menuBackdrop'
import {
  pxText, drawCard, drawPointer, drawDivider, unitFor, approach, easeOutCubic, inRect, fitSize,
  GOLD_LIGHT, INK, TONES,
} from '../render/pixel/ui'

type MenuChoice = 'play' | 'details' | 'contact'

interface Item { choice: MenuChoice; label: string; sub: string; tone: string }
const ITEMS: Item[] = [
  { choice: 'play',    label: 'PLAY',        sub: 'UNLOCK THROUGH ADVENTURE', tone: 'angkor' },
  { choice: 'details', label: 'SEE DETAILS', sub: 'BROWSE PROFILE DIRECTLY',  tone: 'bavaria' },
  { choice: 'contact', label: 'CONTACT ME',  sub: 'SEND FEEDBACK OR SAY HI',  tone: 'tibet' },
]

/** One column on phones and narrow windows; side by side when there is width or too little height. */
const isStacked = (w: number, h: number) => w < 640 || (w < 760 && h >= 480)

export class StartMenuScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _selected: MenuChoice = 'play'
  private _animating = false
  private _t = 0
  private _sel = [1, 0, 0]          // eased hover amount per item
  private _press = [0, 0, 0]
  private _pressed = -1          // item index held down by pointer
  private _fx: MiningState | null = null
  private _fxIndex = -1
  private _rects: { choice: MenuChoice; x: number; y: number; w: number; h: number }[] = []

  constructor(sm: SceneManager, app: AppContext) {
    this._sm = sm
    this._app = app
  }

  enter() {
    this._selected = 'play'
    this._animating = false
    this._t = 0
    menuBackdrop.setWorld('angkor')

    const handler = (evt: { kind: string; dir?: string }) => {
      if (this._animating) return
      if (evt.kind === 'move' && (evt.dir === 'left' || evt.dir === 'up'))    this._step(-1)
      if (evt.kind === 'move' && (evt.dir === 'right' || evt.dir === 'down')) this._step(1)
      if (evt.kind === 'action') this._activateHovered()
      if (evt.kind === 'menu') this._sm.replace(new TitleScene(this._sm, this._app))   // Esc: back to the title screen
    }
    this._app.input.on(handler as Parameters<typeof this._app.input.on>[0])
    this._cleanup = () => this._app.input.off(handler as Parameters<typeof this._app.input.on>[0])
  }

  private _step(d: number) {
    const i = ITEMS.findIndex(it => it.choice === this._selected) + d
    this._selected = ITEMS[Math.max(0, Math.min(ITEMS.length - 1, i))].choice
  }

  private _cleanup: () => void = () => {}
  exit() { this._cleanup() }

  update(dt: number) {
    this._t += dt
    ITEMS.forEach((it, i) => {
      this._sel[i] = approach(this._sel[i], this._selected === it.choice ? 1 : 0, 9, dt)
      this._press[i] = approach(this._press[i], this._pressed === i ? 1 : 0, 14, dt)
    })
  }

  private _layout(w: number, h: number, u: number) {
    const stacked = isStacked(w, h)
    const n = ITEMS.length
    const margin = 6 * u
    const gap = stacked ? 8 * u : 10 * u
    const cw = stacked ? Math.min(w - margin * 2, 360) : Math.min(300, Math.floor((w - margin * 2 - 8 * u - gap * (n - 1)) / n))
    // Stacked cards shrink on short screens so the title above and the hint below stay clear
    const headH = 36 * u, footH = 18 * u + 24
    const ch = stacked ? Math.min(44 * u, Math.floor((h - headH - footH - gap * (n - 1)) / n)) : 66 * u
    const total = (stacked ? ch : cw) * n + gap * (n - 1)
    const heightTotal = stacked ? total : ch
    const centred = Math.round(h * 0.5 - heightTotal / 2 + h * 0.04)
    const top = stacked ? Math.min(centred, h - footH - total) : centred
    return ITEMS.map((_, i) => stacked
      ? { x: Math.round(w / 2 - cw / 2), y: top + i * (ch + gap), w: cw, h: ch }
      : { x: Math.round(w / 2 - total / 2) + i * (cw + gap), y: top, w: cw, h: ch })
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const u = unitFor(w)
    const cx = Math.round(w / 2)
    const stacked = isStacked(w, h)
    const rects = this._layout(w, h, u)

    // Title
    const titleSize = fitSize('CHOOSE YOUR PATH', w - 8 * u, [32, 24, 16])
    const ty = Math.round(Math.max(h * 0.1, rects[0].y - 40 * u - 0))
    pxText(ctx, 'CHOOSE YOUR PATH', cx, Math.min(ty, rects[0].y - titleSize - 14 * u), { size: titleSize, color: GOLD_LIGHT, align: 'center', outline: INK, shadow: '#5a3a14' })
    drawDivider(ctx, cx, Math.min(ty, rects[0].y - titleSize - 14 * u) + titleSize + 5 * u, 24 * u, u)

    this._rects = []
    ITEMS.forEach((it, i) => {
      const r = rects[i]
      const sel = this._sel[i], press = this._press[i]
      const fx = this._fxIndex === i ? this._fx : null
      this._rects.push({ choice: it.choice, ...r })
      if (fx?.shattered) return    // tile has been mined away

      const t = this._t
      const enter = easeOutCubic((t - 0.08 * i) / 0.4)
      const card = drawCard(ctx, r.x, r.y, r.w, r.h, u, it.tone, {
        sel, press: Math.max(press, fx ? fx.squash : 0), t,
        flash: fx?.flash ?? 0,
        dx: fx?.shakeX ?? 0, dy: (1 - enter) * 40 * u + (fx?.shakeY ?? 0),
      })
      const tone = TONES[it.tone]

      // icon (gem / chest), 16px sprite on the pixel grid
      const k = stacked ? 3 : 5
      const its = 16 * k
      const bob = sel > 0.5 ? Math.round(Math.sin(t * 5) * 1) * k : 0
      const ix = stacked ? card.x + 6 * u : Math.round(card.x + card.w / 2 - its / 2)
      const iy = stacked ? Math.round(card.y + card.h / 2 - its / 2) + bob : card.y + 6 * u + bob
      if (it.choice === 'play') drawPurpleDiamond(ctx, ix, iy, its, 'angkor', t)
      else if (it.choice === 'details') drawChest(ctx, ix, iy, its, 'bavaria')
      else drawLetter(ctx, ix, iy, its, 'tibet')

      const tx = stacked ? ix + its + 6 * u : card.x + card.w / 2
      const maxW = stacked ? card.x + card.w - tx - 5 * u : card.w - 10 * u
      const ls = Math.min(...ITEMS.map(o => fitSize(o.label, maxW, [24, 16, 8])))   // same size on every card
      const align = stacked ? 'left' : 'center'
      // sub label: wraps to two lines when narrow
      const maxChars = Math.max(8, Math.floor(maxW / 8))
      const words = it.sub.split(' ')
      const lines: string[] = []
      let cur = ''
      for (const wd of words) {
        if ((cur + ' ' + wd).trim().length <= maxChars) cur = (cur + ' ' + wd).trim()
        else { lines.push(cur); cur = wd }
      }
      if (cur) lines.push(cur)
      const textH = ls + 5 * u + lines.length * 12
      const ly = stacked ? Math.round(card.y + (card.h - textH) / 2) : iy + its + 6 * u
      pxText(ctx, it.label, tx, ly, { size: ls, color: sel > 0.5 ? '#fff' : tone.accent, align, outline: INK, shadow: '#000' })
      lines.forEach((ln, li) => pxText(ctx, ln, tx, ly + ls + 5 * u + li * 12, { size: 8, color: '#cfc2a0', align, outline: INK }))

      // pointers flank the selected card
      if (sel > 0.3 && !fx) {
        const nudge = Math.round(Math.sin(t * 8)) * u
        const py = card.y + Math.round(card.h / 2)
        drawPointer(ctx, card.x - 5 * u + nudge, py, u, 1)
      }
    })

    // Instruction
    const hint = w < 560 ? ['TAP OR ARROWS TO CHOOSE', 'OK / ENTER TO SELECT'] : ['ARROWS TO CHOOSE  -  SPACE / ENTER / CLICK TO SELECT']
    const last = rects[rects.length - 1]
    const hy = Math.round(Math.min(h - 14 * u - hint.length * 12, last.y + last.h + 18 * u))
    if (hy > last.y + last.h) hint.forEach((ln, i) => pxText(ctx, ln, cx, hy + i * 14, { size: 8, color: '#e8dcb8', align: 'center', outline: INK }))
  }

  // ── Interaction ───────────────────────────────────────────────────────────
  private _hit(mx: number, my: number): number {
    return this._rects.findIndex(r => inRect(mx, my, r))
  }

  /** Pointer moved: selects what is under it. Returns true when over a button. */
  handleHover(mx: number, my: number): boolean {
    if (this._animating) return false
    const i = this._hit(mx, my)
    if (i >= 0) this._selected = ITEMS[i].choice
    return i >= 0
  }

  handlePress(mx: number, my: number) {
    if (this._animating) return
    this._pressed = this._hit(mx, my)
    if (this._pressed >= 0) this._selected = ITEMS[this._pressed].choice
  }

  handleRelease() { this._pressed = -1 }

  handleClick(mx: number, my: number) {
    this._pressed = -1
    if (this._animating) return
    const i = this._hit(mx, my)
    if (i >= 0) this._mine(i)
  }

  private _activateHovered() {
    if (this._animating) return
    const i = ITEMS.findIndex(it => it.choice === this._selected)
    if (i >= 0 && this._rects[i]) this._mine(i)
  }

  private _mine(i: number) {
    if (this._animating) return
    this._animating = true
    this._fxIndex = i
    const choice = ITEMS[i].choice
    const r = this._rects[i]
    const ctx = this._app.gameCanvas.getContext('2d')!
    runMiningAnimation(ctx, { x: r.x, y: r.y, w: r.w, h: r.h }, () => {
      this._animating = false
      if (choice === 'play') {
        this._sm.replace(new WorldMapScene(this._sm, this._app))
      } else if (choice === 'details') {
        this._sm.replace(new ProfileOverlayScene(this._sm, this._app, null))
      } else {
        this._sm.replace(new ContactScene(this._sm, this._app))
      }
    }, {
      colors: [TONES[ITEMS[i].tone].light, TONES[ITEMS[i].tone].accent, '#ffffff', TONES[ITEMS[i].tone].fill],
      onFrame: s => { this._fx = s },
    })
  }
}
