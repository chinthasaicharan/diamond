import { hash } from '../pixel/core'

/** Deterministic noise in [0,1) from grid coordinates. */
export function rnd(gx: number, gy: number, salt = 0): number { return hash(gx, gy, salt) }

// ─── Colours ────────────────────────────────────────────────────────────────
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const f = h.length === 3 ? h.split('').map(ch => ch + ch).join('') : h
  const n = parseInt(f, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex(r: number, g: number, b: number): string {
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${q(r)}${q(g)}${q(b)}`
}

export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a), [br, bg, bb] = hexToRgb(b)
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t)
}
export const lighten = (c: string, t: number) => mix(c, '#ffffff', t)
export const darken = (c: string, t: number) => mix(c, '#000000', t)

export function rgba(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a})`
}

// ─── Paths ──────────────────────────────────────────────────────────────────
/** Rounded rect path; r may be a number or [tl, tr, br, bl]. */
export function rrect(
  c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  r: number | [number, number, number, number]
) {
  const [tl, tr, br, bl] = typeof r === 'number' ? [r, r, r, r] : r
  c.beginPath()
  c.moveTo(x + tl, y)
  c.lineTo(x + w - tr, y)
  if (tr > 0) c.arcTo(x + w, y, x + w, y + tr, tr); else c.lineTo(x + w, y)
  c.lineTo(x + w, y + h - br)
  if (br > 0) c.arcTo(x + w, y + h, x + w - br, y + h, br); else c.lineTo(x + w, y + h)
  c.lineTo(x + bl, y + h)
  if (bl > 0) c.arcTo(x, y + h, x, y + h - bl, bl); else c.lineTo(x, y + h)
  c.lineTo(x, y + tl)
  if (tl > 0) c.arcTo(x, y, x + tl, y, tl); else c.lineTo(x, y)
  c.closePath()
}

export function ellipse(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  c.beginPath()
  c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2)
}

// ─── Fills ──────────────────────────────────────────────────────────────────
export function linear(
  c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]
): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1)
  for (const [o, col] of stops) g.addColorStop(o, col)
  return g
}

export function radial(
  c: CanvasRenderingContext2D, x: number, y: number, r0: number, r1: number, stops: [number, string][],
  fx = x, fy = y
): CanvasGradient {
  const g = c.createRadialGradient(fx, fy, r0, x, y, r1)
  for (const [o, col] of stops) g.addColorStop(o, col)
  return g
}

/** Fill the current path with a lit-from-top-left sphere-like radial shade. */
export function shadeFill(
  c: CanvasRenderingContext2D, cx: number, cy: number, r: number, base: string, hi = 0.35, lo = 0.4
) {
  c.fillStyle = radial(c, cx, cy, 0, r, [[0, lighten(base, hi)], [0.55, base], [1, darken(base, lo)]], cx - r * 0.35, cy - r * 0.4)
  c.fill()
}

/** Run `fn` with a soft drop shadow applied to everything it fills. */
export function withShadow(
  c: CanvasRenderingContext2D, blur: number, dx: number, dy: number, color: string, fn: () => void
) {
  c.save()
  c.shadowColor = color
  c.shadowBlur = blur
  c.shadowOffsetX = dx
  c.shadowOffsetY = dy
  fn()
  c.restore()
}

/** Run `fn` at (x, y) and at the wrapped copies so features crossing a tile border tile seamlessly. */
export function wrapped(ts: number, x: number, y: number, r: number, fn: (x: number, y: number) => void) {
  const xs = [x], ys = [y]
  if (x - r < 0) xs.push(x + ts)
  if (x + r > ts) xs.push(x - ts)
  if (y - r < 0) ys.push(y + ts)
  if (y + r > ts) ys.push(y - ts)
  for (const xx of xs) for (const yy of ys) fn(xx, yy)
}

/** Smooth 1D value noise from the integer hash. */
export function vnoise(x: number, salt: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
  return rnd(i, 0, salt) * (1 - u) + rnd(i + 1, 0, salt) * u
}

/** Leaf: pointed ellipse with a lit half and a midrib, centred at (x, y), pointing along `rot`. */
export function leaf(
  c: CanvasRenderingContext2D, x: number, y: number, len: number, wid: number, rot: number,
  base: string, hi: string
) {
  c.save()
  c.translate(x, y)
  c.rotate(rot)
  c.beginPath()
  c.moveTo(-len / 2, 0)
  c.quadraticCurveTo(-len * 0.1, -wid, len / 2, 0)
  c.quadraticCurveTo(-len * 0.1, wid, -len / 2, 0)
  c.closePath()
  c.fillStyle = linear(c, 0, -wid, 0, wid, [[0, hi], [0.5, base], [1, darken(base, 0.3)]])
  c.fill()
  c.strokeStyle = rgba(darken(base, 0.35), 0.6)
  c.lineWidth = Math.max(0.5, wid * 0.16)
  c.beginPath()
  c.moveTo(-len * 0.42, 0)
  c.lineTo(len * 0.4, 0)
  c.stroke()
  c.restore()
}
