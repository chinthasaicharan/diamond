/**
 * Sprite atlas: vector painters are rendered once into offscreen canvases and then blitted with
 * a single drawImage. Keys are `${world}|${ts}|${name}`; only the current (world, ts) set is kept.
 */

export type Painter = (c: CanvasRenderingContext2D, ts: number) => void

export interface BakeOpts {
  /** Size in tiles (default 1x1). */
  w?: number
  h?: number
  /** Extra transparent margin in canvas px on every side (for glows / shadows). */
  pad?: number
}

export interface CanvasHandle { canvas: CanvasImageSource & { width: number; height: number }; ctx: CanvasRenderingContext2D }
export type CanvasFactory = (w: number, h: number) => CanvasHandle | null

interface Entry {
  src: CanvasHandle['canvas'] | null
  painter: Painter
  ts: number
  w: number
  h: number
  pad: number
}

/** Default factory: OffscreenCanvas when present, otherwise a DOM canvas. Null when no 2D context exists. */
export function defaultCanvasFactory(w: number, h: number): CanvasHandle | null {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(w, h)
      const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D | null
      return ctx ? { canvas, ctx } : null
    }
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null
    const canvas = document.createElement('canvas') as HTMLCanvasElement
    if (typeof canvas.getContext !== 'function') return null
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    return ctx ? { canvas, ctx } : null
  } catch {
    return null
  }
}

/** Frame index for an animation of `n` frames at `fps`, driven by clock `t` (seconds). */
export function frameOf(t: number, n: number, fps: number): number {
  return ((Math.floor(t * fps) % n) + n) % n
}

export class SpriteAtlas {
  private _world = ''
  private _ts = 0
  private _map = new Map<string, Entry>()
  private _factory: CanvasFactory

  constructor(factory: CanvasFactory = defaultCanvasFactory) { this._factory = factory }

  get world(): string { return this._world }
  get ts(): number { return this._ts }
  get size(): number { return this._map.size }

  private _key(name: string, ts: number): string { return `${this._world}|${ts}|${name}` }

  /** Select the active (world, ts) set; drops everything baked for any other pair. */
  use(world: string, ts: number): boolean {
    if (world === this._world && ts === this._ts) return false
    this.invalidate()
    this._world = world
    this._ts = ts
    return true
  }

  invalidate() { this._map.clear() }

  has(name: string, ts = this._ts): boolean { return this._map.has(this._key(name, ts)) }

  /** Bake `painter` under `name` (no-op when already baked). */
  bake(name: string, ts: number, painter: Painter, opts: BakeOpts = {}) {
    const key = this._key(name, ts)
    if (this._map.has(key)) return
    const w = opts.w ?? 1, h = opts.h ?? 1, pad = opts.pad ?? 0
    const cw = Math.max(1, Math.ceil(w * ts + pad * 2)), ch = Math.max(1, Math.ceil(h * ts + pad * 2))
    const handle = this._factory(cw, ch)
    if (handle) {
      handle.ctx.save()
      handle.ctx.translate(pad, pad)
      painter(handle.ctx, ts)
      handle.ctx.restore()
    }
    this._map.set(key, { src: handle ? handle.canvas : null, painter, ts, w, h, pad })
  }

  /** Blit a baked sprite at tile top-left (x, y). Returns false when `name` was never baked. */
  draw(c: CanvasRenderingContext2D, name: string, x: number, y: number, flip = false): boolean {
    const e = this._map.get(this._key(name, this._ts))
    if (!e) return false
    if (!e.src) {
      c.save()
      if (flip) { c.translate(x + e.w * e.ts, y); c.scale(-1, 1) } else c.translate(x, y)
      e.painter(c, e.ts)
      c.restore()
      return true
    }
    const dw = e.src.width, dh = e.src.height
    if (flip) {
      c.save()
      c.translate(x + e.w * e.ts + e.pad, y - e.pad)
      c.scale(-1, 1)
      c.drawImage(e.src, 0, 0, dw, dh, 0, 0, dw, dh)
      c.restore()
    } else {
      c.drawImage(e.src, x - e.pad, y - e.pad)
    }
    return true
  }

  /** Blit a baked 1x1 sprite scaled to `size` px, centred on (cx, cy), with `alpha`. Returns false when not baked. */
  drawScaled(c: CanvasRenderingContext2D, name: string, cx: number, cy: number, size: number, alpha = 1): boolean {
    const e = this._map.get(this._key(name, this._ts))
    if (!e) return false
    c.save()
    c.globalAlpha *= alpha
    if (!e.src) {
      c.translate(cx - size / 2, cy - size / 2)
      c.scale(size / e.ts, size / e.ts)
      e.painter(c, e.ts)
    } else {
      const k = size / (e.src.width - e.pad * 2)
      c.drawImage(e.src, cx - (e.src.width * k) / 2, cy - (e.src.height * k) / 2, e.src.width * k, e.src.height * k)
    }
    c.restore()
    return true
  }
}

/** Shared atlas used by the in-level renderer. */
export const atlas = new SpriteAtlas()
