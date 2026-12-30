import './style/retro.css'
import { SaveStateRepository } from './storage/saveState'
import { loadLevels, loadEntries } from './engine/levelLoader'
import { SceneManager } from './scenes/sceneManager'
import { TitleScene } from './scenes/titleScene'
import { LevelScene } from './scenes/levelScene'
import { InputMapper } from './ui/inputMapper'
import { tickAnimClock } from './render/renderer'
import { menuBackdrop } from './render/pixel/menuBackdrop'
import type { LevelDef, ProfileEntry } from './engine/types'
import levelsRaw from './data/levels.json'
import profileRaw from './data/profile.json'

// ─── App context (shared state passed into every scene) ───────────────────────
export interface AppContext {
  gameCanvas: HTMLCanvasElement
  bgCanvas: HTMLCanvasElement
  levels: LevelDef[]
  entries: ProfileEntry[]
  saveRepo: SaveStateRepository
  input: InputMapper
}

// ─── Boot ─────────────────────────────────────────────────────────────────────
function boot() {
  const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement
  const bgCanvas   = document.getElementById('bg-canvas')   as HTMLCanvasElement
  const uiRoot     = document.getElementById('ui-root')     as HTMLDivElement
  const touchRoot  = document.getElementById('touch-controls') as HTMLDivElement

  if (!gameCanvas || !bgCanvas) {
    console.error('Canvas elements not found')
    return
  }

  // Load and validate data
  const levels  = loadLevels(levelsRaw as unknown[])
  const entries = loadEntries((profileRaw as { entries: unknown[] }).entries)

  // Persistence
  const saveRepo = new SaveStateRepository()

  // Prune orphan records against valid level ids
  const validIds = new Set(levels.map(l => l.id))
  saveRepo.pruneOrphanRecords(validIds)

  // Memory-fallback toast
  if (saveRepo.isMemoryFallback) {
    showToast('Storage unavailable — progress will not be saved this session')
  }

  // Input
  const input = new InputMapper()
  input.mountTouchControls(touchRoot)

  const app: AppContext = { gameCanvas, bgCanvas, levels, entries, saveRepo, input }

  // Size canvases to visible viewport (visualViewport handles mobile browser bars)
  function getViewportSize() {
    const vv = window.visualViewport
    return {
      w: Math.round(vv ? vv.width : window.innerWidth),
      h: Math.round(vv ? vv.height : window.innerHeight),
    }
  }

  function getControlsH() {
    // Read the actual rendered height of whichever bar is visible
    const kbBar    = document.getElementById('keyboard-hints')
    const touchBar = document.getElementById('touch-controls')
    if (touchBar && touchBar.classList.contains('visible')) {
      const h = Math.ceil(touchBar.getBoundingClientRect().height)
      if (h > 0) return h
    }
    if (kbBar && kbBar.offsetHeight > 0) return kbBar.offsetHeight
    return 88
  }

  function resize() {
    const controlsH = getControlsH()
    const { w, h: vh } = getViewportSize()
    const h = Math.max(1, vh - controlsH)

    // Keep CSS variable in sync so ui-root and overlays size correctly
    document.documentElement.style.setProperty('--controls-h', `${controlsH}px`)
    document.documentElement.style.setProperty('--game-h', `${h}px`)

    gameCanvas.width  = w
    gameCanvas.height = h
    bgCanvas.width    = w
    bgCanvas.height   = h

    sm.resize(w, h)
    gameCtx.imageSmoothingEnabled = false   // canvas resize resets the flag
  }

  // Scene manager — initialise with placeholder size; resize() sets the real values immediately after
  const ctx = gameCanvas.getContext('2d')!
  const gameCtx = ctx
  const sm = new SceneManager(ctx, window.innerWidth, window.innerHeight)

  resize()
  requestAnimationFrame(resize)
  window.addEventListener('resize', resize)
  window.addEventListener('orientationchange', resize)
  window.visualViewport?.addEventListener('resize', resize)

  // Wire pointer input -> top scene (hover, press, click/tap)
  type PointerScene = {
    handleClick?: (x: number, y: number) => void
    handleHover?: (x: number, y: number) => boolean | void
    handlePress?: (x: number, y: number) => void
    handleRelease?: () => void
  }
  const topScene = () => {
    const stack = (sm as unknown as { _stack: PointerScene[] })._stack
    return stack[stack.length - 1]
  }
  const local = (e: MouseEvent | PointerEvent) => {
    const rect = gameCanvas.getBoundingClientRect()
    return [e.clientX - rect.left, e.clientY - rect.top] as const
  }
  gameCanvas.addEventListener('click', (e) => {
    const [mx, my] = local(e)
    topScene()?.handleClick?.(mx, my)
  })
  gameCanvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const [mx, my] = local(e)
    const over = topScene()?.handleHover?.(mx, my)
    gameCanvas.style.cursor = over ? 'pointer' : 'default'
  })
  gameCanvas.addEventListener('pointerdown', (e) => {
    const [mx, my] = local(e)
    topScene()?.handlePress?.(mx, my)
  })
  const release = () => topScene()?.handleRelease?.()
  gameCanvas.addEventListener('pointerup', release)
  gameCanvas.addEventListener('pointercancel', release)
  gameCanvas.addEventListener('pointerleave', release)

  // Animated tunnel behind the title and every menu (hidden during level play)
  const bgCtx = bgCanvas.getContext('2d')!
  let lastBgTime = performance.now()

  function bgLoop(now: number) {
    const dt = Math.min((now - lastBgTime) / 1000, 0.1)
    lastBgTime = now
    tickAnimClock(dt)

    if (!bgCanvas.classList.contains('play-mode')) {
      menuBackdrop.update(dt)
      bgCtx.imageSmoothingEnabled = false
      menuBackdrop.render(bgCtx, bgCanvas.width, bgCanvas.height)
    }
    requestAnimationFrame(bgLoop)
  }
  requestAnimationFrame(bgLoop)

  // Start
  // Dev only: ?level=<id> jumps straight into a level (handy for testing maps)
  const devLevelId = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV
    ? new URLSearchParams(location.search).get('level') : null
  const devLevel = devLevelId ? levels.find(l => l.id === devLevelId) : undefined
  sm.push(devLevel ? new LevelScene(sm, app, devLevel) : new TitleScene(sm, app))
  sm.start()

  // Unused reference to keep uiRoot in scope for future DOM overlays
  void uiRoot
}

function showToast(msg: string) {
  const el = document.createElement('div')
  el.className = 'toast'
  el.textContent = msg
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 3100)
}

boot()
