import type { Rect } from '../engine/types'
import { drawPickaxeSwing, drawCrackStage } from './sprites'

export type AnimationHandle = { cancel: () => void }

// Stage durations in ms
const DUR_WINDUP  = 110   // pickaxe raised, tile squashes down
const DUR_SWING   = 70    // mid-swing
const DUR_IMPACT  = 70    // impact: flash, hit-stop, spark star
const DUR_CRACKS  = 190   // cracks race across the tile
const DUR_BURST   = 270   // shards fly
const SHATTER_AT  = DUR_WINDUP + DUR_SWING + DUR_IMPACT + DUR_CRACKS
const TOTAL_MS    = SHATTER_AT + DUR_BURST

/** Per-frame state handed to the caller so the tile being mined can shake, flash and vanish. */
export interface MiningState {
  /** Whole-tile shake offset in screen px (multiples of one pixel unit). */
  shakeX: number
  shakeY: number
  /** 0..1 white flash strength. */
  flash: number
  /** 0..1 how far the tile is pressed down during the wind-up. */
  squash: number
  /** True once the tile has shattered: the caller must stop drawing it. */
  shattered: boolean
}

export interface MiningOptions {
  /** Shard colours (defaults to gold / diamond / white). */
  colors?: string[]
  onFrame?: (s: MiningState) => void
}

export const MINING_TOTAL_MS = TOTAL_MS

interface Shard {
  x: number; y: number
  vx: number; vy: number
  size: number; life: number
  color: string; edge: string
}

function lighten(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#ffffff'
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.min(255, v + 70)
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`
}

function spawnShards(tile: Rect, u: number, colors: string[]): Shard[] {
  const shards: Shard[] = []
  const cx = tile.x + tile.w / 2, cy = tile.y + tile.h / 2
  const n = Math.max(24, Math.min(54, Math.round((tile.w * tile.h) / (u * u * 90))))
  for (let i = 0; i < n; i++) {
    // start spread over the tile, thrown away from the centre
    const sx = tile.x + Math.random() * tile.w
    const sy = tile.y + Math.random() * tile.h
    const ax = sx - cx, ay = sy - cy
    const len = Math.max(1, Math.hypot(ax, ay))
    const speed = 90 + Math.random() * 260
    const color = colors[i % colors.length]
    shards.push({
      x: sx, y: sy,
      vx: (ax / len) * speed + (Math.random() - 0.5) * 60,
      vy: (ay / len) * speed - 120 - Math.random() * 120,
      size: u * (1 + Math.floor(Math.random() * 3)),
      life: 0.6 + Math.random() * 0.25,
      color, edge: lighten(color),
    })
  }
  return shards
}

/** Jagged crack branches grown from the tile centre in whole-unit steps. */
function makeCracks(tile: Rect, u: number): { x: number; y: number }[][] {
  const cx = Math.round((tile.x + tile.w / 2) / u), cy = Math.round((tile.y + tile.h / 2) / u)
  const limX = Math.floor(tile.w / u / 2) - 1, limY = Math.floor(tile.h / u / 2) - 1
  const branches: { x: number; y: number }[][] = []
  const n = 7
  for (let b = 0; b < n; b++) {
    const ang = (Math.PI * 2 * b) / n + (Math.random() - 0.5) * 0.7
    let dx = Math.cos(ang), dy = Math.sin(ang)
    let fx = 0, fy = 0
    const pts: { x: number; y: number }[] = []
    for (let i = 0; i < 40; i++) {
      fx += dx; fy += dy
      const ix = Math.round(fx), iy = Math.round(fy)
      if (Math.abs(ix) > limX || Math.abs(iy) > limY) break
      pts.push({ x: (cx + ix) * u, y: (cy + iy) * u })
      if (Math.random() < 0.3) { const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.3; dx = Math.cos(a); dy = Math.sin(a) }
    }
    branches.push(pts)
  }
  return branches
}

export function runMiningAnimation(
  ctx: CanvasRenderingContext2D,
  tile: Rect,
  onComplete: () => void,
  opts: MiningOptions = {}
): AnimationHandle {
  let shards: Shard[] = []
  let cancelled = false
  let rafId = 0
  let lastNow = performance.now()
  const startTime = lastNow
  const colors = opts.colors && opts.colors.length ? opts.colors : ['#e2b96f', '#7ecfee', '#ffffff', '#c8a850', '#a0cce0']
  const cx = tile.x + tile.w / 2
  const cy = tile.y + tile.h / 2
  // Pickaxe sprite: whole multiple of the 16 px native grid, roughly the tile's short side
  const k = Math.max(2, Math.min(12, Math.floor(Math.min(tile.w, tile.h) / 16 * 0.85)))
  const ts = 16 * k
  const u = Math.max(2, Math.round(k / 2))
  const px = Math.round((cx - ts / 2) / k) * k
  const py = Math.round((cy - ts / 2) / k) * k
  const cracks = makeCracks(tile, u)
  let hitStopped = false

  function frame(now: number) {
    if (cancelled) return
    const dt = Math.min(0.05, (now - lastNow) / 1000)
    lastNow = now
    const t = now - startTime

    const impactAt = DUR_WINDUP + DUR_SWING
    const inImpact = t >= impactAt && t < impactAt + DUR_IMPACT
    const squash = t < DUR_WINDUP ? t / DUR_WINDUP : t < impactAt ? 1 : 0
    let shakeX = 0, shakeY = 0
    if (inImpact || (t >= impactAt && t < SHATTER_AT)) {
      const mag = inImpact ? 2 : t < impactAt + DUR_IMPACT + 90 ? 1 : 0
      if (mag) {
        shakeX = Math.round((Math.random() - 0.5) * 2 * mag) * u
        shakeY = Math.round((Math.random() - 0.5) * 2 * mag) * u
      }
    }
    const flash = inImpact ? 1 - (t - impactAt) / DUR_IMPACT : 0
    const shattered = t >= SHATTER_AT
    if (shattered && shards.length === 0 && !hitStopped) { shards = spawnShards(tile, u, colors); hitStopped = true }
    opts.onFrame?.({ shakeX, shakeY, flash, squash, shattered })

    ctx.save()
    ctx.translate(shakeX, shakeY)

    if (t < DUR_WINDUP) {
      drawPickaxeSwing(ctx, px, py - Math.round((1 - t / DUR_WINDUP) * 2) * k, ts, 0)
    } else if (t < impactAt) {
      drawPickaxeSwing(ctx, px, py, ts, 1)
    } else if (!shattered) {
      const crackT = Math.max(0, (t - impactAt - DUR_IMPACT) / DUR_CRACKS)
      if (inImpact) {
        drawPickaxeSwing(ctx, px, py, ts, 2)
        drawCrackStage(ctx, px, py, ts, 0)
        // spark star at the strike point
        ctx.fillStyle = '#fff6d0'
        const r = Math.round(2 + (1 - flash) * 3)
        for (let i = 1; i <= r; i++) {
          ctx.fillRect(cx - i * u, cy, u, u); ctx.fillRect(cx + i * u, cy, u, u)
          ctx.fillRect(cx, cy - i * u, u, u); ctx.fillRect(cx, cy + i * u, u, u)
          if (i < r) {
            ctx.fillRect(cx - i * u, cy - i * u, u, u); ctx.fillRect(cx + i * u, cy - i * u, u, u)
            ctx.fillRect(cx - i * u, cy + i * u, u, u); ctx.fillRect(cx + i * u, cy + i * u, u, u)
          }
        }
      } else {
        // procedural cracks race outward over the whole (rectangular) tile
        for (const br of cracks) {
          const n = Math.floor(br.length * Math.min(1, crackT * 1.15))
          for (let i = 0; i < n; i++) {
            const p = br[i]
            ctx.fillStyle = '#fff2c8'
            ctx.fillRect(p.x - u, p.y + u, u, u)
            ctx.fillStyle = '#120a05'
            ctx.fillRect(p.x, p.y, u, u)
          }
        }
        drawCrackStage(ctx, px, py, ts, crackT < 0.4 ? 0 : crackT < 0.8 ? 1 : 2)
      }
    }

    if (shattered) {
      // dust puff
      const bt = (t - SHATTER_AT) / DUR_BURST
      if (bt < 0.8) {
        ctx.fillStyle = '#d8cdb4'
        const n = 10
        for (let i = 0; i < n; i++) {
          const a = (Math.PI * 2 * i) / n
          const rr = (6 + bt * 30) * u
          const gx = Math.round((cx + Math.cos(a) * rr * (tile.w / tile.h > 1.5 ? 1.8 : 1)) / u) * u
          const gy = Math.round((cy + Math.sin(a) * rr * 0.6) / u) * u
          if (((i + Math.floor(bt * 8)) & 1) === 0) ctx.fillRect(gx, gy, u * 2, u * 2)
        }
      }
      for (const s of shards) {
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.vy += 620 * dt   // gravity
        s.life -= dt
        if (s.life <= 0) continue
        const gx = Math.round(s.x / u), gy = Math.round(s.y / u)
        if (s.life < 0.25 && ((gx + gy) & 1)) continue   // checker dither fade-out
        ctx.fillStyle = s.color
        ctx.fillRect(gx * u, gy * u, s.size, s.size)
        ctx.fillStyle = s.edge
        ctx.fillRect(gx * u, gy * u, u, u)
      }
    }

    ctx.restore()

    if (t >= TOTAL_MS) {
      opts.onFrame?.({ shakeX: 0, shakeY: 0, flash: 0, squash: 0, shattered: true })
      onComplete()
      return
    }

    rafId = requestAnimationFrame(frame)
  }

  rafId = requestAnimationFrame(frame)

  return {
    cancel() {
      cancelled = true
      cancelAnimationFrame(rafId)
    }
  }
}
