/**
 * Animated pixel-art temple tunnel used behind the title screen and every menu.
 *
 * The scene is shaded per pixel into a low-resolution buffer (about 170 px tall), using
 * only colours from the per-world palettes with a 4x4 Bayer dither between ramp steps,
 * then scaled up with nearest-neighbour sampling. Layers:
 *  - one-point perspective corridor of brick walls, slab floor and rib-vaulted ceiling
 *  - walking-forward scroll, so the ribs, torches and bricks stream past (parallax depth)
 *  - flickering wall torches that light the stone around them
 *  - gems set in the walls that glint, moss and hanging vines, sun shafts through ceiling holes
 *  - drifting dust motes on two depth layers and glint stars
 */
import type { WorldId } from '../../engine/types'
import { hash } from './core'
import { PALETTES } from './palettes'

type RGB = [number, number, number]

interface Ramps { stone: RGB[]; moss: RGB[]; floor: RGB[]; fire: RGB[]; sky: RGB[]; metal: RGB }

function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function ramps(world: WorldId): Ramps {
  const p = PALETTES[world]
  const pick = (keys: string[]) => keys.map(k => rgb(p[k]))
  return {
    stone: pick(['0', '1', '2', '3', '4', '5']),
    moss: pick(['p', 'g', 'G', 'h', 'H']),
    floor: pick(['p', 's', 'q', 'r', '2', '3']),
    fire: pick(['f', 'F', 'i', 'I']),
    sky: pick(['3', '4', '5']),
    metal: rgb(p['v']),
  }
}

function mixRGB(a: RGB, b: RGB, m: number): RGB {
  return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m]
}
function mixList(a: RGB[], b: RGB[], m: number): RGB[] { return a.map((c, i) => mixRGB(c, b[i], m)) }
function mixRamps(a: Ramps, b: Ramps, m: number): Ramps {
  return {
    stone: mixList(a.stone, b.stone, m), moss: mixList(a.moss, b.moss, m), floor: mixList(a.floor, b.floor, m),
    fire: mixList(a.fire, b.fire, m), sky: mixList(a.sky, b.sky, m), metal: mixRGB(a.metal, b.metal, m),
  }
}

const pack = (c: RGB) => (0xff000000 | (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])) >>> 0
const packList = (l: RGB[]) => l.map(pack)

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)

function pickRamp(r: ArrayLike<number>, lum: number, x: number, y: number): number {
  const v = (lum < 0 ? 0 : lum > 1 ? 1 : lum) * (r.length - 1)
  const i = Math.floor(v)
  if (i >= r.length - 1) return r[r.length - 1]
  return v - i > BAYER[(y & 3) * 4 + (x & 3)] ? r[i + 1] : r[i]
}

const frac = (v: number) => v - Math.floor(v)

// Corridor geometry (camera at y = 0, +y is down)
const FLOOR_Y = 0.55
const CEIL_Y = 0.95
const WALL_X = 1
const Z_MAX = 15
const TORCH_PERIOD = 3
const RIB_PERIOD = 4

interface Glint { x: number; y: number; k: number }
interface Mote { x: number; y: number; vx: number; vy: number; layer: number }

export class TunnelBackdrop {
  private _canvas: HTMLCanvasElement | null = null
  private _cc: CanvasRenderingContext2D | null = null
  private _img: ImageData | null = null
  private _buf: Uint32Array | null = null
  private _vw = 0
  private _vh = 0
  private _t = 0
  private _from: Ramps = ramps('angkor')
  private _to: Ramps = this._from
  private _mix = 1
  private _glints: Glint[] = []
  private _motes: Mote[] = []

  /** Smoothly recolour the tunnel to a world's palette. */
  setWorld(world: WorldId) {
    const next = ramps(world)
    this._from = this._mix >= 1 ? this._to : mixRamps(this._from, this._to, this._mix)
    this._to = next
    this._mix = 0
  }

  update(dt: number) {
    this._t += dt
    if (this._mix < 1) this._mix = Math.min(1, this._mix + dt * 2.5)
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (typeof document === 'undefined') return
    const u = Math.max(2, Math.min(6, Math.round(h / 170)))
    const vw = Math.ceil(w / u)
    const vh = Math.ceil(h / u)
    if (!this._canvas || this._vw !== vw || this._vh !== vh) {
      const cv = document.createElement('canvas') as HTMLCanvasElement
      cv.width = vw
      cv.height = vh
      const cc = typeof cv.getContext === 'function' ? cv.getContext('2d') : null
      if (!cc) return
      this._canvas = cv
      this._cc = cc
      this._img = cc.createImageData(vw, vh)
      this._buf = new Uint32Array(this._img.data.buffer)
      this._vw = vw
      this._vh = vh
      this._motes = []
      for (let i = 0; i < 46; i++) {
        const layer = i % 3
        this._motes.push({
          x: hash(i, 1, 90) * vw, y: hash(i, 2, 90) * vh,
          vx: 1.5 + layer * 1.6 + hash(i, 3, 90) * 1.2, vy: -0.8 - hash(i, 4, 90) * 1.4, layer,
        })
      }
    }
    const cc = this._cc!
    const buf = this._buf!

    const r = this._mix >= 1 ? this._to : mixRamps(this._from, this._to, this._mix)
    this._shade(buf, vw, vh, r)
    cc.putImageData(this._img!, 0, 0)
    this._overlay(cc, vw, vh, r)

    ctx.save()
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this._canvas, 0, 0, vw, vh, 0, 0, vw * u, vh * u)
    ctx.restore()
  }

  // ── Per-pixel corridor shader ────────────────────────────────────────────
  private _shade(buf: Uint32Array, vw: number, vh: number, r: Ramps) {
    const t = this._t
    const scroll = t * 0.85
    const stone = packList(r.stone), moss = packList(r.moss), floor = packList(r.floor)
    const fire = packList(r.fire), sky = packList(r.sky)
    const metal = pack(r.metal)
    const dark = stone[0]
    const s = Math.min(vw / 2 / 1.12, vh / 2 * 1.12)
    const cx = vw / 2
    const cy = vh * 0.47
    const glints = this._glints
    glints.length = 0

    // Torch flicker per torch cell (stepped noise + slow wave)
    const flick = (cell: number) => {
      const step = Math.floor(t * 11)
      return 0.8 + 0.12 * Math.sin(t * 9 + cell * 2.3) + 0.14 * hash(step, cell, 5)
    }
    const flickCache = new Map<number, number>()
    const fl = (cell: number) => {
      let v = flickCache.get(cell)
      if (v === undefined) { v = flick(cell); flickCache.set(cell, v) }
      return v
    }
    // Light from the two nearest torches (one per side)
    const light = (px: number, py: number, zz: number): number => {
      let sum = 0
      const c0 = Math.floor(zz / TORCH_PERIOD + 0.5)
      for (let side = -1; side <= 1; side += 2) {
        const parity = side < 0 ? 0 : 1
        let c = c0
        if ((c & 1) !== parity) c = zz > c0 * TORCH_PERIOD ? c0 + 1 : c0 - 1
        const dz = zz - c * TORCH_PERIOD
        const dx = px - side * 0.9
        const dy = py + 0.3
        sum += fl(c) / (1 + (dx * dx + dy * dy + dz * dz) * 3.2)
      }
      return sum
    }

    for (let y = 0; y < vh; y++) {
      const ny = (y + 0.5 - cy) / s
      const any = Math.abs(ny)
      const planeY = ny > 0 ? FLOOR_Y : CEIL_Y
      const ty = any > 1e-5 ? planeY / any : 1e9
      for (let x = 0; x < vw; x++) {
        const nx = (x + 0.5 - cx) / s
        const anx = Math.abs(nx)
        const tx = anx > 1e-5 ? WALL_X / anx : 1e9
        const z = tx < ty ? tx : ty

        // Vignette
        const ddx = (x - cx) / (vw * 0.5), ddy = (y - cy) / (vh * 0.5)
        const vig = 1 - 0.5 * Math.max(0, Math.sqrt(ddx * ddx + ddy * ddy) - 0.45)

        if (z > Z_MAX) {
          // Daylight at the end of the tunnel
          const rr = Math.sqrt(nx * nx + ny * ny)
          const lum = 1 - rr * 2.2 + 0.08 * Math.sin(t * 2)
          buf[y * vw + x] = pickRamp(sky, lum, x, y)
          continue
        }

        const zz = z + scroll
        let lum = 0.5
        let ramp = stone
                let px: number, py: number
        let isCeil = false

        if (tx < ty) {
          // ── side wall ──
          const side = nx < 0 ? -1 : 1
          px = side * WALL_X
          py = ny * tx
          const col = zz / 0.5
          const row = (py + CEIL_Y) / 0.25
          const rowI = Math.floor(row)
          const bc = Math.floor(col + ((rowI & 1) ? 0.5 : 0))
          const fx = frac(col + ((rowI & 1) ? 0.5 : 0))
          const fyr = frac(row)
          lum = 0.5 + (hash(bc, rowI, side + 3) - 0.5) * 0.22
          const far = z > 5
          if (!far && (fx < 0.09 || fyr < 0.14)) lum -= 0.2
          else if (!far && fyr > 0.14 && fyr < 0.26) lum += 0.07

          // frieze band
          if (py > -0.64 && py < -0.5) lum += (Math.floor(zz * 5) & 1) ? 0.2 : -0.04

          // moss near the floor, vines hanging from the ceiling
          const mg = hash(Math.floor(zz * 3), Math.floor(py * 5), side + 7)
          const vineLen = hash(Math.floor(zz * 3.5), 0, side + 11)
          if ((py > 0.18 && mg < (py - 0.1) * 1.9) ||
              (vineLen < 0.55 && py < -CEIL_Y + 0.15 + vineLen * 1.1 && hash(Math.floor(zz * 3.5), 3, side) < 0.8)) {
            ramp = moss
            lum = 0.45 + hash(Math.floor(zz * 6), Math.floor(py * 9), 2) * 0.4
          }

          // gems set in the brick
          if (ramp === stone && fx > 0.28 && fx < 0.72 && fyr > 0.22 && fyr < 0.82 &&
              hash(bc, rowI, side + 20) < 0.05 && !(frac(zz / RIB_PERIOD) < 0.3)) {
            const kind = Math.floor(hash(bc, rowI, side + 21) * 4)
            const gx = (fx - 0.28) / 0.44, gy = (fyr - 0.22) / 0.6
            const phase = (t * 0.55 + hash(bc, rowI, 33) * 6) % 2.6
            const gl = phase < 0.22
            const base = [
              [0xff2a12a3, 0xff4d3bff, 0xffa08dff],
              [0xffa81f6a, 0xffff43b0, 0xffff9bd7],
              [0xff1c7ca6, 0xff4cc9f2, 0xffa0f0ff],
              [0xff9e4a1c, 0xffff863d, 0xffffd0a6],
            ][kind]
            const edge = gx < 0.2 || gx > 0.8 || gy < 0.2 || gy > 0.8
            const hi = gx < 0.5 && gy < 0.5
            let c = edge ? base[0] : hi ? base[2] : base[1]
            if (gl && !edge) {
              c = 0xffffffff
              if (glints.length < 14 && z < 9) glints.push({ x, y, k: z })
            }
            buf[y * vw + x] = c
            continue
          }

          // torch + bracket
          const cell = Math.floor(zz / TORCH_PERIOD + 0.5)
          if ((cell & 1) === (side < 0 ? 0 : 1)) {
            const dz = zz - cell * TORCH_PERIOD
            if (py > -0.12 && py < 0.02 && Math.abs(dz) < 0.04) { buf[y * vw + x] = metal; continue }
            if (py > -0.5 && py <= -0.12) {
              const k = (-0.12 - py) / 0.38
              const wob = (hash(Math.floor(t * 14), cell, 8) - 0.5) * 0.05
              const half = 0.1 * Math.pow(1 - k, 0.75) + 0.012
              if (Math.abs(dz - wob * k) < half) {
                const e = Math.abs(dz - wob * k) / half
                const heat = (1 - k) * 0.75 + (1 - e) * 0.45
                buf[y * vw + x] = pickRamp(fire, heat, x, y)
                if (z < 11 && glints.length < 14 && hash(x, y, Math.floor(t * 6)) < 0.04) glints.push({ x, y, k: -1 })
                continue
              }
            }
            if (py > -0.16 && py < -0.1 && Math.abs(dz) < 0.1) lum -= 0.25   // soot cup
          }

          // rib column
          const rf = frac(zz / RIB_PERIOD)
          if (rf < 0.26) {
            lum = rf < 0.035 ? 0.92 : rf > 0.23 ? 0.2 : 0.62
            ramp = stone
          }
        } else if (ny > 0) {
          // ── floor ──
          py = FLOOR_Y
          px = nx * ty
          const sz = Math.floor(zz / 0.5)
          const sx = Math.floor((px + 4) / 0.5)
          const fz = frac(zz / 0.5), fxs = frac((px + 4) / 0.5)
          lum = 0.5 + (hash(sx, sz, 44) - 0.5) * 0.2
          if (z < 6 && (fz < 0.08 || fxs < 0.06)) lum -= 0.22
          // worn runner down the middle
          if (Math.abs(px) < 0.32) {
            lum += 0.1
            if (Math.abs(px) > 0.27 || Math.abs(px) < 0.04) lum -= 0.12
          }
          ramp = floor
          // moss along the walls
          if (Math.abs(px) > 0.72 && hash(sx, Math.floor(zz * 2), 61) < (Math.abs(px) - 0.6) * 2.2) {
            ramp = moss
            lum = 0.4 + hash(sx, sz, 3) * 0.4
          }
          // sun shaft landing
          if (this._shaft(zz, px) > 0) lum += 0.55
        } else {
          // ── ceiling ──
          py = -CEIL_Y
          px = nx * ty
          isCeil = true
          const rfc = frac(zz / RIB_PERIOD)
          lum = 0.34 + hash(Math.floor((px + 4) / 0.5), Math.floor(zz / 0.5), 12) * 0.12
          if (rfc < 0.26) lum = rfc < 0.035 ? 0.8 : rfc > 0.23 ? 0.15 : 0.5
          if (this._shaft(zz, px) > 0) {
            // opening in the ceiling
            buf[y * vw + x] = pickRamp(sky, 0.8 + 0.2 * Math.sin(t * 1.3 + px * 3), x, y)
            continue
          }
        }

        // lighting
        const fog = 1 / (1 + z * 0.1)
        const lit = light(px, py, zz)
        let L = lum * (0.22 + 1.1 * lit) * (0.45 + 0.55 * fog)
        if (isCeil) L *= 0.9
        L *= vig
        // fade into darkness far away so the daylight at the end pops
        if (z > 8) L *= 1 - (z - 8) / 9
        buf[y * vw + x] = L <= 0.02 ? dark : pickRamp(ramp, L, x, y)
      }
    }
  }

  /** >0 where a sun shaft falls (same footprint on ceiling hole and floor patch). */
  private _shaft(zz: number, px: number): number {
    const cell = Math.floor(zz / 9)
    if (hash(cell, 77, 5) > 0.55) return 0
    const f = zz / 9 - cell
    return f > 0.36 && f < 0.5 && Math.abs(px) < 0.38 ? 1 : 0
  }

  // ── Dust, glint stars ────────────────────────────────────────────────────
  private _overlay(cc: CanvasRenderingContext2D, vw: number, vh: number, r: Ramps) {
    const t = this._t
    const hex = (c: RGB) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    const dustHi = hex(r.stone[5]), dustLo = hex(r.stone[3]), warm = hex(r.fire[3])
    for (const m of this._motes) {
      const sp = 0.35 + m.layer * 0.35
      const x = ((m.x + t * m.vx * sp) % vw + vw) % vw
      const y = ((m.y + t * m.vy * sp + Math.sin(t * 0.8 + m.x) * 3) % vh + vh) % vh
      const px = Math.floor(x), py = Math.floor(y)
      // Motes in the middle of the screen catch the torchlight
      const lit = Math.abs(x - vw / 2) < vw * 0.3 && ((px + py + Math.floor(t * 2)) & 3) === 0
      cc.fillStyle = lit ? warm : m.layer === 2 ? dustHi : dustLo
      cc.fillRect(px, py, 1, 1)
      if (m.layer === 2) { cc.fillStyle = dustLo; cc.fillRect(px + 1, py, 1, 1) }
    }
    // Plus-shaped glints on gem sparkles
    cc.fillStyle = '#ffffff'
    for (const g of this._glints) {
      if (g.k < 0) continue
      const a = Math.max(1, Math.round(3 - g.k * 0.25))
      for (let i = 1; i <= a; i++) {
        cc.fillRect(g.x - i, g.y, 1, 1); cc.fillRect(g.x + i, g.y, 1, 1)
        cc.fillRect(g.x, g.y - i, 1, 1); cc.fillRect(g.x, g.y + i, 1, 1)
      }
    }
    // Ember sparks rising from the torches
    cc.fillStyle = hex(r.fire[2])
    for (const g of this._glints) {
      if (g.k !== -1) continue
      const lift = ((t * 8 + g.x * 3) % 6)
      if (lift < 4) cc.fillRect(g.x, Math.round(g.y - 2 - lift), 1, 1)
    }
  }
}
