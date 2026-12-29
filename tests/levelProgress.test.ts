import { describe, it, expect } from 'vitest'
import { levelStatuses, isLevelUnlocked, worldProgress, isLevelCompleted } from '../src/storage/levelProgress'
import { loadLevels } from '../src/engine/levelLoader'
import levelsRaw from '../src/data/levels.json'
import type { SaveState } from '../src/engine/types'

const levels = loadLevels(levelsRaw as unknown[])
const save = (done: string[], best: Record<string, number> = {}): SaveState =>
  ({ version: 1, unlockedEntries: done, bestScores: best, scoreHistory: [] })
const entryOf = (id: string) => levels.find(l => l.id === id)!.unlocksEntryId

describe('level unlock rule', () => {
  it('fresh save: only the first level is unlocked', () => {
    const s = levelStatuses(levels, save([]))
    expect(s.map(x => x.unlocked)).toEqual(levels.map((_, i) => i === 0))
    expect(s.every(x => !x.completed)).toBe(true)
  })

  it('completing a level unlocks only the next one in global order', () => {
    const s = levelStatuses(levels, save([entryOf(levels[0].id)]))
    expect(s.map(x => x.unlocked)).toEqual(levels.map((_, i) => i <= 1))
    expect(s[0].completed).toBe(true)
  })

  it('does not unlock past a gap', () => {
    expect(isLevelUnlocked(levels, levels[3].id, save([entryOf(levels[2].id)]))).toBe(true)
    expect(isLevelUnlocked(levels, levels[2].id, save([entryOf(levels[0].id)]))).toBe(false)
  })

  it('crosses world boundaries and reports best score', () => {
    const second = levels[1]
    const s = levelStatuses(levels, save([entryOf(levels[0].id), second.unlocksEntryId], { [second.id]: 900 }))
    expect(s[2].unlocked).toBe(true)
    expect(s[1].best).toBe(900)
    expect(s[0].best).toBeNull()
    expect(isLevelCompleted(second, save([second.unlocksEntryId]))).toBe(true)
  })

  it('reset (empty save) re-locks everything but the first level', () => {
    const all = save(levels.map(l => l.unlocksEntryId))
    expect(levelStatuses(levels, all).every(s => s.unlocked)).toBe(true)
    expect(levelStatuses(levels, save([])).filter(s => s.unlocked)).toHaveLength(1)
  })

  it('world progress: a world is open once its first level is', () => {
    const worlds = [...new Set(levels.map(l => l.world))]
    const fresh = worlds.map(w => worldProgress(levels, w, save([])).unlocked)
    expect(fresh).toEqual(worlds.map((_, i) => i === 0))
    const p = worldProgress(levels, levels[0].world, save([entryOf(levels[0].id)]))
    expect(p.done).toBe(1)
    expect(p.total).toBe(levels.filter(l => l.world === levels[0].world).length)
    expect(worldProgress(levels, levels[2].world, save(levels.slice(0, 2).map(l => l.unlocksEntryId))).unlocked).toBe(true)
  })
})
