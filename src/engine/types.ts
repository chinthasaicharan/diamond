// ─── Tile enum ───────────────────────────────────────────────────────────────
export enum Tile {
  Empty         = 0,
  Dirt          = 1,
  Wall          = 2,
  Boulder       = 3,
  RedDiamond    = 4,
  PurpleDiamond = 5,
  Chest         = 6,
  DoorClosed    = 7,
  DoorOpen      = 8,
  Checkpoint    = 9,
  Spikes        = 10,
  Player        = 11,
  Fire          = 12,
  PressurePlate = 13,
  Gate          = 14,   // closed portcullis, opened while every pressure plate holds a boulder
  GateOpen      = 15,
  Key           = 16,
  LockedDoor    = 17,   // consumes one key
  ChestOpen     = 18,   // an opened chest; walkable
  ChestRed      = 19,   // chest holding a red diamond (Chest holds a key)
  Lever         = 20,   // bump to flip every lever in the level
  LeverOn       = 21,
  BlueDoor      = 22,   // closed while levers are off
  BlueDoorOpen  = 23,
  OrangeDoor    = 24,   // closed while levers are on
  OrangeDoorOpen = 25,
  SpikeTrap     = 26,   // timed trap: arms when stepped on, slams down after a warning
  Vent          = 27,   // fire vent on a fixed on/off cycle
}

// ─── World / content types ────────────────────────────────────────────────────
export type WorldId = 'angkor' | 'bavaria' | 'tibet'

export interface LevelDef {
  id: string
  world: WorldId
  title: string
  grid: string[]
  required: number
  unlocksEntryId: string
  hint?: string          // shown when the level starts
}

export interface ProfileEntry {
  id: string
  world: WorldId
  kind: 'identity' | 'social' | 'project' | 'job' | 'achievement'
  title: string
  body: string
  link?: string
  unlockedByLevelId: string
}

// ─── Engine state ─────────────────────────────────────────────────────────────
export interface Position { x: number; y: number }

export interface EngineState {
  grid: Tile[][]
  player: Position
  respawn: Position
  red: number
  purple: number
  hearts: number
  doorOpen: boolean
  status: 'playing' | 'dead' | 'complete'
  elapsedMs: number
  deaths: number
  activatedPlates: Set<string>   // plates currently held down by a boulder
  keys: number
  gatesOpen: boolean
  leversOn: boolean
  // boulderKilled: set true for one tick when a falling boulder crushes the player
  // so the level scene can play the fall animation before resetting
  boulderKilledThisTick: boolean
  // Cells ("x,y") a boulder fell into during the latest gravity step (for smooth rendering
  // and so only a falling boulder can crush the explorer)
  fallingBoulders: Set<string>
  // 0..1 progress through the current gravity step (for interpolating falling boulders)
  gravityProgress: number
  // Exit gems needed (levelDef.required), so the HUD/renderer can show how many remain
  required: number
  // True for one tick when a spike trap or fire vent kills the player
  trapKilledThisTick: boolean
  // Current phase of every trap cell ("x,y"); t is 0..1 progress through the phase
  traps: Map<string, TrapInfo>
}

export interface TrapInfo {
  kind: 'spikes' | 'vent'
  phase: string   // spikes: idle|warn|down|retract; vent: off|warn|on
  t: number
}

export type Direction = 'up' | 'down' | 'left' | 'right'

export type MoveResult =
  | { kind: 'moved' }
  | { kind: 'blocked' }
  | { kind: 'dug' }
  | { kind: 'pushed' }
  | { kind: 'collected'; tile: Tile }
  | { kind: 'entered_door' }
  | { kind: 'unlocked' }
  | { kind: 'opened'; contents: 'key' | 'red' }
  | { kind: 'toggled'; on: boolean }
  | { kind: 'killed' }
  | { kind: 'exit_locked'; remaining: number }

// ─── Persistence types ────────────────────────────────────────────────────────
export interface ScoreRecord {
  levelId: string
  score: number
  diamonds: number
  deaths: number
  seconds: number
  at: string    // ISO timestamp
}

export interface SaveState {
  version: 1
  unlockedEntries: string[]
  bestScores: Record<string, number>
  scoreHistory: ScoreRecord[]
}

export const DEFAULT_SAVE_STATE: SaveState = {
  version: 1,
  unlockedEntries: [],
  bestScores: {},
  scoreHistory: [],
}

// ─── Rendering helpers ────────────────────────────────────────────────────────
export interface Rect { x: number; y: number; w: number; h: number }

// ─── Scene interface ──────────────────────────────────────────────────────────
export interface Scene {
  enter(): void
  update(dt: number): void
  render(ctx: CanvasRenderingContext2D, w: number, h: number): void
  exit(): void
}
