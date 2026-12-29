import type { WorldId } from '../../engine/types'
import { blit, hash, makePix } from './core'
import type { Pix } from './core'
import { PALETTES } from './palettes'

// ═══ Floors: 3 variants per world, generated into 16x16 palette maps ═══════════

function speck(x: number, y: number, salt: number, rate: number): boolean {
  return hash(x, y, salt) < rate
}

/** Angkor: worn sandstone flagstones with moss in the cracks. */
const ANGKOR_FLOOR: Pix[] = [
  // 2x2 slabs
  makePix((x, y) => {
    if (x % 8 === 7 || y % 8 === 7) return 'p'
    if (x % 8 === 0 || y % 8 === 0) return 'r'
    if (x % 8 === 6 || y % 8 === 6) return 's'
    return speck(x, y, 1, 0.03) ? 's' : speck(x, y, 2, 0.018) ? 'r' : 'q'
  }),
  // running bond
  makePix((x, y) => {
    const top = y < 8
    const xx = top ? x : (x + 8) % 16
    const yy = y % 8
    if (yy === 7 || xx === 15) return 'p'
    if (yy === 0 || xx === 0) return 'r'
    if (yy === 6 || xx === 14) return 's'
    return speck(x, y, 3, 0.03) ? 's' : speck(x, y, 4, 0.015) ? 'r' : 'q'
  }),
  // one cracked slab with moss
  makePix((x, y) => {
    if (x === 15 || y === 15) return 'p'
    if (x === 0 || y === 0) return 'r'
    if (x === 14 || y === 14) return 's'
    const crack = (x + y === 11 && x > 3 && x < 10) || (x === 9 && y >= 8 && y < 11) || (y === 6 && x >= 3 && x < 6)
    if (crack) return 'p'
    if ((x < 4 && y > 11) || (x === 4 && y === 13) || (x > 10 && y < 3 && x + y > 12)) return speck(x, y, 5, 0.2) ? 'G' : 'g'
    return speck(x, y, 6, 0.036) ? 's' : speck(x, y, 7, 0.015) ? 'r' : 'q'
  }),
]

/** Bavaria: dungeon slabs, cool and dark. */
const BAVARIA_FLOOR: Pix[] = [
  makePix((x, y) => {
    if (x === 15 || y === 15) return 'p'
    if (x === 0 || y === 0) return 'r'
    if (x === 14 || y === 14) return 's'
    return speck(x, y, 11, 0.03) ? 's' : speck(x, y, 12, 0.015) ? 'r' : 'q'
  }),
  makePix((x, y) => {
    const left = x < 6 // 6/10 split slabs
    const xx = left ? x : x - 6
    const w = left ? 6 : 10
    if (xx === w - 1 || y === 15) return 'p'
    if (xx === 0 || y === 0) return 'r'
    if (xx === w - 2 || y === 14) return 's'
    return speck(x, y, 13, 0.03) ? 's' : 'q'
  }),
  makePix((x, y) => {
    const top = y < 9
    const yy = top ? y : y - 9
    const hh = top ? 9 : 7
    const split = top ? 10 : 5
    const left = x < split
    const xx = left ? x : x - split
    const w = left ? split : 16 - split
    if (xx === w - 1 || yy === hh - 1) return 'p'
    if (xx === 0 || yy === 0) return 'r'
    if (xx === w - 2 || yy === hh - 2) return 's'
    if (x >= 11 && y >= 10 && x + y > 22) return speck(x, y, 14, 0.2) ? 'g' : 'G'
    return speck(x, y, 15, 0.03) ? 's' : 'q'
  }),
]

/** Tibet: packed blue ice with highlights and hairline cracks. */
const TIBET_FLOOR: Pix[] = [
  makePix((x, y) => {
    const d = (x + y) % 16
    if (d === 3 && x > 2 && y < 10) return 'r'
    if (d === 4 && x > 3 && y < 9) return 'r'
    if (d === 11 && x > 8) return 'r'
    return speck(x, y, 21, 0.036) ? 's' : 'q'
  }),
  makePix((x, y) => {
    const crack = (y === 5 && x > 1 && x < 8) || (x === 8 && y > 5 && y < 11) || (y === 11 && x > 8 && x < 14) || (x === 4 && y > 5 && y < 8)
    if (crack) return 'p'
    if ((y === 4 && x > 1 && x < 8) || (y === 12 && x > 8 && x < 14)) return 'r'
    return speck(x, y, 22, 0.042) ? 's' : 'q'
  }),
  makePix((x, y) => {
    if ((x === 3 && y === 3) || (x === 11 && y === 8) || (x === 6 && y === 12)) return 'r'
    if ((x === 2 && y === 3) || (x === 4 && y === 3) || (x === 3 && (y === 2 || y === 4))) return 'r'
    if (y === 0 || x === 0) return 's'
    return speck(x, y, 23, 0.06) ? 's' : speck(x, y, 24, 0.024) ? 'r' : 'q'
  }),
]

const FLOORS: Record<WorldId, Pix[]> = { angkor: ANGKOR_FLOOR, bavaria: BAVARIA_FLOOR, tibet: TIBET_FLOOR }

export function drawFloor(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, gx: number, gy: number
) {
  const v = Math.floor(hash(gx, gy, 7) * 3)
  blit(c, `floor${v}`, FLOORS[world][v], PALETTES[world], x, y, ts)
}

// ═══ Diggable cover: leafy bush / rubble mound / snow drift ═══════════════════
// Hand-authored. Light rim on the top-left, dark underside: reads as a lump on the floor.

const BUSH: Pix[] = [
  [
    '................',
    '....EEE..EEE....',
    '..EEhHHEEhHHEE..',
    '.EhHHhGGhHHhGhg.',
    '.EhGGGgGGGGGgGhg',
    'EhGGgGGhHGGGGGGg',
    'EhGGGGhHHhGGgGGg',
    '.hGgGGGGGGGGGGgg',
    '.hGGGhGGgGGhGGgg',
    '.gGGhHhGGGGhHGgg',
    '.gGGGhGGGgGGGGgg',
    '..ggGGGGGGGGGgg.',
    '..dgggGGggGgggd.',
    '...ddgggggggddd.',
    '....dDddddDdd...',
    '................',
  ],
  [
    '................',
    '.....EEE.EEE....',
    '...EEhHHEhHHhE..',
    '..EhHHGGhhGGhhg.',
    '.EhGGgGGGGGhHGgg',
    '.EhGGGGhaGGGGGgg',
    'EhGgGGhHHhGGGGGg',
    'EhGGGGGhhGgGGGgg',
    '.hGGhGGGGGGhGGgg',
    '.hGhHhGGgGGGGGgg',
    '.gGGhGGGGGGGgGg.',
    '..ggGGgGGGGGggg.',
    '..dggggGGgggggd.',
    '...dddgggggdddd.',
    '....dDddDddd....',
    '................',
  ],
]

const RUBBLE: Pix[] = [
  [
    '................',
    '................',
    '.....EEEEE......',
    '...EEeeeeeeE....',
    '..EeeeDeeeeeed..',
    '..EeDDeeDeeDDDd.',
    '.EeDDDDeD4DDeDDd',
    '.EDDe43DDDDDDDDd',
    'EeDDDDDDDD3DDDDd',
    'EDDDDDDdDDDDdDDd',
    'EDDDeDDDDDDDDDDd',
    '.dDDDDDDdDDeDDdd',
    '.ddDDDDDDDDDDddd',
    '..dddDDDddddddd.',
    '....dddddddd....',
    '................',
  ],
  [
    '................',
    '................',
    '..EEEE...EEE....',
    '.EeeeeEEeeeeE...',
    '.EeDDeeeeD4eeed.',
    'EeDDDDDeDDDDeDd.',
    'EeDDdDDDDDDDDDDd',
    'EDDDDDDe3DDDDDDd',
    'EDDeDDDDDDdDDDDd',
    'EDDDDDDDDDDDDeDd',
    '.dDDdDD4DDDDDDdd',
    '.dDDDDDDDDdDDddd',
    '..ddDDDDDDDDdddd',
    '...ddddddddddd..',
    '................',
    '................',
  ],
]

const DRIFT: Pix[] = [
  [
    '................',
    '................',
    '.....44444......',
    '...44555555.....',
    '..4555555555s...',
    '..45555w555555s.',
    '.455555555d5555s',
    '.455d55555DD555s',
    '4555DD555555555s',
    '4555555555555ss.',
    '4555e5555d55sss.',
    '.4555555DDd5ss3.',
    '.ss3555555ss33..',
    '..sss3333333s...',
    '....ssssssss....',
    '................',
  ],
  [
    '................',
    '................',
    '..4444....444...',
    '.4555544455555s.',
    '.45w55555555555s',
    '455555d5555555ss',
    '4555dDD555e555ss',
    '45555555555555ss',
    '4555555DD555w5ss',
    '.45555dd55555sss',
    '.45555555555ss3.',
    '..s33555555s33..',
    '...sss33333ss...',
    '....ssssssss....',
    '................',
    '................',
  ],
]

/** Remove isolated single-pixel speckle (keeps outline letters) so covers read as calm shading. */
function calm(rows: Pix[]): Pix[] {
  return rows.map(r => {
    const g = r.map(line => line.split(''))
    for (let y = 1; y < 15; y++) {
      for (let x = 1; x < 15; x++) {
        const ch = g[y][x]
        if (ch === '.' || ch === 'E') continue
        const n = [r[y - 1][x], r[y + 1][x], r[y][x - 1], r[y][x + 1]]
        if (n.includes(ch) || n.includes('.')) continue
        const counts: Record<string, number> = {}
        for (const k of n) counts[k] = (counts[k] ?? 0) + 1
        const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
        if (best[1] >= 2) g[y][x] = best[0]
      }
    }
    return g.map(l => l.join(''))
  })
}

const COVER: Record<WorldId, Pix[]> = { angkor: calm(BUSH), bavaria: calm(RUBBLE), tibet: calm(DRIFT) }

export function drawCover(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, gx: number, gy: number
) {
  const v = hash(gx, gy, 9) < 0.5 ? 0 : 1
  blit(c, `cover${v}`, COVER[world][v], PALETTES[world], x, y, ts)
}
