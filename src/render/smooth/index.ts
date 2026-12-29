import { Tile } from '../../engine/types'
import type { WorldId } from '../../engine/types'
import { atlas, frameOf } from './atlas'
import type { SpriteAtlas } from './atlas'
import { KINDS } from './objects'
import { drawTerrainTile, paintFloor, terrainVariant } from './terrain'

export interface TileCtx {
  gx: number
  gy: number
  /** this checkpoint is the current respawn point */
  respawn?: boolean
  /** this pressure plate currently holds a boulder */
  activated?: boolean
  /** timed-trap phase from state.traps (spikes: idle|warn|down|retract, vent: off|warn|on) */
  trap?: string
}

export interface SpriteRef { kind: string; frame: number }

/** Map a tile to its object kind (null = plain floor / cover / wall handled elsewhere). */
export function kindOf(tile: Tile, info: Pick<TileCtx, 'respawn' | 'activated' | 'trap'> = {}): string | null {
  switch (tile) {
    case Tile.Boulder: return 'boulder'
    case Tile.RedDiamond: return 'gemBlue'
    case Tile.PurpleDiamond: return 'gemPurple'
    case Tile.Chest: case Tile.ChestRed: return 'chest'
    case Tile.ChestOpen: return 'chestOpen'
    case Tile.DoorClosed: return 'exitClosed'
    case Tile.DoorOpen: return 'exitOpen'
    case Tile.Checkpoint: return info.respawn ? 'checkOn' : 'checkOff'
    case Tile.Spikes: return 'spikes'
    case Tile.SpikeTrap:
      return info.trap === 'warn' ? 'trapWarn' : info.trap === 'down' ? 'trapDown' : info.trap === 'retract' ? 'trapRetract' : 'trapIdle'
    case Tile.Vent:
      return info.trap === 'warn' ? 'ventWarn' : info.trap === 'on' ? 'ventOn' : 'ventOff'
    case Tile.Fire: return 'fire'
    case Tile.PressurePlate: return info.activated ? 'plateOn' : 'plateOff'
    case Tile.Gate: return 'gateClosed'
    case Tile.GateOpen: return 'gateOpen'
    case Tile.Key: return 'key'
    case Tile.LockedDoor: return 'lockedDoor'
    case Tile.Lever: return 'leverOff'
    case Tile.LeverOn: return 'leverOn'
    case Tile.BlueDoor: return 'blueClosed'
    case Tile.BlueDoorOpen: return 'blueOpen'
    case Tile.OrangeDoor: return 'orangeClosed'
    case Tile.OrangeDoorOpen: return 'orangeOpen'
    default: return null
  }
}

/** Atlas kind and frame index for a tile at animation clock `t`. */
export function frameOfTile(tile: Tile, t: number, info: Pick<TileCtx, 'respawn' | 'activated' | 'trap'> = {}): SpriteRef | null {
  const kind = kindOf(tile, info)
  if (!kind) return null
  const k = KINDS[kind]
  return { kind, frame: k.n > 1 ? frameOf(t, k.n, k.fps) : 0 }
}

const spriteName = (kind: string, frame: number, v: number) =>
  KINDS[kind].floor ? `${kind}:${frame}:${v}` : `${kind}:${frame}`

function bakeSprite(a: SpriteAtlas, kind: string, frame: number, v: number, world: WorldId, ts: number) {
  const k = KINDS[kind]
  const name = spriteName(kind, frame, v)
  if (a.has(name, ts)) return
  a.bake(name, ts, (c, s) => {
    if (k.floor) paintFloor(c, s, world, v)
    k.paint(c, s, world, frame)
  }, k.floor ? {} : { pad: Math.ceil((k.pad ?? 0) * ts) })
}

function bakeKind(a: SpriteAtlas, kind: string, v: number, world: WorldId, ts: number) {
  for (let f = 0; f < KINDS[kind].n; f++) bakeSprite(a, kind, f, v, world, ts)
}

/**
 * Draw one tile: floor (or cover) + object as a single blit. Painters run only on the first
 * request of a (kind, frame, variant) at the current tile size; afterwards it is drawImage only.
 */
export function drawTileSmooth(
  c: CanvasRenderingContext2D, tile: Tile, x: number, y: number, ts: number,
  world: WorldId, t: number, info: TileCtx, a: SpriteAtlas = atlas
) {
  const ref = frameOfTile(tile, t, info)
  if (!ref) {
    drawTerrainTile(c, world, ts, info.gx, info.gy, x, y, tile === Tile.Dirt, a)
    return
  }
  const v = terrainVariant(info.gx, info.gy)
  bakeSprite(a, ref.kind, ref.frame, v, world, ts)
  a.draw(c, spriteName(ref.kind, ref.frame, v), x, y)
  if (tile === Tile.Chest || tile === Tile.ChestRed) {
    // content badge floats above the chest; only the blit position bobs
    const badge = tile === Tile.Chest ? 'badgeKey' : 'badgeGem'
    const f = frameOf(t, KINDS[badge].n, KINDS[badge].fps)
    bakeSprite(a, badge, f, v, world, ts)
    const bob = Math.sin(t * 3 + info.gx * 1.7 + info.gy) * ts * 0.035
    a.draw(c, spriteName(badge, f, v), x, y - ts * 0.42 + bob)
  }
}

/** Object-only boulder for movers (falling or being pushed), transparent background. */
export function drawBoulderSmooth(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number, world: WorldId, falling: boolean,
  a: SpriteAtlas = atlas
) {
  const kind = falling ? 'boulderFall' : 'boulderObj'
  bakeSprite(a, kind, 0, 0, world, ts)
  a.draw(c, spriteName(kind, 0, 0), x, y)
}

/** Bake every sprite kind present in the level (all frames), so play never runs a painter. */
export function warmAtlas(grid: Tile[][], world: WorldId, ts: number, a: SpriteAtlas = atlas) {
  a.use(world, ts)
  const seen = new Set<string>()
  const todo: [string, number][] = []
  const add = (kind: string, v: number) => {
    const key = `${kind}|${v}`
    if (!seen.has(key)) { seen.add(key); todo.push([kind, v]) }
  }
  for (let gy = 0; gy < grid.length; gy++) {
    for (let gx = 0; gx < grid[gy].length; gx++) {
      const tile = grid[gy][gx]
      const v = terrainVariant(gx, gy)
      if (tile === Tile.Boulder) { add('boulder', v); add('boulderObj', 0); add('boulderFall', 0) }
      else if (tile === Tile.Checkpoint) { add('checkOff', v); add('checkOn', v) }
      else if (tile === Tile.PressurePlate) { add('plateOff', v); add('plateOn', v) }
      else if (tile === Tile.Lever || tile === Tile.LeverOn) { add('leverOff', v); add('leverOn', v) }
      else if (tile === Tile.Chest || tile === Tile.ChestRed) { add('chest', v); add('chestOpen', v); add(tile === Tile.Chest ? 'badgeKey' : 'badgeGem', 0) }
      else if (tile === Tile.Gate || tile === Tile.GateOpen) { add('gateClosed', v); add('gateOpen', v) }
      else if (tile === Tile.BlueDoor || tile === Tile.BlueDoorOpen) { add('blueClosed', v); add('blueOpen', v) }
      else if (tile === Tile.OrangeDoor || tile === Tile.OrangeDoorOpen) { add('orangeClosed', v); add('orangeOpen', v) }
      else if (tile === Tile.Vent) { add('ventOff', v); add('ventWarn', v); add('ventOn', v) }
      else if (tile === Tile.SpikeTrap) { add('trapIdle', v); add('trapWarn', v); add('trapDown', v); add('trapRetract', v) }
      else if (tile === Tile.DoorClosed || tile === Tile.DoorOpen) { add('exitClosed', v); add('exitOpen', v) }
      else {
        const kind = kindOf(tile)
        if (kind) add(kind, v)
      }
    }
  }
  for (const [kind, v] of todo) bakeKind(a, kind, v, world, ts)
}
