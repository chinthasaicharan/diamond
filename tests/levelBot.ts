import { TileEngine } from '../src/engine/tileEngine'
import { Tile } from '../src/engine/types'
import type { Direction, LevelDef, Position } from '../src/engine/types'

/**
 * A plan step: walk to a cell (BFS on the live grid), make exact moves (U/D/L/R),
 * or `use` a chest/lever: walk next to it and bump into it once.
 */
export type Step = { to: [number, number] } | { moves: string } | { use: [number, number] }

const DIRS: [Direction, number, number][] = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]]
const LETTER: Record<string, Direction> = { U: 'up', D: 'down', L: 'left', R: 'right' }
export const STEP_MS = 150   // same cadence as the level scene

function walkable(t: Tile, keys: number) {
  return t === Tile.Empty || t === Tile.Dirt || t === Tile.RedDiamond || t === Tile.PurpleDiamond ||
    t === Tile.Chest || t === Tile.Key || t === Tile.PressurePlate || t === Tile.Checkpoint ||
    t === Tile.GateOpen || t === Tile.DoorOpen || (t === Tile.LockedDoor && keys > 0) ||
    t === Tile.ChestOpen || t === Tile.BlueDoorOpen || t === Tile.OrangeDoorOpen ||
    t === Tile.SpikeTrap || t === Tile.Vent
}

const WAIT_SLICE_MS = 50
const WAIT_CAP_MS = 6000

/** Cells reachable from `from` walking only (no pushing, no keys unless given). */
export function reachable(grid: Tile[][], from: Position, keys = 0): Set<string> {
  const seen = new Set([`${from.x},${from.y}`])
  const q = [from]
  while (q.length) {
    const p = q.shift()!
    for (const [, dx, dy] of DIRS) {
      const x = p.x + dx, y = p.y + dy
      const k = `${x},${y}`
      if (seen.has(k) || !grid[y] || grid[y][x] === undefined) continue
      if (!walkable(grid[y][x], keys)) continue
      seen.add(k); q.push({ x, y })
    }
  }
  return seen
}

export function nextDir(e: TileEngine, tx: number, ty: number): Direction | null {
  const g = e.state.grid, s = e.state.player
  const underBoulder = (x: number, y: number) => {
    for (let yy = y - 1; yy >= 0; yy--) {
      const t = g[yy][x]
      if (t === Tile.Boulder) return true
      if (t !== Tile.Empty) return false
    }
    return false
  }
  for (const avoid of [true, false]) {
    const prev = new Map<string, [string, Direction]>()
    const start = `${s.x},${s.y}`
    const seen = new Set([start])
    const q: Position[] = [s]
    while (q.length) {
      const p = q.shift()!
      if (p.x === tx && p.y === ty) {
        let k = `${tx},${ty}`, d: Direction | null = null
        while (k !== start) { const [pk, pd] = prev.get(k)!; d = pd; k = pk }
        return d
      }
      for (const [dir, dx, dy] of DIRS) {
        const x = p.x + dx, y = p.y + dy, k = `${x},${y}`
        if (seen.has(k) || !g[y] || g[y][x] === undefined || !walkable(g[y][x], e.state.keys)) continue
        if (avoid && underBoulder(x, y) && !(x === tx && y === ty)) continue
        seen.add(k); prev.set(k, [`${p.x},${p.y}`, dir]); q.push({ x, y })
      }
    }
  }
  return null
}

export function gridToText(e: TileEngine): string {
  const ch: Record<number, string> = {
    [Tile.Empty]: ' ', [Tile.Dirt]: '.', [Tile.Wall]: '#', [Tile.Boulder]: 'O', [Tile.RedDiamond]: 'R',
    [Tile.PurpleDiamond]: 'P', [Tile.Chest]: 'C', [Tile.DoorClosed]: 'D', [Tile.DoorOpen]: 'd',
    [Tile.Checkpoint]: 'K', [Tile.Spikes]: '^', [Tile.Player]: '@', [Tile.Fire]: 'F',
    [Tile.PressurePlate]: 'S', [Tile.Gate]: 'G', [Tile.GateOpen]: 'g', [Tile.Key]: 'k', [Tile.LockedDoor]: 'L',
    [Tile.ChestRed]: 'Q', [Tile.ChestOpen]: 'c', [Tile.Lever]: 'V', [Tile.LeverOn]: 'v',
    [Tile.BlueDoor]: 'B', [Tile.BlueDoorOpen]: '_', [Tile.OrangeDoor]: 'X', [Tile.OrangeDoorOpen]: 'b', [Tile.SpikeTrap]: 'T', [Tile.Vent]: 'Z',
  }
  return e.state.grid.map(r => r.map(t => ch[t] ?? '?').join('')).join('\n')
}

/** Play a level by its plan. Returns the engine and an error string ('' on success). */
export function playLevel(level: LevelDef, plan: Step[]): { engine: TileEngine; error: string } {
  const e = new TileEngine(level)
  playLevel.trace = []
  const fail = (msg: string) => ({ engine: e, error: `${level.id}: ${msg}\n${gridToText(e)}` })
  const traps = new Set([...find(level, 'T'), ...find(level, 'Z')].map(([x, y]) => `${x},${y}`))
  const isTrap = (x: number, y: number) => traps.has(`${x},${y}`)
  let trapError = ''
  const doMove = (d: Direction) => {
    playLevel.trace.push(d)
    const [, dx, dy] = DIRS.find(r => r[0] === d)!
    const dest = { x: e.state.player.x + dx, y: e.state.player.y + dy }
    // wait (like a player would) while the destination is, or is about to be, lethal
    let waited = 0
    while (isTrap(dest.x, dest.y) && e.isCellLethalWithin(dest.x, dest.y, STEP_MS + 50)) {
      if (waited >= WAIT_CAP_MS) { trapError = `waited ${WAIT_CAP_MS} ms for trap cell ${dest.x},${dest.y}`; return false }
      e.tick(WAIT_SLICE_MS); waited += WAIT_SLICE_MS
    }
    e.requestMove(d)
    e.tick(STEP_MS)
    return e.state.deaths === 0
  }
  for (const [i, step] of plan.entries()) {
    if ('use' in step) {
      const [ux, uy] = step.use
      const sides: [number, number, Direction][] = [[ux - 1, uy, 'right'], [ux + 1, uy, 'left'], [ux, uy - 1, 'down'], [ux, uy + 1, 'up']]
      let used = false
      for (const [sx, sy, d] of sides) {
        const t = e.state.grid[sy]?.[sx]
        if (isTrap(sx, sy)) continue
        if (t === undefined || !walkable(t, e.state.keys) && !(e.state.player.x === sx && e.state.player.y === sy)) continue
        const r = playLevel.walk(e, sx, sy, doMove)
        if (r !== 'ok') continue
        if (!doMove(d)) return fail(trapError || `died using ${ux},${uy}`)
        used = true
        break
      }
      if (!used) return fail(`step ${i}: could not reach a side of ${ux},${uy}`)
    } else if ('moves' in step) {
      for (const m of step.moves) if (!doMove(LETTER[m])) return fail(trapError || `died during step ${i} (moves ${step.moves})`)
    } else {
      const [tx, ty] = step.to
      if (isTrap(tx, ty)) return fail(`step ${i}: target ${tx},${ty} is a trap cell`)
      for (let n = 0; ; n++) {
        if (e.state.status === 'complete') break
        const p = e.state.player
        if (p.x === tx && p.y === ty) break
        if (n > 400) return fail(`step ${i}: gave up walking to ${tx},${ty}`)
        const d = nextDir(e, tx, ty)
        if (!d) return fail(`step ${i}: no path to ${tx},${ty} from ${p.x},${p.y}`)
        if (!doMove(d)) return fail(trapError || `died during step ${i} walking to ${tx},${ty}`)
      }
    }
    // let boulders settle a little between steps, as a player would pause
    for (let t = 0; t < 4; t++) e.tick(STEP_MS)
    if (e.state.deaths > 0) return fail(`died after step ${i}`)
    if (e.state.status !== 'complete' && isTrap(e.state.player.x, e.state.player.y)) return fail(`step ${i}: stopped on a trap cell ${e.state.player.x},${e.state.player.y}`)
  }
  if (e.state.status !== 'complete') return fail(`plan ended without reaching the exit (red ${e.state.red})`)
  return { engine: e, error: '' }
}

/** Every move the last playLevel() call made (for replaying in a browser). */
playLevel.trace = [] as Direction[]

/** Walk to (tx,ty) on the live grid. Returns 'ok', 'nopath' or 'died'. */
playLevel.walk = function (e: TileEngine, tx: number, ty: number, doMove: (d: Direction) => boolean): string {
  for (let n = 0; n <= 400; n++) {
    const p = e.state.player
    if (p.x === tx && p.y === ty) return 'ok'
    const d = nextDir(e, tx, ty)
    if (!d) return 'nopath'
    if (!doMove(d)) return 'died'
  }
  return 'nopath'
}

export function find(level: LevelDef, ch: string): [number, number][] {
  const out: [number, number][] = []
  level.grid.forEach((row, y) => [...row].forEach((c, x) => { if (c === ch) out.push([x, y]) }))
  return out
}
