import { describe, it, expect, vi } from 'vitest'
import { loadLevels, loadEntries } from '../src/engine/levelLoader'
import { TileEngine, computeScore } from '../src/engine/tileEngine'
import levelsJson from '../src/data/levels.json'
import { Tile } from '../src/engine/types'
import profileJson from '../src/data/profile.json'

describe('level data', () => {
  it('invalid levels are skipped with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(loadLevels([null, { id: 'x' }])).toEqual([])
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
  it('all shipped levels load and cover three worlds', () => {
    const levels = loadLevels(levelsJson as unknown[])
    expect(levels.length).toBe((levelsJson as unknown[]).length)
    expect(new Set(levels.map(l => l.world))).toEqual(new Set(['angkor', 'bavaria', 'tibet']))
  })
  it('every shipped level constructs an engine and has enough red diamonds', () => {
    for (const l of loadLevels(levelsJson as unknown[])) {
      const e = new TileEngine(l)
      expect(e.state.grid.flat().filter(t => t === Tile.RedDiamond || t === Tile.ChestRed).length).toBe(l.required)
    }
  })
  it('every unlocked entry id exists in profile data', () => {
    const ids = new Set(loadEntries((profileJson as { entries: unknown[] }).entries).map(e => e.id))
    for (const l of loadLevels(levelsJson as unknown[])) expect(ids.has(l.unlocksEntryId)).toBe(true)
  })
  it('zero-heart restart state is dead and score is non-negative', () => {
    const e = new TileEngine({ id: 't', world: 'angkor', title: 't', required: 1, unlocksEntryId: 'e', grid: ['###', '#@^#', '###'] })
    // 3 hearts, respawn at start, walk into spikes repeatedly
    for (let i = 0; i < 3; i++) { e.requestMove('right'); if (e.state.status === 'playing') e.requestMove('left') }
    expect(e.state.status).toBe('dead')
    expect(computeScore(0, 9999, 9)).toBe(0)
  })
})
