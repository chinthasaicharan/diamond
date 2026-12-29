import type { WorldId } from '../../engine/types'
import { PALETTES } from '../pixel/palettes'
import { darken, lighten, mix } from './paint'

/** Smooth colour set for a world, derived from the shared pixel palette letters. */
export interface SmoothPalette {
  /** stone ramp, dark to light */
  stone: [string, string, string, string, string, string]
  floorDark: string
  floorMid: string
  floorLight: string
  floorGrout: string
  /** foliage dark to light */
  leaf: [string, string, string, string]
  /** earth dark to light */
  earth: [string, string, string, string]
  accentA: string
  accentB: string
  accentC: string
  wallTop: string
  wallBottom: string
}

export function smoothPalette(world: WorldId): SmoothPalette {
  const p = PALETTES[world]
  const stone: SmoothPalette['stone'] = [p['0'], p['1'], p['2'], p['3'], p['4'], p['5']]
  const base: SmoothPalette = {
    stone,
    floorDark: p.s, floorMid: p.q, floorLight: p.r, floorGrout: p.p,
    leaf: [p.g, p.G, p.h, p.H],
    earth: [p.d, p.D, p.e, p.E],
    accentA: p.a, accentB: p.b, accentC: p.c,
    wallTop: stone[4], wallBottom: stone[3],
  }
  if (world === 'angkor') {
    // lush, bright jungle floor and warm sandstone
    base.floorDark = '#1d4d19'
    base.floorMid = '#2b6a22'
    base.floorLight = '#4a9a35'
    base.floorGrout = '#123512'
    base.leaf = ['#15401a', '#2b7a28', '#55b23c', '#a4e66a']
    base.wallTop = lighten(stone[3], 0.12)
    base.wallBottom = darken(stone[3], 0.1)
  } else if (world === 'bavaria') {
    base.floorDark = '#1f2030'
    base.floorMid = '#2e3044'
    base.floorLight = '#3e4259'
    base.floorGrout = '#12131d'
    base.wallTop = mix(stone[2], stone[3], 0.5)
    base.wallBottom = stone[1]
  } else {
    base.floorDark = '#4f88b2'
    base.floorMid = '#7bb5da'
    base.floorLight = '#cfe9f7'
    base.floorGrout = '#2f6692'
    base.wallTop = '#dcecf7'
    base.wallBottom = '#a9cde4'
  }
  return base
}
