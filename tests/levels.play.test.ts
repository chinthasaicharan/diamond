import { describe, it, expect } from 'vitest'
import { loadLevels } from '../src/engine/levelLoader'
import { parseGrid } from '../src/engine/levelLoader'
import { Tile } from '../src/engine/types'
import levelsJson from '../src/data/levels.json'
import { TileEngine } from '../src/engine/tileEngine'
import { playLevel, reachable, find, nextDir } from './levelBot'
import { LEVEL_PLANS } from './levelPlans'

const levels = loadLevels(levelsJson as unknown[])

describe('every level can be completed without dying', () => {
  for (const level of levels) {
    it(level.id, () => {
      const plan = LEVEL_PLANS[level.id]
      expect(plan, `no plan for ${level.id}`).toBeTruthy()
      const { engine, error } = playLevel(level, plan)
      expect(error).toBe('')
      expect(engine.state.status).toBe('complete')
      expect(engine.state.deaths).toBe(0)
    })
  }
})

describe('every exit is blocked until the level puzzle is solved', () => {
  for (const level of levels) {
    it(level.id, () => {
      // Pretend the exit door is open: it must still be out of reach by walking alone
      const grid = parseGrid(level.grid).map(r => r.map(t => (t === Tile.DoorClosed ? Tile.Empty : t)))
      const [sx, sy] = find(level, '@')[0]
      const [dx, dy] = find(level, 'D')[0]
      expect(reachable(grid, { x: sx, y: sy }).has(`${dx},${dy}`)).toBe(false)
    })
  }
})

describe('wrong move orders really trap you', () => {
  const byId = (id: string) => levels.find(l => l.id === id)!
  const plan = (id: string) => LEVEL_PLANS[id]

  it('angkor-01: taking the diamond under the stack before visiting the cave seals the cave', () => {
    const p = plan('angkor-01')
    const stackIdx = p.findIndex(s => 'to' in s && s.to[0] === 2 && s.to[1] === 4)
    const wrong = [...p.slice(stackIdx, stackIdx + 2), ...p.slice(0, stackIdx), ...p.slice(stackIdx + 2)]
    expect(playLevel(byId('angkor-01'), wrong).error).not.toBe('')
  })

  it('bavaria-01: grabbing the hanging diamond before the push blocks the corridor', () => {
    const p = plan('bavaria-01')
    const pushIdx = p.findIndex(s => 'to' in s && s.to[0] === 6 && s.to[1] === 4)
    const grabIdx = p.findIndex(s => 'to' in s && s.to[0] === 9 && s.to[1] === 3)
    const wrong = [...p.slice(0, pushIdx), p[grabIdx], p[grabIdx + 1], p[pushIdx], p[pushIdx + 1], ...p.slice(grabIdx + 2)]
    expect(playLevel(byId('bavaria-01'), wrong).error).not.toBe('')
  })

  it('angkor-02: going through the vault before fetching the key leaves you locked out', () => {
    const p = plan('angkor-02').filter(s => !('use' in s && s.use[0] === 20 && s.use[1] === 1))
    expect(playLevel(byId('angkor-02'), p).error).not.toBe('')
  })

  it('every lever, chest and key step is needed', () => {
    for (const level of levels) {
      const p = plan(level.id).filter(s => !('use' in s))
      expect(playLevel(level, p).error, level.id).not.toBe('')
    }
  })
})

describe('timed traps are placed in every level', () => {
  for (const level of levels) {
    it(`${level.id} has >=2 vents and >=2 falling-spike traps`, () => {
      expect(find(level, 'Z').length).toBeGreaterThanOrEqual(2)
      expect(find(level, 'T').length).toBeGreaterThanOrEqual(2)
    })
  }

  it('a bot that walks straight into a vent without waiting dies on at least one level route', () => {
    let deaths = 0
    for (const level of levels) {
      for (const [vx, vy] of find(level, 'Z')) {
        const e = new TileEngine(level)
        for (let n = 0; n < 200 && e.state.deaths === 0; n++) {
          const p = e.state.player
          if (p.x === vx && p.y === vy) break
          const d = nextDir(e, vx, vy)
          if (!d) break
          e.requestMove(d)
          e.tick(150)
        }
        deaths += e.state.deaths
      }
    }
    expect(deaths).toBeGreaterThan(0)
  })
})
