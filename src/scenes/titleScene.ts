import type { Scene } from '../engine/types'
import type { SceneManager } from './sceneManager'
import { StartMenuScene } from './startMenuScene'
import type { AppContext } from '../main'
import { drawRedDiamond, drawPurpleDiamond } from '../render/sprites'
import { menuBackdrop } from '../render/pixel/menuBackdrop'
import { pxText, fontSize, GOLD, GOLD_LIGHT, INK, unitFor, easeOutBack, clamp01 } from '../render/pixel/ui'

export class TitleScene implements Scene {
  private _sm: SceneManager
  private _app: AppContext
  private _t = 0
  private _ready = false
  private _leaving = 0     // seconds since the player pressed a key (0 = not leaving)

  constructor(sm: SceneManager, app: AppContext) {
    this._sm = sm
    this._app = app
  }

  enter() {
    this._t = 0
    this._leaving = 0
    menuBackdrop.setWorld('angkor')
    // Advance to start menu on any input
    const advance = () => this._advance()
    this._app.input.on(advance)
    this._cleanup = () => this._app.input.off(advance)
  }

  private _cleanup: () => void = () => {}

  exit() { this._cleanup() }

  private _advance() {
    if (!this._ready || this._leaving > 0) return
    this._leaving = 0.0001
  }

  /** Tap / click anywhere on the title. */
  handleClick() { this._advance() }

  update(dt: number) {
    this._t += dt
    this._ready = this._t > 1.0
    if (this._leaving > 0) {
      this._leaving += dt
      if (this._leaving > 0.28) this._sm.replace(new StartMenuScene(this._sm, this._app))
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const t = this._t
    const u = unitFor(w)
    const cx = Math.round(w / 2)
    const enter = easeOutBack(t / 0.9)

    // Logo size: biggest multiple of 8 that keeps "DIAMOND RUSH" inside 88% of the width
    let size = Math.floor((w * 0.88) / 12 / 8) * 8
    size = Math.max(16, Math.min(64, size))
    const k = size / 8
    const ox = Math.round(w / 2 - (12 * size) / 2)
    const logoY = Math.round(h * 0.3 - size / 2 + (1 - enter) * -h * 0.3)

    // ── Big gem above the logo (bobs on the pixel grid) ──
    const gts = 16 * Math.max(2, Math.min(5, Math.floor(size / 12)))
    const gk = gts / 16
    const bob = Math.round(Math.sin(t * 2.4) * 2) * gk
    const gy = Math.round((logoY - gts - 2 * k * 2 + bob) / gk) * gk
    drawRedDiamond(ctx, Math.round((cx - gts / 2) / gk) * gk, gy, gts, 'angkor', t)
    // small purple gems flanking it
    const sts = gts / 2
    drawPurpleDiamond(ctx, Math.round((cx - gts * 1.35 - sts / 2) / (sts / 16)) * (sts / 16), gy + gts / 4 + Math.round(Math.sin(t * 2.4 + 1) * 2) * (sts / 16), sts, 'angkor', t + 0.3)
    drawPurpleDiamond(ctx, Math.round((cx + gts * 1.35 - sts / 2) / (sts / 16)) * (sts / 16), gy + gts / 4 + Math.round(Math.sin(t * 2.4 + 2) * 2) * (sts / 16), sts, 'angkor', t + 0.6)

    // ── Logo: extruded gold letters with banded shading and a sweeping glint ──
    ctx.save()
    ctx.font = `${size}px 'Press Start 2P', monospace`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const text = 'DIAMOND RUSH'
    // outline + extrusion
    ctx.fillStyle = INK
    for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]])
      ctx.fillText(text, ox + dx * k, logoY + dy * k)
    for (let i = 5; i >= 1; i--) {
      ctx.fillStyle = i > 3 ? '#1a0f06' : '#5a3a14'
      ctx.fillText(text, ox + 0, logoY + i * k)
    }
    // banded face
    const bands: [number, number, string][] = [[0, 0.34, '#fff2b8'], [0.34, 0.7, '#f2c94c'], [0.7, 1, '#b8782a']]
    for (const [a, b, col] of bands) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(ox - 4, logoY + Math.round(a * size), size * 13, Math.ceil((b - a) * size) + 1)
      ctx.clip()
      ctx.fillStyle = col
      ctx.fillText(text, ox, logoY)
      ctx.restore()
    }
    // glint sweep every ~3.2 s
    const sweep = (t % 3.2) / 0.7
    if (sweep < 1 && this._ready !== undefined) {
      const sx = ox - size + sweep * (size * 13 + size)
      ctx.save()
      ctx.beginPath()
      ctx.rect(Math.round(sx / k) * k, logoY - 2, size * 0.9, size + 4)
      ctx.clip()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(text, ox, logoY)
      ctx.restore()
    }
    ctx.restore()

    // ── Subtitle ribbon ──
    const subSize = w < 520 ? 16 : 24
    const subY = logoY + size + 8 * k + 2 * u
    const subA = clamp01((t - 0.5) / 0.5)
    ctx.save()
    ctx.globalAlpha = subA
    pxText(ctx, 'MADE BY CHARAN', cx, subY, { size: subSize, color: '#9be4ff', align: 'center', outline: INK, shadow: '#1a4a66' })
    ctx.restore()
    // dividers either side of the subtitle
    if (subA > 0.5) {
      const sw = 14 * fontSize(subSize) / 2
      const bw = Math.min(sw * 0.5, w * 0.12)
      ctx.fillStyle = INK
      ctx.fillRect(cx - sw - 8 * u - bw, subY + fontSize(subSize) / 2 - u, bw, u * 3)
      ctx.fillRect(cx + sw + 8 * u, subY + fontSize(subSize) / 2 - u, bw, u * 3)
      ctx.fillStyle = GOLD
      ctx.fillRect(cx - sw - 8 * u - bw + u, subY + fontSize(subSize) / 2, bw - 2 * u, u)
      ctx.fillRect(cx + sw + 8 * u + u, subY + fontSize(subSize) / 2, bw - 2 * u, u)
    }

    // ── Press any key (pulses, flashes when pressed) ──
    const pressY = Math.round(h * 0.74)
    if (!this._ready) {
      const dots = '.'.repeat(1 + (Math.floor(t * 4) % 3))
      pxText(ctx, dots, cx, pressY, { size: 16, color: '#bbb', align: 'center', outline: INK })
    } else {
      const label = w < 520 ? 'TAP OR PRESS KEY' : 'PRESS ANY KEY'
      const on = this._leaving > 0 ? (Math.floor(this._leaving * 30) & 1) === 0 : (Math.floor(t * 2.2) & 1) === 0
      const bump = Math.round(Math.sin(t * 5) * 1) * u
      const sz = w < 520 ? 16 : 24
      const bw = Math.round((label.length * fontSize(sz)) / u / 2) * 2 * u + 10 * u
      const bh = fontSize(sz) + 8 * u
      const bx = Math.round((cx - bw / 2) / u) * u
      const by = Math.round((pressY - 4 * u + bump) / u) * u
      ctx.fillStyle = 'rgba(10,6,4,0.78)'
      ctx.fillRect(bx, by, bw, bh)
      ctx.fillStyle = on ? GOLD : '#7a5a1c'
      ctx.fillRect(bx, by, bw, u); ctx.fillRect(bx, by + bh - u, bw, u)
      ctx.fillRect(bx, by, u, bh); ctx.fillRect(bx + bw - u, by, u, bh)
      pxText(ctx, label, cx, by + 4 * u, { size: sz, color: on ? GOLD_LIGHT : '#d8c89a', align: 'center', outline: INK })
    }

    // Version / year
    pxText(ctx, '2006 TRIBUTE', cx, h - 24, { size: 8, color: '#d8c89a', align: 'center', outline: INK })

    // Quick fade to black when leaving
    if (this._leaving > 0) {
      ctx.fillStyle = `rgba(10,6,4,${clamp01(this._leaving / 0.28)})`
      ctx.fillRect(0, 0, w, h)
    }
  }
}
