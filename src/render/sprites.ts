/**
 * sprites.ts: public draw API for all game art.
 *
 * Every sprite is pixel art: a 16x16 map (16 strings of 16 chars, '.' transparent, other
 * letters index a fixed per-world palette) baked once by pixel/core.ts into a 16x16
 * offscreen canvas and drawn scaled with imageSmoothingEnabled = false. Moving sprites
 * are positioned with snapPx so they stay on the pixel grid. Maps live in ./pixel/*.
 */

import type { WorldId } from '../engine/types'
import { drawFloor, drawCover } from './pixel/floor'
import { drawPlayerPix } from './pixel/player'
import { drawPixelParticle, drawPickaxePix, drawCrackPix } from './pixel/fx'
import {
  boulderSprite, gemSprite, chestSprite, chestHintSprite, exitDoorSprite, lockedDoorSprite,
  checkpointSprite, spikesSprite, fireSprite, keySprite, leverSprite, switchDoorSprite,
  plateSprite, gateSprite, letterSprite,
} from './pixel/objects'
import { drawWallPix, WALL_N, WALL_E, WALL_S, WALL_W, WALL_NE, WALL_SE, WALL_SW, WALL_NW, WALL_DIAG_ALL } from './pixel/walls'

// ─── Stable grid coordinates for texture noise ───────────────────────────────
// Sprites receive screen pixels; the renderer tells us where grid (0,0) is on screen
// so per-tile texture variation stays fixed to the map while the camera scrolls.
let _originX = 0, _originY = 0
export function setTileOrigin(x: number, y: number) { _originX = x; _originY = y }
function gridOf(x: number, y: number, ts: number): [number, number] {
  return [Math.round((x - _originX) / ts), Math.round((y - _originY) / ts)]
}

// ═══════════════════════════════════════════════════════════════════════════════
//  FLOOR / DIRT — pixel-art maps live in ./pixel (floor.ts)
// ═══════════════════════════════════════════════════════════════════════════════
export function drawEmpty(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  const [gx, gy] = gridOf(x, y, ts)
  drawFloor(c, x, y, ts, world, gx, gy)
}

/** Diggable cover (bush / rubble / snow drift) on top of the floor. */
export function drawDirt(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  const [gx, gy] = gridOf(x, y, ts)
  drawFloor(c, x, y, ts, world, gx, gy)
  drawCover(c, x, y, ts, world, gx, gy)
}

export { WALL_N, WALL_E, WALL_S, WALL_W, WALL_NE, WALL_SE, WALL_SW, WALL_NW }

// ═══════════════════════════════════════════════════════════════════════════════
//  WALL — autotiled 16x16 pixel cells (see ./pixel/walls.ts). The renderer paints
//  the whole map onto a native-resolution layer; this per-tile path is used for the
//  scrolling menu background and as a fallback.
// ═══════════════════════════════════════════════════════════════════════════════
export function drawWall(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId,
  mask = WALL_N | WALL_E | WALL_S | WALL_W, _t = 0, diag = WALL_DIAG_ALL
) {
  const [gx, gy] = gridOf(x, y, ts)
  drawWallPix(c, x, y, ts, world, mask, diag, gx, gy)
}

// ═══════════════════════════════════════════════════════════════════════════════
//  OBJECT TILES — 16x16 pixel maps live in ./pixel/objects.ts
// ═══════════════════════════════════════════════════════════════════════════════
export function drawGate(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, open: boolean) {
  drawEmpty(c, x, y, ts, world)
  gateSprite(c, x, y, ts, world, open)
}

export function drawKey(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, t = 0) {
  drawEmpty(c, x, y, ts, world)
  const [gx, gy] = gridOf(x, y, ts)
  keySprite(c, x, y, ts, world, t, gx, gy)
}

export function drawLockedDoor(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  lockedDoorSprite(c, x, y, ts, world)
}

export function drawBoulder(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  world: WorldId,
  animState: 'idle' | 'falling' | 'rolling' = 'idle',
  _frame = 0
) {
  boulderSprite(c, x, y, ts, world, animState === 'falling')
}

export function drawPurpleDiamond(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  world: WorldId, t = 0
) {
  const [gx, gy] = gridOf(x, y, ts)
  gemSprite(c, x, y, ts, world, 'purple', t, gx, gy)
}

export function drawRedDiamond(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  world: WorldId, t = 0
) {
  const [gx, gy] = gridOf(x, y, ts)
  gemSprite(c, x, y, ts, world, 'red', t, gx, gy)
}

export function drawChest(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  chestSprite(c, x, y, ts, world, false)
}

export function drawLetter(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  letterSprite(c, x, y, ts, world)
}

/** Contents hint floating above a closed chest: a small key or a red diamond. */
export function drawChestBadge(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  contents: 'key' | 'red', t = 0, world: WorldId = 'angkor'
) {
  chestHintSprite(c, x, y, ts, world, contents, t)
}

export function drawChestOpen(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  drawEmpty(c, x, y, ts, world)
  chestSprite(c, x, y, ts, world, true)
}

export function drawDoorClosed(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  exitDoorSprite(c, x, y, ts, world, false, 0)
}

export function drawDoorOpen(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, t = 0) {
  exitDoorSprite(c, x, y, ts, world, true, t)
}

export function drawPressurePlate(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  world: WorldId, activated: boolean
) {
  drawEmpty(c, x, y, ts, world)
  plateSprite(c, x, y, ts, world, activated)
}

export function drawCheckpoint(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, t = 0, active = false) {
  checkpointSprite(c, x, y, ts, world, active, t)
}

export function drawSpikes(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId) {
  drawEmpty(c, x, y, ts, world)
  spikesSprite(c, x, y, ts, world)
}

export function drawFire(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, t = 0) {
  const [gx, gy] = gridOf(x, y, ts)
  fireSprite(c, x, y, ts, world, t, gx, gy)
}

export function drawLever(c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, on: boolean) {
  drawEmpty(c, x, y, ts, world)
  leverSprite(c, x, y, ts, world, on)
}

/** Blue / orange switch doors. Closed = solid slab; open = corner brackets, floor visible. */
export function drawSwitchDoor(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId,
  color: 'blue' | 'orange', open: boolean
) {
  drawEmpty(c, x, y, ts, world)
  switchDoorSprite(c, x, y, ts, world, color, open)
}

// ═══════════════════════════════════════════════════════════════════════════════
//  PLAYER + FX — 16x16 pixel maps live in ./pixel/player.ts and ./pixel/fx.ts
// ═══════════════════════════════════════════════════════════════════════════════
export function drawPlayer(
  c: CanvasRenderingContext2D,
  x: number, y: number, ts: number,
  dir: 0 | 1 = 0,
  animState: 'idle' | 'walk' | 'run' | 'dig' | 'push' | 'fall' = 'idle',
  frame = 0
) {
  drawPlayerPix(c, x, y, ts, dir, animState, frame)
}

/** Square pixel particle (dust / leaf / snow). Pass `ts` to snap to the pixel grid. */
export function drawLeafParticle(
  c: CanvasRenderingContext2D,
  x: number, y: number, size: number, alpha: number, color: string, ts = 16
) {
  drawPixelParticle(c, x, y, size, alpha, color, ts)
}

/** Pickaxe swing overlay for the mining animation: 0 = raised, 1 = mid-swing, 2 = impact. */
export function drawPickaxeSwing(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, frame: 0 | 1 | 2 | number
) {
  drawPickaxePix(c, x, y, ts, frame)
}

/** Crack overlay for a block being mined: 0 = hairline, 1 = medium, 2 = shattering. */
export function drawCrackStage(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, stage: 0 | 1 | 2 | number
) {
  drawCrackPix(c, x, y, ts, stage)
}
