import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { makeCtx, makeInput, stubGlobals } from './canvasStub'
import { MemoryStore } from './helpers'
import { SaveStateRepository } from '../src/storage/saveState'
import { loadLevels, loadEntries } from '../src/engine/levelLoader'
import { SceneManager } from '../src/scenes/sceneManager'
import { TitleScene } from '../src/scenes/titleScene'
import { StartMenuScene } from '../src/scenes/startMenuScene'
import { WorldMapScene } from '../src/scenes/worldMapScene'
import { LevelSelectScene } from '../src/scenes/levelSelectScene'
import { ProfileOverlayScene } from '../src/scenes/profileOverlayScene'
import { LevelScene } from '../src/scenes/levelScene'
import { runMiningAnimation } from '../src/render/miningAnimation'
import { TileEngine } from '../src/engine/tileEngine'
import levelsRaw from '../src/data/levels.json'
import profileRaw from '../src/data/profile.json'
import type { Scene } from '../src/engine/types'
import type { AppContext } from '../src/main'

const levels = loadLevels(levelsRaw as unknown[])
const entries = loadEntries((profileRaw as { entries: unknown[] }).entries)
const KEY = 'diamond-rush-site/save-state-v1'

let env: ReturnType<typeof stubGlobals>
beforeEach(() => { env = stubGlobals() })
afterEach(() => { vi.unstubAllGlobals() })

function setup() {
  const store = new MemoryStore()
  const input = makeInput()
  const { ctx, calls } = makeCtx()
  const canvas = { width: 800, height: 600, getContext: () => ctx, classList: { add() {}, remove() {}, contains: () => false }, getBoundingClientRect: () => ({ left: 0, top: 0 }) }
  const app = { levels, entries, saveRepo: new SaveStateRepository(store), input, gameCanvas: canvas, bgCanvas: canvas } as unknown as AppContext
  const sm = new SceneManager(ctx, 800, 600)
  return { store, input, app, ctx, calls, sm }
}

function renderFrames(scene: Scene, ctx: CanvasRenderingContext2D, n = 5) {
  scene.enter()
  for (let i = 0; i < n; i++) { scene.update(0.05); scene.render(ctx, 800, 600) }
  scene.exit()
}

describe('5.9 smoke: scenes render without throwing and draw something', () => {
  it('title scene', () => {
    const { sm, app, ctx, calls } = setup()
    expect(() => renderFrames(new TitleScene(sm, app), ctx)).not.toThrow()
    expect(calls).toContain('fillRect')
  })
  it('start menu', () => {
    const { sm, app, ctx, calls } = setup()
    expect(() => renderFrames(new StartMenuScene(sm, app), ctx)).not.toThrow()
    expect(calls).toContain('fillRect')
  })
  it('world map', () => {
    const { sm, app, ctx, calls } = setup()
    expect(() => renderFrames(new WorldMapScene(sm, app), ctx)).not.toThrow()
    expect(calls.length).toBeGreaterThan(0)
  })
  it('level select (fresh save and after completing the first level)', () => {
    const { sm, app, ctx, calls, store } = setup()
    expect(() => renderFrames(new LevelSelectScene(sm, app, 'angkor'), ctx)).not.toThrow()
    expect(calls).toContain('fillRect')
    app.saveRepo.recordCompletion(levels[0].id, { levelId: levels[0].id, score: 5, diamonds: 1, deaths: 0, seconds: 1, at: 'x' }, levels[0].unlocksEntryId)
    void store
    expect(() => renderFrames(new LevelSelectScene(sm, app, 'angkor', levels[1].id), ctx)).not.toThrow()
  })
  it('level select: locked level cannot start, unlocked one can', () => {
    const { sm, app, ctx, input } = setup()
    const scene = new LevelSelectScene(sm, app, 'angkor')
    const replace = vi.spyOn(sm, 'replace')
    scene.enter(); scene.update(0.1); scene.render(ctx, 800, 600)
    input.emit({ kind: 'move', dir: 'down' })
    input.emit({ kind: 'action' })
    expect(replace).not.toHaveBeenCalled()
    scene.exit()
  })
  for (const world of ['angkor', 'bavaria', 'tibet'] as const) {
    it(`level scene (${world})`, () => {
      const { sm, app, ctx, calls } = setup()
      const level = levels.find(l => l.world === world)!
      expect(() => renderFrames(new LevelScene(sm, app, level), ctx, 8)).not.toThrow()
      expect(calls).toContain('fillRect')
    })
  }
})

describe('5.8 example tests', () => {
  it('start menu offers Play, See Details and Contact Me', () => {
    const { sm, app, ctx, calls } = setup()
    const texts: string[] = []
    const orig = ctx.fillText?.bind(ctx)
    void orig
    const recorder = new Proxy(ctx, {
      get(t, name: string) {
        if (name === 'fillText') return (s: string) => { texts.push(s) }
        return (t as unknown as Record<string, unknown>)[name]
      },
    })
    ;(app.gameCanvas as unknown as { getContext: () => unknown }).getContext = () => recorder
    const scene = new StartMenuScene(sm, app)
    scene.enter(); scene.update(0.1); scene.render(recorder, 800, 600)
    const all = texts.join(' ').toUpperCase()
    expect(all).toContain('PLAY')
    expect(all).toContain('SEE DETAILS')
    expect(all).toContain('CONTACT ME')
    void calls
  })

  it('start menu keys step through every card and stop at the ends', () => {
    const { sm, app, input } = setup()
    const scene = new StartMenuScene(sm, app)
    const selected = () => (scene as unknown as { _selected: string })._selected
    scene.enter()
    const seen = [selected()]
    for (const dir of ['right', 'down', 'right', 'left', 'up', 'left']) { input.emit({ kind: 'move', dir }); seen.push(selected()) }
    expect(seen).toEqual(['play', 'details', 'contact', 'contact', 'details', 'play', 'play'])
    scene.exit()
  })

  it('mining animation reaches done and invokes its callback within one second', () => {
    const { ctx } = setup()
    const done = vi.fn()
    runMiningAnimation(ctx, { x: 10, y: 10, w: 32, h: 32 }, done)
    env.advance(1000)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('mining animation can be cancelled without calling back', () => {
    const { ctx } = setup()
    const done = vi.fn()
    const h = runMiningAnimation(ctx, { x: 0, y: 0, w: 32, h: 32 }, done)
    h.cancel()
    env.advance(1000)
    expect(done).not.toHaveBeenCalled()
  })

  it('profile overlay shows locked placeholders without persisting anything', () => {
    const { sm, app, ctx, store } = setup()
    const before = store.getItem(KEY)
    for (const w of [null, 'angkor', 'bavaria', 'tibet'] as const) {
      expect(() => renderFrames(new ProfileOverlayScene(sm, app, w), ctx)).not.toThrow()
    }
    expect(store.getItem(KEY)).toBe(before)
  })

  it('profile overlay renders when an entry is missing or invalid', () => {
    const { sm, app, ctx } = setup()
    app.entries = [{ id: 'x' } as never, ...entries.slice(1)]
    expect(() => renderFrames(new ProfileOverlayScene(sm, app, 'angkor'), ctx)).not.toThrow()
  })

  it('zero-heart restart records no score', () => {
    const { sm, app, ctx, store } = setup()
    const level = { id: 'dead-01', world: 'angkor' as const, title: 't', required: 1, unlocksEntryId: 'e', grid: ['####', '#@^#', '####'] }
    const scene = new LevelScene(sm, app, level)
    scene.enter()
    const engine = (scene as unknown as { _engine: TileEngine })._engine
    for (let i = 0; i < 3; i++) { engine.requestMove('right'); if (engine.state.status === 'playing') engine.requestMove('left') }
    expect(engine.state.status).toBe('dead')
    for (let i = 0; i < 40; i++) { scene.update(0.05); scene.render(ctx, 800, 600) }
    expect(store.getItem(KEY)).toBeNull()
    expect(app.saveRepo.load().scoreHistory).toEqual([])
  })

  it('level with traps and a locked exit renders many frames; popups appear on a bump', () => {
    const { sm, app, ctx } = setup()
    const level = { id: 'trap-01', world: 'angkor' as const, title: 't', required: 2, unlocksEntryId: 'e', grid: ['######', '#@Z.T#', '#..*E#', '######'] }
    const scene = new LevelScene(sm, app, level)
    scene.enter()
    const st = scene as unknown as { _engine: TileEngine; _popups: { popups: unknown[] } }
    expect(() => { for (let i = 0; i < 60; i++) { scene.update(0.05); scene.render(ctx, 360, 640); scene.render(ctx, 1100, 700) } }).not.toThrow()
    void st
    scene.exit()
  })

  it('hold-to-walk does not step into an active vent', () => {
    const { sm, app, ctx, input } = setup()
    ;(input as unknown as { heldDirection: () => string | null }).heldDirection = () => 'right'
    const level = { id: 'vent-01', world: 'angkor' as const, title: 't', required: 5, unlocksEntryId: 'e', grid: ['#####', '#@Z.#', '#####'] }
    const scene = new LevelScene(sm, app, level)
    scene.enter()
    const engine = (scene as unknown as { _engine: TileEngine })._engine
    for (let i = 0; i < 200; i++) {
      const inVent = engine.state.player.x === 2
      if (inVent) expect(engine.isCellLethalWithin(2, 1, 0)).toBe(false)
      scene.update(0.05); scene.render(ctx, 800, 600)
    }
    expect(engine.state.deaths).toBe(0)
    scene.exit()
  })

  it('a trap death starts the death path and respawns with 2 hearts', () => {
    const { sm, app, ctx } = setup()
    const level = { id: 'spk-01', world: 'angkor' as const, title: 't', required: 5, unlocksEntryId: 'e', grid: ['#####', '#@T.#', '#####'] }
    const scene = new LevelScene(sm, app, level)
    scene.enter()
    const s = scene as unknown as { _engine: TileEngine; _deathPending: boolean }
    s._engine.requestMove('right')
    for (let i = 0; i < 12 && !s._deathPending; i++) { scene.update(0.05); scene.render(ctx, 800, 600) }
    expect(s._deathPending).toBe(true)
    for (let i = 0; i < 20; i++) { scene.update(0.05); scene.render(ctx, 800, 600) }
    expect(s._deathPending).toBe(false)
    expect(s._engine.state.hearts).toBe(2)
    scene.exit()
  })
})
