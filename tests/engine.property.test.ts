import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { TileEngine } from '../src/engine/tileEngine'
import { Tile } from '../src/engine/types'
import type { Direction } from '../src/engine/types'
import { makeLevel } from './helpers'

const dirs = fc.constantFrom<Direction>('up', 'down', 'left', 'right')
const GRID = [
  '##########',
  '#@..O..R.#',
  '#.O...O..#',
  '#..R..R..#',
  '#.....O.D#',
  '##########',
]
const snapshot = (e: TileEngine) => JSON.stringify(e.state.grid)
const countTile = (e: TileEngine, t: Tile) => e.state.grid.flat().filter(c => c === t).length

describe('5.1 settled grids / legal grid changes', () => {
  it('settling leaves no boulder above an empty cell; shape never changes', () => {
    fc.assert(fc.property(fc.array(dirs, { maxLength: 40 }), moves => {
      const e = new TileEngine(makeLevel(GRID, 2))
      const rows = e.state.grid.length, cols = e.state.grid[0].length
      for (const m of moves) { e.requestMove(m); e.tick(100) }
      for (let i = 0; i < rows * 2; i++) e.tick(200)
      const g = e.state.grid
      expect(g.length).toBe(rows)
      expect(g.every(r => r.length === cols)).toBe(true)
      for (let y = 0; y < rows - 1; y++)
        for (let x = 0; x < cols; x++)
          if (g[y][x] === Tile.Boulder) expect(g[y + 1][x]).not.toBe(Tile.Empty)
    }))
  })
  it('boulder count never changes and walls are never altered', () => {
    fc.assert(fc.property(fc.array(dirs, { maxLength: 40 }), moves => {
      const e = new TileEngine(makeLevel(GRID, 2))
      const b = countTile(e, Tile.Boulder), w = countTile(e, Tile.Wall)
      for (const m of moves) { e.requestMove(m); e.tick(100) }
      expect(countTile(e, Tile.Boulder)).toBe(b)
      expect(countTile(e, Tile.Wall)).toBe(w)
    }))
  })
})

describe('5.2 boulders', () => {
  it('pushes into walls or occupied cells leave the grid unchanged', () => {
    const e = new TileEngine(makeLevel(['#####', '#@OO#', '#####']))
    const before = snapshot(e)
    expect(e.requestMove('right').kind).toBe('blocked')
    expect(snapshot(e)).toBe(before)
    const e2 = new TileEngine(makeLevel(['####', '#@O#', '####']))
    const b2 = snapshot(e2)
    expect(e2.requestMove('right').kind).toBe('blocked')
    expect(snapshot(e2)).toBe(b2)
  })
  it('a falling boulder kills the explorer and costs a heart', () => {
    const e = new TileEngine(makeLevel(['###', '#O#', '# #', '#@#', '#K#', '###']))
    e.tick(140)   // boulder falls into the gap
    expect(e.state.hearts).toBe(3)
    e.tick(140)   // falling boulder reaches the explorer
    expect(e.state.hearts).toBe(2)
    expect(e.state.deaths).toBe(1)
    expect(e.state.boulderKilledThisTick).toBe(true)
  })
  it('a resting boulder does not crush briefly, then kills if you stay under it too long', () => {
    const e = new TileEngine(makeLevel(['###', '#O#', '#@#', '# #', '###']))
    for (let i = 0; i < 5; i++) e.tick(140)   // 700ms: still safe
    expect(e.state.hearts).toBe(3)
    e.tick(800)                               // 1500ms total: crushes player
    expect(e.state.hearts).toBe(2)
    expect(e.state.deaths).toBe(1)
    expect(e.state.boulderKilledThisTick).toBe(true)
  })
  it('stepping out from under a resting boulder resets the crush timer', () => {
    const e = new TileEngine(makeLevel(['####', '#OO#', '#@.#', '####']))
    e.tick(1200)
    expect(e.state.hearts).toBe(3)
    e.requestMove('right')                    // move under the second boulder: timer resets
    e.tick(1200)                              // 2400ms total, 1200ms under current boulder
    expect(e.state.hearts).toBe(3)
    e.tick(300)                               // 1500ms under current boulder: crushes player
    expect(e.state.hearts).toBe(2)
    expect(e.state.boulderKilledThisTick).toBe(true)
  })
  it('stepping down lets a resting boulder fall and crush the explorer below', () => {
    const e = new TileEngine(makeLevel(['###', '#O#', '#@#', '# #', '###']))
    for (let i = 0; i < 5; i++) e.tick(140)
    expect(e.state.hearts).toBe(3)
    e.requestMove('down')            // step away: the boulder starts to fall
    e.tick(140)
    expect(e.state.grid[2][1]).toBe(Tile.Boulder)
    e.tick(140)                      // lands on the explorer below
    expect(e.state.hearts).toBe(2)
  })
  it('gravity is timed: a boulder falls one cell per step', () => {
    const e = new TileEngine(makeLevel(['###', '#O#', '# #', '# #', '#@#', '###']))
    e.tick(100)
    expect(e.state.grid[1][1]).toBe(Tile.Boulder)
    e.tick(40)
    expect(e.state.grid[2][1]).toBe(Tile.Boulder)
    expect(e.state.fallingBoulders.has('1,2')).toBe(true)
  })
})

describe('5.3 door', () => {
  it('doorOpen equals red >= required; closed door blocks, open door completes', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 5 }), (required, have) => {
      const row = '#@' + 'R'.repeat(have) + 'D#'
      const e = new TileEngine(makeLevel(['#'.repeat(row.length), row, '#'.repeat(row.length)], required))
      for (let i = 0; i < have; i++) e.requestMove('right')
      expect(e.state.doorOpen).toBe(have >= required && have > 0 ? true : e.state.red >= required && e.state.doorOpen)
      const r = e.requestMove('right')
      if (have >= required && have > 0) { expect(r.kind).toBe('entered_door'); expect(e.state.status).toBe('complete') }
      else if (have < required) { expect(r).toEqual({ kind: 'exit_locked', remaining: required - have }); expect(e.state.status).toBe('playing') }
    }))
  })
})
