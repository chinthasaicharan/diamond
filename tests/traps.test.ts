import { describe, it, expect } from 'vitest'
import {
  TileEngine, ventPhaseAt, SPIKE_WARN_MS, SPIKE_DOWN_MS, SPIKE_RETRACT_MS,
  VENT_OFF_MS, VENT_WARN_MS, VENT_ON_MS,
} from '../src/engine/tileEngine'
import { Tile } from '../src/engine/types'
import { makeLevel } from './helpers'

const CYCLE = VENT_OFF_MS + VENT_WARN_MS + VENT_ON_MS

/** Advance the engine so its clock reads exactly `ms`. */
const advanceTo = (e: TileEngine, ms: number) => e.tick(ms - e.state.elapsedMs)

describe('ventPhaseAt', () => {
  it('cycles off -> warn -> on at exact boundaries (vent at 0,0 has no offset)', () => {
    expect(ventPhaseAt(0, 0, 0)).toEqual({ phase: 'off', remainingMs: VENT_OFF_MS })
    expect(ventPhaseAt(0, 0, VENT_OFF_MS - 1).phase).toBe('off')
    expect(ventPhaseAt(0, 0, VENT_OFF_MS)).toEqual({ phase: 'warn', remainingMs: VENT_WARN_MS })
    expect(ventPhaseAt(0, 0, VENT_OFF_MS + VENT_WARN_MS)).toEqual({ phase: 'on', remainingMs: VENT_ON_MS })
    expect(ventPhaseAt(0, 0, CYCLE - 1).phase).toBe('on')
    expect(ventPhaseAt(0, 0, CYCLE)).toEqual({ phase: 'off', remainingMs: VENT_OFF_MS })
    expect(ventPhaseAt(0, 0, CYCLE * 5 + 1900).phase).toBe('warn')
  })
  it('applies a per-vent offset of ((x*3 + y*5) % 4) * 700', () => {
    // x=1,y=0 -> (3 % 4) * 700 = 2100 -> local 2100 is warn with 100 ms left
    expect(ventPhaseAt(1, 0, 0)).toEqual({ phase: 'warn', remainingMs: 100 })
    // x=0,y=1 -> (5 % 4) * 700 = 700
    expect(ventPhaseAt(0, 1, 0)).toEqual({ phase: 'off', remainingMs: VENT_OFF_MS - 700 })
  })
})

describe('spike trap', () => {
  const GRID = ['#######', '#@T...#', '#.....#', '#######']

  it('is safe to walk across at 150 ms per step', () => {
    const e = new TileEngine(makeLevel(GRID))
    expect(e.requestMove('right').kind).toBe('moved')   // on the trap
    e.tick(150)
    expect(e.requestMove('right').kind).toBe('dug')     // left it
    for (let i = 0; i < 20; i++) e.tick(150)
    expect(e.state.hearts).toBe(3)
    expect(e.state.status).toBe('playing')
  })

  it('kills a player still standing on it once the warning ends', () => {
    const e = new TileEngine(makeLevel(GRID))
    e.requestMove('right')
    expect(e.state.traps.get('2,1')!.phase).toBe('warn')
    e.tick(SPIKE_WARN_MS - 1)
    expect(e.state.hearts).toBe(3)
    e.tick(1)
    expect(e.state.traps.get('2,1')!.phase).toBe('down')
    expect(e.state.hearts).toBe(2)
    expect(e.state.trapKilledThisTick).toBe(true)
    expect(e.state.player).toEqual({ x: 1, y: 1 })   // respawned
    e.tick(10)
    expect(e.state.trapKilledThisTick).toBe(false)
  })

  it('keeps the trap tile in the grid under the player and after they leave', () => {
    const e = new TileEngine(makeLevel(GRID))
    e.requestMove('right')
    e.requestMove('right')
    expect(e.state.grid[1][2]).toBe(Tile.SpikeTrap)
  })

  it('entering during down kills; during retract is safe and does not arm; then idle and re-arms', () => {
    const e = new TileEngine(makeLevel(['#######', '#.@T..#', '#######']))
    // arm from a distance by walking on and off
    e.requestMove('right')
    e.tick(100)
    e.requestMove('right')
    e.tick(100)
    // armed at t=0; now t=200, player at (4,1)
    expect(e.state.player).toEqual({ x: 4, y: 1 })
    advanceTo(e, SPIKE_WARN_MS + 50)
    expect(e.state.traps.get('3,1')!.phase).toBe('down')
    expect(e.requestMove('left').kind).toBe('killed')
    expect(e.state.hearts).toBe(2)
    expect(e.state.player).toEqual({ x: 2, y: 1 })   // respawn
    // wait into retract
    advanceTo(e, SPIKE_WARN_MS + SPIKE_DOWN_MS + 50)
    expect(e.state.traps.get('3,1')!.phase).toBe('retract')
    expect(e.requestMove('right').kind).toBe('moved')   // onto trap while retracting
    e.tick(50)
    // retract ends -> idle (does not arm)
    advanceTo(e, SPIKE_WARN_MS + SPIKE_DOWN_MS + SPIKE_RETRACT_MS + 10)
    expect(e.state.hearts).toBe(2)
    expect(e.state.traps.get('3,1')!.phase).toBe('idle')
    // step off and back on: arms again
    e.requestMove('right')
    e.requestMove('left')
    expect(e.state.traps.get('3,1')!.phase).toBe('warn')
  })

  it('does not re-arm when stepped on during warn', () => {
    const e = new TileEngine(makeLevel(['#######', '#.@T..#', '#######']))
    e.requestMove('right')              // arm at t=0
    e.tick(100)
    e.requestMove('right')              // off
    e.tick(100)
    e.requestMove('left')               // back on during warn (t=200)
    e.tick(100)
    e.requestMove('right')
    advanceTo(e, SPIKE_WARN_MS)         // would be 650 if re-armed
    expect(e.state.traps.get('3,1')!.phase).toBe('down')
  })

  it('a large dt cannot skip the lethal window', () => {
    const e = new TileEngine(makeLevel(GRID))
    e.requestMove('right')
    e.tick(2000)
    expect(e.state.hearts).toBe(2)
    expect(e.state.deaths).toBe(1)
    expect(e.state.traps.get('2,1')!.phase).toBe('idle')
  })
})

describe('fire vent', () => {
  // vent at (2,1): offset ((6+5)%4)*700 = 2100 -> local = elapsed + 2100
  const GRID = ['#######', '#@Z...#', '#######']

  it('kills when entered while on, via requestMove', () => {
    const e = new TileEngine(makeLevel(GRID))
    advanceTo(e, CYCLE - 2100 + VENT_OFF_MS + VENT_WARN_MS)   // local = 2200 + 3100k -> on
    expect(ventPhaseAt(2, 1, e.state.elapsedMs).phase).toBe('on')
    expect(e.requestMove('right').kind).toBe('killed')
    expect(e.state.hearts).toBe(2)
  })

  it('is safe to enter while off or warn', () => {
    const e = new TileEngine(makeLevel(GRID))
    expect(ventPhaseAt(2, 1, 0).phase).toBe('warn')
    expect(e.requestMove('right').kind).toBe('moved')
    const e2 = new TileEngine(makeLevel(GRID))
    advanceTo(e2, 500)   // local 2600 -> on? 2600 >= 2200 -> on; move to a known off time
    advanceTo(e2, CYCLE - 2100 + 100)   // local = 100 -> off
    expect(ventPhaseAt(2, 1, e2.state.elapsedMs).phase).toBe('off')
    expect(e2.requestMove('right').kind).toBe('moved')
  })

  it('kills a player standing in it when it turns on', () => {
    const e = new TileEngine(makeLevel(GRID))
    e.requestMove('right')   // phase is warn at t=0 with 100 ms left, then on
    e.tick(VENT_WARN_MS)     // warn ends after 100 ms: on from t=100
    expect(e.state.hearts).toBe(2)
    expect(e.state.trapKilledThisTick).toBe(true)
    expect(e.state.player).toEqual({ x: 1, y: 1 })
    expect(e.state.grid[1][2]).toBe(Tile.Vent)
  })

  it('tracks phase in state.traps', () => {
    const e = new TileEngine(makeLevel(GRID))
    expect(e.state.traps.get('2,1')!.phase).toBe('warn')
    e.tick(100)
    expect(e.state.traps.get('2,1')!.phase).toBe('on')
  })
})

describe('trap kills and hearts', () => {
  it('status stays playing until hearts run out, then dead', () => {
    const e = new TileEngine(makeLevel(['#####', '#@T.#', '#####']))
    for (let i = 0; i < 2; i++) {
      e.requestMove('right')
      e.tick(2000)
      expect(e.state.status).toBe('playing')
      expect(e.state.hearts).toBe(2 - i)
    }
    e.requestMove('right')
    e.tick(2000)
    expect(e.state.hearts).toBe(0)
    expect(e.state.status).toBe('dead')
  })
})

describe('boulders and traps', () => {
  it('cannot be pushed into a trap or vent cell', () => {
    const e = new TileEngine(makeLevel(['#######', '#@OT..#', '#######']))
    expect(e.requestMove('right').kind).toBe('blocked')
    const v = new TileEngine(makeLevel(['#######', '#@OZ..#', '#######']))
    expect(v.requestMove('right').kind).toBe('blocked')
  })

  it('a falling boulder rests above a trap cell', () => {
    const e = new TileEngine(makeLevel(['#####', '#@O.#', '#.#T#', '#####']))
    // boulder at (2,1) is over a wall; move a boulder over the trap column instead
    const f = new TileEngine(makeLevel(['#####', '#@.O#', '#.#T#', '#####']))
    for (let i = 0; i < 10; i++) f.tick(200)
    expect(f.state.grid[1][3]).toBe(Tile.Boulder)
    expect(f.state.grid[2][3]).toBe(Tile.SpikeTrap)
    expect(e.state.status).toBe('playing')
  })
})

describe('exit_locked', () => {
  it('bumping the closed door reports the remaining gem count', () => {
    const e = new TileEngine(makeLevel(['######', '#@RRD#', '######'], 3))
    expect(e.state.required).toBe(3)
    e.requestMove('right')
    e.requestMove('right')
    expect(e.requestMove('right')).toEqual({ kind: 'exit_locked', remaining: 1 })
  })
})

describe('isCellLethalWithin', () => {
  it('reports a spike trap as lethal only once its slam is within the window', () => {
    const e = new TileEngine(makeLevel(['#######', '#@T...#', '#######']))
    expect(e.isCellLethalWithin(2, 1, 150)).toBe(false)
    e.requestMove('right')                       // armed at t=0
    expect(e.isCellLethalWithin(2, 1, 200)).toBe(false)
    expect(e.isCellLethalWithin(2, 1, SPIKE_WARN_MS)).toBe(true)
    e.tick(100)
    e.requestMove('right')
    advanceTo(e, SPIKE_WARN_MS)
    expect(e.isCellLethalWithin(2, 1, 0)).toBe(true)
    advanceTo(e, SPIKE_WARN_MS + SPIKE_DOWN_MS)
    expect(e.isCellLethalWithin(2, 1, 100)).toBe(false)   // retracting
    expect(e.isCellLethalWithin(3, 1, 100)).toBe(false)   // not a trap
  })

  it('reports a vent as lethal when it is, or will be within the window, on', () => {
    const e = new TileEngine(makeLevel(['#######', '#@Z...#', '#######']))
    // t=0: warn, 100 ms left, then on
    expect(e.isCellLethalWithin(2, 1, 99)).toBe(false)
    expect(e.isCellLethalWithin(2, 1, 100)).toBe(true)
    e.tick(100)                                   // on
    expect(e.isCellLethalWithin(2, 1, 0)).toBe(true)
    advanceTo(e, 100 + VENT_ON_MS)                // off, VENT_OFF_MS left
    expect(e.isCellLethalWithin(2, 1, VENT_OFF_MS + VENT_WARN_MS - 1)).toBe(false)
    expect(e.isCellLethalWithin(2, 1, VENT_OFF_MS + VENT_WARN_MS)).toBe(true)
  })
})
