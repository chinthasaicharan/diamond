import { vi } from 'vitest'

export interface CanvasStub { ctx: CanvasRenderingContext2D; calls: string[] }

/** Recording 2D-context stub: any method call is logged, any property is settable. */
export function makeCtx(): CanvasStub {
  const calls: string[] = []
  const props: Record<string, unknown> = {}
  const gradient = { addColorStop: () => {} }
  const ctx = new Proxy({}, {
    get(_t, name: string) {
      if (name in props) return props[name]
      if (name === 'measureText') return (s: string) => ({ width: String(s).length * 8 })
      if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => { calls.push(name); return gradient }
      if (name === 'canvas') return { width: 800, height: 600 }
      return (...args: unknown[]) => { calls.push(name); return args.length ? undefined : undefined }
    },
    set(_t, name: string, v) { props[name] = v; return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

export function makeInput() {
  const listeners = new Set<(e: { kind: string; dir?: string }) => void>()
  return {
    on: (l: (e: { kind: string }) => void) => { listeners.add(l) },
    off: (l: (e: { kind: string }) => void) => { listeners.delete(l) },
    emit: (e: { kind: string; dir?: string }) => listeners.forEach(l => l(e)),
    mountTouchControls: () => {},
    count: () => listeners.size,
  }
}

export function stubGlobals() {
  let now = 0
  const cbs: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cbs.push(cb); return cbs.length })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('performance', { now: () => now })
  const el = () => ({ className: '', textContent: '', style: {}, remove() {}, classList: { add() {}, remove() {}, contains: () => false } })
  vi.stubGlobal('document', { createElement: el, body: { appendChild() {} }, querySelectorAll: () => [] })
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, innerWidth: 800, innerHeight: 600, matchMedia: () => ({ matches: false }) })
  return {
    /** Advance fake time by ms, running queued frames. */
    advance(ms: number, step = 16) {
      for (let t = 0; t < ms; t += step) {
        now += step
        const run = cbs.splice(0)
        run.forEach(cb => cb(now))
      }
    },
  }
}
