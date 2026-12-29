import type { WorldId } from '../../engine/types'
import { atlas } from './atlas'
import type { SpriteAtlas } from './atlas'
import { smoothPalette } from './palette'
import {
  darken, ellipse, leaf, lighten, linear, mix, radial, rgba, rnd, rrect, shadeFill, withShadow, wrapped,
} from './paint'

export const VARIANTS = 4

// ═══ Floors ══════════════════════════════════════════════════════════════════

function angkorFloor(c: CanvasRenderingContext2D, ts: number, v: number) {
  const P = smoothPalette('angkor')
  c.fillStyle = linear(c, 0, 0, ts, ts, [[0, P.floorMid], [1, P.floorDark]])
  c.fillRect(0, 0, ts, ts)
  // soft mossy patches
  for (let i = 0; i < 3; i++) {
    const x = rnd(v, i, 1) * ts, y = rnd(v, i, 2) * ts, r = ts * (0.3 + rnd(v, i, 3) * 0.2)
    wrapped(ts, x, y, r, (px, py) => {
      c.fillStyle = radial(c, px, py, 0, r, [[0, rgba(P.leaf[2], 0.28)], [1, rgba(P.leaf[2], 0)]])
      c.fillRect(px - r, py - r, r * 2, r * 2)
    })
  }
  // leaf litter
  const n = 7 + (v & 1)
  for (let i = 0; i < n; i++) {
    const x = rnd(v, i, 11) * ts, y = rnd(v, i, 12) * ts
    const len = ts * (0.2 + rnd(v, i, 13) * 0.16), wid = len * 0.34
    const rot = rnd(v, i, 14) * Math.PI * 2
    const k = rnd(v, i, 15)
    const base = k < 0.4 ? P.leaf[1] : k < 0.8 ? P.leaf[2] : mix(P.leaf[2], P.earth[2], 0.55)
    wrapped(ts, x, y, len * 0.6, (px, py) => {
      withShadow(c, ts * 0.04, 0, ts * 0.015, 'rgba(0,0,0,0.35)', () => leaf(c, px, py, len, wid, rot, base, lighten(base, 0.3)))
    })
  }
  // tiny flowers
  const fl = rnd(v, 0, 21) < 0.75 ? 1 + (v % 2) : 0
  for (let i = 0; i < fl; i++) {
    const x = ts * (0.15 + rnd(v, i, 22) * 0.7), y = ts * (0.15 + rnd(v, i, 23) * 0.7)
    const col = rnd(v, i, 24) < 0.5 ? P.accentA : P.accentB
    const pr = ts * 0.035
    c.fillStyle = col
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      ellipse(c, x + Math.cos(a) * pr * 1.1, y + Math.sin(a) * pr * 1.1, pr, pr)
      c.fill()
    }
    c.fillStyle = '#fff3b0'
    ellipse(c, x, y, pr * 0.8, pr * 0.8)
    c.fill()
  }
}

/** Flagstone layouts (normalised rects); variants differ in how slabs split. */
const FLAGS: [number, number, number, number][][] = [
  [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  [[0, 0, 1, 0.45], [0, 0.45, 0.4, 0.55], [0.4, 0.45, 0.6, 0.55]],
  [[0, 0, 0.6, 0.55], [0.6, 0, 0.4, 0.55], [0, 0.55, 1, 0.45]],
  [[0, 0, 0.35, 1], [0.35, 0, 0.65, 0.5], [0.35, 0.5, 0.65, 0.5]],
]

function bavariaFloor(c: CanvasRenderingContext2D, ts: number, v: number) {
  const P = smoothPalette('bavaria')
  c.fillStyle = P.floorGrout
  c.fillRect(0, 0, ts, ts)
  const g = Math.max(1.5, ts * 0.045)
  FLAGS[v % FLAGS.length].forEach(([fx, fy, fw, fh], i) => {
    const x = fx * ts + g / 2, y = fy * ts + g / 2, w = fw * ts - g, h = fh * ts - g
    const tone = rnd(v, i, 31)
    const base = mix(P.floorMid, P.floorLight, tone * 0.6)
    rrect(c, x, y, w, h, ts * 0.06)
    c.fillStyle = linear(c, x, y, x + w * 0.4, y + h, [[0, lighten(base, 0.12)], [1, darken(base, 0.18)]])
    c.fill()
    c.save()
    rrect(c, x, y, w, h, ts * 0.06)
    c.clip()
    // bevel: light top-left, dark bottom-right
    c.strokeStyle = 'rgba(255,255,255,0.14)'
    c.lineWidth = Math.max(1, ts * 0.03)
    c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y); c.lineTo(x + w, y); c.stroke()
    c.strokeStyle = 'rgba(0,0,0,0.28)'
    c.beginPath(); c.moveTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.stroke()
    // soft wear
    const wx = x + rnd(v, i, 32) * w, wy = y + rnd(v, i, 33) * h, wr = Math.min(w, h) * 0.45
    c.fillStyle = radial(c, wx, wy, 0, wr, [[0, 'rgba(255,255,255,0.08)'], [1, 'rgba(255,255,255,0)']])
    c.fillRect(x, y, w, h)
    // hairline crack on some slabs
    if (rnd(v, i, 34) < 0.35) {
      c.strokeStyle = 'rgba(0,0,0,0.3)'
      c.lineWidth = Math.max(0.7, ts * 0.012)
      c.beginPath()
      const sx = x + w * (0.2 + rnd(v, i, 35) * 0.6), sy = y + h * 0.1
      c.moveTo(sx, sy)
      c.lineTo(sx + w * 0.1, sy + h * 0.3)
      c.lineTo(sx - w * 0.05, sy + h * 0.55)
      c.lineTo(sx + w * 0.08, sy + h * 0.8)
      c.stroke()
    }
    c.restore()
  })
}

function tibetFloor(c: CanvasRenderingContext2D, ts: number, v: number) {
  const P = smoothPalette('tibet')
  c.fillStyle = linear(c, 0, 0, ts * 0.6, ts, [[0, P.floorLight], [0.55, P.floorMid], [1, mix(P.floorMid, P.floorDark, 0.5)]])
  c.fillRect(0, 0, ts, ts)
  // frosted blotches
  for (let i = 0; i < 3; i++) {
    const x = rnd(v, i, 41) * ts, y = rnd(v, i, 42) * ts, r = ts * (0.3 + rnd(v, i, 43) * 0.25)
    wrapped(ts, x, y, r, (px, py) => {
      c.fillStyle = radial(c, px, py, 0, r, [[0, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']])
      c.fillRect(px - r, py - r, r * 2, r * 2)
    })
  }
  // diagonal sheen
  c.fillStyle = linear(c, 0, ts * 0.2, ts, ts * 0.8, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']])
  c.fillRect(0, 0, ts, ts)
  // fine cracks
  const cracks = 2 + (v & 1)
  for (let k = 0; k < cracks; k++) {
    let x = ts * (0.12 + rnd(v, k, 44) * 0.76), y = ts * (0.12 + rnd(v, k, 45) * 0.76)
    let a = rnd(v, k, 46) * Math.PI * 2
    const pts: [number, number][] = [[x, y]]
    for (let s = 0; s < 4; s++) {
      a += (rnd(v, k * 9 + s, 47) - 0.5) * 1.2
      const l = ts * (0.07 + rnd(v, k * 9 + s, 48) * 0.07)
      x += Math.cos(a) * l; y += Math.sin(a) * l
      pts.push([x, y])
    }
    for (const [col, off, w] of [[P.floorDark, 0, 0.9], ['rgba(255,255,255,0.7)', ts * 0.012, 0.6]] as [string, number, number][]) {
      c.strokeStyle = col === P.floorDark ? rgba(P.floorDark, 0.55) : col
      c.lineWidth = Math.max(0.6, ts * 0.014 * w)
      c.beginPath()
      pts.forEach(([px, py], i) => (i ? c.lineTo(px + off, py + off) : c.moveTo(px + off, py + off)))
      c.stroke()
    }
  }
  // sparkles
  for (let i = 0; i < 2; i++) {
    if (rnd(v, i, 49) < 0.4) continue
    const x = ts * (0.15 + rnd(v, i, 50) * 0.7), y = ts * (0.15 + rnd(v, i, 51) * 0.7), r = ts * 0.045
    c.fillStyle = 'rgba(255,255,255,0.85)'
    c.beginPath()
    c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r)
    c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r)
    c.fill()
  }
}

export function paintFloor(c: CanvasRenderingContext2D, ts: number, world: WorldId, variant: number) {
  if (world === 'angkor') angkorFloor(c, ts, variant)
  else if (world === 'bavaria') bavariaFloor(c, ts, variant)
  else tibetFloor(c, ts, variant)
}

// ═══ Covers (Tile.Dirt) ══════════════════════════════════════════════════════

function angkorBush(c: CanvasRenderingContext2D, ts: number, v: number) {
  const P = smoothPalette('angkor')
  const cx = ts / 2, cy = ts * 0.54
  // ground shadow
  c.fillStyle = radial(c, cx, cy + ts * 0.3, 0, ts * 0.46, [[0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']])
  ellipse(c, cx, cy + ts * 0.3, ts * 0.46, ts * 0.17)
  c.fill()
  const layer = (count: number, radius: number, base: string, lift: number, salt: number) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rnd(v, salt, 61) * 2
      const rr = radius * (0.85 + rnd(v, i, salt) * 0.3)
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.8 - lift
      const len = ts * (0.3 + rnd(v, i, salt + 1) * 0.06)
      withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.3)', () =>
        leaf(c, x, y, len, len * 0.38, a + (rnd(v, i, salt + 2) - 0.5) * 0.5, base, lighten(base, 0.28)))
    }
  }
  // dark body so no floor shows through
  ellipse(c, cx, cy, ts * 0.36, ts * 0.31)
  c.fillStyle = P.leaf[0]
  c.fill()
  layer(9, ts * 0.27, P.leaf[1], 0, 62)
  layer(7, ts * 0.17, mix(P.leaf[1], P.leaf[2], 0.55), ts * 0.04, 64)
  layer(5, ts * 0.07, P.leaf[2], ts * 0.08, 66)
  // top highlight
  c.fillStyle = radial(c, cx - ts * 0.06, cy - ts * 0.14, 0, ts * 0.2, [[0, 'rgba(210,255,150,0.45)'], [1, 'rgba(210,255,150,0)']])
  ellipse(c, cx - ts * 0.06, cy - ts * 0.14, ts * 0.2, ts * 0.16)
  c.fill()
  // berries / flowers
  for (let i = 0; i < 3; i++) {
    const a = rnd(v, i, 68) * Math.PI * 2, rr = ts * (0.08 + rnd(v, i, 69) * 0.18)
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.8 - ts * 0.05
    c.fillStyle = rnd(v, i, 70) < 0.5 ? P.accentA : P.accentB
    ellipse(c, x, y, ts * 0.032, ts * 0.032)
    c.fill()
  }
}

function bavariaMound(c: CanvasRenderingContext2D, ts: number, v: number) {
  const P = smoothPalette('bavaria')
  const cx = ts / 2, cy = ts * 0.6
  c.fillStyle = radial(c, cx, cy + ts * 0.22, 0, ts * 0.46, [[0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']])
  ellipse(c, cx, cy + ts * 0.22, ts * 0.46, ts * 0.16)
  c.fill()
  // earth mound
  c.beginPath()
  c.moveTo(ts * 0.08, ts * 0.84)
  c.bezierCurveTo(ts * 0.1, ts * 0.45, ts * 0.3, ts * 0.2, ts * 0.5, ts * 0.2)
  c.bezierCurveTo(ts * 0.7, ts * 0.2, ts * 0.9, ts * 0.45, ts * 0.92, ts * 0.84)
  c.quadraticCurveTo(ts * 0.5, ts * 0.92, ts * 0.08, ts * 0.84)
  c.closePath()
  c.fillStyle = radial(c, cx, ts * 0.5, 0, ts * 0.5, [[0, P.earth[3]], [0.5, P.earth[2]], [1, P.earth[0]]], cx - ts * 0.14, ts * 0.32)
  c.fill()
  c.strokeStyle = rgba(P.earth[0], 0.7)
  c.lineWidth = Math.max(1, ts * 0.02)
  c.stroke()
  // rubble stones
  for (let i = 0; i < 9; i++) {
    const x = ts * (0.2 + rnd(v, i, 71) * 0.6), y = ts * (0.3 + rnd(v, i, 72) * 0.5)
    const r = ts * (0.04 + rnd(v, i, 73) * 0.05)
    const col = mix(P.stone[2], P.stone[3], rnd(v, i, 74))
    withShadow(c, ts * 0.02, 0, ts * 0.012, 'rgba(0,0,0,0.5)', () => {
      ellipse(c, x, y, r * 1.2, r, rnd(v, i, 75) * 3)
      shadeFill(c, x, y, r * 1.2, col, 0.3, 0.45)
    })
  }
}

function tibetDrift(c: CanvasRenderingContext2D, ts: number, v: number) {
  const P = smoothPalette('tibet')
  const cx = ts / 2
  c.fillStyle = radial(c, cx, ts * 0.82, 0, ts * 0.46, [[0, 'rgba(20,50,90,0.5)'], [1, 'rgba(20,50,90,0)']])
  ellipse(c, cx, ts * 0.82, ts * 0.46, ts * 0.14)
  c.fill()
  const lump = (x: number, y: number, rx: number, ry: number) => {
    ellipse(c, x, y, rx, ry)
    c.fillStyle = radial(c, x, y, 0, Math.max(rx, ry), [[0, '#ffffff'], [0.6, '#e6f3fb'], [1, '#a9cde4']], x - rx * 0.3, y - ry * 0.4)
    c.fill()
  }
  withShadow(c, ts * 0.05, 0, ts * 0.025, 'rgba(30,70,120,0.45)', () => {
    lump(cx, ts * 0.62, ts * 0.42, ts * 0.26)
    lump(cx - ts * 0.18, ts * 0.5, ts * 0.22, ts * 0.2)
    lump(cx + ts * 0.14, ts * 0.46 + (v & 1) * ts * 0.02, ts * 0.26, ts * 0.22)
  })
  lump(cx - ts * 0.04, ts * 0.38, ts * 0.2, ts * 0.14)
  // sparkles + blue shading ridges
  c.strokeStyle = rgba(P.floorDark, 0.35)
  c.lineWidth = Math.max(1, ts * 0.02)
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(ts * 0.3, ts * 0.72); c.quadraticCurveTo(ts * 0.5, ts * 0.8, ts * 0.72, ts * 0.7)
  c.stroke()
  const sx = ts * (0.3 + rnd(v, 0, 81) * 0.4), sy = ts * (0.35 + rnd(v, 1, 81) * 0.2), r = ts * 0.05
  c.fillStyle = 'rgba(255,255,255,0.95)'
  c.beginPath()
  c.moveTo(sx, sy - r); c.quadraticCurveTo(sx, sy, sx + r, sy); c.quadraticCurveTo(sx, sy, sx, sy + r)
  c.quadraticCurveTo(sx, sy, sx - r, sy); c.quadraticCurveTo(sx, sy, sx, sy - r)
  c.fill()
}

export function paintCover(c: CanvasRenderingContext2D, ts: number, world: WorldId, variant: number) {
  if (world === 'angkor') angkorBush(c, ts, variant)
  else if (world === 'bavaria') bavariaMound(c, ts, variant)
  else tibetDrift(c, ts, variant)
}

// ═══ Atlas glue ══════════════════════════════════════════════════════════════

export function terrainVariant(gx: number, gy: number): number {
  return Math.floor(rnd(gx, gy, 7) * VARIANTS)
}

/** Draw floor (cover=false) or floor+cover (cover=true) for cell (gx, gy) at screen (x, y). */
export function drawTerrainTile(
  c: CanvasRenderingContext2D, world: WorldId, ts: number, gx: number, gy: number,
  x: number, y: number, cover: boolean, a: SpriteAtlas = atlas
) {
  const v = terrainVariant(gx, gy)
  const name = `${cover ? 'cover' : 'floor'}${v}`
  if (!a.has(name, ts)) {
    a.bake(name, ts, (cc, s) => {
      paintFloor(cc, s, world, v)
      if (cover) paintCover(cc, s, world, v)
    })
  }
  a.draw(c, name, x, y)
}
