import type { LevelDef, SaveState } from '../src/engine/types'
import type { Store } from '../src/storage/saveState'

export function makeLevel(grid: string[], required = 1, id = 'test-01'): LevelDef {
  return { id, world: 'angkor', title: id, grid, required, unlocksEntryId: `entry-${id}` }
}

export class MemoryStore implements Store {
  data = new Map<string, string>()
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null }
  setItem(k: string, v: string) { this.data.set(k, v) }
  removeItem(k: string) { this.data.delete(k) }
}

export class ThrowingStore implements Store {
  getItem(): string | null { throw new Error('unavailable') }
  setItem(): void { throw new Error('unavailable') }
  removeItem(): void { throw new Error('unavailable') }
}

export const emptyState = (): SaveState => ({ version: 1, unlockedEntries: [], bestScores: {}, scoreHistory: [] })
