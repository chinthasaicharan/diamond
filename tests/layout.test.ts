import { describe, it, expect } from 'vitest'
import { computeLevelLayout, MIN_TILE, MAX_TILE } from '../src/render/layout'

describe('computeLevelLayout', () => {
  it('fills a 1100x712 canvas with a large tile', () => {
    const l = computeLevelLayout(1100, 712, 22, 15, 40)
    expect(l.ts).toBeGreaterThanOrEqual(44)
    expect(l.scrolls).toBe(false)
    expect(l.ox * 2 + 22 * l.ts).toBeLessThanOrEqual(1100)
    expect(l.oy).toBeGreaterThanOrEqual(40)
  })

  it('fills a 1920x990 canvas without exceeding the cap', () => {
    const l = computeLevelLayout(1920, 990, 22, 15, 40)
    expect(l.ts).toBeGreaterThanOrEqual(45)
    expect(l.ts).toBeLessThanOrEqual(MAX_TILE)
    expect(l.scrolls).toBe(false)
  })

  it('uses MIN_TILE and scrolls on a phone', () => {
    const l = computeLevelLayout(390, 756, 22, 15, 40)
    expect(l.ts).toBe(MIN_TILE)
    expect(l.scrollX).toBe(true)
    expect(l.scrolls).toBe(true)
    expect(l.ox).toBe(0)
  })
})
