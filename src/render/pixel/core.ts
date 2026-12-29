/**
 * Pixel-art core: sprites are 16x16 palette-indexed maps (`Pix`), baked once into a
 * 16x16 offscreen canvas and blitted with nearest-neighbour scaling.
 *
 * '.' is transparent; any other char indexes the per-world palette.
 */

export type Pix = string[]
export type Pal = Record<string, string>

/** Native sprite size in pixels. */
export const PX = 16

/** Integer hash in [0, 2^32) from grid coordinates (no Math.sin noise). */
export function hashInt(gx: number, gy: number, salt = 0): number {
  let h = (Math.imul(gx | 0, 374761393) + Math.imul(gy | 0, 668265263) + Math.imul(salt | 0, 2147483647)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = Math.imul(h ^ (h >>> 16), 2246822519)
  return (h ^ (h >>> 15)) >>> 0
}

/** Hash in [0, 1). */
export function hash(gx: number, gy: number, salt = 0): number {
  return hashInt(gx, gy, salt) / 4294967296
}

/** Snap a screen coordinate to the pixel grid of a tile drawn at size `ts`. */
export function snapPx(v: number, ts: number): number {
  if (_smooth) return Math.round(v)
  const p = ts / PX
  return Math.round(v / p) * p
}

// ─── Smooth mode (in-level art only) ─────────────────────────────────────────
// While on, sprites are EPX-upscaled at bake time and drawn with smoothing, so tile size
// need not be a multiple of 16. Menus never turn it on and keep nearest-neighbour art.
let _smooth = false
export function setSmooth(on: boolean) { _smooth = on }
export function isSmooth(): boolean { return _smooth }

/** Scale2x / EPX: doubles a canvas, rounding diagonals without blending colours. */
export function epx2(src: HTMLCanvasElement): HTMLCanvasElement {
  try {
    const w = src.width, h = src.height
    const sc = src.getContext('2d')
    const out = document.createElement('canvas') as HTMLCanvasElement
    out.width = w * 2
    out.height = h * 2
    const oc = out.getContext('2d')
    if (!sc || !oc) return src
    const si = sc.getImageData(0, 0, w, h)
    const a = new Uint32Array(si.data.buffer)
    const oi = oc.createImageData(w * 2, h * 2)
    const o = new Uint32Array(oi.data.buffer)
    const W = w * 2
    // Fully transparent pixels compare equal regardless of their stored rgb.
    const at = (x: number, y: number) => {
      const v = a[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))]
      return (v >>> 24) === 0 ? 0 : v
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = at(x, y), up = at(x, y - 1), dn = at(x, y + 1)
        const lf = at(x - 1, y), rt = at(x + 1, y)
        let p1 = p, p2 = p, p3 = p, p4 = p
        if (up !== dn && lf !== rt) {
          if (lf === up) p1 = up
          if (up === rt) p2 = rt
          if (dn === lf) p3 = lf
          if (rt === dn) p4 = dn
        }
        const i = y * 2 * W + x * 2
        o[i] = p1; o[i + 1] = p2; o[i + W] = p3; o[i + W + 1] = p4
      }
    }
    oc.putImageData(oi, 0, 0)
    return out
  } catch {
    return src
  }
}

/** EPX twice: 4x upscale. */
export function epx4(src: HTMLCanvasElement): HTMLCanvasElement { return epx2(epx2(src)) }

function canMakeCanvas(): boolean {
  return typeof document !== 'undefined' && typeof document.createElement === 'function'
}

/** Bake a map into a 16x16 canvas. Returns null when no real canvas exists (tests). */
export function bake(rows: Pix, pal: Pal): HTMLCanvasElement | null {
  if (!canMakeCanvas()) return null
  const canvas = document.createElement('canvas') as HTMLCanvasElement
  const cc = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
  if (!cc) return null
  canvas.width = PX
  canvas.height = PX
  for (let py = 0; py < PX; py++) {
    const row = rows[py]
    for (let px = 0; px < PX; px++) {
      const ch = row[px]
      if (ch === '.' || ch === undefined) continue
      const col = pal[ch]
      if (!col) continue
      cc.fillStyle = col
      cc.fillRect(px, py, 1, 1)
    }
  }
  return canvas
}

const _smoothCache = new WeakMap<Pal, Map<string, HTMLCanvasElement | null>>()
const _cache = new WeakMap<Pal, Map<string, HTMLCanvasElement | null>>()

function cached(key: string, rows: Pix, pal: Pal): HTMLCanvasElement | null {
  let m = _cache.get(pal)
  if (!m) { m = new Map(); _cache.set(pal, m) }
  if (m.has(key)) return m.get(key)!
  const b = bake(rows, pal)
  m.set(key, b)
  return b
}

/** Draw a map at (x,y) scaled to a ts x ts box with nearest-neighbour sampling. */
export function blit(
  c: CanvasRenderingContext2D, key: string, rows: Pix, pal: Pal,
  x: number, y: number, ts: number, flip = false
) {
  let src = cached(key, rows, pal)
  if (src && _smooth) {
    let m = _smoothCache.get(pal)
    if (!m) { m = new Map(); _smoothCache.set(pal, m) }
    let big = m.get(key)
    if (!big) { big = epx4(src); m.set(key, big) }
    src = big
  }
  if (src) {
    const sw = src.width
    c.save()
    c.imageSmoothingEnabled = _smooth
    if (_smooth) c.imageSmoothingQuality = 'high'
    if (flip) {
      c.translate(x + ts, y)
      c.scale(-1, 1)
      c.drawImage(src, 0, 0, sw, sw, 0, 0, ts, ts)
    } else {
      c.drawImage(src, 0, 0, sw, sw, x, y, ts, ts)
    }
    c.restore()
    return
  }
  fillPix(c, rows, pal, x, y, ts, flip)
}

/** Per-pixel fillRect fallback used when offscreen canvases are unavailable. */
export function fillPix(
  c: CanvasRenderingContext2D, rows: Pix, pal: Pal, x: number, y: number, ts: number, flip = false
) {
  const p = ts / PX
  const sz = Math.ceil(p)
  for (let py = 0; py < PX; py++) {
    const row = rows[py]
    for (let px = 0; px < PX; px++) {
      const ch = row[px]
      if (ch === '.' || ch === undefined) continue
      const col = pal[ch]
      if (!col) continue
      c.fillStyle = col
      c.fillRect(x + Math.round((flip ? PX - 1 - px : px) * p), y + Math.round(py * p), sz, sz)
    }
  }
}

/** Fill one 1x1 native pixel. */
export function setPixel(c: CanvasRenderingContext2D, x: number, y: number, color: string) {
  c.fillStyle = color
  c.fillRect(x, y, 1, 1)
}

/** Build a 16x16 map from a per-pixel function. */
export function makePix(fn: (x: number, y: number) => string): Pix {
  const rows: string[] = []
  for (let y = 0; y < PX; y++) {
    let r = ''
    for (let x = 0; x < PX; x++) r += fn(x, y)
    rows.push(r)
  }
  return rows
}
