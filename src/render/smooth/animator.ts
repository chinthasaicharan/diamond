/**
 * Explorer animation state machine. Pure (no canvas) so it can be unit tested.
 * For walk/run/dig/push the phase equals the progress of the 150 ms tile slide, so steps land with the slide.
 */

export type ExplorerState = 'idle' | 'walk' | 'run' | 'dig' | 'push' | 'fall'
export type ExplorerFacing = 'left' | 'right' | 'up' | 'down'
export type MoveDir = 'left' | 'right' | 'up' | 'down'

/** Baked frames per state. */
export const FRAME_COUNTS: Record<ExplorerState, number> = {
  idle: 4, walk: 6, run: 6, dig: 5, push: 4, fall: 4,
}

export const IDLE_LOOP_MS = 1600
export const FALL_MS = 700
/** A walk/run with no follow-up move for this long goes back to idle. */
export const WALK_HOLD_MS = 90

export class ExplorerAnimator {
  state: ExplorerState = 'idle'
  facing: ExplorerFacing = 'right'
  /** 0..1 progress within the current state (idle: loop position). */
  phase = 0

  private _t = 0
  private _hold = 0
  private _moveMs = 150
  private _slides = true

  reset() {
    this.state = 'idle'
    this.phase = 0
    this._t = 0
    this._hold = 0
  }

  /**
   * Feed the engine's move result. `slides` is false when the explorer stays on its tile (digging),
   * so the phase runs on an internal timer instead of the slide progress.
   */
  onMove(kind: string, dir: MoveDir | null, chain: number, moveMs = 150, slides = true) {
    if (dir) this.facing = dir
    let next: ExplorerState | null = null
    switch (kind) {
      case 'moved': case 'collected': case 'unlocked': next = chain >= 2 ? 'run' : 'walk'; break
      case 'dug': next = 'dig'; break
      case 'pushed': case 'opened': case 'toggled': next = 'push'; break
      case 'killed': case 'boulder': next = 'fall'; break
    }
    if (!next) return
    this.state = next
    this.phase = 0
    this._t = 0
    this._hold = 0
    this._moveMs = Math.max(1, moveMs)
    this._slides = slides
  }

  /** Advance by `dtMs`; `moveT` is the slide progress 0..1 when a slide is running. */
  update(dtMs: number, moveT?: number) {
    this._t += dtMs
    switch (this.state) {
      case 'idle':
        this._t %= IDLE_LOOP_MS
        this.phase = this._t / IDLE_LOOP_MS
        return
      case 'fall':
        this.phase = Math.min(1, this._t / FALL_MS)
        return
      default: {
        this.phase = this._slides && moveT !== undefined
          ? Math.max(0, Math.min(1, moveT))
          : Math.min(1, this._t / this._moveMs)
        if (this.phase >= 1) {
          if (this.state === 'dig' || this.state === 'push') {
            this.reset()
          } else {
            this._hold += dtMs
            if (this._hold > WALK_HOLD_MS) this.reset()
          }
        }
      }
    }
  }

  /** Frame index for `state` (default: current) at the current phase. */
  frame(state: ExplorerState = this.state): number {
    const n = FRAME_COUNTS[state]
    const f = Math.floor(this.phase * n)
    return state === 'idle' ? ((f % n) + n) % n : Math.max(0, Math.min(n - 1, f))
  }
}
