import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { SaveStateRepository } from '../src/storage/saveState'
import type { ScoreRecord } from '../src/engine/types'
import { MemoryStore, ThrowingStore } from './helpers'

const KEY = 'diamond-rush-site/save-state-v1'
const rec = (levelId: string, score: number): ScoreRecord =>
  ({ levelId, score, diamonds: 1, deaths: 0, seconds: 1, at: '2026-01-01T00:00:00Z' })
const ids = fc.constantFrom('a', 'b', 'c')

describe('5.4 unlock idempotence / monotonic', () => {
  it('unlocks exactly the mapped entry, idempotently, never shrinking', () => {
    fc.assert(fc.property(fc.array(fc.tuple(ids, fc.nat(1000)), { minLength: 1, maxLength: 30 }), seq => {
      const repo = new SaveStateRepository(new MemoryStore())
      let prev: string[] = []
      for (const [id, score] of seq) {
        const s = repo.recordCompletion(id, rec(id, score), `entry-${id}`)
        expect(s.unlockedEntries).toEqual(expect.arrayContaining(prev))
        expect(new Set(s.unlockedEntries).size).toBe(s.unlockedEntries.length)
        prev = s.unlockedEntries
      }
      expect(new Set(prev)).toEqual(new Set(seq.map(([id]) => `entry-${id}`)))
    }))
  })
})

describe('5.5 round trip, cap, ordering, best scores', () => {
  it('round-trips, caps history at 50 newest-last, best never decreases', () => {
    fc.assert(fc.property(fc.array(fc.tuple(ids, fc.nat(5000)), { maxLength: 120 }), seq => {
      const store = new MemoryStore()
      const repo = new SaveStateRepository(store)
      const best: Record<string, number> = {}
      for (const [id, score] of seq) {
        const s = repo.recordCompletion(id, rec(id, score), `entry-${id}`)
        const cur = s.bestScores[id] ?? 0
        expect(cur).toBeGreaterThanOrEqual(best[id] ?? 0)
        best[id] = cur
      }
      const loaded = new SaveStateRepository(store).load()
      expect(loaded).toEqual(repo.load())
      expect(loaded.scoreHistory.length).toBe(Math.min(50, seq.length))
      expect(loaded.scoreHistory.map(r => r.score)).toEqual(seq.slice(-50).map(([, s]) => s))
    }))
  })
})

describe('5.6 garbage and orphans', () => {
  it('arbitrary garbage yields a valid default state', () => {
    fc.assert(fc.property(fc.string(), raw => {
      const store = new MemoryStore()
      store.setItem(KEY, raw)
      const s = new SaveStateRepository(store).load()
      expect(s.version).toBe(1)
      expect(Array.isArray(s.unlockedEntries)).toBe(true)
      expect(Array.isArray(s.scoreHistory)).toBe(true)
      expect(typeof s.bestScores).toBe('object')
    }))
  })
  it('absent value yields defaults', () => {
    expect(new SaveStateRepository(new MemoryStore()).load()).toEqual({ version: 1, unlockedEntries: [], bestScores: {}, scoreHistory: [] })
  })
  it('orphan level ids are dropped', () => {
    const repo = new SaveStateRepository(new MemoryStore())
    repo.recordCompletion('a', rec('a', 10), 'entry-a')
    repo.recordCompletion('gone', rec('gone', 99), 'entry-gone')
    const s = repo.pruneOrphanRecords(new Set(['a']))
    expect(Object.keys(s.bestScores)).toEqual(['a'])
    expect(s.scoreHistory.every(r => r.levelId === 'a')).toBe(true)
  })
})

describe('5.7 navigation does not mutate save state', () => {
  it('building profile views from the save state leaves serialized state unchanged', () => {
    fc.assert(fc.property(fc.array(fc.nat(10), { maxLength: 30 }), nav => {
      const store = new MemoryStore()
      const repo = new SaveStateRepository(store)
      repo.recordCompletion('a', rec('a', 5), 'entry-a')
      const before = store.getItem(KEY)
      for (const n of nav) { const s = repo.load(); void s.unlockedEntries.includes(`entry-${n}`) }
      expect(store.getItem(KEY)).toBe(before)
    }))
  })
})

describe('5.8 example tests', () => {
  it('reset restores defaults', () => {
    const store = new MemoryStore()
    const repo = new SaveStateRepository(store)
    repo.recordCompletion('a', rec('a', 5), 'entry-a')
    repo.reset()
    expect(repo.load().unlockedEntries).toEqual([])
    expect(store.getItem(KEY)).toBeNull()
  })
  it('unavailable storage falls back to memory', () => {
    const repo = new SaveStateRepository(new ThrowingStore())
    expect(repo.isMemoryFallback).toBe(true)
    repo.recordCompletion('a', rec('a', 5), 'entry-a')
    expect(repo.load().unlockedEntries).toEqual(['entry-a'])
  })
})
