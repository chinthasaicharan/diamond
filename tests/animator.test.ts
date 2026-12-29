import { describe, it, expect } from 'vitest'
import { ExplorerAnimator, FRAME_COUNTS, FALL_MS } from '../src/render/smooth/animator'

describe('ExplorerAnimator', () => {
  it('starts idle and loops the idle frames', () => {
    const a = new ExplorerAnimator()
    expect(a.state).toBe('idle')
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) { a.update(16); seen.add(a.frame()) }
    expect([...seen].sort()).toEqual([0, 1, 2, 3])
  })

  it('walks on a move and returns to idle when no further move follows', () => {
    const a = new ExplorerAnimator()
    a.onMove('moved', 'right', 0)
    expect(a.state).toBe('walk')
    a.update(16, 0.5)
    expect(a.state).toBe('walk')
    for (let i = 0; i < 20; i++) a.update(16, 1)
    expect(a.state).toBe('idle')
  })

  it('runs when the chain is >= 2', () => {
    const a = new ExplorerAnimator()
    a.onMove('moved', 'right', 1)
    expect(a.state).toBe('walk')
    a.onMove('moved', 'right', 2)
    expect(a.state).toBe('run')
    a.onMove('collected', 'right', 3)
    expect(a.state).toBe('run')
  })

  it('digs on dug and pushes on pushed/opened/toggled', () => {
    const a = new ExplorerAnimator()
    a.onMove('dug', 'up', 0, 150, false)
    expect(a.state).toBe('dig')
    for (const k of ['pushed', 'opened', 'toggled']) {
      a.onMove(k, 'left', 0)
      expect(a.state).toBe('push')
    }
  })

  it('dig runs on its own timer when the explorer does not slide, then goes idle', () => {
    const a = new ExplorerAnimator()
    a.onMove('dug', 'right', 0, 150, false)
    a.update(75, 1)
    expect(a.phase).toBeCloseTo(0.5)
    a.update(80, 1)
    expect(a.state).toBe('idle')
  })

  it('fall plays once over 700 ms and holds the last frame', () => {
    const a = new ExplorerAnimator()
    a.onMove('boulder', null, 0)
    expect(a.state).toBe('fall')
    const frames: number[] = []
    for (let t = 0; t < FALL_MS + 400; t += 50) { a.update(50, 0); frames.push(a.frame()) }
    expect(frames[0]).toBeLessThanOrEqual(1)
    for (let i = 1; i < frames.length; i++) expect(frames[i]).toBeGreaterThanOrEqual(frames[i - 1])
    expect(frames[frames.length - 1]).toBe(FRAME_COUNTS.fall - 1)
    expect(a.state).toBe('fall')
    a.onMove('killed', 'down', 0)
    expect(a.state).toBe('fall')
  })

  it('maps all four directions to facing and ignores blocked moves for state', () => {
    const a = new ExplorerAnimator()
    for (const d of ['left', 'right', 'up', 'down'] as const) {
      a.onMove('moved', d, 0)
      expect(a.facing).toBe(d)
    }
    a.reset()
    a.onMove('blocked', 'left', 0)
    expect(a.facing).toBe('left')
    expect(a.state).toBe('idle')
  })

  it('walk phase follows the slide progress', () => {
    const a = new ExplorerAnimator()
    a.onMove('moved', 'right', 0)
    for (const t of [0, 0.2, 0.5, 0.8]) {
      a.update(1, t)
      expect(a.phase).toBeCloseTo(t)
      expect(a.frame()).toBe(Math.floor(t * FRAME_COUNTS.walk))
    }
  })
})
