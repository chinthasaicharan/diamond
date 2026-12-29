import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SpriteAtlas, frameOf } from '../src/render/smooth/atlas'
import type { CanvasHandle } from '../src/render/smooth/atlas'
import { paintWallLayer } from '../src/render/smooth/walls'
import { drawTileSmooth, frameOfTile, warmAtlas } from '../src/render/smooth'
import { Tile } from '../src/engine/types'
import type { WorldId } from '../src/engine/types'
import { makeCtx, stubGlobals } from './canvasStub'

describe('SpriteAtlas', () => {
  beforeEach(() => { stubGlobals() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('falls back to painting straight onto the target when no 2D context exists', () => {
    const a = new SpriteAtlas()
    a.use('angkor', 32)
    const painter = vi.fn()
    a.bake('x', 32, painter)
    const { ctx } = makeCtx()
    expect(() => a.draw(ctx, 'x', 10, 20)).not.toThrow()
    expect(painter).toHaveBeenCalledTimes(1)
    expect(a.draw(ctx, 'missing', 0, 0)).toBe(false)
  })

  it('paints once per key with a canvas factory and blits from the cache afterwards', () => {
    const made: CanvasHandle[] = []
    const a = new SpriteAtlas((w, h) => {
      const { ctx } = makeCtx()
      const h2 = { canvas: { width: w, height: h }, ctx } as unknown as CanvasHandle
      made.push(h2)
      return h2
    })
    a.use('bavaria', 40)
    const painter = vi.fn()
    a.bake('t', 40, painter, { pad: 4 })
    a.bake('t', 40, painter, { pad: 4 })
    expect(painter).toHaveBeenCalledTimes(1)
    expect(made[0].canvas.width).toBe(48)
    const { ctx, calls } = makeCtx()
    a.draw(ctx, 't', 0, 0)
    a.draw(ctx, 't', 40, 0, true)
    expect(painter).toHaveBeenCalledTimes(1)
    expect(calls.filter(n => n === 'drawImage')).toHaveLength(2)
    a.use('bavaria', 41)
    expect(a.size).toBe(0)
  })

  it('frameOf wraps by clock', () => {
    expect(frameOf(0, 6, 9)).toBe(0)
    expect(frameOf(1, 6, 9)).toBe(3)
  })
})

describe('paintWallLayer', () => {
  const W = Tile.Wall, E = Tile.Empty
  const grid = [
    [W, W, W, W, W],
    [W, E, E, E, W],
    [W, E, W, E, W],
    [W, E, E, E, W],
    [W, W, W, W, W],
  ]
  for (const world of ['angkor', 'bavaria', 'tibet'] as WorldId[]) {
    it(`paints ${world} without throwing`, () => {
      const { ctx } = makeCtx()
      const info = paintWallLayer(ctx, grid, world, 40)
      expect(Array.isArray(info.torches)).toBe(true)
    })
  }
})

describe('drawTileSmooth', () => {
  beforeEach(() => { stubGlobals() })
  afterEach(() => { vi.unstubAllGlobals() })

  const all = Object.values(Tile).filter((v): v is Tile => typeof v === 'number')
  for (const world of ['angkor', 'bavaria', 'tibet'] as WorldId[]) {
    it(`draws every Tile enum value in ${world} without throwing`, () => {
      const { ctx } = makeCtx()
      for (const tile of all) {
        expect(() => drawTileSmooth(ctx, tile, 0, 0, 48, world, 0.3, { gx: 2, gy: 3, respawn: true, activated: true })).not.toThrow()
        expect(() => drawTileSmooth(ctx, tile, 48, 0, 48, world, 1.7, { gx: 3, gy: 1 })).not.toThrow()
        for (const trap of ['idle', 'warn', 'down', 'retract', 'off', 'on']) {
          expect(() => drawTileSmooth(ctx, tile, 0, 48, 48, world, 0.9, { gx: 1, gy: 1, trap })).not.toThrow()
        }
      }
    })
  }

  it('warmAtlas bakes without throwing', () => {
    expect(() => warmAtlas([all.slice(0, 13), all.slice(13)], 'angkor', 40)).not.toThrow()
  })

  it('warmAtlas bakes a grid with vents and spike traps', () => {
    stubGlobals()
    expect(() => warmAtlas([[Tile.Vent, Tile.SpikeTrap, Tile.Chest, Tile.DoorClosed]], 'tibet', 34)).not.toThrow()
  })

  it('trap tiles map to a kind per phase with animated warn/on frames', () => {
    const k = (tile: Tile, trap: string) => frameOfTile(tile, 0, { trap })!.kind
    expect(k(Tile.Vent, 'off')).toBe('ventOff')
    expect(k(Tile.Vent, 'warn')).toBe('ventWarn')
    expect(k(Tile.Vent, 'on')).toBe('ventOn')
    expect(k(Tile.SpikeTrap, 'idle')).toBe('trapIdle')
    expect(k(Tile.SpikeTrap, 'warn')).toBe('trapWarn')
    expect(k(Tile.SpikeTrap, 'down')).toBe('trapDown')
    expect(k(Tile.SpikeTrap, 'retract')).toBe('trapRetract')
    const frames = (tile: Tile, trap: string) => new Set([0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.45].map(t => frameOfTile(tile, t, { trap })!.frame))
    expect(frames(Tile.Vent, 'warn').size).toBeGreaterThan(1)
    expect(frames(Tile.Vent, 'on').size).toBeGreaterThan(1)
    expect(frames(Tile.SpikeTrap, 'warn').size).toBeGreaterThan(1)
    expect(frames(Tile.Vent, 'off').size).toBe(1)
    expect(frames(Tile.SpikeTrap, 'down').size).toBe(1)
  })

  it('frame index changes over time for animated kinds only', () => {
    const frames = (tile: Tile) => new Set([0, 0.13, 0.26, 0.4, 0.55, 0.7, 0.9].map(t => frameOfTile(tile, t)!.frame))
    for (const tile of [Tile.RedDiamond, Tile.PurpleDiamond, Tile.Key, Tile.Fire, Tile.DoorOpen]) {
      expect(frames(tile).size).toBeGreaterThan(1)
    }
    expect(frameOfTile(Tile.Checkpoint, 0.3, { respawn: true })!.frame).not.toBe(frameOfTile(Tile.Checkpoint, 0.5, { respawn: true })!.frame)
    for (const tile of [Tile.Boulder, Tile.Spikes, Tile.LockedDoor, Tile.Gate]) expect(frames(tile).size).toBe(1)
    expect(frameOfTile(Tile.Wall, 0)).toBeNull()
  })
})
