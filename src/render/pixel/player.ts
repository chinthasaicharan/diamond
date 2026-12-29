/**
 * Explorer sprite: 16x16 palette-indexed maps, facing right (left = flipped blit).
 *
 * The body is authored as stacked pixel layers (head+torso, legs, arms, tool) that are
 * composed once at load into complete 16x16 frames. Same colours in every world.
 *   idle 2 · walk 4 · run 6 · dig 4 · push 2 · fall 4
 */
import { blit, snapPx, type Pix, type Pal } from './core'

export type PlayerState = 'idle' | 'walk' | 'run' | 'dig' | 'push' | 'fall'

/** Explorer palette (shared by player, pickaxe and crack overlays). */
export const EXPLORER_PAL: Pal = {
  o: '#2a160c',                                   // outline
  h: '#c9a24e', H: '#ecd18a', m: '#8a6a2a',       // hat: base, light, shade
  r: '#b3261e',                                   // hat band
  s: '#f0b88a', k: '#c98a5e', e: '#1a1a40',       // skin, skin shade / mouth, eye
  j: '#2f6fc4', J: '#5a9be0', d: '#1d4a8a',       // jacket: base, light, dark
  p: '#e8dfc0', P: '#b0a584',                     // trousers near / far
  b: '#6b3a18', B: '#3e2010',                     // boots near / far
  y: '#f2c94c', z: '#fff6b0',                     // gold: belt, star
  t: '#8b5a2b', i: '#c4ccd8', I: '#6c7686',       // tool: wood, iron light, iron dark
  x: '#1a0d08', c: '#f7e8bd',                     // crack dark, chip light
}

type Grid = string[][]
const blank = (): Grid => Array.from({ length: 16 }, () => Array<string>(16).fill('.'))

function stamp(g: Grid, x: number, y: number, rows: string[]) {
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      const ch = r[i]
      if (ch === '.' || ch === ' ') continue
      const gx = x + i, gy = y + j
      if (gx >= 0 && gx < 16 && gy >= 0 && gy < 16) g[gy][gx] = ch
    }
  })
}
const toPix = (g: Grid): Pix => g.map(r => r.join(''))

// Head with brimmed explorer hat (brim wider than crown, red band) + torso. Rows 1..11.
const UPPER = [
  '.....oooooo.....',
  '....ohHHhhho....',
  '....ohhhhhhmo...',
  '....orrrrrrro...',
  '..ohHhhhhhhhhmo.',
  '....ossssesso...',
  '....osssskssso..',
  '....ojJjjjjo....',
  '....ojJjjjdo....',
  '....obbyybbo....',
  '....ojjjjjdo....',
]

// Legs, rows 12..15. Near leg light (p/b), far leg dark (P/B).
const L_STAND = ['.....pppPp......', '.....ppp.pp.....', '.....bbb.bb.....', '....bbbb.bbbb...']
const L_WALK_A = ['.....ppPPp......', '...PPP...ppp....', '..BBB.....bbb...', '..BBBB....bbbb..']
const L_WALK_B = ['.....ppPPp......', '...ppp...PPP....', '..bbb.....BBB...', '..bbbb....BBBB..']
const L_PASS_A = ['.....pppPp......', '.....ppp.pp.....', '.....bbb.bb.....', '.........bbbb...']
const L_PASS_B = ['.....pppPp......', '.....ppp.pp.....', '.....bbb.bb.....', '....bbbb........']
const L_RUN_A = ['.....ppPPp......', '..ppp....PPPP...', '.bbb......BBBB..', '.bbbb...........']
const L_RUN_B = ['.....ppPPp......', '..PPP....pppp...', '.BBB......bbbb..', '.BBBB...........']
const L_AIR_A = ['.....ppPPp......', '....ppp..PPP....', '...bbbb...BBB...', '................']
const L_AIR_B = ['.....ppPPp......', '....PPP..ppp....', '...BBBB...bbb...', '................']
const L_RPASS_A = ['.....ppPPp......', '.....PP..ppp....', '.....BB...bbbb..', '.....BBB........']
const L_RPASS_B = ['.....ppPPp......', '.....pp..PPP....', '.....bb...BBBB..', '.....bbb........']
const L_DIG = ['.....pppPp......', '....ppp..pp.....', '....bbb..bb.....', '...bbbb..bbbb...']
const L_PUSH_A = ['.....ppPPp......', '...PPP...ppp....', '..BBB.....bbb...', '..BBBB....bbbb..']
const L_PUSH_B = ['.....pppPp......', '....PP...ppp....', '....BB....bbb...', '...BBBB...bbbb..']
const L_FALL = ['.....ppPPp......', '...ppp...PPP....', '..bbb.....BBB...', '..bbbb....BBBB..']

// Arms as [x, y, rows]. Near arm = jacket, far arm = dark jacket. Hands are skin.
type Arm = [number, number, string[]]
const NEAR_HANG: Arm = [7, 9, ['jj', 'jj', 'ss']]
const NEAR_FWD: Arm = [8, 9, ['jj.', 'jjs', '..s']]
const NEAR_BACK: Arm = [6, 9, ['.jj', '.jj', 'ss.']]
const FAR_HANG: Arm = [3, 9, ['d', 'd', 's']]
const FAR_FWD: Arm = [12, 9, ['d.', 'dd', '.s']]
const FAR_BACK: Arm = [2, 9, ['.d', 'dd', 's.']]
const up = (a: Arm): Arm => [a[0], a[1] - 1, a[2]]

interface Opts {
  legs: string[]
  dx?: number
  dy?: number
  back?: Arm
  front?: Arm
  tool?: [number, number, string[]]
  toolOver?: boolean
}

function build(o: Opts): Pix {
  const g = blank()
  const dx = o.dx ?? 0, dy = o.dy ?? 0
  stamp(g, 0, 12, o.legs)
  if (dy < 0) stamp(g, 0, 12 + dy + 1, [o.legs[0]])      // hip filler when the body lifts
  if (o.tool && !o.toolOver) stamp(g, o.tool[0], o.tool[1], o.tool[2])
  if (o.back) stamp(g, o.back[0] + dx, o.back[1] + dy, o.back[2])
  stamp(g, dx, 1 + dy, UPPER)
  if (o.front) stamp(g, o.front[0] + dx, o.front[1] + dy, o.front[2])
  if (o.tool && o.toolOver) stamp(g, o.tool[0], o.tool[1], o.tool[2])
  return toPix(g)
}

// ── Pickaxe poses (handle wood, head iron), used by the dig frames ──
const PICK_RAISED: [number, number, string[]] = [10, 2, [
  '..II...',
  '...ii..',
  '....it.',     // head
  '....t..',
  '...t...',
  '..t....',
  '.t.....',
]]
const PICK_MID: [number, number, string[]] = [11, 2, [
  '.IiiiI.',
  '...t...',
  '...t...',
  '...t...',
  '...t...',
  '...t...',
]]
const PICK_HIT: [number, number, string[]] = [10, 9, [
  '.t.....',
  '..t....',
  '...t..I',
  '....titi',
  '.....iI.',
  '....iI..',
]]
const PICK_REC: [number, number, string[]] = [10, 8, [
  '.t..',
  '.t..',
  '.t..',
  '.t..',
  '.t..',
  '.iiI',
]]

// ── Flattened explorer (crushed), rows 9..15 ──
const FLAT = [
  '.....oooooo.....',
  '....ohHhhhmo....',
  '..ohHhhhhhhhhmo.',
  '....ossessso....',
  '...ojjJjjjjdo...',
  '...obbyybbbbo...',
  '..bbbb.....bbbb.',
]
function flat(stars: Array<[number, number, string]>, plus?: [number, number]): Pix {
  const g = blank()
  stamp(g, 0, 9, FLAT)
  for (const [x, y, ch] of stars) stamp(g, x, y, [ch])
  if (plus) {
    const [px, py] = plus
    stamp(g, px, py, ['z'])
    stamp(g, px - 1, py, ['y']); stamp(g, px + 1, py, ['y'])
    stamp(g, px, py - 1, ['y']); stamp(g, px, py + 1, ['y'])
  }
  return toPix(g)
}

const FRAMES: Record<PlayerState, Pix[]> = {
  idle: [
    build({ legs: L_STAND, back: FAR_HANG, front: NEAR_HANG }),
    build({ legs: L_STAND, dy: 1, back: FAR_HANG, front: NEAR_HANG }),
  ],
  walk: [
    build({ legs: L_WALK_A, back: FAR_FWD, front: NEAR_BACK }),
    build({ legs: L_PASS_A, dy: -1, back: FAR_HANG, front: NEAR_HANG }),
    build({ legs: L_WALK_B, back: FAR_BACK, front: NEAR_FWD }),
    build({ legs: L_PASS_B, dy: -1, back: FAR_HANG, front: NEAR_HANG }),
  ],
  run: [
    build({ legs: L_RUN_A, dx: 1, back: up(FAR_FWD), front: up(NEAR_BACK) }),
    build({ legs: L_AIR_A, dx: 1, dy: -2, back: up(FAR_FWD), front: up(NEAR_BACK) }),
    build({ legs: L_RPASS_A, dx: 1, dy: -1, back: FAR_HANG, front: NEAR_HANG }),
    build({ legs: L_RUN_B, dx: 1, back: up(FAR_BACK), front: up(NEAR_FWD) }),
    build({ legs: L_AIR_B, dx: 1, dy: -2, back: up(FAR_BACK), front: up(NEAR_FWD) }),
    build({ legs: L_RPASS_B, dx: 1, dy: -1, back: FAR_HANG, front: NEAR_HANG }),
  ],
  dig: [
    build({ legs: L_DIG, back: FAR_HANG, front: [8, 7, ['jj', 'jj', 'ss']], tool: PICK_RAISED, toolOver: true }),
    build({ legs: L_DIG, front: [9, 7, ['jj', 'jj', 'ss']], back: FAR_FWD, tool: PICK_MID, toolOver: true }),
    build({ legs: L_DIG, dx: 1, dy: 1, front: [8, 9, ['jj..', 'jjss']], back: FAR_HANG, tool: PICK_HIT, toolOver: true }),
    build({ legs: L_DIG, front: NEAR_FWD, back: FAR_HANG, tool: PICK_REC, toolOver: true }),
  ],
  push: [
    build({ legs: L_PUSH_A, dx: 1, back: [9, 10, ['ddddds']], front: [8, 9, ['jjjjjjs']] }),
    build({ legs: L_PUSH_B, dx: 1, back: [9, 10, ['ddddds']], front: [8, 9, ['jjjjjjs']] }),
  ],
  fall: [
    build({ legs: L_FALL, dx: -1, back: [3, 6, ['s', 'd', 'd']], front: [12, 6, ['s', 'j', 'j']] }),
    toPix((() => { const g = blank(); stamp(g, 0, 9, FLAT); return g })()),
    flat([[4, 8, 'y'], [12, 8, 'y']], [8, 6]),
    flat([[11, 6, 'y'], [8, 8, 'y']], [5, 6]),
  ],
}

/** Draw the explorer. dir 0 = facing right, 1 = facing left (flipped). */
export function drawPlayerPix(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  dir: 0 | 1, state: PlayerState, frame: number
) {
  const list = FRAMES[state] ?? FRAMES.idle
  const f = ((frame | 0) % list.length + list.length) % list.length
  blit(c, `player:${state}:${f}`, list[f], EXPLORER_PAL, snapPx(x, ts), snapPx(y, ts), ts, dir === 1)
}

/** All frames, exposed for tests and sprite sheets. */
export const PLAYER_FRAMES = FRAMES
