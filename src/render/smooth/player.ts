/**
 * Smooth vector miner: yellow hard hat with headlamp, orange hi-vis vest with reflective stripes over a work shirt,
 * gloves, heavy boots and a big pickaxe that is visible in every state.
 * Painted in tile units (scale = ts) from a small sine rig; every (facing, state, frame) is baked into the atlas.
 * Facing left is the right-facing sprite mirrored at blit time.
 */
import { atlas } from './atlas'
import { FRAME_COUNTS } from './animator'
import type { ExplorerState } from './animator'
import { darken, ellipse, lighten, linear, radial, rgba, rrect } from './paint'

export type PaintFacing = 'right' | 'up' | 'down'
export interface ExplorerPose { facing: PaintFacing; state: ExplorerState; phase: number }

/** Transparent margin around the sprite for helmet / pickaxe overshoot. */
export const EXPLORER_PAD = 0.4

/** Whole-figure scale about the feet: the miner is bigger than its tile's old explorer. */
const BODY_SCALE = 1.2

const SKIN = '#e9ac7c'
const SHIRT = '#4d6e92'
const VEST = '#ff7a12'
const REFLECT = '#e8f2f0'
const PANTS = '#3d465a'
const BOOT = '#4a2e18'
const GLOVE = '#b98440'
const HELMET = '#f5c518'
const HAIR = '#4a2c16'
const WOOD = '#9a6530'
const OUT = '#241608'

interface Rig {
  bob: number        // body vertical offset (tile units)
  lean: number       // upper-body rotation about the hip (rad, + = forward)
  legF: number       // leg swing angles from vertical (rad)
  legB: number
  armF: number       // arm angle from straight down (rad, + = forward)
  armB: number
  pick: number       // pickaxe angle from straight up (rad, clockwise)
  swing: boolean     // pickaxe drives the front arm (dig)
  blink: boolean
  tilt: number       // whole-body tilt about the feet (fall)
  squash: number     // vertical squash about the feet (fall)
  stars: boolean
  wide: boolean      // eyes wide (fall)
}

function rigFor(state: ExplorerState, f: number): Rig {
  const n = FRAME_COUNTS[state]
  const a = (f / n) * Math.PI * 2
  const r: Rig = {
    bob: 0, lean: 0, legF: 0, legB: 0, armF: 0.1, armB: -0.1, pick: 0.3, swing: false,
    blink: false, tilt: 0, squash: 1, stars: false, wide: false,
  }
  switch (state) {
    case 'idle':
      r.bob = Math.sin(a) * 0.008
      r.armF = 0.1 + Math.sin(a) * 0.04
      r.armB = -0.1 - Math.sin(a) * 0.04
      r.pick = 0.3 + Math.sin(a) * 0.03
      r.blink = f === 3
      break
    case 'walk': {
      const s = Math.sin(a)
      r.legF = s * 0.5; r.legB = -s * 0.5
      r.armF = 0.55 + s * 0.12; r.armB = s * 0.5
      r.pick = -0.5 + s * 0.06
      r.bob = -Math.abs(Math.cos(a)) * 0.022
      r.lean = 0.04
      break
    }
    case 'run': {
      const s = Math.sin(a)
      r.legF = s * 0.85; r.legB = -s * 0.85
      r.armF = 0.75 + s * 0.2; r.armB = s * 0.95 + 0.35
      r.pick = -0.95 + s * 0.08
      r.bob = -Math.abs(Math.cos(a)) * 0.04
      r.lean = 0.16
      break
    }
    case 'dig': {
      const picks = [-0.7, 0.2, 1.4, 2.3, 1.2]
      const leans = [-0.06, -0.08, 0.04, 0.16, 0.07]
      r.pick = picks[f]
      r.swing = true
      r.lean = leans[f]
      r.legF = 0.28; r.legB = -0.28
      r.armB = picks[f] * 0.4 + 0.5
      r.bob = f === 3 ? 0.014 : 0
      break
    }
    case 'push': {
      const s = Math.sin(a)
      r.lean = 0.24
      r.armF = 1.3; r.armB = 1.2
      r.pick = -1.75
      r.legF = 0.55 + s * 0.2; r.legB = -0.55 - s * 0.2
      r.bob = -Math.abs(s) * 0.008
      break
    }
    case 'fall': {
      r.wide = true
      r.armF = 2.6; r.armB = 2.9
      r.pick = 0.6
      r.legF = 0.5; r.legB = -0.4
      if (f === 0) r.tilt = 0.35
      else if (f === 1) { r.tilt = 1.25; r.lean = -0.2; r.pick = 1.0 }
      else if (f === 2) { r.squash = 0.45; r.armF = 1.4; r.armB = -1.4; r.legF = 0.7; r.legB = -0.7; r.pick = 2.9 }
      else { r.squash = 0.35; r.armF = 1.5; r.armB = -1.5; r.legF = 0.8; r.legB = -0.8; r.stars = true; r.wide = false; r.blink = true; r.pick = 2.9 }
      if (f === 2) r.stars = true
      break
    }
  }
  return r
}

/** Round-capped limb with a dark outline and a soft highlight. */
function limb(
  c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, col: string
) {
  c.lineCap = 'round'
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1)
  c.strokeStyle = OUT; c.lineWidth = w + 0.026; c.stroke()
  c.strokeStyle = col; c.lineWidth = w; c.stroke()
  c.strokeStyle = rgba(lighten(col, 0.4), 0.5); c.lineWidth = w * 0.28
  c.beginPath(); c.moveTo(x0 - w * 0.17, y0); c.lineTo(x1 - w * 0.17, y1); c.stroke()
}

/** Heavy work boot; the side view points the toe right. */
function boot(c: CanvasRenderingContext2D, x: number, y: number, front: boolean) {
  c.save()
  c.translate(x, y)
  const w = front ? 0.17 : 0.24
  const x0 = front ? -w / 2 : -0.1
  rrect(c, x0, -0.06, w, 0.12, front ? [0.05, 0.05, 0.03, 0.03] : [0.04, 0.07, 0.035, 0.025])
  c.fillStyle = linear(c, 0, -0.06, 0, 0.06, [[0, lighten(BOOT, 0.3)], [1, darken(BOOT, 0.3)]])
  c.fill()
  c.strokeStyle = OUT; c.lineWidth = 0.016; c.stroke()
  // dark sole
  rrect(c, x0 + 0.004, 0.036, w - 0.008, 0.022, 0.01)
  c.fillStyle = '#17110a'; c.fill()
  // steel toe cap
  if (!front) {
    rrect(c, x0 + w - 0.085, -0.04, 0.08, 0.075, [0.01, 0.045, 0.02, 0.01])
    c.fillStyle = rgba('#9aa6b1', 0.6); c.fill()
  }
  c.restore()
}

/** Leather work glove with a cuff. */
function glove(c: CanvasRenderingContext2D, x: number, y: number) {
  ellipse(c, x, y, 0.062, 0.058)
  c.fillStyle = radial(c, x, y, 0, 0.07, [[0, lighten(GLOVE, 0.25)], [1, darken(GLOVE, 0.35)]], x - 0.02, y - 0.02)
  c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.014; c.stroke()
  ellipse(c, x - 0.01, y - 0.012, 0.02, 0.012)
  c.fillStyle = 'rgba(255,235,190,0.35)'; c.fill()
}

/**
 * Big pickaxe held at (hx, hy); `th` is the shaft angle from straight up (clockwise).
 * Long wooden shaft with a double-ended curved steel head.
 */
function pickaxe(c: CanvasRenderingContext2D, hx: number, hy: number, th: number) {
  const dx = Math.sin(th), dy = -Math.cos(th)
  const nx = Math.cos(th), ny = Math.sin(th)
  const ex = hx + dx * 0.42, ey = hy + dy * 0.42
  const bx = hx - dx * 0.22, by = hy - dy * 0.22
  // shaft
  c.lineCap = 'round'
  c.beginPath(); c.moveTo(bx, by); c.lineTo(ex, ey)
  c.strokeStyle = OUT; c.lineWidth = 0.078; c.stroke()
  c.strokeStyle = linear(c, bx - 0.04, by, bx + 0.04, by, [[0, lighten(WOOD, 0.25)], [1, darken(WOOD, 0.3)]])
  c.lineWidth = 0.052; c.stroke()
  c.strokeStyle = 'rgba(255,230,170,0.35)'; c.lineWidth = 0.013
  c.beginPath(); c.moveTo(bx - 0.012, by); c.lineTo(ex - 0.012, ey); c.stroke()
  // crescent steel head: both points curve down toward the shaft's butt
  const span = 0.27, droop = 0.1, bulge = 0.075
  const ax = ex - nx * span, ay = ey - ny * span
  const zx = ex + nx * span, zy = ey + ny * span
  c.beginPath()
  c.moveTo(ax - dx * 0.0, ay - dy * 0.0)
  c.quadraticCurveTo(ex + dx * bulge * 2.2, ey + dy * bulge * 2.2, zx, zy)
  c.quadraticCurveTo(ex - dx * droop * 0.45, ey - dy * droop * 0.45, ax, ay)
  c.closePath()
  c.fillStyle = linear(c, ex - nx * span, ey - ny * span, ex + nx * span, ey + dy * 0.1 + ny * span,
    [[0, '#f1f6fa'], [0.45, '#a3afba'], [1, '#56616d']])
  c.fill()
  c.strokeStyle = OUT; c.lineWidth = 0.02; c.lineJoin = 'round'; c.stroke()
  // thick centre block / eye of the head
  c.save(); c.translate(ex, ey); c.rotate(th)
  rrect(c, -0.05, -0.04, 0.1, 0.09, 0.02)
  c.fillStyle = linear(c, -0.05, -0.04, 0.05, 0.05, [[0, '#8d99a5'], [1, '#3e4752']]); c.fill()
  c.strokeStyle = OUT; c.lineWidth = 0.015; c.stroke()
  c.restore()
  // glint along the upper edge
  c.beginPath()
  c.moveTo(ax + nx * 0.03, ay + ny * 0.03)
  c.quadraticCurveTo(ex + dx * bulge * 1.6, ey + dy * bulge * 1.6, ex - nx * 0.03 + nx * 0.12, ey - ny * 0.03 + ny * 0.12)
  c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 0.011; c.stroke()
}

function helmet(c: CanvasRenderingContext2D, hx: number, hy: number, tilt: number, view: 'side' | 'front' | 'back') {
  c.save()
  c.translate(hx, hy); c.rotate(tilt)
  const side = view === 'side'
  // dome
  c.beginPath()
  c.moveTo(-0.135, 0.0)
  c.bezierCurveTo(-0.14, -0.11, -0.07, -0.17, 0, -0.165)
  c.bezierCurveTo(0.07, -0.17, 0.14, -0.11, 0.135, 0.0)
  c.closePath()
  c.fillStyle = linear(c, -0.12, -0.17, 0.12, 0.02, [[0, lighten(HELMET, 0.4)], [0.5, HELMET], [1, darken(HELMET, 0.32)]])
  c.fill()
  c.strokeStyle = OUT; c.lineWidth = 0.017; c.stroke()
  // centre ridge
  c.save(); c.clip()
  if (side) {
    c.beginPath(); c.moveTo(-0.12, -0.02); c.quadraticCurveTo(0, -0.2, 0.12, -0.02)
    c.strokeStyle = rgba(lighten(HELMET, 0.45), 0.8); c.lineWidth = 0.032; c.stroke()
    c.strokeStyle = rgba(darken(HELMET, 0.35), 0.5); c.lineWidth = 0.009
    c.beginPath(); c.moveTo(-0.12, -0.005); c.quadraticCurveTo(0, -0.185, 0.12, -0.005); c.stroke()
  } else {
    c.fillStyle = rgba(lighten(HELMET, 0.45), 0.85); c.fillRect(-0.017, -0.18, 0.034, 0.2)
    c.fillStyle = rgba(darken(HELMET, 0.35), 0.45); c.fillRect(-0.017, -0.18, 0.005, 0.2); c.fillRect(0.012, -0.18, 0.005, 0.2)
  }
  c.restore()
  // brim
  if (side) {
    c.beginPath()
    c.moveTo(-0.14, -0.005)
    c.lineTo(0.12, -0.005)
    c.quadraticCurveTo(0.2, -0.002, 0.2, 0.02)
    c.quadraticCurveTo(0.12, 0.034, -0.14, 0.026)
    c.closePath()
  } else {
    rrect(c, -0.16, -0.005, 0.32, 0.036, 0.016)
  }
  c.fillStyle = linear(c, 0, -0.01, 0, 0.035, [[0, lighten(HELMET, 0.1)], [1, darken(HELMET, 0.38)]])
  c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.016; c.stroke()
  // headlamp / back clip
  if (view === 'back') {
    rrect(c, -0.045, -0.095, 0.09, 0.07, 0.015)
    c.fillStyle = linear(c, 0, -0.095, 0, -0.025, [[0, '#59636d'], [1, '#272d33']]); c.fill()
    c.strokeStyle = OUT; c.lineWidth = 0.012; c.stroke()
  } else {
    const lx = side ? 0.115 : 0, ly = -0.085
    const lw = side ? 0.075 : 0.09
    // light cone
    const gx = side ? lx + 0.06 : lx
    c.save()
    ellipse(c, gx, ly, side ? 0.15 : 0.13, 0.12)
    c.fillStyle = radial(c, gx, ly, 0, side ? 0.15 : 0.13, [[0, 'rgba(255,248,190,0.55)'], [0.5, 'rgba(255,240,150,0.22)'], [1, 'rgba(255,240,150,0)']])
    c.fill()
    c.restore()
    rrect(c, lx - lw / 2, ly - 0.032, lw, 0.064, 0.02)
    c.fillStyle = linear(c, 0, ly - 0.032, 0, ly + 0.032, [[0, '#8b95a0'], [1, '#2e353c']]); c.fill()
    c.strokeStyle = OUT; c.lineWidth = 0.014; c.stroke()
    const lensX = side ? lx + lw / 2 - 0.018 : lx
    ellipse(c, lensX, ly, 0.026, 0.026)
    c.fillStyle = radial(c, lensX, ly, 0, 0.028, [[0, '#ffffff'], [0.6, '#fff3a8'], [1, '#e0b83a']]); c.fill()
    c.strokeStyle = OUT; c.lineWidth = 0.01; c.stroke()
  }
  c.restore()
}

function eye(c: CanvasRenderingContext2D, x: number, y: number, blink: boolean, wide: boolean) {
  if (blink) {
    c.beginPath(); c.moveTo(x - 0.02, y); c.lineTo(x + 0.02, y)
    c.strokeStyle = OUT; c.lineWidth = 0.014; c.lineCap = 'round'; c.stroke()
    return
  }
  if (wide) { ellipse(c, x, y, 0.028, 0.034); c.fillStyle = '#fff'; c.fill() }
  ellipse(c, x, y, wide ? 0.014 : 0.017, wide ? 0.018 : 0.023)
  c.fillStyle = '#1b120a'; c.fill()
  ellipse(c, x - 0.004, y - 0.008, 0.005, 0.006)
  c.fillStyle = '#fff'; c.fill()
}

function brow(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1)
  c.lineCap = 'round'; c.strokeStyle = HAIR; c.lineWidth = 0.02; c.stroke()
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  c.save(); c.translate(x, y); c.rotate(rot)
  c.beginPath()
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.4 : r
    const an = (i / 8) * Math.PI * 2
    c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr)
  }
  c.closePath()
  c.fillStyle = radial(c, 0, 0, 0, r, [[0, '#fffbe0'], [1, '#ffcf3a']])
  c.fill()
  c.strokeStyle = 'rgba(120,70,0,0.7)'; c.lineWidth = 0.01; c.stroke()
  c.restore()
}

/** Orange hi-vis vest over the work shirt, with two reflective stripes (and shoulder bands front/back). */
function vest(c: CanvasRenderingContext2D, tw: number, y0: number, view: 'side' | 'front' | 'back') {
  const h = 0.25
  rrect(c, -tw, y0, tw * 2, h, [0.07, 0.07, 0.04, 0.04])
  c.fillStyle = linear(c, -tw, y0, tw, y0 + h, [[0, lighten(VEST, 0.3)], [0.5, VEST], [1, darken(VEST, 0.3)]])
  c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.016; c.stroke()
  c.save()
  rrect(c, -tw, y0, tw * 2, h, [0.07, 0.07, 0.04, 0.04]); c.clip()
  const stripe = (yy: number) => {
    c.fillStyle = linear(c, -tw, 0, tw, 0, [[0, '#c3d0d0'], [0.35, REFLECT], [0.7, '#ffffff'], [1, '#aebcbc']])
    c.fillRect(-tw, yy, tw * 2, 0.03)
    c.fillStyle = 'rgba(40,50,50,0.35)'
    c.fillRect(-tw, yy, tw * 2, 0.005); c.fillRect(-tw, yy + 0.026, tw * 2, 0.004)
  }
  stripe(y0 + 0.1); stripe(y0 + 0.16)
  if (view !== 'side') {
    const sx = tw * 0.52
    c.fillStyle = REFLECT
    c.fillRect(-sx - 0.015, y0, 0.03, 0.1); c.fillRect(sx - 0.015, y0, 0.03, 0.1)
  }
  c.restore()
  if (view === 'front') {
    // open V collar showing the shirt, centre zip
    c.beginPath(); c.moveTo(-0.06, y0); c.lineTo(0, y0 + 0.07); c.lineTo(0.06, y0); c.closePath()
    c.fillStyle = darken(SHIRT, 0.1); c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.012; c.stroke()
    c.beginPath(); c.moveTo(0, y0 + 0.07); c.lineTo(0, y0 + h); c.strokeStyle = rgba(darken(VEST, 0.5), 0.8); c.lineWidth = 0.011; c.stroke()
  } else if (view === 'side') {
    c.beginPath(); c.moveTo(0.02, y0 + 0.005); c.lineTo(0.075, y0 + 0.03); c.lineTo(0.09, y0 + 0.0)
    c.strokeStyle = darken(SHIRT, 0.1); c.lineWidth = 0.02; c.stroke()
  }
}

/** Paint one miner pose into a tile-sized box (0..ts); helmet / pickaxe may overshoot into the pad. */
export function paintExplorer(c: CanvasRenderingContext2D, ts: number, pose: ExplorerPose) {
  const n = FRAME_COUNTS[pose.state]
  const f = Math.max(0, Math.min(n - 1, Math.floor(pose.phase * n)))
  const rig = rigFor(pose.state, f)
  const side = pose.facing === 'right'
  const back = pose.facing === 'up'
  const view: 'side' | 'front' | 'back' = side ? 'side' : back ? 'back' : 'front'

  c.save()
  c.scale(ts, ts)

  // ground shadow
  const sw = rig.squash < 1 ? 0.4 : 0.3
  c.save(); c.translate(0.5, 0.9); c.scale(1, 0.22)
  ellipse(c, 0, 0, sw, sw)
  c.fillStyle = radial(c, 0, 0, 0, sw, [[0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']]); c.fill()
  c.restore()

  // whole-body transform (stocky scale, fall tilt / squash) about the feet
  c.translate(0.5, 0.9)
  c.rotate(rig.tilt)
  c.scale(BODY_SCALE * (rig.squash < 1 ? 1 + (1 - rig.squash) * 0.55 : 1), BODY_SCALE * rig.squash)
  c.translate(-0.5, -0.9)

  const hipX = 0.5, hipY = 0.62 + rig.bob
  const LEG = 0.26

  // ── legs ────────────────────────────────────────────────────────────────
  const drawLeg = (ang: number, off: number, shade: number) => {
    const col = shade ? darken(PANTS, shade) : PANTS
    if (side) {
      const fx = hipX + Math.sin(ang) * LEG
      const fy = hipY + Math.cos(ang) * LEG - Math.max(0, -Math.sin(ang)) * 0.02
      limb(c, hipX, hipY, fx, fy, 0.165, col)
      boot(c, fx + 0.03, fy + 0.03, false)
    } else {
      const lx = hipX + off
      const fy = hipY + Math.cos(ang) * LEG - Math.max(0, Math.abs(Math.sin(ang)) * 0.05)
      limb(c, lx, hipY, lx, fy, 0.16, col)
      boot(c, lx, fy + 0.03, true)
    }
  }
  if (side) { drawLeg(rig.legB, 0, 0.25); drawLeg(rig.legF, 0, 0) }
  else { drawLeg(rig.legB, -0.105, 0.1); drawLeg(rig.legF, 0.105, 0.1) }

  // ── upper body (rotated about the hip for lean) ─────────────────────────
  c.save()
  c.translate(hipX, hipY)
  c.rotate(rig.lean)

  const shY = -0.2
  const ARM = 0.24
  const handAt = (sx: number, ang: number, wob: number): [number, number] => {
    if (side) return [sx + Math.sin(ang) * ARM, shY + Math.cos(ang) * ARM]
    return [sx + wob, shY + Math.cos(ang) * ARM]
  }
  /** Draws the sleeve and returns the hand position (glove drawn by the caller). */
  const arm = (sx: number, ang: number, wob: number, col: string, swing: boolean): [number, number] => {
    let hx: number, hy: number
    if (swing) {
      const dxp = side ? Math.sin(rig.pick) : Math.sin(rig.pick) * 0.3
      hx = sx + dxp * 0.2; hy = shY - Math.cos(rig.pick) * 0.2
    } else [hx, hy] = handAt(sx, ang, wob)
    limb(c, sx, shY, hx, hy, 0.13, col)
    return [hx, hy]
  }

  const sleeveB = darken(SHIRT, 0.3), sleeveF = darken(SHIRT, 0.02)
  const pickTh = side ? rig.pick : (rig.swing ? rig.pick * 0.55 + 0.3 : rig.pick * 0.5 + 0.2)

  if (side) {
    // lamp battery pack on the back of the belt
    rrect(c, -0.24, -0.1, 0.09, 0.08, 0.02)
    c.fillStyle = linear(c, -0.2, -0.1, -0.11, -0.02, [[0, '#59636d'], [1, '#272d33']]); c.fill()
    c.strokeStyle = OUT; c.lineWidth = 0.013; c.stroke()
    const [bx, by] = arm(-0.02, rig.armB, 0, sleeveB, false)
    glove(c, bx, by)
  } else if (back) {
    for (const sx of [-0.23, 0.23]) {
      const [bx, by] = arm(sx, sx < 0 ? rig.armB : rig.armF, sx < 0 ? -0.02 : 0.02, sleeveB, false)
      glove(c, bx, by)
    }
  } else {
    const [bx, by] = arm(-0.23, rig.armB, -0.02, sleeveB, false)
    glove(c, bx, by)
  }

  // torso: work shirt hem under the vest, then the vest
  const tw = side ? 0.18 : 0.235
  rrect(c, -tw + 0.01, shY - 0.03, tw * 2 - 0.02, 0.27, 0.05)
  c.fillStyle = SHIRT; c.fill()
  vest(c, tw, shY - 0.03, view)
  // belt with buckle at the waist
  c.fillStyle = linear(c, 0, -0.05, 0, 0.0, [[0, '#4a3018'], [1, '#1c1108']])
  rrect(c, -tw + 0.004, -0.045, tw * 2 - 0.008, 0.045, 0.012); c.fill()
  if (!back) {
    rrect(c, side ? 0.03 : -0.026, -0.044, 0.05, 0.04, 0.008)
    c.fillStyle = linear(c, 0, -0.044, 0.04, 0, [[0, '#e9edf0'], [1, '#7c8791']]); c.fill()
    c.strokeStyle = OUT; c.lineWidth = 0.01; c.stroke()
  }

  // head
  const hx = side ? 0.02 : 0, hy = shY - 0.135
  // neck
  rrect(c, hx - 0.045, shY - 0.06, 0.09, 0.07, 0.02); c.fillStyle = darken(SKIN, 0.22); c.fill()
  if (side) { ellipse(c, hx - 0.04, hy + 0.015, 0.1, 0.1); c.fillStyle = HAIR; c.fill() }
  ellipse(c, hx, hy, side ? 0.105 : 0.115, 0.108)
  c.fillStyle = back ? linear(c, hx - 0.11, hy - 0.1, hx + 0.11, hy + 0.1, [[0, lighten(HAIR, 0.15)], [1, darken(HAIR, 0.3)]])
    : radial(c, hx, hy, 0, 0.12, [[0, lighten(SKIN, 0.2)], [0.7, SKIN], [1, darken(SKIN, 0.22)]], hx - 0.03, hy - 0.03)
  c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.016; c.stroke()
  if (side) {
    ellipse(c, hx + 0.105, hy + 0.015, 0.02, 0.023); c.fillStyle = SKIN; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.011; c.stroke()
    ellipse(c, hx - 0.03, hy + 0.025, 0.018, 0.028); c.fillStyle = darken(SKIN, 0.15); c.fill()
    // stubble on the jaw and a bushy moustache
    ellipse(c, hx + 0.03, hy + 0.07, 0.07, 0.035); c.fillStyle = 'rgba(74,44,22,0.38)'; c.fill()
    ellipse(c, hx + 0.085, hy + 0.045, 0.036, 0.016); c.fillStyle = HAIR; c.fill()
    eye(c, hx + 0.055, hy + 0.0, rig.blink, rig.wide)
    brow(c, hx + 0.035, hy - 0.03, hx + 0.08, hy - 0.022)
    c.beginPath(); c.moveTo(hx + 0.05, hy + 0.078); c.quadraticCurveTo(hx + 0.07, hy + 0.085, hx + 0.085, hy + 0.07)
    c.strokeStyle = rig.wide ? '#5a1a1a' : darken(SKIN, 0.5); c.lineWidth = 0.012; c.stroke()
  } else if (!back) {
    ellipse(c, hx, hy + 0.07, 0.085, 0.036); c.fillStyle = 'rgba(74,44,22,0.38)'; c.fill()
    eye(c, hx - 0.045, hy + 0.0, rig.blink, rig.wide)
    eye(c, hx + 0.045, hy + 0.0, rig.blink, rig.wide)
    brow(c, hx - 0.07, hy - 0.022, hx - 0.025, hy - 0.03)
    brow(c, hx + 0.025, hy - 0.03, hx + 0.07, hy - 0.022)
    ellipse(c, hx, hy + 0.04, 0.016, 0.013); c.fillStyle = darken(SKIN, 0.12); c.fill()
    ellipse(c, hx, hy + 0.058, 0.05, 0.015); c.fillStyle = HAIR; c.fill()
    if (rig.wide) { ellipse(c, hx, hy + 0.088, 0.018, 0.022); c.fillStyle = '#5a1a1a'; c.fill() }
    else {
      c.beginPath(); c.moveTo(hx - 0.03, hy + 0.082); c.quadraticCurveTo(hx, hy + 0.098, hx + 0.03, hy + 0.082)
      c.strokeStyle = darken(SKIN, 0.5); c.lineWidth = 0.012; c.stroke()
    }
  }
  // helmet shadow on the forehead
  c.save()
  ellipse(c, hx, hy, side ? 0.105 : 0.115, 0.108); c.clip()
  c.fillStyle = 'rgba(30,15,0,0.3)'; c.fillRect(hx - 0.13, hy - 0.12, 0.26, 0.095)
  c.restore()
  helmet(c, hx + (side ? 0.005 : 0), hy - 0.05, rig.tilt ? -0.1 : (side ? rig.lean * 0.3 : 0), view)

  // front arm, pickaxe and glove in front of the torso
  const fsx = side ? 0.03 : 0.23
  const [ax, ay] = arm(fsx, rig.armF, side ? 0 : 0.01, sleeveF, rig.swing)
  pickaxe(c, ax, ay, pickTh)
  glove(c, ax, ay)
  if (!side && !back) {
    const [bx, by] = arm(-0.23, rig.armB, -0.01, sleeveF, false)
    glove(c, bx, by)
  }
  c.restore() // upper body

  c.restore() // scale
  // (stars drawn after un-transforming the body)
  if (rig.stars) {
    c.save()
    c.scale(ts, ts)
    const k = f * 0.7
    star(c, 0.28, 0.6, 0.05, k)
    star(c, 0.5, 0.46, 0.06, -k + 1)
    star(c, 0.72, 0.6, 0.045, k + 2)
    c.restore()
  }
}

// ─── Atlas glue ───────────────────────────────────────────────────────────────
export function explorerSpriteName(facing: PaintFacing, state: ExplorerState, frame: number): string {
  return `ex:${facing}:${state}:${frame}`
}

/** Blit the explorer sprite at tile top-left (x, y), baking it on first use. `left` mirrors the right sprite. */
export function drawExplorer(
  c: CanvasRenderingContext2D, x: number, y: number, ts: number,
  facing: 'left' | PaintFacing, state: ExplorerState, frame: number
) {
  const pf: PaintFacing = facing === 'left' ? 'right' : facing
  const n = FRAME_COUNTS[state]
  const f = Math.max(0, Math.min(n - 1, frame | 0))
  const name = explorerSpriteName(pf, state, f)
  atlas.bake(name, ts, (cc, t) => paintExplorer(cc, t, { facing: pf, state, phase: (f + 0.5) / n }), {
    pad: Math.ceil(ts * EXPLORER_PAD),
  })
  atlas.draw(c, name, Math.round(x), Math.round(y), facing === 'left')
}
