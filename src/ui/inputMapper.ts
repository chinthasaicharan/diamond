import type { Direction } from '../engine/types'

export type InputEvent =
  | { kind: 'move'; dir: Direction }
  | { kind: 'action' }
  | { kind: 'menu' }
  | { kind: 'restart' }
  | { kind: 'hint' }

type InputListener = (evt: InputEvent) => void

/** How long a direction must be held before it starts repeating. */
export const HOLD_REPEAT_DELAY_MS = 250

const KEY_DIRS: Record<string, Direction> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
}

export class InputMapper {
  private _listeners: InputListener[] = []
  private _pressed = new Set<string>()
  // Movement keys/buttons currently held, most recent last (for hold-to-walk)
  private _heldDirs: Direction[] = []
  private _heldSince = 0

  /**
   * The most recently pressed movement direction once it has been held long enough
   * to auto-repeat. A quick tap therefore moves exactly one tile (via its 'move' event).
   */
  heldDirection(now = performance.now()): Direction | null {
    if (!this._heldDirs.length || now - this._heldSince < HOLD_REPEAT_DELAY_MS) return null
    return this._heldDirs[this._heldDirs.length - 1]
  }

  private _hold(dir: Direction) {
    this._heldDirs = this._heldDirs.filter(d => d !== dir)
    this._heldDirs.push(dir)
    this._heldSince = performance.now()
  }

  private _release(dir: Direction) {
    this._heldDirs = this._heldDirs.filter(d => d !== dir)
    // Switching back to a still-held key repeats right away (no second delay)
  }
  private _keydownHandler: (e: KeyboardEvent) => void
  private _keyupHandler:   (e: KeyboardEvent) => void

  constructor() {
    this._keydownHandler = (e: KeyboardEvent) => this._onKeyDown(e)
    this._keyupHandler   = (e: KeyboardEvent) => this._onKeyUp(e)
    window.addEventListener('keydown', this._keydownHandler)
    window.addEventListener('keyup',   this._keyupHandler)
    window.addEventListener('blur', () => { this._pressed.clear(); this._heldDirs = [] })
  }

  mountTouchControls(root: HTMLElement) {
    root.querySelectorAll<HTMLElement>('.dpad-btn[data-dir]').forEach(btn => {
      const dir = btn.dataset.dir as Direction

      btn.addEventListener('touchstart', (e) => {
        e.preventDefault()
        btn.classList.add('pressed')
        this._hold(dir)
        this._emit({ kind: 'move', dir })
      }, { passive: false })

      const up = () => { btn.classList.remove('pressed'); this._release(dir) }
      btn.addEventListener('touchend', up)
      btn.addEventListener('touchcancel', up)
    })

    const actionBtn = root.querySelector<HTMLElement>('#touch-action')
    if (actionBtn) {
      actionBtn.addEventListener('touchstart', (e) => {
        e.preventDefault()
        this._emit({ kind: 'action' })
      }, { passive: false })
    }

    const backBtn = root.querySelector<HTMLElement>('#touch-back')
    if (backBtn) {
      backBtn.addEventListener('touchstart', (e) => {
        e.preventDefault()
        this._emit({ kind: 'menu' })
      }, { passive: false })
    }

    const restartBtn = root.querySelector<HTMLElement>('#touch-restart')
    if (restartBtn) {
      restartBtn.addEventListener('touchstart', (e) => {
        e.preventDefault()
        this._emit({ kind: 'restart' })
      }, { passive: false })
    }

    // Show touch controls on touch devices
    const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches
    if (isTouchDevice) {
      root.classList.add('visible')
    }
  }

  on(listener: InputListener) {
    this._listeners.push(listener)
  }

  off(listener: InputListener) {
    this._listeners = this._listeners.filter(l => l !== listener)
  }

  destroy() {
    window.removeEventListener('keydown', this._keydownHandler)
    window.removeEventListener('keyup',   this._keyupHandler)
    this._listeners = []
  }

  private _emit(evt: InputEvent) {
    for (const l of this._listeners) l(evt)
  }

  private _onKeyDown(e: KeyboardEvent) {
    if (this._pressed.has(e.code)) return  // ignore held keys
    this._pressed.add(e.code)
    const held = KEY_DIRS[e.code]
    if (held) this._hold(held)

    // Visual feedback on kbd elements
    document.querySelectorAll<HTMLElement>(`kbd[data-code="${e.code}"]`)
      .forEach(el => el.classList.add('pressed'))

    switch (e.code) {
      case 'ArrowUp':    case 'KeyW': this._emit({ kind: 'move', dir: 'up' });    e.preventDefault(); break
      case 'ArrowDown':  case 'KeyS': this._emit({ kind: 'move', dir: 'down' });  e.preventDefault(); break
      case 'ArrowLeft':  case 'KeyA': this._emit({ kind: 'move', dir: 'left' });  e.preventDefault(); break
      case 'ArrowRight': case 'KeyD': this._emit({ kind: 'move', dir: 'right' }); e.preventDefault(); break
      case 'Space': case 'Enter':     this._emit({ kind: 'action' });             e.preventDefault(); break
      case 'Escape':                  this._emit({ kind: 'menu' });                                   break
      case 'KeyR':                    this._emit({ kind: 'restart' });                                break
      case 'KeyH':                    this._emit({ kind: 'hint' });                                   break
    }
  }

  private _onKeyUp(e: KeyboardEvent) {
    this._pressed.delete(e.code)
    const dir = KEY_DIRS[e.code]
    if (dir) this._release(dir)
    document.querySelectorAll<HTMLElement>(`kbd[data-code="${e.code}"]`)
      .forEach(el => el.classList.remove('pressed'))
  }
}
