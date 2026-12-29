export const MIN_TILE = 34
export const MAX_TILE = 96

export interface LevelLayout {
  /** Tile size in whole pixels. */
  ts: number
  /** Map origin in canvas px (centred when the map fits on that axis, else 0 / hudH). */
  ox: number
  oy: number
  /** Per-axis: the map is larger than the view, so the camera follows the explorer. */
  scrollX: boolean
  scrollY: boolean
  scrolls: boolean
}

/** Pure layout for a level: biggest whole-pixel tile that fits, clamped to [MIN_TILE, MAX_TILE]. */
export function computeLevelLayout(w: number, h: number, cols: number, rows: number, hudH: number): LevelLayout {
  const mapH = Math.max(1, h - hudH)
  const fit = Math.floor(Math.min(w / cols, mapH / rows))
  const ts = Math.max(MIN_TILE, Math.min(MAX_TILE, fit))
  const scrollX = cols * ts > w
  const scrollY = rows * ts > mapH
  const ox = scrollX ? 0 : Math.floor((w - cols * ts) / 2)
  const oy = hudH + (scrollY ? 0 : Math.floor((mapH - rows * ts) / 2))
  return { ts, ox, oy, scrollX, scrollY, scrolls: scrollX || scrollY }
}
