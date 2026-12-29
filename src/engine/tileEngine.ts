import { Tile } from './types'
import type { LevelDef, EngineState, Direction, MoveResult, Position, TrapInfo } from './types'
import { parseGrid } from './levelLoader'

const HEARTS_START = 3
/** Time for a boulder to fall one cell. */
export const GRAVITY_STEP_MS = 140
/** Time the player can stand directly under a resting boulder before it crushes them. */
export const BOULDER_HOLD_KILL_MS = 1500

// Timed traps
export const SPIKE_WARN_MS = 450
export const SPIKE_DOWN_MS = 350
export const SPIKE_RETRACT_MS = 350
export const VENT_OFF_MS = 1800
export const VENT_WARN_MS = 400
export const VENT_ON_MS = 900
const VENT_CYCLE_MS = VENT_OFF_MS + VENT_WARN_MS + VENT_ON_MS
/** Longest slice of time the trap logic advances at once, so a big dt cannot skip a lethal window. */
const TRAP_SLICE_MS = 50

export type VentPhase = 'off' | 'warn' | 'on'

/** Phase of the vent at (x, y) at engine time elapsedMs, and time left in that phase. */
export function ventPhaseAt(x: number, y: number, elapsedMs: number): { phase: VentPhase; remainingMs: number } {
  const offset = ((x * 3 + y * 5) % 4) * 700
  const local = (((elapsedMs + offset) % VENT_CYCLE_MS) + VENT_CYCLE_MS) % VENT_CYCLE_MS
  if (local < VENT_OFF_MS) return { phase: 'off', remainingMs: VENT_OFF_MS - local }
  if (local < VENT_OFF_MS + VENT_WARN_MS) return { phase: 'warn', remainingMs: VENT_OFF_MS + VENT_WARN_MS - local }
  return { phase: 'on', remainingMs: VENT_CYCLE_MS - local }
}

type SpikePhase = 'idle' | 'warn' | 'down' | 'retract'
interface SpikeCell { phase: SpikePhase; since: number }
const SPIKE_DURATION: Record<SpikePhase, number> = {
  idle: Infinity, warn: SPIKE_WARN_MS, down: SPIKE_DOWN_MS, retract: SPIKE_RETRACT_MS,
}
const SPIKE_NEXT: Record<SpikePhase, SpikePhase> = { idle: 'idle', warn: 'down', down: 'retract', retract: 'idle' }

function findPlayer(grid: Tile[][]): Position {
  for (let y = 0; y < grid.length; y++)
    for (let x = 0; x < grid[y].length; x++)
      if (grid[y][x] === Tile.Player) return { x, y }
  throw new Error('No player tile in grid')
}

/** Tiles that persist under movable objects (player, boulders). */
function isFloorFeature(t: Tile) {
  return t === Tile.PressurePlate || t === Tile.Checkpoint || t === Tile.Gate || t === Tile.GateOpen ||
    t === Tile.BlueDoor || t === Tile.BlueDoorOpen || t === Tile.OrangeDoor || t === Tile.OrangeDoorOpen ||
    t === Tile.SpikeTrap || t === Tile.Vent
}

const isBlue = (t: Tile) => t === Tile.BlueDoor || t === Tile.BlueDoorOpen
const isOrange = (t: Tile) => t === Tile.OrangeDoor || t === Tile.OrangeDoorOpen

/** Cells a boulder can move into (pushed or falling). Fire is put out by a boulder. */
function boulderCanEnter(t: Tile) {
  return t === Tile.Empty || t === Tile.PressurePlate || t === Tile.Fire
}

export class TileEngine {
  private _state: EngineState
  private _levelDef: LevelDef
  private _floor: Tile[][]
  private _plates: Position[] = []
  private _gates: Position[] = []
  private _gravityAcc = 0
  private _underBoulderMs = 0
  private _spikes = new Map<string, SpikeCell>()
  private _vents: Position[] = []

  constructor(level: LevelDef) {
    this._levelDef = level
    const grid = parseGrid(level.grid)
    const player = findPlayer(grid)
    this._floor = grid.map(row => row.map(t => (isFloorFeature(t) ? t : Tile.Empty)))
    for (let y = 0; y < grid.length; y++)
      for (let x = 0; x < grid[y].length; x++) {
        if (grid[y][x] === Tile.PressurePlate) this._plates.push({ x, y })
        if (grid[y][x] === Tile.Gate || grid[y][x] === Tile.GateOpen) this._gates.push({ x, y })
        if (grid[y][x] === Tile.SpikeTrap) this._spikes.set(`${x},${y}`, { phase: 'idle', since: 0 })
        if (grid[y][x] === Tile.Vent) this._vents.push({ x, y })
      }
    this._state = {
      grid,
      player,
      respawn: { ...player },
      red: 0,
      purple: 0,
      hearts: HEARTS_START,
      doorOpen: false,
      status: 'playing',
      elapsedMs: 0,
      deaths: 0,
      activatedPlates: new Set<string>(),
      keys: 0,
      gatesOpen: false,
      leversOn: false,
      boulderKilledThisTick: false,
      fallingBoulders: new Set<string>(),
      gravityProgress: 0,
      required: level.required,
      trapKilledThisTick: false,
      traps: new Map<string, TrapInfo>(),
    }
    this._refreshTraps()
    this._updatePlates()
    this._evaluateDoor()
  }

  get state(): EngineState { return this._state }

  /** What a cell shows once whatever stood on it leaves. */
  private _floorAt(x: number, y: number): Tile {
    const f = this._floor[y][x]
    if (f === Tile.Gate || f === Tile.GateOpen) return this._state.gatesOpen ? Tile.GateOpen : Tile.Gate
    if (isBlue(f)) return this._state.leversOn ? Tile.BlueDoorOpen : Tile.BlueDoor
    if (isOrange(f)) return this._state.leversOn ? Tile.OrangeDoor : Tile.OrangeDoorOpen
    return f
  }

  // ── requestMove ────────────────────────────────────────────────────────────
  requestMove(dir: Direction): MoveResult {
    if (this._state.status !== 'playing') return { kind: 'blocked' }

    const { x, y } = this._state.player
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0
    const dy = dir === 'down'  ? 1 : dir === 'up'   ? -1 : 0
    const nx = x + dx, ny = y + dy

    const grid = this._state.grid
    if (ny < 0 || ny >= grid.length || nx < 0 || nx >= grid[0].length)
      return { kind: 'blocked' }

    const target = grid[ny][nx]

    switch (target) {
      case Tile.Empty:
      case Tile.PressurePlate:
      case Tile.GateOpen:
      case Tile.ChestOpen:
      case Tile.BlueDoorOpen:
      case Tile.OrangeDoorOpen:
        this._movePlayer(x, y, nx, ny)
        return { kind: 'moved' }

      case Tile.SpikeTrap: {
        const cell = this._spikes.get(`${nx},${ny}`)!
        if (cell.phase === 'down') { this._killPlayer(); return { kind: 'killed' } }
        if (cell.phase === 'idle') { cell.phase = 'warn'; cell.since = this._state.elapsedMs }
        this._movePlayer(x, y, nx, ny)
        this._refreshTraps()
        return { kind: 'moved' }
      }

      case Tile.Vent:
        if (ventPhaseAt(nx, ny, this._state.elapsedMs).phase === 'on') {
          this._killPlayer()
          return { kind: 'killed' }
        }
        this._movePlayer(x, y, nx, ny)
        return { kind: 'moved' }

      case Tile.DoorClosed:
        return { kind: 'exit_locked', remaining: Math.max(0, this._levelDef.required - this._state.red) }

      case Tile.Chest:
      case Tile.ChestRed: {
        // Opening a chest takes a turn; the explorer stays put
        grid[ny][nx] = Tile.ChestOpen
        this._floor[ny][nx] = Tile.ChestOpen
        if (target === Tile.Chest) {
          this._state.keys++
          return { kind: 'opened', contents: 'key' }
        }
        this._state.red++
        this._evaluateDoor()
        return { kind: 'opened', contents: 'red' }
      }

      case Tile.Lever:
      case Tile.LeverOn:
        this._toggleLevers()
        return { kind: 'toggled', on: this._state.leversOn }

      case Tile.Checkpoint:
        this._state.respawn = { x: nx, y: ny }
        this._movePlayer(x, y, nx, ny)
        return { kind: 'moved' }

      case Tile.Dirt:
        this._movePlayer(x, y, nx, ny)
        return { kind: 'dug' }

      case Tile.Boulder: {
        if (dy !== 0) return { kind: 'blocked' }          // horizontal pushes only
        const bx = nx + dx
        if (bx < 0 || bx >= grid[0].length) return { kind: 'blocked' }
        if (!boulderCanEnter(grid[ny][bx])) return { kind: 'blocked' }
        grid[ny][bx] = Tile.Boulder                       // fire under it is put out
        this._movePlayer(x, y, nx, ny)
        this._updatePlates()
        return { kind: 'pushed' }
      }

      case Tile.RedDiamond:
        this._movePlayer(x, y, nx, ny)
        this._state.red++
        this._evaluateDoor()
        return { kind: 'collected', tile: Tile.RedDiamond }

      case Tile.PurpleDiamond:
        this._movePlayer(x, y, nx, ny)
        this._state.purple++
        return { kind: 'collected', tile: target }

      case Tile.Key:
        this._movePlayer(x, y, nx, ny)
        this._state.keys++
        return { kind: 'collected', tile: Tile.Key }

      case Tile.LockedDoor:
        if (this._state.keys <= 0) return { kind: 'blocked' }
        this._state.keys--
        this._movePlayer(x, y, nx, ny)
        return { kind: 'unlocked' }

      case Tile.DoorOpen:
        this._state.status = 'complete'
        return { kind: 'entered_door' }

      case Tile.Spikes:
      case Tile.Fire:
        this._killPlayer()
        return { kind: 'killed' }

      default:   // Wall, Gate
        return { kind: 'blocked' }
    }
  }

  // ── tick ────────────────────────────────────────────────────────────────────
  tick(dtMs: number): EngineState {
    if (this._state.status !== 'playing') return this._state
    this._state.boulderKilledThisTick = false
    this._state.trapKilledThisTick = false
    this._advanceTraps(dtMs)
    if (this._state.status !== 'playing') return this._state
    this._gravityAcc += dtMs
    let steps = 0
    while (this._gravityAcc >= GRAVITY_STEP_MS && steps < 3 && this._state.status === 'playing') {
      this._gravityAcc -= GRAVITY_STEP_MS
      this._applyGravity()
      steps++
    }
    if (steps === 3) this._gravityAcc = 0
    this._state.gravityProgress = Math.min(1, this._gravityAcc / GRAVITY_STEP_MS)
    if (this._state.status === 'playing') this._advanceUnderBoulder(dtMs)
    return this._state
  }

  private _isUnderBoulder(): boolean {
    const { x, y } = this._state.player
    return y > 0 && this._state.grid[y - 1][x] === Tile.Boulder
  }

  private _advanceUnderBoulder(dtMs: number) {
    if (!this._isUnderBoulder()) {
      this._underBoulderMs = 0
      return
    }
    this._underBoulderMs += dtMs
    if (this._underBoulderMs < BOULDER_HOLD_KILL_MS) return
    const { x, y } = this._state.player
    const grid = this._state.grid
    this._killPlayer()
    if (boulderCanEnter(grid[y][x])) {
      grid[y][x] = Tile.Boulder
      grid[y - 1][x] = this._floorAt(x, y - 1)
      this._state.fallingBoulders.add(`${x},${y}`)
      this._updatePlates()
    }
    this._state.boulderKilledThisTick = true
  }

  // ── Timed traps ────────────────────────────────────────────────────────────
  private _advanceTraps(dtMs: number) {
    const st = this._state
    let left = dtMs
    while (left > 0 && st.status === 'playing') {
      const step = Math.min(TRAP_SLICE_MS, left)
      left -= step
      st.elapsedMs += step
      for (const cell of this._spikes.values()) {
        while (cell.phase !== 'idle' && st.elapsedMs >= cell.since + SPIKE_DURATION[cell.phase]) {
          cell.since += SPIKE_DURATION[cell.phase]
          cell.phase = SPIKE_NEXT[cell.phase]
        }
      }
      const { x, y } = st.player
      const spike = this._spikes.get(`${x},${y}`)
      const lethal = (spike !== undefined && spike.phase === 'down') ||
        (this._floor[y][x] === Tile.Vent && ventPhaseAt(x, y, st.elapsedMs).phase === 'on')
      if (lethal) {
        this._killPlayer()
        st.trapKilledThisTick = true
      }
    }
    if (left > 0) st.elapsedMs += left   // dead: keep the clock moving
    this._refreshTraps()
  }

  private _refreshTraps() {
    const traps = this._state.traps
    const now = this._state.elapsedMs
    for (const [key, cell] of this._spikes) {
      const dur = SPIKE_DURATION[cell.phase]
      traps.set(key, {
        kind: 'spikes', phase: cell.phase,
        t: cell.phase === 'idle' ? 0 : Math.min(1, Math.max(0, (now - cell.since) / dur)),
      })
    }
    for (const v of this._vents) {
      const { phase, remainingMs } = ventPhaseAt(v.x, v.y, now)
      const dur = phase === 'off' ? VENT_OFF_MS : phase === 'warn' ? VENT_WARN_MS : VENT_ON_MS
      traps.set(`${v.x},${v.y}`, { kind: 'vent', phase, t: 1 - remainingMs / dur })
    }
  }

  /** True if standing on (x, y) at any moment in [now, now + ms] would kill the player. */
  isCellLethalWithin(x: number, y: number, ms: number): boolean {
    const now = this._state.elapsedMs
    const cell = this._spikes.get(`${x},${y}`)
    if (cell) {
      if (cell.phase === 'down') return true
      if (cell.phase === 'retract') return false
      const downStart = cell.phase === 'warn' ? cell.since + SPIKE_WARN_MS : now + SPIKE_WARN_MS
      return now + ms >= downStart
    }
    if (this._floor[y]?.[x] === Tile.Vent) {
      const { phase, remainingMs } = ventPhaseAt(x, y, now)
      if (phase === 'on') return true
      return ms >= remainingMs + (phase === 'off' ? VENT_WARN_MS : 0)
    }
    return false
  }

  // ── Gravity ────────────────────────────────────────────────────────────────
  private _applyGravity() {
    const grid = this._state.grid
    const rows = grid.length
    const cols = grid[0].length
    const wasFalling = this._state.fallingBoulders
    const nowFalling = new Set<string>()
    let moved = false

    // Bottom-up so a column of boulders moves together, one cell per step
    for (let y = rows - 2; y >= 0; y--) {
      for (let x = 0; x < cols; x++) {
        if (grid[y][x] !== Tile.Boulder) continue
        const below = grid[y + 1][x]
        if (boulderCanEnter(below)) {
          grid[y + 1][x] = Tile.Boulder
          grid[y][x] = this._floorAt(x, y)
          nowFalling.add(`${x},${y + 1}`)
          moved = true
        } else if (below === Tile.Player && wasFalling.has(`${x},${y}`)) {
          // Only a falling boulder crushes; a resting one just sits on the explorer's head.
          this._killPlayer()
          if (boulderCanEnter(grid[y + 1][x])) {
            grid[y + 1][x] = Tile.Boulder
            grid[y][x] = this._floorAt(x, y)
            nowFalling.add(`${x},${y + 1}`)
            moved = true
          }
          this._state.boulderKilledThisTick = true
        }
      }
    }
    this._state.fallingBoulders = nowFalling
    if (moved) this._updatePlates()
  }

  // ── Plates & gates ─────────────────────────────────────────────────────────
  private _updatePlates() {
    const grid = this._state.grid
    const held = new Set<string>()
    for (const p of this._plates) if (grid[p.y][p.x] === Tile.Boulder) held.add(`${p.x},${p.y}`)
    this._state.activatedPlates = held
    const open = this._plates.length > 0 && held.size === this._plates.length
    if (open === this._state.gatesOpen) return
    this._state.gatesOpen = open
    for (const g of this._gates) {
      const t = grid[g.y][g.x]
      if (t === Tile.Gate || t === Tile.GateOpen) grid[g.y][g.x] = open ? Tile.GateOpen : Tile.Gate
    }
  }

  // ── Levers & coloured doors ────────────────────────────────────────────────
  private _toggleLevers() {
    const on = !this._state.leversOn
    this._state.leversOn = on
    const grid = this._state.grid
    for (let y = 0; y < grid.length; y++)
      for (let x = 0; x < grid[y].length; x++) {
        const t = grid[y][x]
        if (t === Tile.Lever || t === Tile.LeverOn) grid[y][x] = on ? Tile.LeverOn : Tile.Lever
        else if (isBlue(t) || isOrange(t)) grid[y][x] = this._floorAt(x, y)
        // A door cell occupied by the explorer or a boulder updates when it is vacated
      }
  }

  // ── Exit door ──────────────────────────────────────────────────────────────
  private _evaluateDoor() {
    const open = this._state.red >= this._levelDef.required
    if (open === this._state.doorOpen) return
    this._state.doorOpen = open
    for (const row of this._state.grid)
      for (let x = 0; x < row.length; x++) {
        if (open && row[x] === Tile.DoorClosed) row[x] = Tile.DoorOpen
        else if (!open && row[x] === Tile.DoorOpen) row[x] = Tile.DoorClosed
      }
  }

  // ── Kill ───────────────────────────────────────────────────────────────────
  private _killPlayer() {
    this._state.hearts--
    this._state.deaths++
    this._underBoulderMs = 0
    const { x, y } = this._state.player
    this._state.grid[y][x] = this._floorAt(x, y)

    if (this._state.hearts <= 0) {
      this._state.status = 'dead'
    } else {
      const { x: rx, y: ry } = this._state.respawn
      this._state.grid[ry][rx] = Tile.Player
      this._state.player = { x: rx, y: ry }
    }
  }

  private _movePlayer(fx: number, fy: number, tx: number, ty: number) {
    this._underBoulderMs = 0
    this._state.grid[ty][tx] = Tile.Player
    this._state.grid[fy][fx] = this._floorAt(fx, fy)
    this._state.player = { x: tx, y: ty }
  }
}

export function computeScore(diamonds: number, seconds: number, deaths: number): number {
  return Math.max(0, diamonds * 100 + Math.max(0, 1000 - seconds * 5) - deaths * 250)
}
