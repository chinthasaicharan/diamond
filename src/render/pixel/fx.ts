/**
 * Pixel effects: square dig particles, pickaxe swing frames and crack stages.
 * Pickaxe poses are authored (rotated by hand), never rotated at draw time.
 */
import { blit, snapPx, makePix, isSmooth, type Pix } from './core'
import { EXPLORER_PAL } from './player'

/** Square pixel particle. `size` is the side in screen px (rounded to whole native pixels
 *  when `ts` is given); fade is a 2-step checker dither instead of alpha blending. */
export function drawPixelParticle(
  c: CanvasRenderingContext2D, x: number, y: number, size: number, alpha: number, color: string, ts = 16
) {
  if (alpha <= 0.12) return
  if (isSmooth()) {
    // soft round-cornered chip, faded with real alpha
    const s = Math.max(1, size)
    c.save()
    c.globalAlpha = Math.min(1, alpha)
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, s * 0.6, 0, Math.PI * 2)
    c.fill()
    c.restore()
    return
  }
  const u = Math.max(1, Math.round(ts / 16))
  const n = Math.max(1, Math.round(size / u))
  const sx = Math.round(snapPx(x, ts) / u) * u
  const sy = Math.round(snapPx(y, ts) / u) * u
  const gx = Math.round(sx / u), gy = Math.round(sy / u)
  c.fillStyle = color
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (alpha < 0.5 && ((gx + gy + i + j) & 1)) continue
      c.fillRect(sx + i * u, sy + j * u, u, u)
    }
  }
}

// ── Pickaxe swing: 3 frames, raised / mid-swing / impact ────────────────────────
const PICK: Pix[] = [
  [
    '................',
    '......II........',
    '.......ii.......',
    '........iit.....',
    '.........t......',
    '........t.......',
    '.......t........',
    '......t.........',
    '.....t..........',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  [
    '................',
    '................',
    '.....IiiiiI.....',
    '.......t........',
    '.......t........',
    '.......t........',
    '.......t........',
    '.......t........',
    '.......t........',
    '.......t........',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  [
    '................',
    '................',
    '................',
    '................',
    '................',
    '.....t..........',
    '......t.........',
    '.......t........',
    '........t.......',
    '.........t..iI..',
    '..........tiiI..',
    '..........iiI...',
    '.........iI.....',
    '................',
    '................',
    '................',
  ],
]

export function drawPickaxePix(c: CanvasRenderingContext2D, x: number, y: number, ts: number, frame: number) {
  const f = Math.max(0, Math.min(2, frame | 0))
  blit(c, `pick:${f}`, PICK[f], EXPLORER_PAL, x, y, ts)
}

// ── Crack stages: each stage adds branches to the previous one ──────────────────
type Pts = Array<[number, number]>
const CRACK_0: Pts = [[7, 7], [7, 6], [6, 5], [5, 4], [5, 3], [8, 8], [9, 9], [9, 10], [10, 11], [11, 12], [11, 13]]
const CRACK_1: Pts = [[9, 7], [10, 6], [10, 5], [11, 4], [12, 4], [7, 9], [6, 10], [6, 11], [5, 12], [4, 12], [8, 7]]
const CRACK_2: Pts = [
  [7, 8], [6, 8], [5, 8], [4, 7], [3, 7], [9, 8], [10, 8], [11, 8], [12, 9], [13, 9],
  [8, 6], [8, 5], [8, 4], [8, 9], [8, 10], [8, 11], [8, 12], [4, 3], [12, 12],
]
const CHIPS: Pts = [[6, 3], [12, 5], [3, 8], [13, 10], [5, 13], [10, 13]]

function crack(stage: number): Pix {
  const dark = new Set<string>()
  const add = (pts: Pts) => pts.forEach(([x, y]) => dark.add(`${x},${y}`))
  add(CRACK_0)
  if (stage >= 1) add(CRACK_1)
  if (stage >= 2) add(CRACK_2)
  const chips = new Set<string>(stage >= 2 ? CHIPS.map(([x, y]) => `${x},${y}`) : [])
  return makePix((x, y) => (dark.has(`${x},${y}`) ? 'x' : chips.has(`${x},${y}`) ? 'c' : '.'))
}
const CRACKS: Pix[] = [crack(0), crack(1), crack(2)]

export function drawCrackPix(c: CanvasRenderingContext2D, x: number, y: number, ts: number, stage: number) {
  const s = Math.max(0, Math.min(2, stage | 0))
  blit(c, `crack:${s}`, CRACKS[s], EXPLORER_PAL, x, y, ts)
}
