import { describe, it, expect } from 'vitest'
import { PopupManager, popupTextFor, POPUP_LIFE, BANNER_LIFE } from '../src/scenes/popups'
import { Tile } from '../src/engine/types'

describe('PopupManager', () => {
  it('popups live 1.2 s and are then removed', () => {
    const m = new PopupManager()
    m.add('+1 GEM', 3, 4, '#fff')
    m.update(POPUP_LIFE - 0.1)
    expect(m.popups).toHaveLength(1)
    m.update(0.2)
    expect(m.popups).toHaveLength(0)
  })
  it('banner lasts 2 s and a new one replaces it', () => {
    const m = new PopupManager()
    m.banner('A'); m.update(1); m.banner('B')
    expect(m.currentBanner?.text).toBe('B')
    m.update(BANNER_LIFE - 0.1)
    expect(m.currentBanner).not.toBeNull()
    m.update(0.2)
    expect(m.currentBanner).toBeNull()
  })
  it('nudges a popup up when a young one is on the same cell', () => {
    const m = new PopupManager()
    m.add('A', 1, 1); m.add('B', 1, 1); m.add('C', 2, 2)
    expect(m.popups[0].nudge).toBe(0)
    expect(m.popups[1].nudge).toBeGreaterThan(0)
    expect(m.popups[2].nudge).toBe(0)
    m.update(1)
    m.add('D', 1, 1)
    expect(m.popups.find(p => p.text === 'D')!.nudge).toBe(0)
  })
})

describe('popupTextFor', () => {
  it('maps pickups', () => {
    expect(popupTextFor({ kind: 'collected', tile: Tile.RedDiamond })?.text).toBe('+1 GEM')
    expect(popupTextFor({ kind: 'collected', tile: Tile.PurpleDiamond })?.text).toBe('BONUS GEM')
    const key = popupTextFor({ kind: 'collected', tile: Tile.Key })
    expect(key).toMatchObject({ text: 'KEY ACQUIRED', banner: true })
    expect(popupTextFor({ kind: 'opened', contents: 'key' })?.banner).toBe(true)
    expect(popupTextFor({ kind: 'opened', contents: 'red' })).toMatchObject({ text: '+1 GEM' })
    expect(popupTextFor({ kind: 'unlocked' })).toMatchObject({ text: 'DOOR UNLOCKED', banner: true })
    expect(popupTextFor({ kind: 'toggled', on: true })?.text).toBe('LEVER FLIPPED')
  })
  it('uses singular and plural for the locked exit', () => {
    expect(popupTextFor({ kind: 'exit_locked', remaining: 1 })?.text).toBe('NEED 1 MORE GEM')
    expect(popupTextFor({ kind: 'exit_locked', remaining: 4 })?.text).toBe('NEED 4 MORE GEMS')
  })
  it('ignores plain moves', () => {
    expect(popupTextFor({ kind: 'moved' })).toBeNull()
    expect(popupTextFor({ kind: 'blocked' })).toBeNull()
  })
})
