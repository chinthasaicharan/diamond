import type { LevelDef, SaveState, WorldId } from '../engine/types'

export interface LevelStatus {
  level: LevelDef
  /** Position in the global level order. */
  index: number
  completed: boolean
  unlocked: boolean
  best: number | null
}

/** A level counts as completed once its profile entry is unlocked. */
export function isLevelCompleted(level: LevelDef, save: SaveState): boolean {
  return save.unlockedEntries.includes(level.unlocksEntryId)
}

/**
 * Linear unlock rule over the global level order: the first level is always
 * open, every other level opens when the one before it is completed.
 */
export function levelStatuses(levels: LevelDef[], save: SaveState): LevelStatus[] {
  return levels.map((level, index) => ({
    level,
    index,
    completed: isLevelCompleted(level, save),
    unlocked: index === 0 || isLevelCompleted(levels[index - 1], save),
    best: save.bestScores[level.id] ?? null,
  }))
}

export function isLevelUnlocked(levels: LevelDef[], levelId: string, save: SaveState): boolean {
  return levelStatuses(levels, save).find(s => s.level.id === levelId)?.unlocked ?? false
}

/** Completed / total counts for a world. A world is open when its first level is. */
export function worldProgress(levels: LevelDef[], world: WorldId, save: SaveState) {
  const own = levelStatuses(levels, save).filter(s => s.level.world === world)
  return {
    done: own.filter(s => s.completed).length,
    total: own.length,
    unlocked: own.length > 0 && own[0].unlocked,
  }
}
