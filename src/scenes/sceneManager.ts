import type { Scene } from '../engine/types'
import { hash } from '../render/pixel/core'

/** Seconds the pixel-dissolve reveal takes after a scene change. */
const REVEAL_S = 0.5

export class SceneManager {
  private _stack: Scene[] = []
  private _rafId = 0
  private _lastTime = 0
  private _ctx: CanvasRenderingContext2D
  private _w: number
  private _h: number
  private _reveal = 0   // seconds since the last scene change

  constructor(ctx: CanvasRenderingContext2D, w: number, h: number) {
    this._ctx = ctx
    this._w = w
    this._h = h
  }

  resize(w: number, h: number) {
    this._w = w
    this._h = h
  }

  push(scene: Scene) {
    this._stack.push(scene)
    this._reveal = 0
    scene.enter()
  }

  replace(scene: Scene) {
    const top = this._stack.pop()
    top?.exit()
    this._stack.push(scene)
    this._reveal = 0
    scene.enter()
  }

  pop() {
    const top = this._stack.pop()
    top?.exit()
  }

  start() {
    this._lastTime = performance.now()
    this._loop(this._lastTime)
  }

  stop() {
    cancelAnimationFrame(this._rafId)
  }

  private _loop = (now: number) => {
    const dt = Math.min((now - this._lastTime) / 1000, 0.1)
    this._lastTime = now

    const scene = this._stack[this._stack.length - 1]
    if (scene) {
      scene.update(dt)
      this._ctx.clearRect(0, 0, this._w, this._h)
      scene.render(this._ctx, this._w, this._h)
      this._reveal += dt
      if (this._reveal < REVEAL_S) this._drawReveal(this._reveal / REVEAL_S)
    }

    this._rafId = requestAnimationFrame(this._loop)
  }

  /** Blocky dissolve: dark cells vanish in a diagonal sweep with random jitter. */
  private _drawReveal(p: number) {
    const c = this._ctx
    const B = Math.max(16, Math.round(Math.min(this._w, this._h) / 22 / 4) * 4)
    const cols = Math.ceil(this._w / B), rows = Math.ceil(this._h / B)
    c.fillStyle = '#0a0604'
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const thr = ((i / cols) * 0.35 + (j / rows) * 0.25) + hash(i, j, 3) * 0.4
        if (thr > p) c.fillRect(i * B, j * B, B, B)
      }
    }
  }
}
