// The performance readout: frame rate, late frames, the siege's script time, what is drawn, and what was given up.
// Off until `toggle()`. Touches go through it. Lies at the left edge under the health bar, clear of the notch.
import type { SiegePerf } from './siege-perf.ts'

const CSS = `
.ebpf-hud{position:fixed;z-index:19;left:max(8px,env(safe-area-inset-left));top:calc(max(8px,env(safe-area-inset-top)) + 84px);width:176px;box-sizing:border-box;padding:5px 7px;border-radius:6px;background:rgba(8,10,14,.72);color:#e9eef2;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;pointer-events:none;white-space:pre}
.ebpf-hud[hidden]{display:none}
.ebpf-hud canvas{display:block;width:162px;height:26px;margin-top:3px}
.ebpf-hud[data-pace="late"]{color:#ffd27a}
.ebpf-hud[data-pace="slow"]{color:#ff9c8a}
`

/** Frames in the graph, and how often the text is written (s). */
const BARS = 81
const EVERY = 0.25

export interface PerfHud {
  readonly element: HTMLElement
  readonly shown: boolean
  toggle(on?: boolean): boolean
  /** Every frame, with its real length (s). `drawn`: renderer.info.render, or any count of the whole frame. */
  frame(dt: number, drawn?: { calls: number; triangles: number }): void
  dispose(): void
}

/** How the readout is coloured on a 60 Hz screen. */
export function paceOf(fps: number): 'good' | 'late' | 'slow' {
  return fps >= 54 ? 'good' : fps >= 40 ? 'late' : 'slow'
}

const short = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

export function createPerfHud(siege: SiegePerf, parent: HTMLElement = document.body): PerfHud {
  if (!document.getElementById('ebpf-css')) {
    const style = document.createElement('style')
    style.id = 'ebpf-css'
    style.textContent = CSS
    document.head.append(style)
  }
  const el = document.createElement('div')
  el.className = 'ebpf-hud'
  el.hidden = true
  el.setAttribute('aria-hidden', 'true')
  const text = document.createElement('div')
  const canvas = document.createElement('canvas')
  canvas.width = BARS * 2
  canvas.height = 26
  el.append(text, canvas)
  parent.append(el)
  const g = canvas.getContext('2d')
  const times = new Float32Array(BARS)
  let head = 0, sum = 0, frames = 0, worst = 0, script = 0

  const write = (drawn?: { calls: number; triangles: number }): void => {
    const fps = frames / sum
    const L = siege.limits, t = siege.throttle, load = siege.load
    text.textContent = `${fps.toFixed(0)} fps  worst ${(worst * 1000).toFixed(0)}ms
script ${(script / frames).toFixed(1)}/${L.scriptMs}ms
${drawn ? `calls ${drawn.calls}/${L.drawCalls}\ntris ${short(drawn.triangles)}/${short(L.triangles)}\n` : ''}rules ${(L.simHz * load.now.hz).toFixed(0)}Hz  step ${load.step}
near ${siege.band.from.toFixed(0)}m  wait ${t.held}/${t.held + t.ran}
${siege.tier}: ${siege.device.why}`
    el.dataset.pace = paceOf(fps)
    if (g) {
      g.clearRect(0, 0, canvas.width, canvas.height)
      for (let i = 0; i < BARS; i++) {
        const ms = times[(head + i) % BARS] * 1000
        g.fillStyle = ms > 34 ? '#ff7a66' : ms > 20 ? '#ffc861' : '#7fd6a4'
        const h = Math.min(26, ms * 0.65)
        g.fillRect(i * 2, 26 - h, 1.5, h)
      }
    }
    sum = frames = worst = script = 0
  }

  return {
    element: el,
    get shown() {
      return !el.hidden
    },
    toggle(on = el.hidden) {
      el.hidden = !on
      sum = frames = worst = script = 0
      return on
    },
    frame(dt, drawn) {
      if (el.hidden || !(dt > 0)) return
      times[head] = dt
      head = (head + 1) % BARS
      sum += dt
      frames++
      script += siege.scriptMs
      if (dt > worst) worst = dt
      if (sum >= EVERY) write(drawn)
    },
    dispose() {
      el.remove()
    },
  }
}
