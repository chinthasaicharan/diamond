import type { WorldId } from '../../engine/types'
import { PX, blit, hash, isSmooth } from './core'
import type { Pix } from './core'
import { PALETTES } from './palettes'

// ═══ Object sprites: 16x16 palette maps, recoloured per world via PALETTES ═════
// '.' is transparent. Shared letters (see palettes.ts): B outline, R/j/J red gem,
// U/k/K purple gem, Y/y/z gold, f/F/i/I fire, l/L/m blue, o/O/P orange,
// n/v/V iron, u/t/W grey slab, x/X per-world cloth, 0-5 world stone ramp.

type Grid = string[][]

function mk(): Grid {
  return Array.from({ length: PX }, () => Array<string>(PX).fill('.'))
}
function put(g: Grid, x: number, y: number, ch: string) {
  if (x >= 0 && y >= 0 && x < PX && y < PX) g[y][x] = ch
}
function rect(g: Grid, x: number, y: number, w: number, h: number, ch: string) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, ch)
}
function pts(g: Grid, ch: string, list: [number, number][]) {
  for (const [x, y] of list) put(g, x, y, ch)
}
/** Write a text picture with its top-left corner at (x,y); '.' leaves the pixel alone. */
function pic(g: Grid, x: number, y: number, rows: string[]) {
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] !== '.') put(g, x + i, y + j, r[i]) })
}
function out(g: Grid): Pix {
  return g.map(r => r.join(''))
}
function sub(rows: Pix, map: Record<string, string>): Pix {
  return rows.map(r => r.split('').map(ch => map[ch] ?? ch).join(''))
}
function mirror(rows: Pix): Pix {
  return rows.map(r => r.split('').reverse().join(''))
}

/** Dark outline on every transparent pixel that touches a drawn one (4-neighbour). */
function outline(g: Grid, ch = 'B') {
  const add: [number, number][] = []
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    if (g[y][x] !== '.') continue
    if ((y > 0 && g[y - 1][x] !== '.') || (y < PX - 1 && g[y + 1][x] !== '.') ||
        (x > 0 && g[y][x - 1] !== '.') || (x < PX - 1 && g[y][x + 1] !== '.')) add.push([x, y])
  }
  for (const [x, y] of add) g[y][x] = ch
}

function pal(world: WorldId) { return PALETTES[world] }

/** Stable frame index with a per-tile phase so neighbours do not animate in lockstep. */
function frameAt(t: number, dur: number, n: number, gx: number, gy: number, salt: number): number {
  const phase = Math.floor(hash(gx, gy, salt) * n)
  return (Math.floor(t / dur) + phase) % n
}

// ═══ Boulder ═══════════════════════════════════════════════════════════════════
function boulderMap(falling: boolean): Pix {
  const cx = 7.5, cy = falling ? 8.5 : 7.5
  const inside = (x: number, y: number) => (x - cx) ** 2 + (y - cy) ** 2 <= 7.1 ** 2
  const g = mk()
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      if (!inside(x, y)) continue
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)
      if (edge) { g[y][x] = '0'; continue }
      const dx = (x - cx) / 7, dy = (y - cy) / 7
      let l = -dx * 0.55 - dy * 0.75 + (hash(x, y, 11) - 0.5) * 0.28
      if (l > 0.5) g[y][x] = '4'
      else if (l > 0.12) g[y][x] = '3'
      else if (l > -0.3) g[y][x] = '2'
      else g[y][x] = '1'
    }
  }
  const o = falling ? 1 : 0
  // chiselled crack and rune dots
  pts(g, '1', [[9, 3 + o], [9, 4 + o], [8, 5 + o], [8, 6 + o], [7, 7 + o], [7, 8 + o], [6, 9 + o]])
  pts(g, '4', [[10, 4 + o], [9, 5 + o]])
  pts(g, '1', [[4, 8 + o], [5, 8 + o], [4, 9 + o]])
  pts(g, '1', [[11, 10 + o], [12, 10 + o]])
  // glints
  pts(g, '5', [[4, 3 + o], [5, 3 + o], [3, 4 + o], [4, 4 + o]])
  if (falling) {
    // motion streaks above the stone
    pts(g, '3', [[5, 0], [5, 1], [8, 0], [11, 1]])
    pts(g, '2', [[8, 1], [11, 0], [3, 1]])
  }
  return out(g)
}
const BOULDER_IDLE = boulderMap(false)
const BOULDER_FALL = boulderMap(true)

export function boulderSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, falling: boolean) {
  blit(c, falling ? 'boulder-fall' : 'boulder', falling ? BOULDER_FALL : BOULDER_IDLE, pal(world), x, y, ts)
}

// ═══ Gems (red / purple) with 4 sparkle frames ═════════════════════════════════
function gemBase(): Grid {
  const g = mk()
  const body: [number, string][] = [
    [3, 'JwJJRRRj'], [4, 'JJRRJRRRjj'], [5, 'JRRRJRRRRRjj'], [6, 'RRRRRRRRRjjj'],
    [7, 'JRRRRRRRjj'], [8, 'RRRRRRjj'], [9, 'RRRRjj'], [10, 'RRjj'], [11, 'Rj'],
  ]
  for (const [y, inner] of body) {
    const w = inner.length + 2
    const x0 = (PX - w) / 2
    put(g, x0, y, 'B'); put(g, x0 + w - 1, y, 'B')
    for (let i = 0; i < inner.length; i++) put(g, x0 + 1 + i, y, inner[i])
  }
  rect(g, 4, 2, 8, 1, 'B')
  rect(g, 7, 12, 2, 1, 'B')
  // facet lines
  pts(g, 'j', [[8, 4], [8, 5], [8, 7]])
  pts(g, 'J', [[6, 7], [5, 8]])
  return g
}
function gemFrames(): Pix[] {
  const frames: Pix[] = []
  for (let f = 0; f < 4; f++) {
    const g = gemBase()
    if (f === 0) put(g, 5, 4, 'w')
    if (f === 1) { put(g, 6, 4, 'w'); put(g, 2, 2, 'w') }
    if (f === 2) { put(g, 6, 4, 'w'); put(g, 5, 4, 'w'); pts(g, 'w', [[2, 2], [2, 1], [1, 2], [3, 2], [2, 3]]) }
    if (f === 3) { put(g, 5, 4, 'w'); put(g, 12, 9, 'w'); put(g, 12, 8, 'J') }
    // sit one pixel low so the gem rests on the floor
    const sh = mk()
    for (let y = 0; y < PX - 1; y++) sh[y + 1] = g[y].slice()
    frames.push(out(sh))
  }
  return frames
}
const RED_FRAMES = gemFrames()
const PURPLE_FRAMES = RED_FRAMES.map(r => sub(r, { R: 'U', j: 'k', J: 'K' }))
/** Required gems are shining blue: a bright stripe sweeps across the body, plus a star glint. */
const BLUE_FRAMES = RED_FRAMES.map((r, f) => {
  const g = r.map(row => row.split(''))
  const s = [9, 12, 15, 18][f]
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    if ((x + y === s || x + y === s + 1) && 'RjJ'.includes(g[y][x])) g[y][x] = x + y === s ? '8' : '7'
  }
  const star: [number, number][] = [[5, 5], [10, 6], [7, 9], [6, 4]]
  const [sx, sy] = star[f]
  if (f % 2 === 0) { put(g, sx, sy, '8'); put(g, sx - 1, sy, '7'); put(g, sx + 1, sy, '7'); put(g, sx, sy - 1, '7'); put(g, sx, sy + 1, '7') }
  else put(g, sx, sy, '8')
  // twinkle just outside the gem on two frames
  if (f === 1) { put(g, 12, 2, '8'); put(g, 12, 3, '7') }
  if (f === 3) { put(g, 3, 3, '8'); put(g, 2, 3, '7'); put(g, 4, 3, '7'); put(g, 3, 2, '7'); put(g, 3, 4, '7') }
  return sub(out(g), { R: 'Z', j: 'M', J: '7', w: '8' })
})

export function gemSprite(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId,
  kind: 'red' | 'purple', t: number, gx: number, gy: number
) {
  // In-level (smooth) art draws the required gem blue; menus and title keep the red one.
  const blue = kind === 'red' && isSmooth()
  const f = frameAt(t, blue ? 0.14 : 0.16, 4, gx, gy, kind === 'red' ? 21 : 22)
  const key = blue ? 'blue' : kind
  blit(c, `gem-${key}-${f}`, (blue ? BLUE_FRAMES : kind === 'red' ? RED_FRAMES : PURPLE_FRAMES)[f], pal(world), x, y, ts)
}

// ═══ Chest ═════════════════════════════════════════════════════════════════════
function chestRow(inner: string): string {
  return '.B' + inner + 'B.'
}
const CHEST_CLOSED: Pix = (() => {
  const rows = [
    '.BBBBBBBBBBBBBB.',
    chestRow('EYEEEEEEEEYE'),
    chestRow('eYeeeeeeeeYe'),
    chestRow('DYDDDDDDDDYD'),
    chestRow('YYYzzzzzzYYY'),
    chestRow('eYeezBBzeeYe'),
    chestRow('dYddyBByddYd'),
    chestRow('yyyyyyyyyyyy'),
    '.BBBBBBBBBBBBBB.',
  ]
  const g = mk()
  rows.forEach((r, i) => { for (let x = 0; x < PX; x++) if (r[x] !== '.') put(g, x, 6 + i, r[x]) })
  return out(g)
})()
const CHEST_OPEN: Pix = (() => {
  const rows = [
    '.BBBBBBBBBBBBBB.',
    chestRow('dYddddddddYd'),
    chestRow('DYDDDDDDDDYD'),
    chestRow('YyyyyyyyyyyY'),
    chestRow('dBBBBBBBBBBd'),
    chestRow('eYeeeeeeeeYe'),
    chestRow('eYeeeyyeeeYe'),
    chestRow('dYddddddddYd'),
    chestRow('yyyyyyyyyyyy'),
    '.BBBBBBBBBBBBBB.',
  ]
  const g = mk()
  rows.forEach((r, i) => { for (let x = 0; x < PX; x++) if (r[x] !== '.') put(g, x, 5 + i, r[x]) })
  return out(g)
})()

export function chestSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, open: boolean) {
  blit(c, open ? 'chest-open' : 'chest', open ? CHEST_OPEN : CHEST_CLOSED, pal(world), x, y, ts)
}

/** Sealed envelope: the "contact me" icon on the start menu. */
const LETTER: Pix = (() => {
  const g = mk()
  pic(g, 0, 2, [
    '.BBBBBBBBBBBBBB.',
    'B43wwwwwwwwww34B',
    'Bw43wwwwwwww34wB',
    'Bww43wwwwww34wwB',
    'Bwww43wwww34wwwB',
    'Bwwww43RR34wwwwB',
    'Bwww44RJRj44wwwB',
    'Bww4wwRRjjww4wwB',
    'Bw4wwwwjjwwww4wB',
    'B4wwwwwwwwwwww4B',
    'B33333333333333B',
    '.BBBBBBBBBBBBBB.',
  ])
  return out(g)
})()

export function letterSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  blit(c, 'letter', LETTER, pal(world), x, y, ts)
}

/** Small key / red gem floating above a closed chest, two bob frames. */
function hintFrames(kind: 'key' | 'red'): Pix[] {
  const frames: Pix[] = []
  for (let f = 0; f < 2; f++) {
    const g = mk()
    const y0 = f === 0 ? 0 : 1
    if (kind === 'key') {
      pic(g, 2, y0, [
        '.BBB........',
        'BYzYBBBBBBB.',
        'BzBYYYYYYYYB',
        'BYyYBBBBYBYB',
        '.BBB....B.B.',
      ])
    } else {
      pic(g, 4, y0, [
        '..BBBB..',
        '.BJwRRB.',
        'BJRRRjjB',
        '.BRRjjB.',
        '...BB...',
      ])
    }
    frames.push(out(g))
  }
  return frames
}
const HINT_KEY = hintFrames('key')
const HINT_RED = hintFrames('red')
const HINT_BLUE = HINT_RED.map(r => sub(r, { R: 'Z', j: 'M', J: '7', w: '8' }))

export function chestHintSprite(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId,
  contents: 'key' | 'red', t: number
) {
  const f = Math.floor(t / 0.4) % 2
  const blue = contents === 'red' && isSmooth()
  blit(c, `hint-${blue ? 'blue' : contents}-${f}`, (contents === 'key' ? HINT_KEY : blue ? HINT_BLUE : HINT_RED)[f], pal(world), x, y, ts)
}

// ═══ Doors: exit (closed / open) and locked door ═══════════════════════════════
function stoneFrame(g: Grid) {
  // brick courses in the world's stone ramp
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const row = y >> 2
      const off = row % 2 ? 4 : 0
      const mortar = (y & 3) === 3 || ((x + off) & 7) === 7
      let ch = mortar ? '1' : '3'
      if (!mortar && ((y & 3) === 0)) ch = '4'
      if (!mortar && hash(x, y, 31) < 0.12) ch = '2'
      g[y][x] = ch
    }
  }
  rect(g, 0, 0, PX, 1, '0'); rect(g, 0, 0, 1, PX, '0'); rect(g, 15, 0, 1, PX, '0')
}

const inArch = (x: number, y: number) => x >= 3 && x <= 12 && y >= 2 && !(y === 2 && (x <= 4 || x >= 11))

const EXIT_CLOSED: Pix = (() => {
  const g = mk()
  stoneFrame(g)
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    if (!inArch(x, y)) continue
    const edge = x === 3 || x === 12 || y === 2 || (y === 3 && (x === 3 || x === 12))
    if (edge) { g[y][x] = 'B'; continue }
    // two shut door leaves of vertical planks meeting at a dark centre seam
    if (x === 7 || x === 8) { g[y][x] = x === 7 ? 'B' : 'd'; continue }
    g[y][x] = y === 3 ? 'E' : (x % 2 ? 'e' : 'E')
  }
  // gold arch trim
  for (let x = 5; x <= 10; x++) put(g, x, 3, x < 8 ? 'z' : 'Y')
  // iron bands and studs
  rect(g, 4, 6, 8, 1, 'n'); rect(g, 4, 11, 8, 1, 'n')
  pts(g, 'V', [[4, 6], [11, 6], [4, 11], [11, 11]])
  // gold ring handles
  pts(g, 'z', [[6, 8], [9, 8]]); pts(g, 'Y', [[5, 9], [10, 9]]); pts(g, 'y', [[6, 10], [9, 10]])
  pts(g, 'B', [[6, 9], [9, 9]])
  return out(g)
})()

function exitOpen(frame: number): Pix {
  const g = mk()
  stoneFrame(g)
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    if (!inArch(x, y)) continue
    const edge = x === 3 || x === 12 || y === 2
    if (edge) { g[y][x] = 'B'; continue }
    // bright passage: pale core, amber rim, so it reads as a lit doorway
    const d = Math.hypot((x - 7.5) / 3.6, (y - 9) / 6.5)
    g[y][x] = d < 0.45 ? 'I' : d < 0.8 ? 'i' : d < 1.1 ? 'A' : 'F'
  }
  // door leaves swung back against the jambs
  rect(g, 4, 3, 1, 12, 'D'); rect(g, 11, 3, 1, 12, 'D')
  rect(g, 4, 6, 1, 1, 'n'); rect(g, 11, 6, 1, 1, 'n'); rect(g, 4, 11, 1, 1, 'n'); rect(g, 11, 11, 1, 1, 'n')
  // floating motes
  pts(g, 'w', frame === 0 ? [[6, 6], [9, 10], [8, 4]] : [[9, 6], [6, 10], [7, 5]])
  return out(g)
}
const EXIT_OPEN = [exitOpen(0), exitOpen(1)]

export function exitDoorSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, open: boolean, t: number) {
  if (!open) { blit(c, 'exit-closed', EXIT_CLOSED, pal(world), x, y, ts); return }
  const f = Math.floor(t / 0.35) % 2
  blit(c, `exit-open-${f}`, EXIT_OPEN[f], pal(world), x, y, ts)
}

const LOCKED: Pix = (() => {
  const g = mk()
  // stone frame
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    const edge = x === 0 || y === 0 || x === 15 || y === 15
    g[y][x] = edge ? '0' : (x === 1 || y === 1) ? '4' : (x === 14 || y === 14) ? '2' : '3'
  }
  rect(g, 2, 2, 12, 12, 'B')
  // wooden plank slab with dark seams
  for (let y = 3; y <= 12; y++) for (let x = 3; x <= 12; x++) {
    g[y][x] = (x - 3) % 3 === 2 ? 'd' : (y === 3 ? 'E' : (x - 3) % 3 === 0 ? 'e' : 'D')
  }
  // iron bands with rivets
  rect(g, 3, 3, 10, 1, 'V'); rect(g, 3, 12, 10, 1, 'V')
  pts(g, 'n', [[3, 4], [12, 4], [3, 11], [12, 11]])
  // big gold lock plate with a keyhole
  rect(g, 4, 4, 8, 8, 'B')
  rect(g, 5, 5, 6, 6, 'Y')
  rect(g, 5, 5, 6, 1, 'z'); rect(g, 5, 5, 1, 6, 'z')
  rect(g, 10, 6, 1, 5, 'y'); rect(g, 6, 10, 5, 1, 'y')
  pts(g, 'B', [[7, 6], [8, 6], [6, 7], [7, 7], [8, 7], [9, 7], [7, 8], [8, 8], [7, 9], [8, 9]])
  pts(g, 'w', [[5, 5]])
  return out(g)
})()

export function lockedDoorSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  blit(c, 'locked', LOCKED, pal(world), x, y, ts)
}

// ═══ Checkpoint flag ═══════════════════════════════════════════════════════════
function flagMap(active: boolean, frame: number): Pix {
  const g = mk()
  // stone plinth
  rect(g, 3, 12, 10, 1, 'B'); rect(g, 3, 15, 10, 1, 'B')
  rect(g, 3, 13, 10, 2, '3'); rect(g, 3, 13, 10, 1, '4'); rect(g, 3, 14, 10, 1, '2')
  pts(g, 'B', [[2, 13], [2, 14], [13, 13], [13, 14]])
  // pole
  rect(g, 7, active ? 1 : 3, 1, active ? 11 : 9, 'V')
  put(g, 7, active ? 0 : 2, 'Y')
  rect(g, 8, active ? 1 : 3, 1, active ? 11 : 9, 'v')
  if (active) {
    // raised cloth with a two-frame wave on its lower edge
    for (let i = 0; i < 6; i++) {
      const w = ((i + frame * 2) % 4) < 2 ? 0 : 1
      const x = 9 + i
      for (let j = 0; j < 4; j++) put(g, x, 1 + j + w, j === 3 ? 'X' : 'x')
      put(g, x, 1 + w, 'x')
    }
    put(g, 9, 1, 'w'); put(g, 10, 2, 'w')
  } else {
    // limp grey cloth at half mast
    for (let i = 0; i < 5; i++) {
      const x = 9 + i
      const h = 3 - (i >> 1)
      for (let j = 0; j < h; j++) put(g, x, 6 + j, j === h - 1 ? 'Q' : 'C')
    }
  }
  return out(g)
}
const FLAG_IDLE = flagMap(false, 0)
const FLAG_ACTIVE = [flagMap(true, 0), flagMap(true, 1)]

export function checkpointSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, active: boolean, t: number) {
  if (!active) { blit(c, 'flag-idle', FLAG_IDLE, pal(world), x, y, ts); return }
  const f = Math.floor(t / 0.3) % 2
  blit(c, `flag-active-${f}`, FLAG_ACTIVE[f], pal(world), x, y, ts)
}

// ═══ Spikes ════════════════════════════════════════════════════════════════════
const SPIKES: Pix = (() => {
  const g = mk()
  // three tall upright metal spikes (white tip, lit left edge, shaded right edge)
  const shade = ['W', 'V', 'V', 'v', 'n']
  for (const cx of [3, 8, 13]) {
    for (let y = 1; y <= 12; y++) {
      const half = y <= 3 ? 0 : y <= 7 ? 1 : 2
      for (let dx = -half; dx <= half; dx++) {
        const ch = half === 0 ? 'V' : half === 1 ? ['W', 'V', 'v'][dx + 1] : shade[dx + 2]
        put(g, cx + dx, y, ch)
      }
    }
    put(g, cx, 1, 'w'); put(g, cx, 2, 'W')
  }
  outline(g)
  // iron base plate with rivets
  rect(g, 0, 12, 16, 4, 'B')
  rect(g, 1, 12, 14, 3, 'n')
  rect(g, 1, 12, 14, 1, 'v')
  pts(g, 'V', [[2, 13], [7, 13], [12, 13], [14, 13]])
  return out(g)
})()
export function spikesSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  blit(c, 'spikes', SPIKES, pal(world), x, y, ts)
}

// ═══ Fire (4 flicker frames) ═══════════════════════════════════════════════════
function fireMap(frame: number): Pix {
  const g = mk()
  // crossed logs and embers
  rect(g, 2, 13, 12, 2, 'd')
  rect(g, 3, 13, 10, 1, 'D')
  pts(g, 'f', [[4, 14], [7, 14], [10, 14]])
  pts(g, 'F', [[5, 14], [9, 14]])
  // three tongues; heights change each frame
  const heights = [
    [7, 10, 8, 5, 3],
    [6, 8, 11, 6, 4],
    [8, 11, 7, 7, 3],
    [6, 9, 10, 5, 4],
  ][frame]
  const base = 12
  for (let k = 0; k < 5; k++) {
    const x = 3 + k * 2
    const h = heights[k]
    for (let dx = 0; dx < 2; dx++) {
      const xx = x + dx
      const mid = Math.abs(xx - 7.5)
      const top = base - h + Math.round(mid * 0.6)
      for (let y = top; y <= base; y++) {
        const depth = y - top
        let ch = 'f'
        if (depth >= 1) ch = 'F'
        if (depth >= 3 && mid < 4.5) ch = 'i'
        if (depth >= 5 && mid < 2.5) ch = 'I'
        put(g, xx, y, ch)
      }
    }
  }
  // flying sparks
  const sp: [number, number][] = [[4, 2], [11, 3], [7, 1], [10, 2]]
  put(g, sp[frame][0], sp[frame][1], 'i')
  put(g, sp[(frame + 2) % 4][0], sp[(frame + 2) % 4][1] + 2, 'F')
  return out(g)
}
const FIRE = [0, 1, 2, 3].map(fireMap)

export function fireSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, t: number, gx: number, gy: number) {
  const f = frameAt(t, 0.11, 4, gx, gy, 41)
  blit(c, `fire-${f}`, FIRE[f], pal(world), x, y, ts)
}

// ═══ Key pickup (4 glint frames) ═══════════════════════════════════════════════
function keyMap(frame: number): Pix {
  const g = mk()
  // bow ring with a dark hole
  pic(g, 1, 4, [
    '.zzYY.',
    'zYYYYy',
    'YYBByy',
    'YYBByy',
    'yYyyyy',
    '.yyyy.',
  ])
  // shaft, collar, teeth
  rect(g, 7, 6, 8, 1, 'z'); rect(g, 7, 7, 8, 1, 'Y')
  rect(g, 9, 5, 1, 4, 'y')
  rect(g, 11, 8, 2, 3, 'Y'); rect(g, 12, 8, 1, 3, 'y')
  rect(g, 14, 8, 1, 4, 'Y'); put(g, 14, 11, 'y')
  rect(g, 8, 8, 1, 1, 'y')
  outline(g)
  // glint travels along the key
  const star = (x: number, y: number) => { put(g, x, y, 'w'); put(g, x - 1, y, 'z'); put(g, x + 1, y, 'z'); put(g, x, y - 1, 'z'); put(g, x, y + 1, 'z') }
  if (frame === 0) star(3, 5)
  if (frame === 1) star(8, 6)
  if (frame === 2) star(13, 6)
  if (frame === 3) put(g, 2, 5, 'w')
  return out(g)
}
const KEY = [0, 1, 2, 3].map(keyMap)

export function keySprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, t: number, gx: number, gy: number) {
  const f = frameAt(t, 0.2, 4, gx, gy, 51)
  blit(c, `key-${f}`, KEY[f], pal(world), x, y, ts)
}

// ═══ Lever ═════════════════════════════════════════════════════════════════════
function leverMap(on: boolean): Pix {
  const g = mk()
  // stone base slab
  rect(g, 3, 11, 10, 1, 'B'); rect(g, 3, 15, 10, 1, 'B')
  rect(g, 2, 12, 12, 3, 'B'); rect(g, 3, 12, 10, 3, 't')
  rect(g, 3, 12, 10, 1, 'W'); rect(g, 3, 14, 10, 1, 'u')
  pts(g, 'n', [[4, 13], [11, 13]])
  // pivot and handle (off leans left; on is mirrored below)
  pts(g, 'n', [[7, 10], [8, 10]])
  pts(g, 'V', [[7, 9], [6, 8], [6, 7], [5, 6]])
  pts(g, 'v', [[8, 9], [7, 8], [7, 7], [6, 6]])
  const knob = on ? ['m', 'L', 'l'] : ['P', 'O', 'o']
  rect(g, 2, 2, 5, 5, 'B')
  rect(g, 3, 3, 3, 3, knob[1])
  put(g, 3, 3, knob[0]); put(g, 5, 5, knob[2]); put(g, 4, 5, knob[2]); put(g, 5, 4, knob[2])
  return out(g)
}
const LEVER_OFF = leverMap(false)
const LEVER_ON = mirror(leverMap(true))
export function leverSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, on: boolean) {
  blit(c, on ? 'lever-on' : 'lever-off', on ? LEVER_ON : LEVER_OFF, pal(world), x, y, ts)
}

// ═══ Switch doors (blue / orange, open / closed) ═══════════════════════════════
const SWITCH_CLOSED_BLUE: Pix = (() => {
  const g = mk()
  // coloured door slab with two raised panels, rails and a gold knob
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    let ch = 'L'
    if (x === 0 || y === 0 || x === 15 || y === 15) ch = 'B'
    else if (x === 1 || y === 1) ch = 'm'
    else if (x === 14 || y === 14) ch = 'l'
    g[y][x] = ch
  }
  for (const px of [3, 9]) {
    rect(g, px, 3, 4, 10, 'l')
    rect(g, px + 1, 4, 2, 8, 'L')
    rect(g, px, 3, 4, 1, 'B'); rect(g, px, 3, 1, 10, 'B')
    rect(g, px + 1, 4, 2, 1, 'm'); put(g, px + 1, 5, 'm')
  }
  rect(g, 7, 7, 2, 3, 'B')
  rect(g, 7, 7, 2, 2, 'Y'); put(g, 7, 7, 'z')
  return out(g)
})()
const SWITCH_OPEN_BLUE: Pix = (() => {
  const g = mk()
  // empty doorway: coloured posts and lintel, the floor stays visible and walkable
  rect(g, 0, 0, 16, 3, 'L'); rect(g, 0, 0, 3, 16, 'L'); rect(g, 13, 0, 3, 16, 'L')
  rect(g, 0, 0, 16, 1, 'B'); rect(g, 0, 0, 1, 16, 'B'); rect(g, 15, 0, 1, 16, 'B')
  rect(g, 1, 1, 14, 1, 'm'); rect(g, 1, 1, 1, 15, 'm')
  rect(g, 2, 3, 1, 13, 'l'); rect(g, 13, 3, 1, 13, 'B'); rect(g, 3, 3, 10, 1, 'B')
  rect(g, 12, 2, 1, 14, 'l'); rect(g, 3, 4, 9, 1, 'l')
  return out(g)
})()
const ORANGE = { L: 'O', l: 'o', m: 'P' }
const SWITCH: Record<string, Pix> = {
  'blue-closed': SWITCH_CLOSED_BLUE, 'blue-open': SWITCH_OPEN_BLUE,
  'orange-closed': sub(SWITCH_CLOSED_BLUE, ORANGE), 'orange-open': sub(SWITCH_OPEN_BLUE, ORANGE),
}
export function switchDoorSprite(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId,
  color: 'blue' | 'orange', open: boolean
) {
  const k = `${color}-${open ? 'open' : 'closed'}`
  blit(c, `switch-${k}`, SWITCH[k], pal(world), x, y, ts)
}

// ═══ Pressure plate and gate ═══════════════════════════════════════════════════
function plateMap(pressed: boolean): Pix {
  // round recess set flush in the floor: no square frame, so it cannot be mistaken for a door or pickup
  const col = pressed ? 'N' : 'A'
  const g = mk()
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    const dx = x - 7.5, dy = y - 7.5
    const d = Math.hypot(dx, dy)
    if (d > 7) continue
    if (d > 6) { g[y][x] = 'n'; continue }               // outer rim
    // inner wall of the recess: dark on the upper-left, light on the lower-right
    if (d > 5 && !pressed) { g[y][x] = dx + dy < 0 ? 'B' : 'u'; continue }
    if (d > 5 && pressed) { g[y][x] = dx + dy < 0 ? 'u' : 't'; continue }
    g[y][x] = hash(x, y, 71) < 0.12 ? 'u' : 't'
    if (d >= 3.2 && d <= 4.6) g[y][x] = col               // engraved ring
    else if (d < 1.6) g[y][x] = pressed ? col : 'u'       // centre stud
  }
  return out(g)
}
const PLATE_IDLE = plateMap(false)
const PLATE_DOWN = plateMap(true)
export function plateSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, pressed: boolean) {
  blit(c, pressed ? 'plate-down' : 'plate-up', pressed ? PLATE_DOWN : PLATE_IDLE, pal(world), x, y, ts)
}

function gateMap(open: boolean): Pix {
  const g = mk()
  // stone posts and lintel
  for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
    const post = x <= 2 || x >= 13
    const lintel = y <= 2
    if (!post && !lintel) continue
    const px = x <= 2 ? x : 15 - x
    let ch = px === 0 ? '0' : px === 1 ? '3' : '2'
    if (lintel) ch = y === 0 ? '0' : y === 1 ? '4' : '2'
    g[y][x] = ch
  }
  // lamps: amber while closed, green once open (same colours as the plates)
  const lamp = open ? 'N' : 'A'
  for (const lx of [1, 13]) {
    rect(g, lx, 1, 2, 2, lamp)
    put(g, lx, 1, 'w')
  }
  rect(g, 3, 2, 10, 1, '0')
  if (open) {
    // bars drawn up into the lintel; only tips peek out
    for (const bx of [4, 7, 10]) { rect(g, bx, 3, 1, 2, 'V'); rect(g, bx + 1, 3, 1, 2, 'n') }
  } else {
    for (const bx of [4, 7, 10]) {
      rect(g, bx, 3, 1, 12, 'V'); rect(g, bx + 1, 3, 1, 12, 'n')
      put(g, bx, 15, 'v'); put(g, bx + 1, 15, 'n')
    }
    rect(g, 3, 6, 10, 1, 'v'); rect(g, 3, 11, 10, 1, 'v')
  }
  return out(g)
}
const GATE_CLOSED = gateMap(false)
const GATE_OPEN = gateMap(true)
export function gateSprite(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, open: boolean) {
  blit(c, open ? 'gate-open' : 'gate-closed', open ? GATE_OPEN : GATE_CLOSED, pal(world), x, y, ts)
}
