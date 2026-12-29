import type { WorldId } from '../../engine/types'
import { blit, hash, hashInt, makePix, PX } from './core'
import type { Pix } from './core'
import { PALETTES } from './palettes'

/** Neighbour mask bits for autotiled walls: set when that neighbour is also wall. */
export const WALL_N = 1, WALL_E = 2, WALL_S = 4, WALL_W = 8
/** Diagonal neighbour bits (separate optional argument). */
export const WALL_NE = 1, WALL_SE = 2, WALL_SW = 4, WALL_NW = 8
export const WALL_DIAG_ALL = 15

/** Rows of the 16x16 cell used by the front brick face when the cell below is open. */
const FACE_H = 7
const TOP_ROWS = PX - FACE_H

// ═══ Wall cell: composed from top fill + edge pieces + corner pixels + front face ═══

function topLetter(world: WorldId, X: number, Y: number): string {
  const h = hash(X, Y, 3)
  if (world === 'angkor') {
    // carved sandstone blocks, 16x8, running bond
    const row = Y >> 3
    const xx = (X + (row & 1) * 8) & 15
    const yy = Y & 7
    if (yy === 7 || xx === 15) return '1'
    if (yy === 0 || xx === 0) return '4'
    if (yy === 6 || xx === 14) return '2'
    const bx = (X + (row & 1) * 8) >> 4
    const tone = hash(bx, row, 8)
    if (h < 0.02) return '2'
    if (h < (tone < 0.3 ? 0.06 : 0.03)) return '4'
    return tone > 0.75 ? '4' : '3'
  }
  if (world === 'bavaria') {
    // cobbles 6x5 in running bond with rounded corners
    const r = Math.floor(Y / 5)
    const xs = X + (r & 1) * 3
    const lx = xs % 6, ly = Y % 5
    if (lx === 5 || ly === 4) return '1'
    if ((lx === 0 || lx === 4) && (ly === 0 || ly === 3)) return '1'
    const tone = hash(Math.floor(xs / 6), r, 9)
    if (lx === 1 && ly === 1) return tone < 0.5 ? '5' : '4'
    if (ly === 0 || lx === 0) return '4'
    if (ly === 3 || lx === 4) return '2'
    return tone < 0.3 ? '2' : tone > 0.8 ? '4' : '3'
  }
  // tibet: wind-packed snow
  if (hash(X >> 1, Y >> 1, 5) < 0.03) return '4'
  if ((X + 2 * Y) % 13 === 0 && h < 0.7) return '4'
  if (h < 0.002) return '3'
  if (hash(X >> 2, Y >> 2, 6) < 0.02 && h < 0.5) return '3'
  return '5'
}

function faceLetter(world: WorldId, X: number, fy: number): string {
  // fy: 0 lip shadow, 1..5 body, 6 bottom outline row (set by caller)
  const h = hash(X, fy, 4)
  if (world === 'tibet') {
    if (fy === 0) return '3'
    if (fy === 1) return hash(X >> 1, 1, 12) < 0.5 ? '3' : '2'
    if (fy === 4) return hash(X >> 2, 4, 13) < 0.7 ? '1' : '2'
    return h < 0.04 ? '1' : h > 0.97 ? '3' : '2'
  }
  if (fy === 0) return '1'
  const bw = world === 'angkor' ? 8 : 6
  // brick rows: 1-2 (A), 3 mortar, 4-5 (B, offset)
  if (fy === 3) return '1'
  const off = fy < 3 ? 0 : bw >> 1
  const xx = (X + off) % bw
  if (xx === bw - 1) return '1'
  const brick = Math.floor((X + off) / bw)
  const tone = hash(brick, fy < 3 ? 0 : 1, 14)
  if (fy === 1 || fy === 4) return xx === 0 || tone > 0.7 ? '3' : (h < 0.03 ? '1' : '2')
  return h < 0.04 ? '1' : tone < 0.25 ? '1' : '2'
}

/** Build one wall cell. gx/gy select deterministic variants and keep textures continuous. */
export function wallCellPix(world: WorldId, mask: number, diag: number, gx: number, gy: number): Pix {
  const hasN = !!(mask & WALL_N), hasE = !!(mask & WALL_E), hasS = !!(mask & WALL_S), hasW = !!(mask & WALL_W)
  const topRows = hasS ? PX : TOP_ROWS
  const variant = hash(gx, gy, 31)
  return makePix((x, y) => {
    const X = gx * PX + x, Y = gy * PX + y
    // outlines on edges that face open ground
    if (!hasN && y === 0) return '0'
    if (!hasW && x === 0) return '0'
    if (!hasE && x === PX - 1) return '0'
    if (!hasS && y === PX - 1) return '0'
    // inner corners where two walls meet but the diagonal is open
    if (hasN && hasW && !(diag & WALL_NW) && x === 0 && y === 0) return '0'
    if (hasN && hasE && !(diag & WALL_NE) && x === PX - 1 && y === 0) return '0'
    if (hasS && hasW && !(diag & WALL_SW) && x === 0 && y === PX - 1) return '0'
    if (hasS && hasE && !(diag & WALL_SE) && x === PX - 1 && y === PX - 1) return '0'

    if (y >= topRows) return faceLetter(world, X, y - topRows)
    // lip highlight on the last row of the top surface
    if (!hasS && y === topRows - 1) return world === 'tibet' ? '5' : '4'
    // bevels on open edges
    if (!hasN && y === 1) return world === 'tibet' ? '5' : '4'
    if (!hasW && x === 1) return world === 'tibet' ? '5' : '4'
    if (!hasE && x === PX - 2) return world === 'tibet' ? '4' : '2'
    // carved glyph in some interior cells
    if (hasS && hasN && hasE && hasW && variant < 0.14) {
      const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5)
      const d = dx + dy
      if (world === 'angkor') {
        if (d >= 4.5 && d <= 5.5) return '1'
        if (d <= 1.5) return '2'
        if (d === 3.5 && (x + y) % 2 === 0) return '2'
      } else if (world === 'bavaria') {
        if (d >= 4.5 && d <= 5.5 && dx < 5) return '1'
        if (x === 7 || x === 8) return d < 4.5 ? '1' : '2'
      }
    }
    // hairline crack in a few cells
    if (variant > 0.9 && world !== 'tibet') {
      const k = (x * 5 + y * 3 + gx) % 16
      if (k === 0 && x > 3 && x < 12) return '1'
    }
    return topLetter(world, X, Y)
  })
}

export function drawWallPix(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId,
  mask: number, diag: number, gx: number, gy: number
) {
  const key = `wall${mask}_${diag}_${gx}_${gy}`
  blit(c, key, wallCellPix(world, mask, diag, gx, gy), PALETTES[world], x, y, ts)
}

// ═══ Whole-map decoration on a native-resolution letter grid ═════════════════════

export interface WallMap {
  /** Palette letters per native pixel; '.' where nothing is drawn. */
  px: string[][]
  w: number
  h: number
  /** Native pixel positions (top-left of the flame area) of Bavarian wall torches. */
  torches: { x: number; y: number }[]
}

function vnoise(x: number, salt: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
  return hash(i, 0, salt) * (1 - u) + hash(i + 1, 0, salt) * u
}

const D8: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
const GREENS = 'gGhH'

interface VineStyle {
  density: number
  minLen: number
  maxLen: number
  downBias: number
  flowers: boolean
}

export function buildWallMap(
  world: WorldId, rows: number, cols: number, isWallCell: (gx: number, gy: number) => boolean
): WallMap {
  const w = cols * PX, h = rows * PX
  const px: string[][] = Array.from({ length: h }, () => new Array<string>(w).fill('.'))
  const wallAt = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < cols && gy < rows && isWallCell(gx, gy)
  const edge = (gx: number, gy: number) => (gx < 0 || gy < 0 || gx >= cols || gy >= rows) ? true : isWallCell(gx, gy)

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (!isWallCell(gx, gy)) continue
      const mask = (edge(gx, gy - 1) ? WALL_N : 0) | (edge(gx + 1, gy) ? WALL_E : 0) |
                   (edge(gx, gy + 1) ? WALL_S : 0) | (edge(gx - 1, gy) ? WALL_W : 0)
      const diag = (edge(gx + 1, gy - 1) ? WALL_NE : 0) | (edge(gx + 1, gy + 1) ? WALL_SE : 0) |
                   (edge(gx - 1, gy + 1) ? WALL_SW : 0) | (edge(gx - 1, gy - 1) ? WALL_NW : 0)
      const cell = wallCellPix(world, mask, diag, gx, gy)
      for (let y = 0; y < PX; y++)
        for (let x = 0; x < PX; x++) px[gy * PX + y][gx * PX + x] = cell[y][x]
    }
  }

  const inWall = (X: number, Y: number) => X >= 0 && Y >= 0 && X < w && Y < h && wallAt(X >> 4, Y >> 4)
  const paintable = (X: number, Y: number) => inWall(X, Y) && px[Y][X] !== '0'
  const put = (X: number, Y: number, ch: string) => { if (paintable(X, Y)) px[Y][X] = ch }
  const torches: { x: number; y: number }[] = []

  const vines = (style: VineStyle, salt: number) => {
    interface Walker { X: number; Y: number; dir: number; len: number; depth: number; id: number }
    const stems: { X: number; Y: number; dir: number; depth: number; k: number }[] = []
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        if (!wallAt(gx, gy) || hash(gx, gy, salt) >= style.density) continue
        const stack: Walker[] = [{
          X: gx * PX + 2 + hashInt(gx, gy, salt + 1) % 12, Y: gy * PX + 2 + hashInt(gx, gy, salt + 2) % 10,
          dir: hashInt(gx, gy, salt + 3) & 7,
          len: style.minLen + hashInt(gx, gy, salt + 4) % (style.maxLen - style.minLen),
          depth: 0, id: gx * 977 + gy * 131 + salt,
        }]
        while (stack.length) {
          const s = stack.pop()!
          let { X, Y, dir } = s
          for (let i = 0; i < s.len; i++) {
            const r = hash(s.id, i, salt + 5)
            if (r < 0.22) dir = (dir + 1) & 7
            else if (r < 0.44) dir = (dir + 7) & 7
            if (style.downBias > 0 && hash(s.id, i, salt + 6) < style.downBias) dir = hash(s.id, i, salt + 7) < 0.5 ? 2 : (dir < 4 ? Math.min(dir + 1, 3) : Math.max(dir - 1, 3))
            let moved = false
            for (const turn of [0, 1, 7, 2, 6]) {
              const d = (dir + turn) & 7
              const nx = X + D8[d][0], ny = Y + D8[d][1]
              if (paintable(nx, ny)) { X = nx; Y = ny; dir = d; moved = true; break }
            }
            if (!moved) break
            stems.push({ X, Y, dir, depth: s.depth, k: s.id * 31 + i })
            if (s.depth < 2 && i > 5 && i % 11 === 0 && hash(s.id, i, salt + 8) < 0.5) {
              stack.push({ X, Y, dir: (dir + (hash(s.id, i, salt + 9) < 0.5 ? 2 : 6)) & 7,
                len: Math.floor((s.len - i) * 0.7), depth: s.depth + 1, id: s.id * 3 + i })
            }
          }
        }
      }
    }
    const isGreen = (ch: string) => GREENS.includes(ch)
    for (const s of stems) { if (paintable(s.X, s.Y + 1) && !isGreen(px[s.Y + 1][s.X])) px[s.Y + 1][s.X] = 'g' }
    for (const s of stems) put(s.X, s.Y, s.depth ? 'G' : 'G')
    stems.forEach((s, i) => {
      if (i % 3 !== 0) return
      const [dx, dy] = D8[s.dir]
      const side = (i / 3) % 2 === 0 ? 1 : -1
      const px1 = -dy * side, py1 = dx * side
      put(s.X + px1, s.Y + py1, 'h')
      put(s.X + px1 + dx, s.Y + py1 + dy, 'H')
      if (hash(s.k, 0, salt + 10) < 0.35) put(s.X + 2 * px1, s.Y + 2 * py1, 'G')
      if (style.flowers && hash(s.k, 1, salt + 11) < 0.07) put(s.X + 2 * px1, s.Y + 2 * py1 - 1, hash(s.k, 2, salt) < 0.5 ? 'a' : 'b')
    })
  }

  // hanging curtains along every front-face lip, density from continuous noise
  const curtains = (salt: number, maxLen: number) => {
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        if (!wallAt(gx, gy) || wallAt(gx, gy + 1)) continue
        const Y0 = gy * PX + TOP_ROWS
        for (let x = 1; x < PX - 1; x++) {
          const X = gx * PX + x
          const dens = vnoise(X * 0.12, salt)
          if (dens < 0.42 || hash(X, gy, salt + 1) < 0.35) continue
          const len = Math.min(maxLen, 1 + Math.floor(vnoise(X * 0.07, salt + 2) * (maxLen + 1) * Math.min(1, dens * 1.5)))
          for (let k = 0; k < len; k++) {
            put(X, Y0 + k, k === len - 1 ? 'h' : 'G')
            if (k % 2 === 1 && k < len - 1) put(X + (X & 1 ? 1 : -1), Y0 + k, 'h')
          }
          put(X + 1, Y0, 'g')
        }
      }
    }
  }

  if (world === 'angkor') {
    vines({ density: 0.28, minLen: 30, maxLen: 80, downBias: 0, flowers: true }, 900)
    curtains(920, 5)
  } else if (world === 'bavaria') {
    vines({ density: 0.2, minLen: 30, maxLen: 80, downBias: 0.25, flowers: false }, 940)
    curtains(960, 4)
    // wall torches on some brick faces
    const used = new Set<string>()
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 1; gx < cols - 1; gx++) {
        if (!wallAt(gx, gy) || wallAt(gx, gy + 1) || hash(gx, gy, 201) > 0.3) continue
        if (used.has(`${gx - 1},${gy}`) || used.has(`${gx - 2},${gy}`)) continue
        used.add(`${gx},${gy}`)
        const X = gx * PX + 7, Y = gy * PX + TOP_ROWS
        // bracket + handle (baked); flame is drawn live
        px[Y + 3][X - 1] = '0'; px[Y + 3][X] = '2'; px[Y + 3][X + 1] = '2'; px[Y + 3][X + 2] = '0'
        px[Y + 4][X] = 'D'; px[Y + 4][X + 1] = 'e'
        px[Y + 5][X] = 'd'; px[Y + 5][X + 1] = 'D'
        torches.push({ x: X, y: Y })
      }
    }
  } else {
    // snow overhang along every lip + icicles + puffy drifts on exposed top edges
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        if (!wallAt(gx, gy)) continue
        if (!wallAt(gx, gy + 1)) {
          const Y0 = gy * PX + TOP_ROWS
          for (let x = 0; x < PX; x++) {
            const X = gx * PX + x
            const sn = vnoise(X * 0.2, 980)
            if (sn > 0.3) put(X, Y0, '5')
            if (sn > 0.6) put(X, Y0 + 1, '4')
            if (hash(X, gy, 981) < 0.45 && x > 0 && x < PX - 1) {
              const len = 1 + Math.floor(hash(X, gy, 982) * 4)
              for (let k = 0; k < len; k++) put(X, Y0 + 1 + k, k === len - 1 ? '3' : '4')
            }
          }
        }
        if (!wallAt(gx, gy - 1)) {
          for (let x = 0; x < PX; x++) {
            const X = gx * PX + x
            const d = Math.floor(vnoise(X * 0.25, 990) * 3)
            for (let k = 1; k <= 1 + d; k++) put(X, gy * PX + k, '5')
            put(X, gy * PX + 2 + d, '4')
          }
        }
      }
    }
  }
  return { px, w, h, torches }
}

/** Paint a letter grid onto a native-resolution canvas (run-length fillRects). */
export function paintWallMap(cc: CanvasRenderingContext2D, wm: WallMap, world: WorldId) {
  const pal = PALETTES[world]
  for (let y = 0; y < wm.h; y++) {
    const row = wm.px[y]
    let x = 0
    while (x < wm.w) {
      const ch = row[x]
      let e = x + 1
      while (e < wm.w && row[e] === ch) e++
      if (ch !== '.' && pal[ch]) {
        cc.fillStyle = pal[ch]
        cc.fillRect(x, y, e - x, 1)
      }
      x = e
    }
  }
}

const FLAME: [number, number, string][][] = [
  [[1, 0, 'c'], [0, 1, 'c'], [1, 1, 'a'], [2, 1, 'c'], [0, 2, 'a'], [1, 2, 'b'], [2, 2, 'a'], [1, 3, 'b'], [2, 3, 'a']],
  [[2, 0, 'c'], [1, 1, 'a'], [2, 1, 'c'], [0, 2, 'a'], [1, 2, 'b'], [2, 2, 'a'], [1, 3, 'b'], [2, 3, 'a'], [0, 3, 'c']],
  [[1, 0, 'c'], [1, 1, 'a'], [2, 1, 'a'], [0, 2, 'c'], [1, 2, 'b'], [2, 2, 'b'], [3, 2, 'c'], [1, 3, 'b'], [2, 3, 'a']],
]

/** Live torch flames (not baked). ox/oy: screen position of the map's top-left. */
export function drawTorchFlames(
  c: CanvasRenderingContext2D, torches: { x: number; y: number }[], ox: number, oy: number,
  ts: number, world: WorldId, t: number
) {
  const p = ts / PX
  const pal = PALETTES[world]
  for (const tc of torches) {
    const f = Math.floor(t * 9 + hash(tc.x, tc.y, 5) * 3) % 3
    for (const [fx, fy, ch] of FLAME[f]) {
      const x0 = Math.round(ox + (tc.x + fx - 0) * p), y0 = Math.round(oy + (tc.y + fy - 1) * p)
      c.fillStyle = pal[ch]
      c.fillRect(x0, y0, Math.round(ox + (tc.x + fx + 1) * p) - x0, Math.round(oy + (tc.y + fy) * p) - y0)
    }
  }
}
