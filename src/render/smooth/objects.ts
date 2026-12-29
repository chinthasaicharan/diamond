/**
 * Smooth vector painters for in-level objects. Every painter draws in local tile coordinates
 * (0,0)-(ts,ts) and is baked once per (world, ts, frame) into the atlas by index.ts.
 */
import type { WorldId } from '../../engine/types'
import { darken, ellipse, lighten, linear, mix, radial, rgba, rnd, rrect, withShadow } from './paint'
import { smoothPalette } from './palette'

export type ObjPainter = (c: CanvasRenderingContext2D, ts: number, world: WorldId, frame: number) => void

export interface ObjKind {
  /** number of animation frames */
  n: number
  /** frames per second when n > 1 */
  fps: number
  /** composite the floor underneath (false for object-only sprites with transparent bg) */
  floor: boolean
  /** extra transparent margin in tiles for object-only sprites */
  pad?: number
  paint: ObjPainter
}

const GOLD: [string, string, string, string] = ['#fff6b0', '#f7c948', '#c68a14', '#7a4d08']
const TAU = Math.PI * 2

// ─── helpers ────────────────────────────────────────────────────────────────
function lw(ts: number, k: number) { return Math.max(1, ts * k) }

function softShadow(c: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, a = 0.42) {
  c.save()
  c.translate(cx, cy)
  c.scale(1, ry / rx)
  c.fillStyle = radial(c, 0, 0, 0, rx, [[0, `rgba(0,0,0,${a})`], [0.6, `rgba(0,0,0,${a * 0.5})`], [1, 'rgba(0,0,0,0)']])
  c.beginPath()
  c.arc(0, 0, rx, 0, TAU)
  c.fill()
  c.restore()
}

function glow(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, a: number) {
  c.fillStyle = radial(c, cx, cy, 0, r, [[0, rgba(color, a)], [0.5, rgba(color, a * 0.4)], [1, rgba(color, 0)]])
  c.beginPath()
  c.arc(cx, cy, r, 0, TAU)
  c.fill()
}

function poly(c: CanvasRenderingContext2D, pts: [number, number][]) {
  c.beginPath()
  c.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1])
  c.closePath()
}

/** Four-point sparkle with a soft halo. */
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, a = 1) {
  if (r <= 0.3 || a <= 0) return
  glow(c, x, y, r * 1.5, '#ffffff', 0.5 * a)
  c.fillStyle = `rgba(255,255,255,${a})`
  c.beginPath()
  c.moveTo(x, y - r)
  c.quadraticCurveTo(x, y, x + r, y)
  c.quadraticCurveTo(x, y, x, y + r)
  c.quadraticCurveTo(x, y, x - r, y)
  c.quadraticCurveTo(x, y, x, y - r)
  c.fill()
}

function goldFill(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  return linear(c, x0, y0, x1, y1, [[0, GOLD[0]], [0.35, GOLD[1]], [0.75, GOLD[2]], [1, GOLD[3]]])
}

function rivet(c: CanvasRenderingContext2D, x: number, y: number, r: number, base = '#9aa0a8') {
  c.fillStyle = radial(c, x, y, 0, r, [[0, lighten(base, 0.6)], [0.6, base], [1, darken(base, 0.5)]], x - r * 0.3, y - r * 0.3)
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  c.fill()
}

// ─── boulder ────────────────────────────────────────────────────────────────
function boulderColors(world: WorldId) {
  if (world === 'angkor') return { base: '#b79c6a', dark: '#5e4a2a', light: '#f0dba6' }
  if (world === 'bavaria') return { base: '#8b8f9c', dark: '#3a3d4a', light: '#d4d8e4' }
  return { base: '#9fb7ca', dark: '#44607a', light: '#eef8ff' }
}

function paintBoulder(c: CanvasRenderingContext2D, ts: number, world: WorldId, falling: boolean) {
  const { base, dark, light } = boulderColors(world)
  const cx = ts * 0.5, cy = ts * 0.55, r = ts * 0.41
  softShadow(c, cx, ts * 0.92, r * 0.95, ts * 0.075, falling ? 0.28 : 0.5)
  if (falling) {
    // motion streaks above the rock
    for (let i = 0; i < 4; i++) {
      const x = cx + (i - 1.5) * r * 0.5
      const top = -ts * (0.12 + 0.07 * ((i * 5) % 3))
      c.strokeStyle = linear(c, 0, top, 0, cy - r * 0.5, [[0, rgba(light, 0)], [1, rgba(light, 0.55)]])
      c.lineWidth = lw(ts, 0.035)
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(x, top)
      c.lineTo(x, cy - r * (0.75 - 0.15 * (i % 2)))
      c.stroke()
    }
  }
  // irregular outline, smoothed through midpoints
  const N = 14
  const pts: [number, number][] = []
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU
    const rr = r * (0.9 + 0.11 * rnd(i, 3, 17))
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.97])
  }
  const body = () => {
    c.beginPath()
    const m = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const s = m(pts[N - 1], pts[0])
    c.moveTo(s[0], s[1])
    for (let i = 0; i < N; i++) {
      const e = m(pts[i], pts[(i + 1) % N])
      c.quadraticCurveTo(pts[i][0], pts[i][1], e[0], e[1])
    }
    c.closePath()
  }
  body()
  c.fillStyle = radial(c, cx, cy, 0, r * 1.15, [[0, lighten(base, 0.38)], [0.5, base], [1, darken(base, 0.5)]], cx - r * 0.38, cy - r * 0.42)
  c.fill()
  c.save()
  body()
  c.clip()
  // mottling
  for (let i = 0; i < 12; i++) {
    const x = cx + (rnd(i, 1, 21) - 0.5) * r * 1.7, y = cy + (rnd(i, 2, 21) - 0.5) * r * 1.7
    const rr = r * (0.12 + rnd(i, 3, 21) * 0.2)
    c.fillStyle = rgba(rnd(i, 4, 21) > 0.45 ? dark : light, 0.16)
    ellipse(c, x, y, rr, rr * 0.7, rnd(i, 5, 21) * 3)
    c.fill()
  }
  // cracks: dark line with light lip
  const crack = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => {
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = rgba(light, 0.35)
    c.lineWidth = lw(ts, 0.026)
    c.beginPath(); c.moveTo(x0 + 1, y0 + 1); c.quadraticCurveTo(x1 + 1, y1 + 1, x2 + 1, y2 + 1); c.stroke()
    c.strokeStyle = rgba(darken(dark, 0.4), 0.8)
    c.lineWidth = lw(ts, 0.02)
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); c.stroke()
  }
  crack(cx + r * 0.1, cy - r * 0.5, cx + r * 0.3, cy - r * 0.1, cx + r * 0.1, cy + r * 0.25)
  crack(cx - r * 0.5, cy + r * 0.15, cx - r * 0.25, cy + r * 0.3, cx - r * 0.3, cy + r * 0.6)
  // bottom ambient occlusion + cool rim light on the lower right
  c.fillStyle = linear(c, 0, cy, 0, cy + r, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.38)']])
  c.fillRect(0, cy, ts, r + 2)
  c.restore()
  body()
  c.strokeStyle = rgba(darken(dark, 0.5), 0.85)
  c.lineWidth = lw(ts, 0.03)
  c.stroke()
  c.strokeStyle = rgba(world === 'tibet' ? '#ffffff' : light, 0.35)
  c.lineWidth = lw(ts, 0.025)
  c.beginPath()
  c.arc(cx, cy, r * 0.9, 0.15 * Math.PI, 0.6 * Math.PI)
  c.stroke()
  // specular highlight
  c.fillStyle = radial(c, cx - r * 0.38, cy - r * 0.45, 0, r * 0.45, [[0, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']])
  ellipse(c, cx - r * 0.38, cy - r * 0.45, r * 0.45, r * 0.32, -0.6)
  c.fill()
}

// ─── gems ───────────────────────────────────────────────────────────────────
interface GemColors { light: string; mid: string; dark: string; deep: string }
const BLUE: GemColors = { light: '#c9efff', mid: '#2f8dff', dark: '#0f4fd0', deep: '#082a7c' }
const PURPLE: GemColors = { light: '#f2cfff', mid: '#b055f5', dark: '#6a22b8', deep: '#35106e' }

function paintGem(c: CanvasRenderingContext2D, ts: number, col: GemColors, f: number, withFloorShadow = true) {
  const k = 0.92, cy = 0.52
  const p = (ux: number, uy: number): [number, number] => [ts * (0.5 + (ux - 0.5) * k), ts * (cy + (uy - 0.5) * k)]
  const L = p(0.1, 0.4), R = p(0.9, 0.4), TL = p(0.3, 0.16), TR = p(0.7, 0.16)
  const g1 = p(0.34, 0.4), g2 = p(0.66, 0.4), tip = p(0.5, 0.9)
  const ph = (f / 8) * TAU
  if (withFloorShadow) softShadow(c, ts * 0.5, ts * 0.9, ts * 0.3, ts * 0.06, 0.4)
  glow(c, ts * 0.5, ts * 0.5, ts * 0.48, col.mid, 0.5 + 0.18 * Math.sin(ph))
  const outline: [number, number][] = [L, TL, TR, R, tip]
  withShadow(c, ts * 0.06, 0, ts * 0.03, rgba(col.deep, 0.7), () => { poly(c, outline); c.fillStyle = col.dark; c.fill() })
  const facet = (pts: [number, number][], from: string, to: string, gx0: number, gy0: number, gx1: number, gy1: number) => {
    poly(c, pts)
    c.fillStyle = linear(c, gx0, gy0, gx1, gy1, [[0, from], [1, to]])
    c.fill()
  }
  // crown
  facet([L, TL, g1], mix(col.mid, col.light, 0.45), mix(col.mid, col.light, 0.15), L[0], L[1], g1[0], g1[1])
  facet([TL, TR, g2, g1], lighten(col.light, 0.55), col.light, 0, TL[1], 0, g1[1])
  facet([TR, R, g2], mix(col.mid, col.dark, 0.1), mix(col.mid, col.light, 0.2), R[0], TR[1], g2[0], g2[1])
  // pavilion
  facet([L, g1, tip], mix(col.mid, col.light, 0.1), col.dark, L[0], L[1], tip[0], tip[1])
  facet([g1, g2, tip], mix(col.mid, col.light, 0.25), col.mid, 0, g1[1], 0, tip[1])
  facet([g2, R, tip], col.dark, col.deep, g2[0], g2[1], tip[0], tip[1])
  // facet edges
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.strokeStyle = 'rgba(255,255,255,0.55)'
  c.lineWidth = lw(ts, 0.013)
  for (const seg of [[L, g1], [g1, g2], [g2, R], [TL, g1], [TR, g2], [g1, tip], [g2, tip]] as [number, number][][]) {
    c.beginPath(); c.moveTo(seg[0][0], seg[0][1]); c.lineTo(seg[1][0], seg[1][1]); c.stroke()
  }
  poly(c, outline)
  c.strokeStyle = rgba(col.deep, 0.95)
  c.lineWidth = lw(ts, 0.03)
  c.stroke()
  // moving glint band, clipped to the gem
  c.save()
  poly(c, outline)
  c.clip()
  const bx = ts * (-0.1 + (f / 8) * 1.3)
  c.fillStyle = linear(c, bx - ts * 0.12, 0, bx + ts * 0.12, 0, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']])
  c.beginPath()
  c.moveTo(bx - ts * 0.12 + ts * 0.18, ts * 0.1)
  c.lineTo(bx + ts * 0.12 + ts * 0.18, ts * 0.1)
  c.lineTo(bx + ts * 0.12 - ts * 0.18, ts * 0.95)
  c.lineTo(bx - ts * 0.12 - ts * 0.18, ts * 0.95)
  c.closePath()
  c.fill()
  c.restore()
  // sparkles
  star(c, ts * 0.36, ts * 0.3, ts * 0.13 * Math.max(0, Math.sin((f / 8) * Math.PI)), 1)
  star(c, ts * 0.68, ts * 0.55, ts * 0.08 * Math.max(0, Math.sin(((f + 4) % 8) / 8 * Math.PI)), 0.9)
}

// ─── key ────────────────────────────────────────────────────────────────────
function paintKey(c: CanvasRenderingContext2D, ts: number, f: number, shadow = true, k = 1.4) {
  if (shadow) softShadow(c, ts * 0.5, ts * 0.92, ts * 0.38, ts * 0.07, 0.5)
  const ph = (f / 8) * TAU
  glow(c, ts * 0.5, ts * 0.5, ts * 0.5, '#ffd54a', 0.5 + 0.15 * Math.sin(ph))
  c.save()
  c.translate(ts * 0.5, ts * 0.5)
  c.scale(k, k)
  c.rotate(Math.PI / 4)
  const u = ts
  withShadow(c, u * 0.05, 0, u * 0.03, 'rgba(0,0,0,0.55)', () => {
    // shaft + bit
    rrect(c, -u * 0.1, -u * 0.045, u * 0.46, u * 0.09, u * 0.03)
    c.fillStyle = goldFill(c, 0, -u * 0.05, 0, u * 0.05)
    c.fill()
    for (const [tx, th] of [[0.24, 0.17], [0.33, 0.12]] as [number, number][]) {
      rrect(c, u * tx - u * 0.035, 0, u * 0.07, u * th, u * 0.015)
      c.fillStyle = goldFill(c, u * tx - u * 0.04, 0, u * tx + u * 0.04, 0)
      c.fill()
    }
    // bow ring
    c.beginPath()
    c.arc(-u * 0.24, 0, u * 0.17, 0, TAU)
    c.arc(-u * 0.24, 0, u * 0.075, 0, TAU, true)
    c.fillStyle = goldFill(c, -u * 0.4, -u * 0.17, -u * 0.08, u * 0.17)
    c.fill('evenodd')
  })
  // dark outline so the key reads against any floor
  c.strokeStyle = 'rgba(40,20,0,0.9)'
  c.lineWidth = lw(ts, 0.02 / k)
  c.lineJoin = 'round'
  rrect(c, -u * 0.1, -u * 0.045, u * 0.46, u * 0.09, u * 0.03)
  c.stroke()
  for (const [tx, th] of [[0.24, 0.17], [0.33, 0.12]] as [number, number][]) {
    rrect(c, u * tx - u * 0.035, 0, u * 0.07, u * th, u * 0.015)
    c.stroke()
  }
  c.beginPath(); c.arc(-u * 0.24, 0, u * 0.17, 0, TAU); c.stroke()
  // collar rings and rims
  c.strokeStyle = rgba(GOLD[3], 0.9)
  c.lineWidth = lw(ts, 0.014)
  c.beginPath(); c.arc(-u * 0.24, 0, u * 0.17, 0, TAU); c.stroke()
  c.beginPath(); c.arc(-u * 0.24, 0, u * 0.075, 0, TAU); c.stroke()
  c.fillStyle = goldFill(c, -u * 0.1, -u * 0.07, -u * 0.04, u * 0.07)
  rrect(c, -u * 0.1, -u * 0.07, u * 0.05, u * 0.14, u * 0.02)
  c.fill()
  // top-lit shine along the shaft
  c.strokeStyle = 'rgba(255,255,255,0.7)'
  c.lineWidth = lw(ts, 0.014)
  c.lineCap = 'round'
  c.beginPath(); c.moveTo(-u * 0.02, -u * 0.022); c.lineTo(u * 0.33, -u * 0.022); c.stroke()
  c.beginPath(); c.arc(-u * 0.24, 0, u * 0.13, Math.PI * 1.05, Math.PI * 1.55); c.stroke()
  // glint sliding along the key
  const gx = -u * 0.3 + (f / 8) * u * 0.7
  star(c, gx, -u * 0.02, u * 0.085 * Math.max(0, Math.sin((f / 8) * Math.PI)), 1)
  c.restore()
}

// ─── chests ─────────────────────────────────────────────────────────────────
function woodColors(world: WorldId) {
  return world === 'angkor' ? ['#a8662c', '#7a431a', '#4b2610'] : world === 'bavaria' ? ['#8d5a33', '#5f3818', '#391f0c'] : ['#9c6a3e', '#6b4322', '#3f2511']
}

function paintChestBody(c: CanvasRenderingContext2D, ts: number, world: WorldId, open: boolean, f: number) {
  const [w0, w1, w2] = woodColors(world)
  const x0 = ts * 0.13, x1 = ts * 0.87
  const bodyTop = ts * 0.52, bodyBot = ts * 0.88
  softShadow(c, ts * 0.5, ts * 0.9, ts * 0.4, ts * 0.07, 0.5)
  if (open) {
    // golden light spilling out of the open chest
    glow(c, ts * 0.5, ts * 0.45, ts * 0.5, '#ffe27a', 0.55 + 0.1 * Math.sin((f / 4) * TAU))
  }
  const bands = (top: number, bot: number) => {
    for (const bx of [0.24, 0.68]) {
      c.fillStyle = goldFill(c, ts * bx, 0, ts * (bx + 0.08), 0)
      c.fillRect(ts * bx, top, ts * 0.08, bot - top)
      c.fillStyle = 'rgba(0,0,0,0.25)'
      c.fillRect(ts * (bx + 0.08), top, lw(ts, 0.01), bot - top)
    }
  }
  const planks = (top: number, bot: number) => {
    c.strokeStyle = 'rgba(0,0,0,0.28)'
    c.lineWidth = lw(ts, 0.012)
    for (let i = 1; i < 3; i++) {
      const y = top + ((bot - top) * i) / 3
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke()
    }
    c.strokeStyle = 'rgba(255,220,160,0.18)'
    for (let i = 1; i < 3; i++) {
      const y = top + ((bot - top) * i) / 3 + lw(ts, 0.012)
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke()
    }
  }
  if (open) {
    // raised lid, back
    withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.5)', () => {
      rrect(c, x0 + ts * 0.02, ts * 0.2, x1 - x0 - ts * 0.04, ts * 0.3, [ts * 0.14, ts * 0.14, 0, 0])
      c.fillStyle = linear(c, 0, ts * 0.2, 0, ts * 0.5, [[0, w0], [1, w2]])
      c.fill()
    })
    rrect(c, x0 + ts * 0.07, ts * 0.25, x1 - x0 - ts * 0.14, ts * 0.22, [ts * 0.1, ts * 0.1, 0, 0])
    c.fillStyle = linear(c, 0, ts * 0.25, 0, ts * 0.47, [[0, darken(w2, 0.3)], [1, w1]])
    c.fill()
    bands(ts * 0.22, ts * 0.5)
    // open mouth full of light
    rrect(c, x0 + ts * 0.03, bodyTop - ts * 0.04, x1 - x0 - ts * 0.06, ts * 0.1, ts * 0.03)
    c.fillStyle = linear(c, 0, bodyTop - ts * 0.04, 0, bodyTop + ts * 0.06, [[0, '#fffbe0'], [1, '#ffcf3a']])
    c.fill()
    // treasure glints
    for (let i = 0; i < 5; i++) {
      const x = x0 + ts * (0.12 + i * 0.13), y = bodyTop - ts * (0.02 + 0.03 * rnd(i, 1, 31))
      c.fillStyle = i % 2 ? GOLD[0] : '#ffe9a0'
      c.beginPath(); c.arc(x, y, ts * 0.03, 0, TAU); c.fill()
    }
    star(c, ts * (0.35 + 0.3 * ((f % 4) / 3)), ts * 0.36, ts * 0.09, 1)
  }
  // body
  withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.4)', () => {
    rrect(c, x0, bodyTop, x1 - x0, bodyBot - bodyTop, ts * 0.05)
    c.fillStyle = linear(c, 0, bodyTop, 0, bodyBot, [[0, lighten(w0, 0.1)], [0.5, w1], [1, w2]])
    c.fill()
  })
  planks(bodyTop, bodyBot)
  bands(bodyTop, bodyBot)
  if (!open) {
    // domed lid
    withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.45)', () => {
      rrect(c, x0, ts * 0.3, x1 - x0, ts * 0.26, [ts * 0.2, ts * 0.2, ts * 0.02, ts * 0.02])
      c.fillStyle = linear(c, 0, ts * 0.3, 0, ts * 0.56, [[0, lighten(w0, 0.28)], [0.4, w0], [1, w2]])
      c.fill()
    })
    c.strokeStyle = 'rgba(0,0,0,0.3)'
    c.lineWidth = lw(ts, 0.012)
    c.beginPath(); c.moveTo(x0 + ts * 0.1, ts * 0.42); c.lineTo(x1 - ts * 0.1, ts * 0.42); c.stroke()
    bands(ts * 0.32, ts * 0.56)
    // gold trim line between lid and body
    c.fillStyle = goldFill(c, 0, ts * 0.53, 0, ts * 0.58)
    c.fillRect(x0, ts * 0.53, x1 - x0, ts * 0.04)
    // top highlight
    c.strokeStyle = 'rgba(255,240,200,0.45)'
    c.lineWidth = lw(ts, 0.014)
    c.lineCap = 'round'
    c.beginPath(); c.moveTo(x0 + ts * 0.14, ts * 0.34); c.lineTo(x1 - ts * 0.14, ts * 0.34); c.stroke()
    // lock plate + keyhole
    withShadow(c, ts * 0.03, 0, ts * 0.015, 'rgba(0,0,0,0.5)', () => {
      rrect(c, ts * 0.42, ts * 0.46, ts * 0.16, ts * 0.17, ts * 0.03)
      c.fillStyle = goldFill(c, ts * 0.42, ts * 0.46, ts * 0.58, ts * 0.63)
      c.fill()
    })
    c.fillStyle = '#2a1706'
    c.beginPath(); c.arc(ts * 0.5, ts * 0.535, ts * 0.025, 0, TAU); c.fill()
    c.fillRect(ts * 0.485, ts * 0.535, ts * 0.03, ts * 0.06)
  }
  // corner studs
  for (const [rx, ry] of [[0.17, 0.57], [0.83, 0.57], [0.17, 0.84], [0.83, 0.84]]) rivet(c, ts * rx, ts * ry, ts * 0.022, '#e5b83a')
}

function paintBadgeKey(c: CanvasRenderingContext2D, ts: number, f: number) {
  c.save()
  c.translate(ts * 0.5, ts * 0.5)
  c.scale(0.9, 0.9)
  c.translate(-ts * 0.5, -ts * 0.5)
  // halo behind the badge
  glow(c, ts * 0.5, ts * 0.5, ts * 0.55, '#fff0a0', 0.55 + 0.15 * Math.sin((f / 8) * TAU))
  paintKey(c, ts, f, false, 1.1)
  c.restore()
}

function paintBadgeGem(c: CanvasRenderingContext2D, ts: number, f: number) {
  c.save()
  c.translate(ts * 0.5, ts * 0.5)
  c.scale(0.5, 0.5)
  c.translate(-ts * 0.5, -ts * 0.5)
  paintGem(c, ts, BLUE, f, false)
  c.restore()
}

// ─── doors ──────────────────────────────────────────────────────────────────
function archPath(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, rTop: number) {
  rrect(c, x0, y0, x1 - x0, y1 - y0, [rTop, rTop, 0, 0])
}

function stoneArch(c: CanvasRenderingContext2D, ts: number, world: WorldId) {
  const P = smoothPalette(world)
  withShadow(c, ts * 0.06, 0, ts * 0.03, 'rgba(0,0,0,0.5)', () => {
    archPath(c, ts * 0.05, ts * 0.04, ts * 0.95, ts * 0.99, ts * 0.38)
    c.fillStyle = linear(c, 0, ts * 0.04, 0, ts, [[0, lighten(P.stone[4], 0.1)], [1, P.stone[2]]])
    c.fill()
  })
  // block joints
  c.strokeStyle = rgba(darken(P.stone[1], 0.2), 0.55)
  c.lineWidth = lw(ts, 0.012)
  for (const y of [0.3, 0.52, 0.74]) { c.beginPath(); c.moveTo(ts * 0.05, ts * y); c.lineTo(ts * 0.17, ts * y); c.moveTo(ts * 0.83, ts * y); c.lineTo(ts * 0.95, ts * y); c.stroke() }
  archPath(c, ts * 0.05, ts * 0.04, ts * 0.95, ts * 0.99, ts * 0.38)
  c.strokeStyle = rgba(darken(P.stone[0], 0.3), 0.9)
  c.lineWidth = lw(ts, 0.025)
  c.stroke()
  // lit upper-left edge
  c.strokeStyle = 'rgba(255,255,255,0.25)'
  c.lineWidth = lw(ts, 0.02)
  c.beginPath(); c.moveTo(ts * 0.08, ts * 0.95); c.lineTo(ts * 0.08, ts * 0.4); c.quadraticCurveTo(ts * 0.1, ts * 0.12, ts * 0.5, ts * 0.075); c.stroke()
  return P
}

function paintLockedDoor(c: CanvasRenderingContext2D, ts: number, world: WorldId) {
  stoneArch(c, ts, world)
  const [w0, w1, w2] = woodColors(world)
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.fillStyle = linear(c, ts * 0.17, 0, ts * 0.83, 0, [[0, w1], [0.5, lighten(w0, 0.06)], [1, w2]])
  c.fill()
  c.save()
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.clip()
  c.strokeStyle = 'rgba(0,0,0,0.35)'
  c.lineWidth = lw(ts, 0.014)
  for (const x of [0.33, 0.5, 0.67]) { c.beginPath(); c.moveTo(ts * x, ts * 0.1); c.lineTo(ts * x, ts); c.stroke() }
  c.strokeStyle = 'rgba(255,225,170,0.2)'
  for (const x of [0.33, 0.5, 0.67]) { c.beginPath(); c.moveTo(ts * x + 1, ts * 0.1); c.lineTo(ts * x + 1, ts); c.stroke() }
  // iron straps
  for (const y of [0.3, 0.8]) {
    c.fillStyle = linear(c, 0, ts * y, 0, ts * (y + 0.07), [[0, '#6e7480'], [1, '#2c3038']])
    c.fillRect(ts * 0.17, ts * y, ts * 0.66, ts * 0.07)
    rivet(c, ts * 0.24, ts * (y + 0.035), ts * 0.018)
    rivet(c, ts * 0.76, ts * (y + 0.035), ts * 0.018)
  }
  c.restore()
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.strokeStyle = 'rgba(0,0,0,0.6)'
  c.lineWidth = lw(ts, 0.02)
  c.stroke()
  // big gold lock plate + keyhole
  glow(c, ts * 0.5, ts * 0.56, ts * 0.3, '#ffd54a', 0.22)
  withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.6)', () => {
    rrect(c, ts * 0.33, ts * 0.42, ts * 0.34, ts * 0.3, ts * 0.06)
    c.fillStyle = goldFill(c, ts * 0.33, ts * 0.42, ts * 0.67, ts * 0.72)
    c.fill()
  })
  rrect(c, ts * 0.33, ts * 0.42, ts * 0.34, ts * 0.3, ts * 0.06)
  c.strokeStyle = GOLD[3]
  c.lineWidth = lw(ts, 0.015)
  c.stroke()
  rrect(c, ts * 0.365, ts * 0.45, ts * 0.27, ts * 0.12, ts * 0.04)
  c.fillStyle = 'rgba(255,255,255,0.22)'
  c.fill()
  c.fillStyle = '#25140a'
  c.beginPath(); c.arc(ts * 0.5, ts * 0.55, ts * 0.045, 0, TAU); c.fill()
  poly(c, [[ts * 0.475, ts * 0.56], [ts * 0.525, ts * 0.56], [ts * 0.54, ts * 0.665], [ts * 0.46, ts * 0.665]])
  c.fill()
  for (const [rx, ry] of [[0.375, 0.465], [0.625, 0.465], [0.375, 0.685], [0.625, 0.685]]) rivet(c, ts * rx, ts * ry, ts * 0.016, '#e8c24f')
}

function paintExitClosed(c: CanvasRenderingContext2D, ts: number, world: WorldId) {
  const P = stoneArch(c, ts, world)
  // two stone leaves
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.fillStyle = linear(c, ts * 0.17, 0, ts * 0.83, 0, [[0, darken(P.stone[2], 0.35)], [0.48, darken(P.stone[3], 0.2)], [0.5, '#101018'], [0.52, darken(P.stone[3], 0.2)], [1, darken(P.stone[2], 0.45)]])
  c.fill()
  c.save()
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.clip()
  c.strokeStyle = 'rgba(0,0,0,0.3)'
  c.lineWidth = lw(ts, 0.012)
  for (const y of [0.45, 0.62, 0.8]) { c.beginPath(); c.moveTo(ts * 0.17, ts * y); c.lineTo(ts * 0.83, ts * y); c.stroke() }
  c.restore()
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.strokeStyle = 'rgba(0,0,0,0.65)'
  c.lineWidth = lw(ts, 0.02)
  c.stroke()
  // gem socket in a gold ring
  const cx = ts * 0.5, cy = ts * 0.4
  withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.6)', () => {
    c.beginPath(); c.arc(cx, cy, ts * 0.14, 0, TAU)
    c.fillStyle = goldFill(c, cx - ts * 0.14, cy - ts * 0.14, cx + ts * 0.14, cy + ts * 0.14)
    c.fill()
  })
  const p: [number, number][] = [[cx, cy - ts * 0.1], [cx + ts * 0.085, cy], [cx, cy + ts * 0.11], [cx - ts * 0.085, cy]]
  poly(c, p)
  c.fillStyle = '#10142c'
  c.fill()
  c.strokeStyle = rgba(BLUE.mid, 0.9)
  c.lineWidth = lw(ts, 0.014)
  c.stroke()
  poly(c, [[cx, cy - ts * 0.05], [cx + ts * 0.04, cy], [cx, cy + ts * 0.055], [cx - ts * 0.04, cy]])
  c.fillStyle = rgba(BLUE.mid, 0.3)
  c.fill()
}

function paintExitOpen(c: CanvasRenderingContext2D, ts: number, world: WorldId, f: number) {
  const ph = (f / 4) * TAU
  // pulsing glow spilling past the arch (kept inside the tile)
  glow(c, ts * 0.5, ts * 0.6, ts * 0.62, '#ffe27a', 0.55 + 0.2 * Math.sin(ph))
  // beam of light falling out of the doorway
  c.fillStyle = linear(c, 0, ts * 0.6, 0, ts, [[0, `rgba(255,236,150,${0.5 + 0.1 * Math.sin(ph)})`], [1, 'rgba(255,236,150,0)']])
  poly(c, [[ts * 0.2, ts * 0.65], [ts * 0.8, ts * 0.65], [ts * 1.0, ts], [ts * 0.0, ts]])
  c.fill()
  stoneArch(c, ts, world)
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.fillStyle = radial(c, ts * 0.5, ts * 0.62, 0, ts * 0.5, [[0, '#ffffff'], [0.35, '#fff3b0'], [1, '#ffc93c']])
  c.fill()
  // light rays inside
  c.save()
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.clip()
  for (let i = 0; i < 4; i++) {
    const a = ph * 0.5 + i * 0.5
    c.fillStyle = `rgba(255,255,255,${0.18 + 0.1 * Math.sin(ph + i)})`
    poly(c, [[ts * 0.5, ts * 0.62], [ts * (0.5 + 0.7 * Math.cos(a + 3)), ts * (0.62 + 0.7 * Math.sin(a + 3))], [ts * (0.5 + 0.7 * Math.cos(a + 3.25)), ts * (0.62 + 0.7 * Math.sin(a + 3.25))]])
    c.fill()
  }
  // inner arch shading
  c.strokeStyle = 'rgba(120,70,0,0.35)'
  c.lineWidth = lw(ts, 0.05)
  archPath(c, ts * 0.17, ts * 0.14, ts * 0.83, ts * 0.99, ts * 0.28)
  c.stroke()
  c.restore()
  // swung-open leaf slivers
  for (const s of [0, 1]) {
    const x = s ? ts * 0.83 : ts * 0.17
    c.fillStyle = linear(c, x - ts * 0.04, 0, x + ts * 0.04, 0, [[0, '#2a2c38'], [1, '#12131a']])
    poly(c, [[x, ts * 0.2], [x + (s ? ts * 0.03 : -ts * 0.03), ts * 0.26], [x + (s ? ts * 0.03 : -ts * 0.03), ts * 0.94], [x, ts * 0.99]])
    c.fill()
  }
  star(c, ts * (0.4 + 0.2 * ((f % 4) / 3)), ts * (0.7 - 0.2 * ((f % 4) / 3)), ts * 0.07, 0.9)
}

function paintGate(c: CanvasRenderingContext2D, ts: number, world: WorldId, open: boolean) {
  const P = smoothPalette(world)
  // dark passage behind the bars
  rrect(c, ts * 0.14, ts * 0.16, ts * 0.72, ts * 0.8, ts * 0.02)
  c.fillStyle = open ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.55)'
  c.fill()
  // stone posts + lintel
  withShadow(c, ts * 0.05, 0, ts * 0.03, 'rgba(0,0,0,0.5)', () => {
    for (const [x, w] of [[0.05, 0.12], [0.83, 0.12]]) {
      rrect(c, ts * x, ts * 0.06, ts * w, ts * 0.9, ts * 0.025)
      c.fillStyle = linear(c, ts * x, 0, ts * (x + w), 0, [[0, P.stone[4]], [1, P.stone[2]]])
      c.fill()
    }
    rrect(c, ts * 0.05, ts * 0.05, ts * 0.9, ts * 0.17, ts * 0.04)
    c.fillStyle = linear(c, 0, ts * 0.05, 0, ts * 0.22, [[0, lighten(P.stone[4], 0.1)], [1, P.stone[2]]])
    c.fill()
  })
  c.strokeStyle = rgba(P.stone[0], 0.7)
  c.lineWidth = lw(ts, 0.014)
  rrect(c, ts * 0.05, ts * 0.05, ts * 0.9, ts * 0.17, ts * 0.04)
  c.stroke()
  const bars = (top: number, bot: number) => {
    for (let i = 0; i < 5; i++) {
      const x = ts * (0.24 + i * 0.13)
      c.fillStyle = linear(c, x - ts * 0.03, 0, x + ts * 0.03, 0, [[0, '#d5dae2'], [0.4, '#7c8492'], [1, '#2b3039']])
      c.fillRect(x - ts * 0.03, top, ts * 0.06, bot - top)
      poly(c, [[x - ts * 0.03, bot], [x + ts * 0.03, bot], [x, bot + ts * 0.06]])
      c.fillStyle = '#4f5662'
      c.fill()
    }
  }
  if (open) {
    bars(ts * 0.22, ts * 0.36)
  } else {
    bars(ts * 0.22, ts * 0.84)
    c.fillStyle = linear(c, 0, 0, 0, ts * 0.04, [[0, '#9aa2ae'], [1, '#3a404a']])
    for (const y of [0.4, 0.62]) c.fillRect(ts * 0.17, ts * y, ts * 0.66, ts * 0.04)
  }
  // lamp: amber when closed, green when open
  const lamp = open ? '#41e06a' : '#ffb21f'
  glow(c, ts * 0.5, ts * 0.135, ts * 0.22, lamp, 0.65)
  c.beginPath(); c.arc(ts * 0.5, ts * 0.135, ts * 0.058, 0, TAU)
  c.fillStyle = radial(c, ts * 0.5, ts * 0.135, 0, ts * 0.06, [[0, '#ffffff'], [0.4, lamp], [1, darken(lamp, 0.45)]], ts * 0.48, ts * 0.12)
  c.fill()
  c.strokeStyle = 'rgba(0,0,0,0.6)'
  c.lineWidth = lw(ts, 0.014)
  c.stroke()
}

function paintSwitchDoor(c: CanvasRenderingContext2D, ts: number, kind: 'blue' | 'orange', open: boolean) {
  const base = kind === 'blue' ? '#3f8cf5' : '#f2862a'
  if (open) {
    c.fillStyle = rgba(base, 0.1)
    rrect(c, ts * 0.1, ts * 0.1, ts * 0.8, ts * 0.8, ts * 0.05)
    c.fill()
    c.setLineDash([ts * 0.05, ts * 0.05])
    c.strokeStyle = rgba(base, 0.45)
    c.lineWidth = lw(ts, 0.014)
    c.stroke()
    c.setLineDash([])
    for (const [sx, sy] of [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]]) {
      const dx = sx < 0.5 ? 1 : -1, dy = sy < 0.5 ? 1 : -1
      c.beginPath()
      c.moveTo(ts * (sx + dx * 0.22), ts * sy)
      c.lineTo(ts * sx, ts * sy)
      c.lineTo(ts * sx, ts * (sy + dy * 0.22))
      c.strokeStyle = darken(base, 0.55)
      c.lineWidth = lw(ts, 0.075)
      c.lineCap = 'round'
      c.lineJoin = 'round'
      c.stroke()
      c.strokeStyle = base
      c.lineWidth = lw(ts, 0.05)
      c.stroke()
      c.strokeStyle = 'rgba(255,255,255,0.45)'
      c.lineWidth = lw(ts, 0.014)
      c.stroke()
    }
    return
  }
  withShadow(c, ts * 0.07, 0, ts * 0.04, 'rgba(0,0,0,0.55)', () => {
    rrect(c, ts * 0.06, ts * 0.06, ts * 0.88, ts * 0.88, ts * 0.08)
    c.fillStyle = linear(c, 0, ts * 0.06, 0, ts * 0.94, [[0, lighten(base, 0.25)], [0.5, base], [1, darken(base, 0.5)]])
    c.fill()
  })
  rrect(c, ts * 0.06, ts * 0.06, ts * 0.88, ts * 0.88, ts * 0.08)
  c.strokeStyle = darken(base, 0.65)
  c.lineWidth = lw(ts, 0.025)
  c.stroke()
  // bevelled inner panel
  rrect(c, ts * 0.17, ts * 0.17, ts * 0.66, ts * 0.66, ts * 0.04)
  c.fillStyle = linear(c, 0, ts * 0.17, 0, ts * 0.83, [[0, darken(base, 0.3)], [1, lighten(base, 0.08)]])
  c.fill()
  c.strokeStyle = 'rgba(255,255,255,0.4)'
  c.lineWidth = lw(ts, 0.014)
  c.stroke()
  // emblem: diamond
  const cx = ts * 0.5, cy = ts * 0.5
  poly(c, [[cx, cy - ts * 0.17], [cx + ts * 0.13, cy], [cx, cy + ts * 0.17], [cx - ts * 0.13, cy]])
  c.fillStyle = linear(c, 0, cy - ts * 0.17, 0, cy + ts * 0.17, [[0, lighten(base, 0.7)], [1, lighten(base, 0.2)]])
  c.fill()
  c.strokeStyle = darken(base, 0.6)
  c.lineWidth = lw(ts, 0.014)
  c.stroke()
  for (const [rx, ry] of [[0.115, 0.115], [0.885, 0.115], [0.115, 0.885], [0.885, 0.885]]) rivet(c, ts * rx, ts * ry, ts * 0.03, lighten(base, 0.4))
}

function paintLever(c: CanvasRenderingContext2D, ts: number, world: WorldId, on: boolean) {
  const P = smoothPalette(world)
  softShadow(c, ts * 0.5, ts * 0.86, ts * 0.34, ts * 0.07, 0.45)
  withShadow(c, ts * 0.04, 0, ts * 0.025, 'rgba(0,0,0,0.5)', () => {
    rrect(c, ts * 0.17, ts * 0.66, ts * 0.66, ts * 0.22, ts * 0.06)
    c.fillStyle = linear(c, 0, ts * 0.66, 0, ts * 0.88, [[0, lighten(P.stone[4], 0.1)], [1, P.stone[2]]])
    c.fill()
  })
  rrect(c, ts * 0.17, ts * 0.66, ts * 0.66, ts * 0.22, ts * 0.06)
  c.strokeStyle = rgba(P.stone[0], 0.8)
  c.lineWidth = lw(ts, 0.016)
  c.stroke()
  // slot
  rrect(c, ts * 0.3, ts * 0.74, ts * 0.4, ts * 0.07, ts * 0.035)
  c.fillStyle = '#14141a'
  c.fill()
  const px = ts * 0.5, py = ts * 0.74
  const tx = ts * (on ? 0.76 : 0.24), ty = ts * 0.3
  withShadow(c, ts * 0.04, 0, ts * 0.025, 'rgba(0,0,0,0.5)', () => {
    c.lineCap = 'round'
    c.strokeStyle = '#2d313a'
    c.lineWidth = lw(ts, 0.09)
    c.beginPath(); c.moveTo(px, py); c.lineTo(tx, ty); c.stroke()
  })
  c.strokeStyle = linear(c, px, py, tx, ty, [[0, '#8e96a3'], [1, '#e1e6ee']])
  c.lineWidth = lw(ts, 0.055)
  c.beginPath(); c.moveTo(px, py); c.lineTo(tx, ty); c.stroke()
  // knob: blue when off, orange when on (matches the doors that are shut)
  const kc = on ? '#f2862a' : '#3f8cf5'
  glow(c, tx, ty, ts * 0.2, kc, 0.55)
  c.beginPath(); c.arc(tx, ty, ts * 0.1, 0, TAU)
  c.fillStyle = radial(c, tx, ty, 0, ts * 0.11, [[0, lighten(kc, 0.7)], [0.5, kc], [1, darken(kc, 0.5)]], tx - ts * 0.035, ty - ts * 0.04)
  c.fill()
  c.strokeStyle = darken(kc, 0.6)
  c.lineWidth = lw(ts, 0.014)
  c.stroke()
  rivet(c, px, py, ts * 0.04, '#b0b7c2')
}

// ─── hazards ────────────────────────────────────────────────────────────────
function paintSpikes(c: CanvasRenderingContext2D, ts: number) {
  withShadow(c, ts * 0.05, 0, ts * 0.03, 'rgba(0,0,0,0.6)', () => {
    rrect(c, ts * 0.07, ts * 0.2, ts * 0.86, ts * 0.73, ts * 0.06)
    c.fillStyle = linear(c, 0, ts * 0.2, 0, ts * 0.93, [[0, '#3a3f4a'], [1, '#14161c']])
    c.fill()
  })
  rrect(c, ts * 0.07, ts * 0.2, ts * 0.86, ts * 0.73, ts * 0.06)
  c.strokeStyle = 'rgba(0,0,0,0.8)'
  c.lineWidth = lw(ts, 0.02)
  c.stroke()
  c.strokeStyle = 'rgba(255,255,255,0.14)'
  c.lineWidth = lw(ts, 0.012)
  rrect(c, ts * 0.09, ts * 0.22, ts * 0.82, ts * 0.69, ts * 0.05)
  c.stroke()
  for (const [rx, ry] of [[0.14, 0.27], [0.86, 0.27], [0.14, 0.86], [0.86, 0.86]]) rivet(c, ts * rx, ts * ry, ts * 0.022, '#7b828e')
  const spike = (cx: number, baseY: number, hw: number, h: number) => {
    // shadow on the plate
    c.fillStyle = 'rgba(0,0,0,0.35)'
    ellipse(c, cx + hw * 0.4, baseY + ts * 0.01, hw * 1.2, hw * 0.4)
    c.fill()
    poly(c, [[cx - hw, baseY], [cx, baseY - h], [cx + hw, baseY]])
    c.fillStyle = linear(c, cx - hw, 0, cx + hw, 0, [[0, '#f4f8ff'], [0.35, '#b9c2d0'], [0.7, '#6a7384'], [1, '#2c313c']])
    c.fill()
    c.strokeStyle = 'rgba(10,12,18,0.8)'
    c.lineWidth = lw(ts, 0.014)
    c.lineJoin = 'round'
    c.stroke()
    // bright edge from the tip
    c.strokeStyle = 'rgba(255,255,255,0.85)'
    c.lineWidth = lw(ts, 0.012)
    c.beginPath(); c.moveTo(cx - hw * 0.35, baseY - h * 0.45); c.lineTo(cx - hw * 0.04, baseY - h * 0.92); c.stroke()
    c.fillStyle = '#ffffff'
    c.beginPath(); c.arc(cx, baseY - h + ts * 0.012, ts * 0.016, 0, TAU); c.fill()
  }
  const hw = ts * 0.09, h = ts * 0.4
  for (const x of [0.24, 0.5, 0.76]) spike(ts * x, ts * 0.58, hw, h)
  for (const x of [0.37, 0.63]) spike(ts * x, ts * 0.84, hw * 1.05, h * 1.05)
}

function paintFire(c: CanvasRenderingContext2D, ts: number, f: number) {
  const ph = (f / 6) * TAU
  glow(c, ts * 0.5, ts * 0.55, ts * 0.5, '#ff8a1f', 0.55 + 0.1 * Math.sin(ph))
  softShadow(c, ts * 0.5, ts * 0.86, ts * 0.3, ts * 0.06, 0.5)
  // embers
  c.fillStyle = radial(c, ts * 0.5, ts * 0.84, 0, ts * 0.3, [[0, '#ff7a1a'], [0.6, '#8a2a08'], [1, 'rgba(40,10,0,0)']])
  ellipse(c, ts * 0.5, ts * 0.84, ts * 0.3, ts * 0.07)
  c.fill()
  const tongue = (cx: number, w: number, h: number, ph0: number, stops: [number, string][]) => {
    const sway = Math.sin(ph + ph0) * w * 0.35
    const tip = ts * 0.85 - h + Math.sin(ph * 2 + ph0) * ts * 0.02
    const by = ts * 0.84
    c.beginPath()
    c.moveTo(cx - w, by)
    c.bezierCurveTo(cx - w * 1.15, by - h * 0.45, cx - w * 0.1 + sway * 0.5, by - h * 0.6, cx + sway, tip)
    c.bezierCurveTo(cx + w * 0.2 + sway * 0.6, by - h * 0.6, cx + w * 1.15, by - h * 0.4, cx + w, by)
    c.quadraticCurveTo(cx, by + w * 0.5, cx - w, by)
    c.closePath()
    c.fillStyle = linear(c, 0, tip, 0, by, stops)
    c.fill()
  }
  const outer: [number, string][] = [[0, '#c4180a'], [0.5, '#ff5a14'], [1, '#ff9a24']]
  const mid: [number, string][] = [[0, '#ff7a14'], [0.6, '#ffb52a'], [1, '#ffd64a']]
  tongue(ts * 0.34, ts * 0.1, ts * 0.38, 1.2, outer)
  tongue(ts * 0.66, ts * 0.1, ts * 0.34, 3.4, outer)
  tongue(ts * 0.5, ts * 0.17, ts * 0.62, 0, outer)
  tongue(ts * 0.5, ts * 0.12, ts * 0.46, 0.6, mid)
  tongue(ts * 0.5, ts * 0.065, ts * 0.27, 1.1, [[0, '#fff1a0'], [1, '#ffffff']])
  // sparks
  for (let i = 0; i < 4; i++) {
    const t = ((f / 6) + i * 0.27) % 1
    const x = ts * (0.4 + 0.2 * rnd(i, 1, 41)) + Math.sin(t * 6 + i) * ts * 0.04
    const y = ts * 0.6 - t * ts * 0.5
    c.fillStyle = `rgba(255,${190 + i * 15},80,${1 - t})`
    c.beginPath(); c.arc(x, y, ts * 0.016, 0, TAU); c.fill()
  }
}

// ─── pressure plate ─────────────────────────────────────────────────────────
function paintPlate(c: CanvasRenderingContext2D, ts: number, world: WorldId, on: boolean) {
  const P = smoothPalette(world)
  const cx = ts * 0.5, cy = ts * 0.52
  if (on) glow(c, cx, cy, ts * 0.5, '#44ff7a', 0.5)
  softShadow(c, cx, cy + ts * 0.32, ts * 0.4, ts * 0.07, 0.35)
  // raised stone ring
  c.beginPath(); c.arc(cx, cy, ts * 0.42, 0, TAU)
  withShadow(c, ts * 0.05, 0, ts * 0.03, 'rgba(0,0,0,0.5)', () => {
    c.fillStyle = linear(c, 0, cy - ts * 0.42, 0, cy + ts * 0.42, [[0, lighten(P.stone[4], 0.15)], [1, P.stone[2]]])
    c.fill()
  })
  c.strokeStyle = rgba(P.stone[0], 0.9)
  c.lineWidth = lw(ts, 0.02)
  c.stroke()
  // bowl depression: dark upper rim, lit lower lip
  c.beginPath(); c.arc(cx, cy, ts * 0.33, 0, TAU)
  c.fillStyle = linear(c, 0, cy - ts * 0.33, 0, cy + ts * 0.33, [[0, darken(P.stone[1], 0.35)], [0.55, P.stone[2]], [1, lighten(P.stone[3], 0.1)]])
  c.fill()
  c.save()
  c.beginPath(); c.arc(cx, cy, ts * 0.33, 0, TAU); c.clip()
  c.fillStyle = radial(c, cx, cy + ts * 0.06, ts * 0.05, ts * 0.33, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.38)']], cx, cy + ts * 0.1)
  c.fillRect(0, 0, ts, ts)
  c.restore()
  c.strokeStyle = 'rgba(255,255,255,0.3)'
  c.lineWidth = lw(ts, 0.014)
  c.beginPath(); c.arc(cx, cy, ts * 0.325, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke()
  // target mark: dashed ring plus four inward arrows, sized like a boulder
  const mark = on ? '#7dffa4' : '#ffd24a'
  c.setLineDash([ts * 0.045, ts * 0.035])
  c.strokeStyle = rgba(mark, on ? 0.95 : 0.85)
  c.lineWidth = lw(ts, 0.026)
  c.beginPath(); c.arc(cx, cy, ts * 0.22, 0, TAU); c.stroke()
  c.setLineDash([])
  for (let i = 0; i < 4; i++) {
    c.save()
    c.translate(cx, cy)
    c.rotate((i * Math.PI) / 2)
    poly(c, [[ts * 0.3, 0], [ts * 0.245, -ts * 0.035], [ts * 0.245, ts * 0.035]])
    c.fillStyle = rgba(mark, 0.95)
    c.fill()
    c.restore()
  }
  if (on) {
    c.fillStyle = radial(c, cx, cy, 0, ts * 0.22, [[0, 'rgba(160,255,190,0.85)'], [1, 'rgba(40,200,90,0.25)']])
    c.beginPath(); c.arc(cx, cy, ts * 0.2, 0, TAU); c.fill()
  } else {
    c.fillStyle = rgba(mark, 0.12)
    c.beginPath(); c.arc(cx, cy, ts * 0.2, 0, TAU); c.fill()
  }
}

// ─── checkpoint ─────────────────────────────────────────────────────────────
function paintCheckpoint(c: CanvasRenderingContext2D, ts: number, world: WorldId, active: boolean, f: number) {
  const P = smoothPalette(world)
  const ph = (f / 4) * TAU
  const cx = ts * 0.5
  const ly = ts * 0.4 // lantern centre
  if (active) {
    // light cone on the floor plus pulsing halo ring
    c.fillStyle = linear(c, 0, ly, 0, ts, [[0, 'rgba(255,214,90,0.4)'], [1, 'rgba(255,214,90,0)']])
    poly(c, [[cx - ts * 0.1, ly], [cx + ts * 0.1, ly], [cx + ts * 0.46, ts * 0.98], [cx - ts * 0.46, ts * 0.98]])
    c.fill()
    glow(c, cx, ly, ts * (0.52 + 0.04 * Math.sin(ph)), '#ffd54a', 0.6)
    c.strokeStyle = rgba('#ffe58a', 0.5 - 0.2 * Math.sin(ph))
    c.lineWidth = lw(ts, 0.02)
    c.beginPath(); c.arc(cx, ly, ts * (0.3 + 0.05 * Math.sin(ph)), 0, TAU); c.stroke()
  }
  softShadow(c, cx, ts * 0.9, ts * 0.32, ts * 0.06, 0.5)
  // stone pedestal
  withShadow(c, ts * 0.04, 0, ts * 0.02, 'rgba(0,0,0,0.5)', () => {
    rrect(c, ts * 0.27, ts * 0.74, ts * 0.46, ts * 0.17, ts * 0.04)
    c.fillStyle = linear(c, 0, ts * 0.74, 0, ts * 0.91, [[0, lighten(P.stone[4], 0.1)], [1, P.stone[2]]])
    c.fill()
    rrect(c, ts * 0.38, ts * 0.58, ts * 0.24, ts * 0.18, ts * 0.03)
    c.fillStyle = linear(c, ts * 0.38, 0, ts * 0.62, 0, [[0, P.stone[3]], [0.5, lighten(P.stone[4], 0.1)], [1, P.stone[1]]])
    c.fill()
  })
  c.strokeStyle = rgba(P.stone[0], 0.8)
  c.lineWidth = lw(ts, 0.014)
  rrect(c, ts * 0.27, ts * 0.74, ts * 0.46, ts * 0.17, ts * 0.04)
  c.stroke()
  // lantern: cap, glass, base
  const iron = active ? '#3a3326' : '#2a2d35'
  poly(c, [[cx - ts * 0.2, ly - ts * 0.13], [cx, ly - ts * 0.27], [cx + ts * 0.2, ly - ts * 0.13]])
  c.fillStyle = iron
  c.fill()
  c.beginPath(); c.arc(cx, ly - ts * 0.285, ts * 0.025, 0, TAU); c.fill()
  rrect(c, cx - ts * 0.19, ly + ts * 0.14, ts * 0.38, ts * 0.06, ts * 0.02)
  c.fill()
  rrect(c, cx - ts * 0.17, ly - ts * 0.13, ts * 0.34, ts * 0.27, ts * 0.04)
  if (active) {
    c.fillStyle = radial(c, cx, ly + ts * 0.03, 0, ts * 0.2, [[0, '#ffffff'], [0.3, '#fff3a0'], [0.7, '#ffb52a'], [1, '#d9700a']])
  } else {
    c.fillStyle = linear(c, cx - ts * 0.17, 0, cx + ts * 0.17, 0, [[0, '#4a525e'], [0.5, '#2c313a'], [1, '#1a1d24']])
  }
  c.fill()
  if (active) {
    // flame core
    const sway = Math.sin(ph) * ts * 0.012
    c.beginPath()
    c.moveTo(cx - ts * 0.05, ly + ts * 0.11)
    c.quadraticCurveTo(cx - ts * 0.07, ly, cx + sway, ly - ts * 0.1)
    c.quadraticCurveTo(cx + ts * 0.07, ly, cx + ts * 0.05, ly + ts * 0.11)
    c.closePath()
    c.fillStyle = '#fff8d0'
    c.fill()
  } else {
    c.strokeStyle = 'rgba(170,180,195,0.5)'
    c.lineWidth = lw(ts, 0.016)
    c.beginPath(); c.moveTo(cx - ts * 0.14, ly - ts * 0.08); c.lineTo(cx - ts * 0.14, ly + ts * 0.1); c.stroke()
  }
  // frame bars
  c.strokeStyle = iron
  c.lineWidth = lw(ts, 0.03)
  rrect(c, cx - ts * 0.17, ly - ts * 0.13, ts * 0.34, ts * 0.27, ts * 0.04)
  c.stroke()
  c.beginPath(); c.moveTo(cx, ly - ts * 0.13); c.lineTo(cx, ly + ts * 0.14); c.stroke()
  if (active) star(c, cx + ts * 0.12, ly - ts * 0.08, ts * 0.08 * (0.5 + 0.5 * Math.sin(ph)), 0.9)
}

// ─── timed traps ────────────────────────────────────────────────────────────
function ventGrate(c: CanvasRenderingContext2D, ts: number, shake: number, hot: number) {
  const x0 = ts * 0.12 + shake, y0 = ts * 0.3, w = ts * 0.76, h = ts * 0.58
  withShadow(c, ts * 0.04, 0, ts * 0.025, 'rgba(0,0,0,0.55)', () => {
    rrect(c, x0, y0, w, h, ts * 0.06)
    c.fillStyle = linear(c, 0, y0, 0, y0 + h, [[0, '#4a4e58'], [1, '#1c1e25']])
    c.fill()
  })
  c.strokeStyle = 'rgba(0,0,0,0.85)'
  c.lineWidth = lw(ts, 0.02)
  rrect(c, x0, y0, w, h, ts * 0.06)
  c.stroke()
  // dark opening with glowing slots
  for (let i = 0; i < 4; i++) {
    const sx = x0 + w * (0.12 + i * 0.2)
    rrect(c, sx, y0 + h * 0.15, w * 0.12, h * 0.7, ts * 0.015)
    c.fillStyle = hot > 0 ? mix('#2a0a04', '#ff6a1a', hot) : '#0b0c10'
    c.fill()
  }
  c.strokeStyle = 'rgba(255,255,255,0.14)'
  c.lineWidth = lw(ts, 0.012)
  c.beginPath(); c.moveTo(x0 + ts * 0.04, y0 + ts * 0.025); c.lineTo(x0 + w - ts * 0.04, y0 + ts * 0.025); c.stroke()
  for (const [rx, ry] of [[0.17, 0.36], [0.83, 0.36], [0.17, 0.82], [0.83, 0.82]]) rivet(c, ts * rx + shake, ts * ry, ts * 0.02, '#7b828e')
}

function paintVentOff(c: CanvasRenderingContext2D, ts: number) {
  ventGrate(c, ts, 0, 0)
  // faint heat shimmer above the grate
  c.strokeStyle = 'rgba(255,170,90,0.18)'
  c.lineWidth = lw(ts, 0.02)
  c.lineCap = 'round'
  for (const x of [0.3, 0.5, 0.7]) {
    c.beginPath(); c.moveTo(ts * x, ts * 0.26)
    c.bezierCurveTo(ts * (x - 0.04), ts * 0.2, ts * (x + 0.04), ts * 0.14, ts * x, ts * 0.08)
    c.stroke()
  }
}

function paintVentWarn(c: CanvasRenderingContext2D, ts: number, f: number) {
  const ph = (f / 4) * TAU
  glow(c, ts * 0.5, ts * 0.55, ts * 0.5, '#ff7a1a', 0.35 + 0.1 * Math.sin(ph * 2))
  ventGrate(c, ts, Math.sin(ph * 3) * ts * 0.012, 0.8)
  // smoke puffs rising
  for (let i = 0; i < 4; i++) {
    const t = ((f / 4) + i * 0.25) % 1
    const x = ts * (0.3 + 0.13 * i) + Math.sin(t * 6 + i) * ts * 0.03
    const y = ts * 0.3 - t * ts * 0.28
    const r = ts * (0.06 + 0.07 * t)
    c.fillStyle = radial(c, x, y, 0, r, [[0, `rgba(120,120,125,${0.65 * (1 - t)})`], [1, 'rgba(70,70,75,0)']])
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill()
  }
  // orange glow climbing out of the slots
  c.fillStyle = linear(c, 0, ts * 0.2, 0, ts * 0.45, [[0, 'rgba(255,120,30,0)'], [1, `rgba(255,140,40,${0.5 + 0.2 * Math.sin(ph)})`]])
  c.fillRect(ts * 0.2, ts * 0.2, ts * 0.6, ts * 0.25)
}

function paintVentOn(c: CanvasRenderingContext2D, ts: number, f: number) {
  const ph = (f / 6) * TAU
  glow(c, ts * 0.5, ts * 0.5, ts * 0.55, '#ff8a1f', 0.75 + 0.1 * Math.sin(ph))
  ventGrate(c, ts, 0, 1)
  const by = ts * 0.58
  const tongue = (cx: number, w: number, h: number, ph0: number, stops: [number, string][]) => {
    const sway = Math.sin(ph + ph0) * w * 0.4
    const tip = Math.max(ts * 0.02, by - h + Math.sin(ph * 2 + ph0) * ts * 0.03)
    c.beginPath()
    c.moveTo(cx - w, by)
    c.bezierCurveTo(cx - w * 1.2, by - h * 0.45, cx - w * 0.1 + sway * 0.5, by - h * 0.6, cx + sway, tip)
    c.bezierCurveTo(cx + w * 0.2 + sway * 0.6, by - h * 0.6, cx + w * 1.2, by - h * 0.4, cx + w, by)
    c.quadraticCurveTo(cx, by + w * 0.4, cx - w, by)
    c.closePath()
    c.fillStyle = linear(c, 0, tip, 0, by, stops)
    c.fill()
  }
  const outer: [number, string][] = [[0, '#c4180a'], [0.5, '#ff5a14'], [1, '#ff9a24']]
  const mid: [number, string][] = [[0, '#ff7a14'], [0.6, '#ffb52a'], [1, '#ffd64a']]
  tongue(ts * 0.3, ts * 0.1, ts * 0.46, 1.2, outer)
  tongue(ts * 0.7, ts * 0.1, ts * 0.42, 3.4, outer)
  tongue(ts * 0.5, ts * 0.2, ts * 0.56, 0, outer)
  tongue(ts * 0.5, ts * 0.14, ts * 0.44, 0.6, mid)
  tongue(ts * 0.5, ts * 0.08, ts * 0.28, 1.1, [[0, '#fff1a0'], [1, '#ffffff']])
  for (let i = 0; i < 5; i++) {
    const t = ((f / 6) + i * 0.23) % 1
    const x = ts * (0.3 + 0.4 * rnd(i, 2, 43)) + Math.sin(t * 6 + i) * ts * 0.04
    const y = ts * 0.5 - t * ts * 0.45
    c.fillStyle = `rgba(255,${190 + i * 12},80,${1 - t})`
    c.beginPath(); c.arc(x, y, ts * 0.018, 0, TAU); c.fill()
  }
}

type SpikeState = 'idle' | 'warn' | 'down' | 'retract'

function paintTrapPlate(c: CanvasRenderingContext2D, ts: number, shake: number, slotHot: number) {
  const x0 = ts * 0.1 + shake, y0 = ts * 0.12, w = ts * 0.8, h = ts * 0.78
  withShadow(c, ts * 0.04, 0, ts * 0.025, 'rgba(0,0,0,0.5)', () => {
    rrect(c, x0, y0, w, h, ts * 0.05)
    c.fillStyle = linear(c, 0, y0, 0, y0 + h, [[0, '#585d68'], [1, '#2a2d36']])
    c.fill()
  })
  c.strokeStyle = 'rgba(0,0,0,0.85)'
  c.lineWidth = lw(ts, 0.02)
  rrect(c, x0, y0, w, h, ts * 0.05)
  c.stroke()
  // amber/black hazard marks in the corners
  c.save()
  rrect(c, x0, y0, w, h, ts * 0.05)
  c.clip()
  for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + h, 1, -1], [x0 + w, y0 + h, -1, -1]] as number[][]) {
    for (let i = 0; i < 3; i++) {
      const a = ts * (0.04 + i * 0.07), b = a + ts * 0.035
      poly(c, [[cx + sx * a, cy], [cx + sx * b, cy], [cx, cy + sy * b], [cx, cy + sy * a]])
      c.fillStyle = i % 2 === 0 ? '#f2b21a' : '#15161b'
      c.fill()
    }
  }
  c.restore()
  // dark slots (spike holes)
  for (const [sx, sy] of [[0.3, 0.38], [0.5, 0.38], [0.7, 0.38], [0.4, 0.68], [0.6, 0.68]]) {
    c.beginPath(); c.arc(ts * sx + shake, ts * sy, ts * 0.045, 0, TAU)
    c.fillStyle = slotHot > 0 ? mix('#0b0c10', '#ff2a1a', slotHot) : '#0b0c10'
    c.fill()
  }
}

function paintTrapSpikes(c: CanvasRenderingContext2D, ts: number, hFrac: number, bright: boolean) {
  const spike = (cx: number, baseY: number, hw: number, h: number) => {
    poly(c, [[cx - hw, baseY], [cx, baseY - h], [cx + hw, baseY]])
    c.fillStyle = linear(c, cx - hw, 0, cx + hw, 0, [[0, '#ffffff'], [0.4, '#c7cfdc'], [0.75, '#737c8e'], [1, '#2c313c']])
    c.fill()
    c.strokeStyle = 'rgba(10,12,18,0.85)'
    c.lineWidth = lw(ts, 0.014)
    c.lineJoin = 'round'
    c.stroke()
    if (bright) {
      poly(c, [[cx - hw * 0.45, baseY - h * 0.62], [cx, baseY - h], [cx + hw * 0.45, baseY - h * 0.62]])
      c.fillStyle = '#ff2a2a'
      c.fill()
    }
  }
  const hw = ts * 0.085
  const h = ts * 0.42 * hFrac
  for (const [sx, sy] of [[0.3, 0.46], [0.5, 0.46], [0.7, 0.46]]) spike(ts * sx, ts * sy + ts * 0.1, hw, h)
  for (const [sx, sy] of [[0.4, 0.76], [0.6, 0.76]]) spike(ts * sx, ts * sy + ts * 0.08, hw * 1.05, h * 1.05)
}

function paintTrap(c: CanvasRenderingContext2D, ts: number, state: SpikeState, f: number) {
  if (state === 'idle') { paintTrapPlate(c, ts, 0, 0); return }
  if (state === 'warn') {
    const ph = (f / 4) * TAU
    glow(c, ts * 0.5, ts * 0.5, ts * 0.5, '#ff2a1a', 0.2 + 0.12 * Math.sin(ph * 2))
    paintTrapPlate(c, ts, (f % 2 === 0 ? 1 : -1) * ts * 0.012, 0.9)
    paintTrapSpikes(c, ts, 0.25, false)
    return
  }
  if (state === 'down') {
    paintTrapPlate(c, ts, 0, 1)
    paintTrapSpikes(c, ts, 1, true)
    return
  }
  paintTrapPlate(c, ts, 0, 0.2)
  paintTrapSpikes(c, ts, 0.3, false)
}

// ─── registry ───────────────────────────────────────────────────────────────
const one = (paint: ObjPainter, floor = true, pad = 0): ObjKind => ({ n: 1, fps: 1, floor, pad, paint })

export const KINDS: Record<string, ObjKind> = {
  boulder: one((c, ts, w) => paintBoulder(c, ts, w, false)),
  boulderObj: one((c, ts, w) => paintBoulder(c, ts, w, false), false, 0.1),
  boulderFall: one((c, ts, w) => paintBoulder(c, ts, w, true), false, 0.4),
  gemBlue: { n: 8, fps: 8, floor: true, paint: (c, ts, _w, f) => paintGem(c, ts, BLUE, f) },
  gemPurple: { n: 8, fps: 8, floor: true, paint: (c, ts, _w, f) => paintGem(c, ts, PURPLE, f) },
  chest: one((c, ts, w) => paintChestBody(c, ts, w, false, 0)),
  chestOpen: { n: 4, fps: 5, floor: true, paint: (c, ts, w, f) => paintChestBody(c, ts, w, true, f) },
  badgeKey: { n: 8, fps: 8, floor: false, pad: 0.45, paint: (c, ts, _w, f) => paintBadgeKey(c, ts, f) },
  badgeGem: { n: 8, fps: 8, floor: false, pad: 0.3, paint: (c, ts, _w, f) => paintBadgeGem(c, ts, f) },
  key: { n: 8, fps: 8, floor: true, paint: (c, ts, _w, f) => paintKey(c, ts, f) },
  lockedDoor: one((c, ts, w) => paintLockedDoor(c, ts, w)),
  exitClosed: one((c, ts, w) => paintExitClosed(c, ts, w)),
  exitOpen: { n: 4, fps: 6, floor: true, paint: (c, ts, w, f) => paintExitOpen(c, ts, w, f) },
  gateClosed: one((c, ts, w) => paintGate(c, ts, w, false)),
  gateOpen: one((c, ts, w) => paintGate(c, ts, w, true)),
  blueClosed: one((c, ts) => paintSwitchDoor(c, ts, 'blue', false)),
  blueOpen: one((c, ts) => paintSwitchDoor(c, ts, 'blue', true)),
  orangeClosed: one((c, ts) => paintSwitchDoor(c, ts, 'orange', false)),
  orangeOpen: one((c, ts) => paintSwitchDoor(c, ts, 'orange', true)),
  leverOff: one((c, ts, w) => paintLever(c, ts, w, false)),
  leverOn: one((c, ts, w) => paintLever(c, ts, w, true)),
  spikes: one((c, ts) => paintSpikes(c, ts)),
  fire: { n: 6, fps: 10, floor: true, paint: (c, ts, _w, f) => paintFire(c, ts, f) },
  plateOff: one((c, ts, w) => paintPlate(c, ts, w, false)),
  plateOn: one((c, ts, w) => paintPlate(c, ts, w, true)),
  checkOff: one((c, ts, w) => paintCheckpoint(c, ts, w, false, 0)),
  checkOn: { n: 4, fps: 6, floor: true, paint: (c, ts, w, f) => paintCheckpoint(c, ts, w, true, f) },
  ventOff: one((c, ts) => paintVentOff(c, ts)),
  ventWarn: { n: 4, fps: 8, floor: true, paint: (c, ts, _w, f) => paintVentWarn(c, ts, f) },
  ventOn: { n: 6, fps: 10, floor: true, paint: (c, ts, _w, f) => paintVentOn(c, ts, f) },
  trapIdle: one((c, ts) => paintTrap(c, ts, 'idle', 0)),
  trapWarn: { n: 4, fps: 16, floor: true, paint: (c, ts, _w, f) => paintTrap(c, ts, 'warn', f) },
  trapDown: one((c, ts) => paintTrap(c, ts, 'down', 0)),
  trapRetract: one((c, ts) => paintTrap(c, ts, 'retract', 0)),
}
