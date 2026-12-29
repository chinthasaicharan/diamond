import { Tile } from '../engine/types'
import type { EngineState, WorldId } from '../engine/types'
import {
  drawEmpty, drawDirt, drawWall, drawBoulder,
  drawRedDiamond, drawPurpleDiamond, drawChest,
  drawDoorClosed, drawCheckpoint,
  drawSpikes, drawFire, drawPlayer, drawPressurePlate,
  drawGate, drawKey, drawLockedDoor,
  drawLever, drawSwitchDoor, setTileOrigin,
  WALL_N, WALL_E, WALL_S, WALL_W, WALL_NE, WALL_SE, WALL_SW, WALL_NW,
} from './sprites'
import { atlas, defaultCanvasFactory } from './smooth/atlas'
import { drawTerrainTile } from './smooth/terrain'
import { drawTileSmooth, drawBoulderSmooth, warmAtlas } from './smooth'
import { drawExplorer } from './smooth/player'
import type { ExplorerFacing, ExplorerState } from './smooth/animator'
import { paintWallLayer, drawTorchFlame } from './smooth/walls'
import type { WallLayerInfo } from './smooth/walls'

/** Neighbour mask for an autotiled wall; out-of-bounds counts as wall. */
function wallMask(isWall: (x: number, y: number) => boolean, x: number, y: number): number {
  return (isWall(x, y - 1) ? WALL_N : 0) | (isWall(x + 1, y) ? WALL_E : 0) |
         (isWall(x, y + 1) ? WALL_S : 0) | (isWall(x - 1, y) ? WALL_W : 0)
}

/** Diagonal neighbour bits (NE/SE/SW/NW) for inner-corner pixels. */
function wallDiag(isWall: (x: number, y: number) => boolean, x: number, y: number): number {
  return (isWall(x + 1, y - 1) ? WALL_NE : 0) | (isWall(x + 1, y + 1) ? WALL_SE : 0) |
         (isWall(x - 1, y + 1) ? WALL_SW : 0) | (isWall(x - 1, y - 1) ? WALL_NW : 0)
}

// ─── Global animation clock ───────────────────────────────────────────────────
let _globalT = 0
export function tickAnimClock(dt: number) { _globalT += dt }
export function getAnimClock() { return _globalT }

// ─── Player pose (set each frame by LevelScene from ExplorerAnimator) ─────────
export type PlayerAnimState = ExplorerState
export type PlayerFacing = ExplorerFacing

interface PlayerPose {
  facing: PlayerFacing
  state: PlayerAnimState
  frame: number
  phase: number
}
const _pose: PlayerPose = { facing: 'right', state: 'idle', frame: 0, phase: 0 }

export function setPlayerPose(p: PlayerPose) {
  _pose.facing = p.facing
  _pose.state = p.state
  _pose.frame = p.frame
  _pose.phase = p.phase
}

// ─── Renderer class ───────────────────────────────────────────────────────────
export class Renderer {
  private _ctx: CanvasRenderingContext2D
  private _w: number
  private _h: number

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D context')
    this._ctx = ctx
    ctx.imageSmoothingEnabled = false
    this._w = canvas.width
    this._h = canvas.height
  }

  resize(w: number, h: number) {
    this._w = w
    this._h = h
    this._ctx.canvas.width = w
    this._ctx.canvas.height = h
    this._ctx.imageSmoothingEnabled = false   // resetting canvas size clears the flag
  }

  /** Set the logical drawing area without resizing (and clearing) the canvas. */
  setViewport(w: number, h: number) {
    this._w = w
    this._h = h
  }

  clear(color = '#080808') {
    this._ctx.imageSmoothingEnabled = false
    this._ctx.fillStyle = color
    this._ctx.fillRect(0, 0, this._w, this._h)
  }

  get ctx(): CanvasRenderingContext2D { return this._ctx }
  get width(): number { return this._w }
  get height(): number { return this._h }

  // ── Draw an entire level grid ───────────────────────────────────────────────
  /**
   * ox/oy: screen offset of the map (centering + HUD space).
   * Falling boulders are drawn between cells using state.gravityProgress.
   * `pushed` slides one boulder horizontally (offX in tiles, 0 = at rest).
   * When `hidePlayer` is set the Player tile is drawn as floor so the scene can
   * draw the explorer at an interpolated position.
   */
  drawLevel(
    state: EngineState, world: WorldId, tileSize: number, camX: number, camY: number,
    opts: { ox?: number; oy?: number; hidePlayer?: boolean; pushed?: { x: number; y: number; offX: number } | null } = {}
  ) {
    const c = this._ctx
    const grid = state.grid
    const t = _globalT
    const ox = opts.ox ?? 0, oy = opts.oy ?? 0
    const cols = Math.ceil(this._w / tileSize) + 2
    const rows = Math.ceil(this._h / tileSize) + 2
    const y0 = Math.max(0, Math.floor(camY)), x0 = Math.max(0, Math.floor(camX))
    const movers: { x: number; y: number }[] = []
    c.save()
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    setTileOrigin(ox - camX * tileSize, oy - camY * tileSize)
    atlas.use(world, tileSize)
    const wm = this._warm
    if (!wm || wm.grid !== grid || wm.world !== world || wm.ts !== tileSize) {
      warmAtlas(grid, world, tileSize)
      this._warm = { grid, world, ts: tileSize }
    }
    const wallLayer = this._wallLayer(grid, world, tileSize)
    const wx = Math.round(ox - camX * tileSize), wy = Math.round(oy - camY * tileSize)
    this._isWall = (x, y) => y < 0 || y >= grid.length || x < 0 || x >= grid[0].length || grid[y][x] === Tile.Wall

    // Pass 1: static tiles (movers get floor only)
    for (let gy = y0; gy < Math.min(grid.length, y0 + rows); gy++) {
      for (let gx = x0; gx < Math.min(grid[gy].length, x0 + cols); gx++) {
        const tile = grid[gy][gx]
        const sx = wx + gx * tileSize
        const sy = wy + gy * tileSize
        const key = `${gx},${gy}`
        const isPushed = !!opts.pushed && opts.pushed.x === gx && opts.pushed.y === gy && opts.pushed.offX !== 0
        if (tile === Tile.Boulder && (state.fallingBoulders.has(key) || isPushed)) {
          drawTerrainTile(c, world, tileSize, gx, gy, sx, sy, false)
          movers.push({ x: gx, y: gy })
        } else if (tile === Tile.Player && opts.hidePlayer) {
          const trap = state.traps.get(key)
          if (trap) drawTileSmooth(c, trap.kind === 'vent' ? Tile.Vent : Tile.SpikeTrap, sx, sy, tileSize, world, t, { gx, gy, trap: trap.phase })
          else drawTerrainTile(c, world, tileSize, gx, gy, sx, sy, false)
        } else if (tile === Tile.Wall && wallLayer) {
          // drawn from the cached wall layer below
        } else {
          this._drawTile(c, tile, sx, sy, tileSize, world, t, state, gx, gy)
        }
      }
    }

    // Static walls from the cache (drawn after floors so grass/snow overhangs and shadows show)
    if (wallLayer) {
      c.drawImage(wallLayer, wx, wy)
      const torches = this._wallCache?.info.torches
      if (torches) for (const tc of torches) drawTorchFlame(c, wx + tc.x, wy + tc.y, tileSize, t, tc.x * 0.013 + tc.y * 0.007)
    }

    // Pass 2: moving boulders on top, offset back toward where they came from (fractional, smoothed)
    for (const m of movers) {
      let fx = m.x, fy = m.y
      const falling = state.fallingBoulders.has(`${m.x},${m.y}`)
      if (falling) fy -= 1 - state.gravityProgress
      if (opts.pushed && opts.pushed.x === m.x && opts.pushed.y === m.y) fx += opts.pushed.offX
      drawBoulderSmooth(c, ox - camX * tileSize + fx * tileSize, oy - camY * tileSize + fy * tileSize, tileSize, world, falling)
    }
    c.restore()
  }

  /** Draw the explorer at a fractional grid position. */
  drawPlayerAt(gx: number, gy: number, tileSize: number, camX: number, camY: number, ox = 0, oy = 0) {
    const c = this._ctx
    c.save()
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    drawExplorer(c, ox + (gx - camX) * tileSize, oy + (gy - camY) * tileSize, tileSize, _pose.facing, _pose.state, _pose.frame)
    c.restore()
  }

  private _warm: { grid: Tile[][]; world: WorldId; ts: number } | null = null
  private _isWall: (x: number, y: number) => boolean = () => true

  // Walls never change during a level, so they are painted once into an offscreen layer.
  private _wallCache: { grid: Tile[][]; ts: number; world: WorldId; canvas: CanvasImageSource & { width: number; height: number }; info: WallLayerInfo } | null = null
  private _wallLayer(grid: Tile[][], world: WorldId, ts: number): (CanvasImageSource & { width: number; height: number }) | null {
    const wc = this._wallCache
    if (wc && wc.grid === grid && wc.ts === ts && wc.world === world) return wc.canvas
    const rows = grid.length, cols = grid[0].length
    const h = defaultCanvasFactory(cols * ts, rows * ts)
    if (!h) return null
    const info = paintWallLayer(h.ctx, grid, world, ts)
    this._wallCache = { grid, ts, world, canvas: h.canvas, info }
    return h.canvas
  }

  private _drawTile(
    c: CanvasRenderingContext2D,
    tile: Tile, sx: number, sy: number, ts: number,
    world: WorldId, t: number, state: EngineState,
    gx: number, gy: number
  ) {
    switch (tile) {
      case Tile.Empty:
        drawTerrainTile(c, world, ts, gx, gy, sx, sy, false)
        break
      case Tile.Dirt:
        drawTerrainTile(c, world, ts, gx, gy, sx, sy, true)
        break
      case Tile.Wall:
        drawWall(c, sx, sy, ts, world, wallMask(this._isWall, gx, gy), t, wallDiag(this._isWall, gx, gy))
        break
      case Tile.Player:
        {
          const trap = state.traps.get(`${gx},${gy}`)
          if (trap) drawTileSmooth(c, trap.kind === 'vent' ? Tile.Vent : Tile.SpikeTrap, sx, sy, ts, world, t, { gx, gy, trap: trap.phase })
          else drawTerrainTile(c, world, ts, gx, gy, sx, sy, false)
        }
        drawExplorer(c, sx, sy, ts, _pose.facing, _pose.state, _pose.frame)
        break
      default:
        drawTileSmooth(c, tile, sx, sy, ts, world, t, {
          gx, gy,
          respawn: state.respawn.x === gx && state.respawn.y === gy,
          activated: state.activatedPlates.has(`${gx},${gy}`),
          trap: state.traps.get(`${gx},${gy}`)?.phase,
        })
        if (tile === Tile.DoorClosed) this._drawExitCount(c, sx, sy, ts, Math.max(0, state.required - state.red))
    }
  }

  /** Remaining gem count over the closed exit's gem socket. */
  private _drawExitCount(c: CanvasRenderingContext2D, sx: number, sy: number, ts: number, n: number) {
    c.save()
    c.font = `${Math.max(7, Math.round(ts * 0.28))}px "Press Start 2P", monospace`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = Math.max(2, ts * 0.08)
    c.strokeStyle = 'rgba(10,6,0,0.95)'
    c.strokeText(String(n), sx + ts * 0.5, sy + ts * 0.4)
    c.fillStyle = '#ffd54a'
    c.fillText(String(n), sx + ts * 0.5, sy + ts * 0.4)
    c.restore()
  }

  // ── Scrolling background (used by bg-canvas behind menus) ──────────────────
  drawScrollingBg(grid: string[], world: WorldId, tileSize: number, scrollY: number, canvasW: number, canvasH: number) {
    const c = this._ctx
    const cols = grid[0]?.length ?? 16
    const rows = grid.length
    const totalH = rows * tileSize
    const offset = scrollY % totalH

    for (let pass = 0; pass < 2; pass++) {
      const baseY = -offset + pass * totalH
      setTileOrigin(0, baseY)
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          const sy = baseY + gy * tileSize
          if (sy + tileSize < 0 || sy > canvasH) continue
          const sx = gx * tileSize
          if (sx > canvasW) continue
          const ch = grid[gy]?.[gx] ?? ' '
          this._drawBgTile(c, ch, sx, sy, tileSize, world, grid, gx, gy)
        }
      }
    }
  }

  private _drawBgTile(
    c: CanvasRenderingContext2D, ch: string, x: number, y: number, ts: number, world: WorldId,
    grid: string[], gx: number, gy: number
  ) {
    const isWall = (xx: number, yy: number) => {
      const r = grid[((yy % grid.length) + grid.length) % grid.length]
      return xx < 0 || xx >= r.length || r[xx] === '#'
    }
    switch (ch) {
      case '#': drawWall(c, x, y, ts, world, wallMask(isWall, gx, gy), _globalT, wallDiag(isWall, gx, gy)); break
      case 'G': drawGate(c, x, y, ts, world, false); break
      case 'k': drawKey(c, x, y, ts, world, _globalT); break
      case 'L': drawLockedDoor(c, x, y, ts, world); break
      case 'Q': drawEmpty(c, x, y, ts, world); drawChest(c, x, y, ts, world); break
      case 'V': drawLever(c, x, y, ts, world, false); break
      case 'B': drawSwitchDoor(c, x, y, ts, world, 'blue', false); break
      case 'b': drawSwitchDoor(c, x, y, ts, world, 'orange', true); break
      case '.': drawDirt(c, x, y, ts, world); break
      case 'O': drawEmpty(c, x, y, ts, world); drawBoulder(c, x, y, ts, world, 'idle', 0); break
      case 'R': drawEmpty(c, x, y, ts, world); drawRedDiamond(c, x, y, ts, world, _globalT); break
      case 'P': drawEmpty(c, x, y, ts, world); drawPurpleDiamond(c, x, y, ts, world, _globalT); break
      case 'C': drawEmpty(c, x, y, ts, world); drawChest(c, x, y, ts, world); break
      case 'D': drawDoorClosed(c, x, y, ts, world); break
      case 'K': drawEmpty(c, x, y, ts, world); drawCheckpoint(c, x, y, ts, world, _globalT); break
      case '^': drawSpikes(c, x, y, ts, world); break
      case 'F': drawEmpty(c, x, y, ts, world); drawFire(c, x, y, ts, world, _globalT); break
      case '@': drawEmpty(c, x, y, ts, world); drawPlayer(c, x, y, ts, 0, 'idle', 0); break
      case 'S': drawPressurePlate(c, x, y, ts, world, false); break
      default:  drawEmpty(c, x, y, ts, world)
    }
  }

  // ── Retro pixel text ────────────────────────────────────────────────────────
  drawText(text: string, x: number, y: number, opts?: {
    size?: number; color?: string; align?: CanvasTextAlign; shadow?: boolean
  }) {
    const size  = opts?.size  ?? 14
    const color = opts?.color ?? '#e2b96f'
    const align = opts?.align ?? 'left'

    this._ctx.save()
    this._ctx.font = `${size}px 'Press Start 2P', monospace`
    this._ctx.textAlign = align
    this._ctx.textBaseline = 'top'
    if (opts?.shadow !== false) {
      this._ctx.fillStyle = '#000'
      this._ctx.fillText(text, x + 2, y + 2)
    }
    this._ctx.fillStyle = color
    this._ctx.fillText(text, x, y)
    this._ctx.restore()
  }
}
