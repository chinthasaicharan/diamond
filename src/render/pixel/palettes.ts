import type { WorldId } from '../../engine/types'
import type { Pal } from './core'

/**
 * One fixed palette per world. Letter keys are shared so one sprite map recolours.
 *   0-5  stone ramp (outline .. highlight)       p,s,q,r  floor (grout, dark, base, light)
 *   g,G,h,H  foliage / ivy / lichen              d,D,e,E  earth (dark .. light)
 *   a,b,c  world accents (flowers, torch flame)  w  white
 *   Y R U A N S T  shared object colours (gold, red gem, purple gem, amber, green, skin, hat)
 */
const SHARED: Pal = {
  w: '#ffffff', Y: '#f2c94c', R: '#ff3b4d', U: '#b043ff', A: '#ffb13b', N: '#5dff3a',
  S: '#f0b88a', T: '#c7a15a',
  // objects: red gem, purple gem, outline, gold, fire, blue/orange switch, iron, grey slab, grey cloth
  j: '#a3122a', J: '#ff8da0', B: '#1a0d14', k: '#6a1fa8', K: '#d79bff', y: '#a67c1c', z: '#fff0a0',
  f: '#b81e0c', F: '#ff6a14', i: '#ffc531', I: '#fff3a8',
  l: '#1c4a9e', L: '#3d86ff', m: '#a6d0ff', o: '#8a3d08', O: '#ff8c1f', P: '#ffd08a',
  n: '#25252e', v: '#4b4b5a', V: '#9a9aae', u: '#5f5d57', t: '#85827a', W: '#b4b0a5',
  C: '#8a8478', Q: '#6a655b',
  // required (blue) gem: body, dark facet, light facet, glint
  Z: '#1f74ff', M: '#0a2c9a', '7': '#8fe3ff', '8': '#f4feff',
}

export const PALETTES: Record<WorldId, Pal> = {
  angkor: {
    ...SHARED,
    '0': '#2b1a0b', '1': '#6b4a24', '2': '#a07a3e', '3': '#c9a35c', '4': '#e3c88a', '5': '#f7e8bd',
    p: '#1f1509', s: '#34261a', q: '#4a3822', r: '#5e4a2f',
    g: '#14391a', G: '#2e7525', h: '#55ae38', H: '#9adf5f',
    d: '#3c2410', D: '#6b4120', e: '#98602c', E: '#d3a35f',
    a: '#ff7aa8', b: '#ffe066', c: '#ff9a2e', x: '#1fc7b6', X: '#0e8c80',
  },
  bavaria: {
    ...SHARED,
    '0': '#0e0f15', '1': '#2a2d3a', '2': '#4a4f62', '3': '#6f7690', '4': '#98a0b8', '5': '#c3c9da',
    p: '#101118', s: '#23252f', q: '#2f3240', r: '#3f4356',
    g: '#12301f', G: '#1f5a33', h: '#34894a', H: '#6cc27a',
    d: '#2a2018', D: '#4d3a2a', e: '#725740', E: '#a58a6a',
    a: '#ff9a2e', b: '#ffd35a', c: '#ff5a1f', x: '#3f7cff', X: '#2450b8',
  },
  tibet: {
    ...SHARED,
    '0': '#14263a', '1': '#3a5470', '2': '#5d7f9f', '3': '#9cc3dd', '4': '#cfe6f4', '5': '#ffffff',
    p: '#1d4a70', s: '#4f88b2', q: '#79b3d8', r: '#bfe3f5',
    g: '#2c4a3a', G: '#4d7a55', h: '#7fae78', H: '#b6d9a0',
    d: '#4a3a30', D: '#7a5e48', e: '#a58468', E: '#d9c2a6',
    a: '#9ee7ff', b: '#ffffff', c: '#ffb13b', x: '#ffb02e', X: '#d27a10',
  },
}
