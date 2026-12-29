import { Tile } from '../../engine/types'
import type { WorldId } from '../../engine/types'
import { hashInt } from '../pixel/core'
import { atlas, frameOf } from './atlas'
import { smoothPalette } from './palette'
import type { SmoothPalette } from './palette'
import {
  darken, ellipse, leaf, lighten, linear, mix, radial, rgba, rnd, rrect, vnoise, withShadow,
} from './paint'

/** Fraction of a wall cell's height taken by the front face when the cell below is open. */
const FACE = 0.5

export interface WallLayerInfo {
  /** Top-left px (in layer coordinates) of each tile that carries a Bavarian wall torch. */
  torches: { x: number; y: number }[]
}

interface Cell {
  gx: number; gy: number
  x: number; y: number
  /** open (non-wall) neighbours */
  n: boolean; e: boolean; s: boolean; w: boolean
  ne: boolean; se: boolean; sw: boolean; nw: boolean
}

type Grid = ArrayLike<ArrayLike<number>>

const OUTLINE: Record<WorldId, string> = { angkor: '#2b1a0b', bavaria: '#07080d', tibet: '#1d3c58' }

// ═══ Entry point ═════════════════════════════════════════════════════════════

/** Paint the whole static wall layer (cols*ts x rows*ts) onto `c`, which must be sized to it. */
export function paintWallLayer(c: CanvasRenderingContext2D, grid: Grid, world: WorldId, ts: number): WallLayerInfo {
  const rows = grid.length, cols = rows ? grid[0].length : 0
  const P = smoothPalette(world)
  const isWall = (gx: number, gy: number) =>
    gx < 0 || gy < 0 || gx >= cols || gy >= rows || grid[gy][gx] === Tile.Wall
  const cells: Cell[] = []
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (grid[gy][gx] !== Tile.Wall) continue
      cells.push({
        gx, gy, x: gx * ts, y: gy * ts,
        n: !isWall(gx, gy - 1), e: !isWall(gx + 1, gy), s: !isWall(gx, gy + 1), w: !isWall(gx - 1, gy),
        ne: !isWall(gx + 1, gy - 1), se: !isWall(gx + 1, gy + 1), sw: !isWall(gx - 1, gy + 1), nw: !isWall(gx - 1, gy - 1),
      })
    }
  }
  const H = rows * ts
  const R = ts * 0.16
  const radii = (k: Cell): [number, number, number, number] =>
    [k.n && k.w ? R : 0, k.n && k.e ? R : 0, k.s && k.e ? R : 0, k.s && k.w ? R : 0]

  // Pass 4 (drawn first so the mass covers any overlap): soft contact shadow on open floor
  for (const k of cells) {
    if (k.s) {
      const sh = ts * 0.38
      c.fillStyle = linear(c, 0, k.y + ts, 0, k.y + ts + sh, [[0, 'rgba(0,0,0,0.42)'], [0.45, 'rgba(0,0,0,0.16)'], [1, 'rgba(0,0,0,0)']])
      c.fillRect(k.x, k.y + ts, ts, sh)
    }
    for (const side of [-1, 1]) {
      if (side < 0 ? !k.w : !k.e) continue
      const sw = ts * 0.16, sx = side < 0 ? k.x - sw : k.x + ts
      c.fillStyle = linear(c, sx, 0, sx + sw, 0, side < 0
        ? [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.22)']]
        : [[0, 'rgba(0,0,0,0.22)'], [1, 'rgba(0,0,0,0)']])
      c.fillRect(sx, k.y, sw, ts)
    }
  }

  // Pass 1: one continuous mass with a shared gradient
  const massFill = linear(c, 0, 0, 0, H, [[0, P.wallTop], [1, P.wallBottom]])
  for (const k of cells) {
    rrect(c, k.x, k.y, ts, ts, radii(k))
    c.fillStyle = massFill
    c.fill()
  }
  // soft inner-corner fillets where two wall edges meet around an open diagonal
  const fillet = (cx: number, cy: number, sx: number, sy: number) => {
    c.beginPath()
    c.moveTo(cx, cy)
    c.lineTo(cx + sx * R, cy)
    c.quadraticCurveTo(cx, cy, cx, cy + sy * R)
    c.closePath()
    c.fill()
  }
  c.fillStyle = massFill
  for (const k of cells) {
    if (!k.n && !k.w && k.nw) fillet(k.x, k.y, -1, -1)
    if (!k.n && !k.e && k.ne) fillet(k.x + ts, k.y, 1, -1)
    if (!k.s && !k.w && k.sw) fillet(k.x, k.y + ts, -1, 1)
    if (!k.s && !k.e && k.se) fillet(k.x + ts, k.y + ts, 1, 1)
  }

  // Pass 2: world surface, per cell, clipped to the cell shape
  const torches: { x: number; y: number }[] = []
  const torchCells = new Set<string>()
  for (const k of cells) {
    c.save()
    rrect(c, k.x, k.y, ts, ts, radii(k))
    c.clip()
    if (world === 'angkor') angkorSurface(c, P, k, ts)
    else if (world === 'bavaria') bavariaSurface(c, P, k, ts)
    else tibetSurface(c, P, k, ts)
    edgeShading(c, world, k, ts, radii(k))
    c.restore()
    if (world === 'bavaria' && k.s && k.gx > 0 && rnd(k.gx, k.gy, 201) < 0.3 &&
        !torchCells.has(`${k.gx - 1},${k.gy}`) && !torchCells.has(`${k.gx - 2},${k.gy}`)) {
      torchCells.add(`${k.gx},${k.gy}`)
      torches.push({ x: k.x, y: k.y })
    }
  }
  // overhangs and attachments that spill past the cell shape
  for (const k of cells) {
    if (world === 'angkor') angkorOverhang(c, P, k, ts, R)
    else if (world === 'tibet') tibetOverhang(c, P, k, ts, R)
  }
  for (const t of torches) paintTorchBracket(c, P, t.x, t.y, ts)

  // Pass 3: map-wide vines / ivy, painted after every cell so they run across block boundaries
  if (world !== 'tibet') {
    c.save()
    c.beginPath()
    for (const k of cells) c.rect(k.x, k.y, ts, ts)
    c.clip()
    const wallAt = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < cols && gy < rows && grid[gy][gx] === Tile.Wall
    if (world === 'angkor') {
      paintVines(c, P, wallAt, rows, cols, ts, { density: 0.22, minLen: 40, maxLen: 130, downBias: 0.14, flowers: true, salt: 900, dark: 0 })
      paintCurtains(c, P, cells, ts, 920, 0)
    } else {
      paintVines(c, P, wallAt, rows, cols, ts, { density: 0.17, minLen: 40, maxLen: 130, downBias: 0.22, flowers: false, salt: 940, dark: 0.3 })
      paintCurtains(c, P, cells, ts, 960, 0.3)
    }
    c.restore()
  }
  return { torches }
}

// ═══ Shared surface pieces ═══════════════════════════════════════════════════

/** Lit top-left / shaded bottom-right edges and a dark outline on every open side. */
function edgeShading(
  c: CanvasRenderingContext2D, world: WorldId, k: Cell, ts: number, r: [number, number, number, number]
) {
  const o = Math.max(1.5, ts * 0.04)
  const hi = world === 'tibet' ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.34)'
  if (k.n) { c.fillStyle = linear(c, 0, k.y, 0, k.y + o * 2.2, [[0, hi], [1, 'rgba(255,255,255,0)']]); c.fillRect(k.x, k.y, ts, o * 2.2) }
  if (k.w) { c.fillStyle = linear(c, k.x, 0, k.x + o * 2, 0, [[0, hi], [1, 'rgba(255,255,255,0)']]); c.fillRect(k.x, k.y, o * 2, ts) }
  if (k.e) { c.fillStyle = linear(c, k.x + ts - o * 3, 0, k.x + ts, 0, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.3)']]); c.fillRect(k.x + ts - o * 3, k.y, o * 3, ts) }
  if (k.s) { c.fillStyle = linear(c, 0, k.y + ts - o * 5, 0, k.y + ts, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.38)']]); c.fillRect(k.x, k.y + ts - o * 5, ts, o * 5) }
  // dark outline: stroke an expanded path so sides shared with other wall cells fall outside the clip
  const e = ts * 0.2
  const ex = (k.w ? 0 : e), ey = (k.n ? 0 : e), ew = (k.e ? 0 : e), eh = (k.s ? 0 : e)
  rrect(c, k.x - ex, k.y - ey, ts + ex + ew, ts + ey + eh, r)
  c.strokeStyle = rgba(OUTLINE[world], 0.7)
  c.lineWidth = o * 2
  c.stroke()
}

interface BlockStyle {
  /** mortar line colour */
  mortar: string
  /** highlight under the mortar line */
  light: string
  /** tone overlay colours */
  dark: string
  bright: string
}

/** Running-bond blocks, 1 tile wide and half a tile tall, aligned to map coordinates. */
function blockRows(c: CanvasRenderingContext2D, k: Cell, ts: number, kFrom: number, st: BlockStyle) {
  const half = ts / 2
  const lw = Math.max(1.2, ts * 0.034)
  for (let row = kFrom; row < 2; row++) {
    const R = k.gy * 2 + row
    const y = k.y + row * half
    const odd = R & 1
    const segs: [number, number, number][] = odd
      ? [[k.x, k.x + half, k.gx - 1], [k.x + half, k.x + ts, k.gx]]
      : [[k.x, k.x + ts, k.gx]]
    for (const [xa, xb, b] of segs) {
      const t = rnd(b, R, 8)
      c.fillStyle = t < 0.3 ? rgba(st.dark, 0.14) : t > 0.72 ? rgba(st.bright, 0.16) : 'rgba(0,0,0,0)'
      c.fillRect(xa, y, xb - xa, half)
      c.fillStyle = linear(c, 0, y, 0, y + half, [[0, 'rgba(255,255,255,0.1)'], [0.5, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,0.1)']])
      c.fillRect(xa, y, xb - xa, half)
      if (t > 0.86) {
        const sx = (xa + xb) / 2, sy = y + half / 2, sr = half * 0.9
        c.fillStyle = radial(c, sx, sy, 0, sr, [[0, rgba(st.dark, 0.16)], [1, rgba(st.dark, 0)]])
        c.fillRect(xa, y, xb - xa, half)
      }
    }
    // joints
    c.strokeStyle = st.mortar
    c.lineWidth = lw
    c.beginPath()
    c.moveTo(k.x, y + half - lw / 2); c.lineTo(k.x + ts, y + half - lw / 2)
    if (odd) { c.moveTo(k.x + half, y); c.lineTo(k.x + half, y + half) }
    else { c.moveTo(k.x + lw / 2, y); c.lineTo(k.x + lw / 2, y + half) }
    c.stroke()
    c.strokeStyle = st.light
    c.lineWidth = Math.max(1, lw * 0.7)
    c.beginPath()
    c.moveTo(k.x, y + lw * 0.4); c.lineTo(k.x + ts, y + lw * 0.4)
    if (odd) { c.moveTo(k.x + half + lw, y); c.lineTo(k.x + half + lw, y + half) }
    else { c.moveTo(k.x + lw * 1.4, y); c.lineTo(k.x + lw * 1.4, y + half) }
    c.stroke()
  }
}

function faceShade(c: CanvasRenderingContext2D, k: Cell, ts: number, tint: string) {
  const y = k.y + ts * (1 - FACE)
  c.fillStyle = linear(c, 0, y, 0, k.y + ts, [[0, rgba(tint, 0.2)], [1, rgba(tint, 0.46)]])
  c.fillRect(k.x, y, ts, ts * FACE)
  // lip: bright edge of the top surface, shadow tucked under it
  c.fillStyle = linear(c, 0, y, 0, y + ts * 0.16, [[0, 'rgba(0,0,0,0.38)'], [1, 'rgba(0,0,0,0)']])
  c.fillRect(k.x, y, ts, ts * 0.16)
  c.fillStyle = 'rgba(255,255,255,0.28)'
  c.fillRect(k.x, y - Math.max(1, ts * 0.02), ts, Math.max(1, ts * 0.03))
}

// ═══ Angkor ══════════════════════════════════════════════════════════════════

function sunFace(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, P: SmoothPalette) {
  withShadow(c, r * 0.25, 0, r * 0.08, 'rgba(0,0,0,0.35)', () => {
    ellipse(c, cx, cy, r, r)
    c.fillStyle = radial(c, cx, cy, 0, r, [[0, P.stone[4]], [0.7, P.stone[3]], [1, P.stone[2]]], cx - r * 0.3, cy - r * 0.35)
    c.fill()
  })
  c.strokeStyle = rgba(P.stone[1], 0.7)
  c.lineWidth = Math.max(1, r * 0.1)
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke()
  // rays
  c.strokeStyle = rgba(P.stone[1], 0.55)
  c.lineWidth = Math.max(1, r * 0.08)
  c.lineCap = 'round'
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8
    c.beginPath()
    c.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78)
    c.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94)
    c.stroke()
  }
  c.fillStyle = rgba(P.stone[0], 0.7)
  for (const s of [-1, 1]) { ellipse(c, cx + s * r * 0.3, cy - r * 0.15, r * 0.14, r * 0.09); c.fill() }
  ellipse(c, cx, cy + r * 0.1, r * 0.08, r * 0.14); c.fill()
  c.strokeStyle = rgba(P.stone[0], 0.7)
  c.lineWidth = Math.max(1, r * 0.1)
  c.beginPath(); c.arc(cx, cy + r * 0.12, r * 0.38, 0.3, Math.PI - 0.3); c.stroke()
}

function angkorSurface(c: CanvasRenderingContext2D, P: SmoothPalette, k: Cell, ts: number) {
  const st: BlockStyle = {
    mortar: rgba(P.stone[0], 0.5), light: 'rgba(255,255,255,0.2)',
    dark: P.stone[1], bright: P.stone[5],
  }
  blockRows(c, k, ts, 0, st)
  if (!k.n && !k.s && !k.e && !k.w && rnd(k.gx, k.gy, 33) < 0.12) sunFace(c, k.x + ts / 2, k.y + ts / 2, ts * 0.26, P)
  if (k.s) faceShade(c, k, ts, '#2b1a0b')
}

function angkorOverhang(c: CanvasRenderingContext2D, P: SmoothPalette, k: Cell, ts: number, R: number) {
  if (!k.n) return
  const xs = k.x + (k.w ? R : 0), xe = k.x + ts - (k.e ? R : 0)
  // continuous moss band along the top edge
  c.fillStyle = linear(c, 0, k.y, 0, k.y + ts * 0.16, [[0, P.leaf[2]], [1, P.leaf[1]]])
  c.fillRect(xs, k.y, xe - xs, ts * 0.12)
  // overhang lobes, indexed globally so neighbours line up
  const step = ts * 0.13
  const i0 = Math.floor(k.x / step), i1 = Math.ceil((k.x + ts) / step)
  for (let i = i0; i < i1; i++) {
    const cx = (i + 0.5 + (rnd(i, k.gy, 50) - 0.5) * 0.5) * step
    if (cx < xs || cx > xe) continue
    const r = ts * (0.07 + rnd(i, k.gy, 51) * 0.06)
    const cy = k.y + ts * (0.04 + rnd(i, k.gy, 52) * 0.1)
    withShadow(c, ts * 0.03, 0, ts * 0.02, 'rgba(0,0,0,0.35)', () => {
      ellipse(c, cx, cy, r * 1.15, r)
      c.fillStyle = radial(c, cx, cy, 0, r * 1.2, [[0, P.leaf[3]], [0.55, P.leaf[2]], [1, P.leaf[1]]], cx - r * 0.3, cy - r * 0.4)
      c.fill()
    })
  }
}

// ═══ Bavaria ═════════════════════════════════════════════════════════════════

const stoneRows = new Map<number, number[]>()
/** Stone boundaries (in tile units) along one global cobble row; built left to right. */
function stoneBounds(row: number): number[] {
  let b = stoneRows.get(row)
  if (b) return b
  b = []
  let x = -rnd(row, 0, 300) * 0.3
  for (let i = 0; x < 60; i++) {
    b.push(x)
    x += 0.2 + rnd(row, i + 1, 301) * 0.2
  }
  stoneRows.set(row, b)
  return b
}

function bavariaSurface(c: CanvasRenderingContext2D, P: SmoothPalette, k: Cell, ts: number) {
  c.fillStyle = darken(P.stone[1], 0.35)
  c.fillRect(k.x, k.y, ts, ts)
  const rh = ts / 4
  const gap = Math.max(1, ts * 0.022)
  for (let r = 0; r < 4; r++) {
    const R = k.gy * 4 + r
    const face = k.s && r >= 2
    const y = k.y + r * rh
    const b = stoneBounds(R)
    for (let i = 0; i < b.length - 1; i++) {
      const xa = b[i] * ts, xb = b[i + 1] * ts
      if (xb <= k.x || xa >= k.x + ts) continue
      const tone = rnd(R, i, 302)
      let base = mix(P.stone[2], P.stone[4], tone * 0.7)
      if (face) base = darken(base, 0.25)
      const w = xb - xa - gap, h = rh - gap
      const x = xa + gap / 2, yy = y + gap / 2
      rrect(c, x, yy, w, h, Math.min(w, h) * 0.38)
      c.fillStyle = linear(c, x, yy, x + w * 0.3, yy + h, [[0, lighten(base, 0.22)], [0.5, base], [1, darken(base, 0.28)]])
      c.fill()
      rrect(c, x + gap * 0.5, yy + gap * 0.5, w - gap, h - gap, Math.min(w, h) * 0.34)
      c.strokeStyle = 'rgba(255,255,255,0.2)'
      c.lineWidth = Math.max(0.8, ts * 0.014)
      c.stroke()
    }
  }
  if (k.s) faceShade(c, k, ts, '#05060a')
}

function paintTorchBracket(c: CanvasRenderingContext2D, P: SmoothPalette, x: number, y: number, ts: number) {
  const cx = x + ts / 2
  const top = y + ts * 0.54
  // wooden handle
  const hw = ts * 0.05
  rrect(c, cx - hw, top + ts * 0.02, hw * 2, ts * 0.3, hw * 0.5)
  c.fillStyle = linear(c, cx - hw, 0, cx + hw, 0, [[0, P.earth[3]], [0.5, P.earth[2]], [1, P.earth[0]]])
  c.fill()
  // iron cup and ring
  c.beginPath()
  c.moveTo(cx - ts * 0.09, top - ts * 0.02)
  c.lineTo(cx + ts * 0.09, top - ts * 0.02)
  c.lineTo(cx + ts * 0.055, top + ts * 0.07)
  c.lineTo(cx - ts * 0.055, top + ts * 0.07)
  c.closePath()
  c.fillStyle = linear(c, cx - ts * 0.09, 0, cx + ts * 0.09, 0, [[0, '#6b7080'], [0.4, '#4a4f62'], [1, '#1f2230']])
  c.fill()
  c.strokeStyle = 'rgba(0,0,0,0.6)'
  c.lineWidth = Math.max(1, ts * 0.016)
  c.stroke()
  c.strokeStyle = '#2a2d3a'
  c.lineWidth = Math.max(1.2, ts * 0.03)
  c.beginPath(); c.moveTo(cx - ts * 0.07, top + ts * 0.2); c.lineTo(cx + ts * 0.07, top + ts * 0.2); c.stroke()
}

// ═══ Tibet ═══════════════════════════════════════════════════════════════════

function tibetSurface(c: CanvasRenderingContext2D, _P: SmoothPalette, k: Cell, ts: number) {
  const topH = k.s ? ts * (1 - FACE) : ts
  // snow top: soft lumps with blue-tinted shade on the lee side
  c.save()
  c.beginPath(); c.rect(k.x, k.y, ts, topH); c.clip()
  for (let i = 0; i < 3; i++) {
    const cx = k.x + rnd(k.gx, k.gy, 400 + i) * ts, cy = k.y + rnd(k.gx, k.gy, 410 + i) * topH
    const r = ts * (0.3 + rnd(k.gx, k.gy, 420 + i) * 0.25)
    c.fillStyle = radial(c, cx, cy, 0, r, [[0, 'rgba(255,255,255,0.75)'], [0.6, 'rgba(255,255,255,0.2)'], [1, 'rgba(255,255,255,0)']], cx - r * 0.25, cy - r * 0.3)
    c.fillRect(cx - r, cy - r, r * 2, r * 2)
    c.fillStyle = radial(c, cx + r * 0.5, cy + r * 0.55, 0, r * 0.8, [[0, 'rgba(110,160,205,0.28)'], [1, 'rgba(110,160,205,0)']])
    c.fillRect(cx - r, cy - r, r * 2.4, r * 2.4)
  }
  c.restore()
  if (k.s) {
    // frost-blue stone face
    const y = k.y + ts * (1 - FACE)
    c.fillStyle = linear(c, 0, y, 0, k.y + ts, [[0, '#87acc9'], [1, '#456f90']])
    c.fillRect(k.x, y, ts, ts * FACE)
    c.save()
    c.beginPath(); c.rect(k.x, y, ts, ts * FACE); c.clip()
    blockRows(c, k, ts, 1, { mortar: 'rgba(15,45,75,0.55)', light: 'rgba(255,255,255,0.25)', dark: '#1d4468', bright: '#d8efff' })
    // fine frost cracks
    if (rnd(k.gx, k.gy, 430) < 0.5) {
      const sx = k.x + ts * (0.2 + rnd(k.gx, k.gy, 431) * 0.6)
      c.strokeStyle = 'rgba(235,248,255,0.65)'
      c.lineWidth = Math.max(0.8, ts * 0.014)
      c.beginPath()
      c.moveTo(sx, y + ts * 0.05)
      c.lineTo(sx + ts * 0.06, y + ts * 0.18)
      c.lineTo(sx - ts * 0.03, y + ts * 0.3)
      c.stroke()
    }
    c.restore()
    faceShade(c, k, ts, '#0b2540')
  }
}

function tibetOverhang(c: CanvasRenderingContext2D, _P: SmoothPalette, k: Cell, ts: number, R: number) {
  const lump = (cx: number, cy: number, rx: number, ry: number) => {
    ellipse(c, cx, cy, rx, ry)
    c.fillStyle = radial(c, cx, cy, 0, Math.max(rx, ry), [[0, '#ffffff'], [0.65, '#eef7fd'], [1, '#b9d6ea']], cx - rx * 0.25, cy - ry * 0.35)
    c.fill()
  }
  const xs = k.x + (k.w ? R : 0), xe = k.x + ts - (k.e ? R : 0)
  if (k.n) {
    // snow cap with soft lumps
    const step = ts * 0.17
    const i0 = Math.floor(k.x / step), i1 = Math.ceil((k.x + ts) / step)
    withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(40,90,140,0.35)', () => {
      for (let i = i0; i < i1; i++) {
        const cx = (i + 0.5) * step
        if (cx < xs || cx > xe) continue
        lump(cx, k.y + ts * (0.03 + rnd(i, k.gy, 440) * 0.05), step * (0.7 + rnd(i, k.gy, 441) * 0.35), ts * (0.07 + rnd(i, k.gy, 442) * 0.05))
      }
    })
  }
  if (k.s) {
    // snow lip and icicles hanging over the face
    const ly = k.y + ts * (1 - FACE)
    const step = ts * 0.12
    const i0 = Math.floor(k.x / step), i1 = Math.ceil((k.x + ts) / step)
    withShadow(c, ts * 0.03, 0, ts * 0.02, 'rgba(10,40,80,0.4)', () => {
      for (let i = i0; i < i1; i++) {
        const cx = (i + 0.5) * step
        if (cx < xs || cx > xe) continue
        lump(cx, ly, step * 0.75, ts * (0.04 + rnd(i, k.gy, 450) * 0.025))
      }
    })
    for (let i = i0; i < i1; i++) {
      if (rnd(i, k.gy, 451) < 0.42) continue
      const cx = (i + 0.5) * step
      if (cx < xs + ts * 0.03 || cx > xe - ts * 0.03) continue
      const len = ts * (0.1 + rnd(i, k.gy, 452) * 0.2), wd = ts * (0.022 + rnd(i, k.gy, 453) * 0.018)
      c.beginPath()
      c.moveTo(cx - wd, ly + ts * 0.02)
      c.quadraticCurveTo(cx - wd * 0.4, ly + len * 0.6, cx, ly + len)
      c.quadraticCurveTo(cx + wd * 0.4, ly + len * 0.6, cx + wd, ly + ts * 0.02)
      c.closePath()
      c.fillStyle = linear(c, cx - wd, 0, cx + wd, 0, [[0, 'rgba(230,248,255,0.95)'], [0.5, 'rgba(160,215,245,0.9)'], [1, 'rgba(90,150,200,0.9)']])
      c.fill()
      c.strokeStyle = 'rgba(255,255,255,0.6)'
      c.lineWidth = Math.max(0.6, wd * 0.25)
      c.beginPath(); c.moveTo(cx - wd * 0.3, ly + ts * 0.03); c.lineTo(cx - wd * 0.1, ly + len * 0.7); c.stroke()
    }
  }
}

// ═══ Vines / ivy ═════════════════════════════════════════════════════════════

interface VineStyle {
  density: number
  minLen: number
  maxLen: number
  downBias: number
  flowers: boolean
  salt: number
  /** 0..1 darkening for ivy */
  dark: number
}

const D8: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]

interface Vine { pts: [number, number][]; depth: number; id: number }

/**
 * Random walks on a 16-per-cell native grid (same scheme as buildWallMap in pixel/walls.ts),
 * restricted to the interior of wall cells. Each walk becomes one smooth curve.
 */
function walkVines(wallAt: (gx: number, gy: number) => boolean, rows: number, cols: number, st: VineStyle): Vine[] {
  const NATIVE = 16
  const w = cols * NATIVE, h = rows * NATIVE
  const M = 2
  const ok = (X: number, Y: number) => {
    if (X < 0 || Y < 0 || X >= w || Y >= h) return false
    return wallAt((X - M) >> 4, (Y - M) >> 4) && wallAt((X + M) >> 4, (Y - M) >> 4) &&
           wallAt((X - M) >> 4, (Y + M) >> 4) && wallAt((X + M) >> 4, (Y + M) >> 4)
  }
  const out: Vine[] = []
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (!wallAt(gx, gy) || rnd(gx, gy, st.salt) >= st.density) continue
      interface Walker { X: number; Y: number; dir: number; len: number; depth: number; id: number }
      const stack: Walker[] = [{
        X: gx * NATIVE + 2 + hashInt(gx, gy, st.salt + 1) % 12, Y: gy * NATIVE + 2 + hashInt(gx, gy, st.salt + 2) % 10,
        dir: hashInt(gx, gy, st.salt + 3) & 7,
        len: st.minLen + hashInt(gx, gy, st.salt + 4) % (st.maxLen - st.minLen),
        depth: 0, id: gx * 977 + gy * 131 + st.salt,
      }]
      while (stack.length) {
        const s = stack.pop()!
        let { X, Y, dir } = s
        const pts: [number, number][] = []
        if (!ok(X, Y)) continue
        pts.push([X, Y])
        for (let i = 0; i < s.len; i++) {
          const r = rnd(s.id, i, st.salt + 5)
          if (r < 0.2) dir = (dir + 1) & 7
          else if (r < 0.4) dir = (dir + 7) & 7
          if (rnd(s.id, i, st.salt + 6) < st.downBias) {
            const d = (2 - dir + 8) & 7
            if (d !== 0) dir = d <= 4 ? (dir + 1) & 7 : (dir + 7) & 7
          }
          let moved = false
          for (const turn of [0, 1, 7, 2, 6]) {
            const d = (dir + turn) & 7
            const nx = X + D8[d][0], ny = Y + D8[d][1]
            if (ok(nx, ny)) { X = nx; Y = ny; dir = d; moved = true; break }
          }
          if (!moved) break
          pts.push([X, Y])
          if (s.depth < 2 && i > 5 && i % 11 === 0 && rnd(s.id, i, st.salt + 8) < 0.5) {
            stack.push({
              X, Y, dir: (dir + (rnd(s.id, i, st.salt + 9) < 0.5 ? 2 : 6)) & 7,
              len: Math.floor((s.len - i) * 0.7), depth: s.depth + 1, id: s.id * 3 + i,
            })
          }
        }
        if (pts.length > 4) out.push({ pts, depth: s.depth, id: s.id })
      }
    }
  }
  return out
}

function paintVines(
  c: CanvasRenderingContext2D, P: SmoothPalette, wallAt: (gx: number, gy: number) => boolean,
  rows: number, cols: number, ts: number, st: VineStyle
) {
  const sc = ts / 16
  const vines = walkVines(wallAt, rows, cols, st)
  const tone = (col: string) => (st.dark ? darken(col, st.dark) : col)
  const stemCol = tone(P.leaf[0]), midCol = tone(P.leaf[1])
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (const v of vines) {
    // sample every 3rd native point into px
    const p: [number, number][] = []
    for (let i = 0; i < v.pts.length; i += 3) p.push([(v.pts[i][0] + 0.5) * sc, (v.pts[i][1] + 0.5) * sc])
    const last = v.pts[v.pts.length - 1]
    p.push([(last[0] + 0.5) * sc, (last[1] + 0.5) * sc])
    if (p.length < 3) continue
    const baseW = Math.max(1.4, ts * 0.05) * (v.depth ? 0.7 : 1)
    const chunk = 4
    const trace = (a: number, b: number, dx: number, dy: number) => {
      c.beginPath()
      c.moveTo(p[a][0] + dx, p[a][1] + dy)
      for (let i = a + 1; i <= b; i++) {
        const mx = (p[i - 1][0] + p[i][0]) / 2 + dx, my = (p[i - 1][1] + p[i][1]) / 2 + dy
        c.quadraticCurveTo(p[i - 1][0] + dx, p[i - 1][1] + dy, mx, my)
      }
      c.lineTo(p[b][0] + dx, p[b][1] + dy)
    }
    for (let a = 0; a < p.length - 1; a += chunk) {
      const b = Math.min(p.length - 1, a + chunk)
      const f = 1 - 0.65 * (a / p.length)
      c.lineWidth = baseW * f
      c.strokeStyle = 'rgba(0,0,0,0.3)'
      trace(a, b, 0, ts * 0.025); c.stroke()
      c.strokeStyle = stemCol
      trace(a, b, 0, 0); c.stroke()
      c.lineWidth = baseW * f * 0.4
      c.strokeStyle = rgba(tone(P.leaf[2]), 0.8)
      trace(a, b, -ts * 0.008, -ts * 0.008); c.stroke()
    }
    // leaves and flowers
    for (let i = 1; i < p.length - 1; i++) {
      const [x, y] = p[i]
      const ax = p[i + 1][0] - p[i - 1][0], ay = p[i + 1][1] - p[i - 1][1]
      const dir = Math.atan2(ay, ax)
      const side = i % 2 ? 1 : -1
      const r = rnd(v.id, i, st.salt + 20)
      if (r < 0.8) {
        const len = ts * (0.12 + rnd(v.id, i, st.salt + 21) * 0.09) * (1 - 0.3 * (i / p.length))
        const col = r < 0.3 ? midCol : tone(P.leaf[2])
        const rot = dir + side * (0.9 + rnd(v.id, i, st.salt + 22) * 0.5)
        const lx = x + Math.cos(rot) * len * 0.5, ly = y + Math.sin(rot) * len * 0.5
        withShadow(c, ts * 0.02, 0, ts * 0.012, 'rgba(0,0,0,0.3)', () =>
          leaf(c, lx, ly, len, len * 0.36, rot, col, tone(P.leaf[3])))
      }
      if (st.flowers && rnd(v.id, i, st.salt + 23) < 0.09) {
        const fx = x + Math.cos(dir + side * 1.4) * ts * 0.05, fy = y + Math.sin(dir + side * 1.4) * ts * 0.05
        const pr = ts * 0.03
        c.fillStyle = rnd(v.id, i, st.salt + 24) < 0.5 ? P.accentA : P.accentB
        for (let q = 0; q < 5; q++) {
          const a = (q / 5) * Math.PI * 2
          ellipse(c, fx + Math.cos(a) * pr, fy + Math.sin(a) * pr, pr, pr); c.fill()
        }
        c.fillStyle = '#fff3b0'
        ellipse(c, fx, fy, pr * 0.7, pr * 0.7); c.fill()
      }
    }
  }
}

/** Short strands hanging from the lip of every front face, density from continuous noise. */
function paintCurtains(c: CanvasRenderingContext2D, P: SmoothPalette, cells: Cell[], ts: number, salt: number, dark: number) {
  const tone = (col: string) => (dark ? darken(col, dark) : col)
  const step = ts * 0.1
  for (const k of cells) {
    if (!k.s) continue
    const y0 = k.y + ts * (1 - FACE)
    const i0 = Math.floor(k.x / step), i1 = Math.ceil((k.x + ts) / step)
    for (let i = i0; i < i1; i++) {
      const gx = (i + 0.5) * step
      if (gx < k.x + ts * 0.06 || gx > k.x + ts * 0.94) continue
      const dens = vnoise(gx / ts * 1.4, salt)
      if (dens < 0.45 || rnd(i, k.gy, salt + 1) < 0.4) continue
      const len = ts * (0.1 + dens * 0.25 * rnd(i, k.gy, salt + 2) * 2)
      const sway = (rnd(i, k.gy, salt + 3) - 0.5) * ts * 0.06
      c.lineCap = 'round'
      c.strokeStyle = tone(P.leaf[1])
      c.lineWidth = Math.max(1.2, ts * 0.028)
      c.beginPath(); c.moveTo(gx, y0); c.quadraticCurveTo(gx + sway, y0 + len * 0.5, gx + sway * 0.5, y0 + len); c.stroke()
      for (let q = 1; q <= 3; q++) {
        const t = q / 3.2
        const lx = gx + sway * t * 0.8, ly = y0 + len * t
        const side = q % 2 ? 1 : -1
        leaf(c, lx + side * ts * 0.025, ly, ts * 0.1, ts * 0.036, side > 0 ? 0.3 : Math.PI - 0.3, tone(q === 3 ? P.leaf[3] : P.leaf[2]), tone(P.leaf[3]))
      }
    }
  }
}

// ═══ Torch flame ═════════════════════════════════════════════════════════════

const FLAME_FRAMES = 6

/** Blit a pre-baked flame frame onto the torch at the tile whose top-left is (x, y). */
export function drawTorchFlame(c: CanvasRenderingContext2D, x: number, y: number, ts: number, t: number, phase = 0) {
  const world = (atlas.world || 'bavaria') as WorldId
  const f = frameOf(t + phase, FLAME_FRAMES, 9)
  const name = `torch${f}`
  if (!atlas.has(name, ts)) {
    for (let i = 0; i < FLAME_FRAMES; i++) {
      atlas.bake(`torch${i}`, ts, (cc, s) => paintFlame(cc, s, world, i), { pad: Math.ceil(ts * 0.5) })
    }
  }
  atlas.draw(c, name, x, y)
}

function paintFlame(c: CanvasRenderingContext2D, ts: number, world: WorldId, f: number) {
  const P = smoothPalette(world)
  const cx = ts / 2, base = ts * 0.52
  const ph = (f / FLAME_FRAMES) * Math.PI * 2
  const h = ts * (0.25 + 0.04 * Math.sin(ph * 2)), sway = Math.sin(ph) * ts * 0.03
  // glow
  c.fillStyle = radial(c, cx, base - h * 0.4, 0, ts * 0.5, [[0, 'rgba(255,170,60,0.45)'], [0.5, 'rgba(255,120,30,0.15)'], [1, 'rgba(255,100,20,0)']])
  c.fillRect(cx - ts * 0.5, base - h * 0.4 - ts * 0.5, ts, ts)
  const drop = (hh: number, ww: number, col0: string, col1: string, off: number) => {
    c.beginPath()
    c.moveTo(cx - ww, base - off)
    c.bezierCurveTo(cx - ww * 1.1, base - hh * 0.5 - off, cx + sway * 0.6, base - hh * 0.65 - off, cx + sway, base - hh - off)
    c.bezierCurveTo(cx + sway * 0.6 + ww * 0.2, base - hh * 0.55 - off, cx + ww * 1.1, base - hh * 0.4 - off, cx + ww, base - off)
    c.quadraticCurveTo(cx, base + ww * 0.7 - off, cx - ww, base - off)
    c.closePath()
    c.fillStyle = linear(c, 0, base - hh - off, 0, base - off, [[0, col0], [1, col1]])
    c.fill()
  }
  drop(h, ts * 0.075, P.accentC, P.accentA, 0)
  drop(h * 0.72, ts * 0.052, P.accentA, P.accentB, ts * 0.006)
  drop(h * 0.4, ts * 0.028, '#fff6c8', '#ffe27a', ts * 0.012)
}
