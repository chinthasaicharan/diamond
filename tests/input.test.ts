import { describe, it, expect, afterEach, vi } from 'vitest'
import { InputMapper, HOLD_REPEAT_DELAY_MS } from '../src/ui/inputMapper'
import { LevelScene } from '../src/scenes/levelScene'
import { SceneManager } from '../src/scenes/sceneManager'
import { SaveStateRepository } from '../src/storage/saveState'
import { makeCtx, makeInput, stubGlobals } from './canvasStub'
import { MemoryStore } from './helpers'
import type { AppContext } from '../src/main'

afterEach(() => vi.unstubAllGlobals())

function fakeWindow() {
  const handlers: Record<string, ((e: unknown) => void)[]> = {}
  vi.stubGlobal('window', {
    addEventListener: (t: string, h: (e: unknown) => void) => { (handlers[t] ??= []).push(h) },
    removeEventListener() {},
  })
  vi.stubGlobal('document', { querySelectorAll: () => [] })
  let now = 0
  vi.stubGlobal('performance', { now: () => now })
  const key = (type: 'keydown' | 'keyup', code: string) =>
    handlers[type]?.forEach(h => h({ code, preventDefault() {} }))
  return { key, setNow: (t: number) => { now = t } }
}

describe('InputMapper hold-to-walk', () => {
  it('a tap emits one move and never auto-repeats', () => {
    const w = fakeWindow()
    const im = new InputMapper()
    const moves: string[] = []
    im.on(e => { if (e.kind === 'move') moves.push(e.dir) })
    w.setNow(0); w.key('keydown', 'ArrowRight')
    w.setNow(100); expect(im.heldDirection()).toBeNull()
    w.key('keyup', 'ArrowRight')
    w.setNow(1000); expect(im.heldDirection()).toBeNull()
    expect(moves).toEqual(['right'])
  })
  it('holding starts repeating only after the hold delay', () => {
    const w = fakeWindow()
    const im = new InputMapper()
    w.setNow(0); w.key('keydown', 'KeyA')
    w.setNow(HOLD_REPEAT_DELAY_MS - 1); expect(im.heldDirection()).toBeNull()
    w.setNow(HOLD_REPEAT_DELAY_MS); expect(im.heldDirection()).toBe('left')
    w.key('keyup', 'KeyA'); expect(im.heldDirection()).toBeNull()
  })
})

describe('LevelScene movement', () => {
  it('one tap moves the explorer exactly one tile', () => {
    stubGlobals()
    const { ctx } = makeCtx()
    const canvas = { width: 800, height: 600, getContext: () => ctx, classList: { add() {}, remove() {} } }
    const input = { ...makeInput(), heldDirection: () => null }
    const app = { levels: [], entries: [], saveRepo: new SaveStateRepository(new MemoryStore()), input,
      gameCanvas: canvas, bgCanvas: canvas } as unknown as AppContext
    const level = { id: 't', world: 'angkor' as const, title: 't', required: 9, unlocksEntryId: 'e',
      grid: ['#######', '#@    #', '#######'] }
    const scene = new LevelScene(new SceneManager(ctx, 800, 600), app, level)
    scene.enter()
    scene.update(0.2)                       // settle so the move timer is ready
    input.emit({ kind: 'move', dir: 'right' })
    for (let i = 0; i < 60; i++) scene.update(1 / 60)   // one second, key already released
    const st = (scene as unknown as { _engine: { state: { player: { x: number } } } })._engine.state
    expect(st.player.x).toBe(2)
  })

  function makeScene(grid: string[], held: () => string | null) {
    stubGlobals()
    const { ctx } = makeCtx()
    const canvas = { width: 800, height: 600, getContext: () => ctx, classList: { add() {}, remove() {} } }
    const input = { ...makeInput(), heldDirection: held }
    const app = { levels: [], entries: [], saveRepo: new SaveStateRepository(new MemoryStore()), input,
      gameCanvas: canvas, bgCanvas: canvas } as unknown as AppContext
    const level = { id: 't', world: 'angkor' as const, title: 't', required: 9, unlocksEntryId: 'e', grid }
    const scene = new LevelScene(new SceneManager(ctx, 800, 600), app, level)
    scene.enter()
    const state = () => (scene as unknown as { _engine: { state: { player: { x: number }; deaths: number } } })._engine.state
    return { scene, input, state }
  }

  it('holding a direction stops in front of spikes instead of walking onto them', () => {
    const { scene, state } = makeScene(['#######', '#@  ^ #', '#######'], () => 'right')
    for (let i = 0; i < 120; i++) scene.update(1 / 60)   // two seconds of holding right
    expect(state().player.x).toBe(3)
    expect(state().deaths).toBe(0)
  })

  it('a deliberate tap can still step onto spikes', () => {
    const { scene, input, state } = makeScene(['#####', '#@^ #', '#####'], () => null)
    scene.update(0.2)
    input.emit({ kind: 'move', dir: 'right' })
    scene.update(1 / 60)
    expect(state().deaths).toBe(1)
  })
})
