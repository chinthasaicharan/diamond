/**
 * Pixel-art UI kit for the title screen and menus: chiselled stone panels baked at
 * native resolution and scaled with nearest-neighbour, pixel text with outline/shadow,
 * a marching-ants selection frame, gem icons and small easing helpers.
 */
import { hash } from './core'

export interface Tone {
  fill: string; speck: string; light: string; dark: string; outline: string; accent: string
}

export const TONES: Record<string, Tone> = {
  angkor:  { fill: '#3a2a18', speck: '#4a3822', light: '#a07a3e', dark: '#1f1509', outline: '#0e0803', accent: '#e2b96f' },
  bavaria: { fill: '#262a3a', speck: '#323850', light: '#6f7690', dark: '#101118', outline: '#06070b', accent: '#7ecfee' },
  tibet:   { fill: '#1b3f63', speck: '#245483', light: '#9cc3dd', dark: '#0e2238', outline: '#06121f', accent: '#cfe6f4' },
  locked:  { fill: '#1d1b18', speck: '#26231f', light: '#4a453d', dark: '#0e0d0b', outline: '#050505', accent: '#6a655b' },
}

export const GOLD = '#f2c94c'
export const GOLD_LIGHT = '#fff0a0'
export const INK = '#0a0604'

/** One UI "pixel" in screen px: bigger on desktop, smaller on phones. */
export function unitFor(w: number): number { return w < 520 ? 2 : 3 }

export function clamp01(v: number) { return v < 0 ? 0 : v > 1 ? 1 : v }
export function easeOutBack(t: number) {
  const c1 = 1.70158, c3 = c1 + 1
  const x = clamp01(t) - 1
  return 1 + c3 * x * x * x + c1 * x * x
}
export function easeOutCubic(t: number) { const x = 1 - clamp01(t); return 1 - x * x * x }
/** Move `cur` toward `target` at `rate` per second without overshoot. */
export function approach(cur: number, target: number, rate: number, dt: number) {
  const d = target - cur
  const s = rate * dt
  return Math.abs(d) <= s ? target : cur + Math.sign(d) * s
}

export function inRect(mx: number, my: number, r: { x: number; y: number; w: number; h: number }) {
  return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h
}

// ── Text ────────────────────────────────────────────────────────────────────
export interface TextOpts {
  size: number
  color: string
  align?: CanvasTextAlign
  /** Offset shadow colour (drawn down-right by size/8). */
  shadow?: string
  /** 8-direction outline colour. */
  outline?: string
}

/** Press Start 2P is an 8x8 pixel font: only sizes that are a multiple of 8 stay crisp. */
export function fontSize(size: number) { return Math.max(8, Math.round(size / 8) * 8) }

export function pxText(c: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOpts) {
  const size = fontSize(o.size)
  const k = size / 8
  c.save()
  c.font = `${size}px 'Press Start 2P', monospace`
  c.textAlign = o.align ?? 'left'
  c.textBaseline = 'top'
  x = Math.round(x); y = Math.round(y)
  if (o.outline) {
    c.fillStyle = o.outline
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]])
      c.fillText(text, x + dx * k, y + dy * k)
  }
  if (o.shadow) {
    c.fillStyle = o.shadow
    c.fillText(text, x + k, y + 2 * k)
    if (o.outline) c.fillText(text, x + k, y + k)
  }
  c.fillStyle = o.color
  c.fillText(text, x, y)
  c.restore()
}

export function textWidth(text: string, size: number) { return text.length * fontSize(size) }

/** Largest size from `sizes` (descending multiples of 8) at which `text` fits `maxW`. */
export function fitSize(text: string, maxW: number, sizes: number[]) {
  for (const s of sizes) if (textWidth(text, s) <= maxW) return s
  return sizes[sizes.length - 1]
}

export function wrapText(text: string, maxChars: number, maxLines = 99): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if (!line) line = w
    else if ((line + ' ' + w).length <= maxChars) line += ' ' + w
    else { lines.push(line); line = w }
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines)
    const last = cut[maxLines - 1]
    cut[maxLines - 1] = (last.length > maxChars - 3 ? last.slice(0, maxChars - 3) : last) + '...'
    return cut
  }
  return lines
}

// ── Stone panel ─────────────────────────────────────────────────────────────
const _panels = new Map<string, HTMLCanvasElement | null>()

function bakePanel(cw: number, ch: number, tone: Tone, key: string): HTMLCanvasElement | null {
  if (_panels.has(key)) return _panels.get(key)!
  if (_panels.size > 80) _panels.clear()
  let out: HTMLCanvasElement | null = null
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const cv = document.createElement('canvas') as HTMLCanvasElement
    const cc = typeof cv.getContext === 'function' ? cv.getContext('2d') : null
    if (cc) {
      cv.width = cw
      cv.height = ch
      const px = (x: number, y: number, col: string) => { cc.fillStyle = col; cc.fillRect(x, y, 1, 1) }
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const edgeX = x === 0 || x === cw - 1, edgeY = y === 0 || y === ch - 1
          if (edgeX && edgeY) continue
          if (edgeX || edgeY) { px(x, y, tone.outline); continue }
          if (x === 1 || y === 1) { px(x, y, tone.light); continue }
          if (x === cw - 2 || y === ch - 2) { px(x, y, tone.dark); continue }
          const rivet = (x === 3 || x === cw - 4) && (y === 3 || y === ch - 4)
          if (rivet) { px(x, y, tone.light); continue }
          const groove = (x === 4 || x === cw - 5 || y === 4 || y === ch - 5) && x >= 4 && x <= cw - 5 && y >= 4 && y <= ch - 5
          if (groove) { px(x, y, tone.dark); continue }
          const h = hash(x, y, 91)
          px(x, y, h < 0.12 ? tone.speck : h > 0.97 ? tone.light : tone.fill)
        }
      }
      // inner bevel corner highlights
      px(1, 1, tone.outline); px(cw - 2, 1, tone.light); px(1, ch - 2, tone.light); px(cw - 2, ch - 2, tone.outline)
      out = cv
    }
  }
  _panels.set(key, out)
  return out
}

export interface CardState {
  /** 0..1 hover / selected amount (lifts the card, adds the marching frame). */
  sel: number
  /** 0..1 pressed amount (sinks the card). */
  press: number
  /** Seconds, drives animated frame. */
  t: number
  /** 0..1 white flash (impact). */
  flash?: number
  /** Extra offsets in screen px (shake / entrance slide). */
  dx?: number
  dy?: number
}

/**
 * Draw a stone panel and return the screen rect it ended up at (after lift / sink / shake).
 * Contents are drawn by the caller relative to the returned rect.
 */
export function drawCard(
  c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, u: number,
  toneName: string, st: CardState
): { x: number; y: number; w: number; h: number } {
  const tone = TONES[toneName] ?? TONES.angkor
  const cw = Math.max(10, Math.round(w / u)), ch = Math.max(10, Math.round(h / u))
  w = cw * u; h = ch * u
  const lift = Math.round(st.sel * 2) * u
  const sink = Math.round(st.press * 1) * u
  const rx = Math.round((x + (st.dx ?? 0)) / u) * u
  const ry = Math.round((y + (st.dy ?? 0) - lift + sink) / u) * u

  // drop shadow (stays on the ground; grows when lifted)
  c.fillStyle = 'rgba(0,0,0,0.45)'
  const sh = (2 + Math.round(st.sel * 1) - Math.round(st.press)) * u
  c.fillRect(Math.round(x / u) * u + u, Math.round(y / u) * u + sh, w, h)

  const key = `${cw}x${ch}|${toneName}`
  const img = bakePanel(cw, ch, tone, key)
  if (img) {
    c.save()
    c.imageSmoothingEnabled = false
    c.drawImage(img, 0, 0, cw, ch, rx, ry, w, h)
    c.restore()
  } else {
    c.fillStyle = tone.outline; c.fillRect(rx, ry, w, h)
    c.fillStyle = tone.fill; c.fillRect(rx + u, ry + u, w - 2 * u, h - 2 * u)
    c.fillStyle = tone.light; c.fillRect(rx + u, ry + u, w - 2 * u, u)
    c.fillStyle = tone.dark; c.fillRect(rx + u, ry + h - 2 * u, w - 2 * u, u)
  }

  if (st.press > 0.01) {                       // pressed: darker
    c.fillStyle = 'rgba(0,0,0,0.28)'
    c.fillRect(rx + u, ry + u, w - 2 * u, h - 2 * u)
  }
  if (st.sel > 0.01) drawSelection(c, rx, ry, w, h, u, st.t, tone.accent)
  if ((st.flash ?? 0) > 0.02) {
    c.save()
    c.globalAlpha = clamp01(st.flash ?? 0)
    c.fillStyle = '#fff6d0'
    c.fillRect(rx + u, ry + u, w - 2 * u, h - 2 * u)
    c.restore()
  }
  return { x: rx, y: ry, w, h }
}

/** Marching dashes one unit outside the card plus blinking corner gems. */
export function drawSelection(
  c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, u: number, t: number, accent: string
) {
  const n = Math.round(w / u), m = Math.round(h / u)
  const ph = Math.floor(t * 10)
  const dash = (i: number, rev: boolean) => (((rev ? -i : i) + ph) & 3) < 2
  const ox = x - u, oy = y - u
  for (let i = 1; i < n + 1; i++) {
    if (dash(i, false)) { c.fillStyle = (i + ph) & 4 ? '#fff' : GOLD; c.fillRect(ox + i * u, oy, u, u) }
    if (dash(i, true)) { c.fillStyle = (i + ph) & 4 ? '#fff' : GOLD; c.fillRect(ox + i * u, oy + (m + 1) * u, u, u) }
  }
  for (let j = 1; j < m + 1; j++) {
    if (dash(j, true)) { c.fillStyle = (j + ph) & 4 ? '#fff' : GOLD; c.fillRect(ox, oy + j * u, u, u) }
    if (dash(j, false)) { c.fillStyle = (j + ph) & 4 ? '#fff' : GOLD; c.fillRect(ox + (n + 1) * u, oy + j * u, u, u) }
  }
  // corner sparkles
  const on = Math.floor(t * 4) & 1
  const corners: [number, number][] = [[ox, oy], [ox + (n + 1) * u, oy], [ox, oy + (m + 1) * u], [ox + (n + 1) * u, oy + (m + 1) * u]]
  corners.forEach(([cx, cy], i) => {
    if (((i + on) & 1) === 0) {
      c.fillStyle = accent
      c.fillRect(cx - u, cy, u * 3, u)
      c.fillRect(cx, cy - u, u, u * 3)
      c.fillStyle = '#fff'
      c.fillRect(cx, cy, u, u)
    }
  })
}

// ── Icons ───────────────────────────────────────────────────────────────────
const GEM_MAP = [
  '..ooo..',
  '.ohhmo.',
  'ohhmmdo',
  '.ommdo.',
  '..odo..',
  '...o...',
]

/** 7x6 pixel gem; `fill` null draws an empty socket. */
export function drawGemIcon(c: CanvasRenderingContext2D, x: number, y: number, u: number, fill: string | null, glint = false) {
  for (let j = 0; j < GEM_MAP.length; j++) {
    for (let i = 0; i < 7; i++) {
      const ch = GEM_MAP[j][i]
      if (ch === '.') continue
      let col: string
      if (fill) col = ch === 'o' ? '#1a0d14' : ch === 'h' ? '#ffffff' : ch === 'm' ? fill : '#0000004d'
      else col = ch === 'o' ? '#4a453d' : '#1d1b18'
      if (fill && ch === 'd') col = shade(fill, 0.6)
      c.fillStyle = col
      c.fillRect(x + i * u, y + j * u, u, u)
    }
  }
  if (glint && fill) {
    c.fillStyle = '#fff'
    c.fillRect(x + 2 * u, y - u, u, u); c.fillRect(x + u, y, u, u); c.fillRect(x + 3 * u, y, u, u); c.fillRect(x + 2 * u, y + u, u, u)
  }
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16)
  const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k)
  return `rgb(${r},${g},${b})`
}

/** Right- or left-pointing pixel arrow (5 units tall). */
export function drawPointer(c: CanvasRenderingContext2D, x: number, y: number, u: number, dir: 1 | -1, color = GOLD) {
  for (const [ox, oy, col] of [[u, u, INK], [0, 0, color]] as [number, number, string][]) {
    c.fillStyle = col
    for (let i = 0; i < 3; i++) {
      const h = 5 - 2 * i
      c.fillRect((dir > 0 ? x + i * u : x - i * u - u) + ox, y - ((h - 1) / 2) * u + oy, u, h * u)
    }
  }
}

/** A small horizontal divider with a centre gem. */
export function drawDivider(c: CanvasRenderingContext2D, cx: number, y: number, halfW: number, u: number, color = GOLD) {
  c.fillStyle = INK
  c.fillRect(cx - halfW, y - u, halfW * 2, u * 3)
  c.fillStyle = color
  c.fillRect(cx - halfW + u, y, halfW * 2 - 2 * u, u)
  c.fillStyle = '#fff'
  c.fillRect(cx - u, y - u, u * 2, u * 3)
}
