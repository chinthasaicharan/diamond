import { Tile } from '../engine/types'
import type { MoveResult } from '../engine/types'

export const POPUP_LIFE = 1.2
export const BANNER_LIFE = 2

export interface Popup { text: string; gx: number; gy: number; color: string; age: number; life: number; nudge: number }
export interface Banner { text: string; color: string; age: number; life: number }

/** Floating pickup text and the short HUD banner. Pure data, no canvas. */
export class PopupManager {
  popups: Popup[] = []
  private _banner: Banner | null = null

  add(text: string, gx: number, gy: number, color = '#ffffff') {
    // push a new popup up when a young one still sits on the same cell
    let nudge = 0
    for (const p of this.popups) {
      if (p.gx === gx && p.gy === gy && p.age < 0.6) nudge = Math.max(nudge, p.nudge + 0.45)
    }
    this.popups.push({ text, gx, gy, color, age: 0, life: POPUP_LIFE, nudge })
  }

  banner(text: string, color = '#f2c94c') {
    this._banner = { text, color, age: 0, life: BANNER_LIFE }
  }

  get currentBanner(): Banner | null { return this._banner }

  update(dtSec: number) {
    for (const p of this.popups) p.age += dtSec
    this.popups = this.popups.filter(p => p.age < p.life)
    if (this._banner) {
      this._banner.age += dtSec
      if (this._banner.age >= this._banner.life) this._banner = null
    }
  }

  clear() { this.popups = []; this._banner = null }
}

export interface PopupSpec { text: string; color: string; banner?: boolean }

/** Maps a move result to popup text. */
export function popupTextFor(result: MoveResult): PopupSpec | null {
  switch (result.kind) {
    case 'collected':
      if (result.tile === Tile.PurpleDiamond) return { text: 'BONUS GEM', color: '#e0a8ff' }
      if (result.tile === Tile.Key) return { text: 'KEY ACQUIRED', color: '#f2c94c', banner: true }
      if (result.tile === Tile.RedDiamond) return { text: '+1 GEM', color: '#7fd4ff' }
      return null
    case 'opened':
      return result.contents === 'key'
        ? { text: 'KEY ACQUIRED', color: '#f2c94c', banner: true }
        : { text: '+1 GEM', color: '#7fd4ff' }
    case 'unlocked': return { text: 'DOOR UNLOCKED', color: '#f2c94c', banner: true }
    case 'toggled': return { text: 'LEVER FLIPPED', color: result.on ? '#7fd4ff' : '#ffb35a' }
    case 'exit_locked':
      return { text: `NEED ${result.remaining} MORE ${result.remaining === 1 ? 'GEM' : 'GEMS'}`, color: '#ff8a7a' }
    default: return null
  }
}
