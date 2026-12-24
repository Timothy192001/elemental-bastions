// The callout on the page: one small pill that floats over whoever speaks (`ebnc-` CSS). It never takes a touch, a key or
// the focus. With nobody in sight it waits at the top of its frame, which keeps clear of a top bar and of the prompts.
import * as THREE from 'three'
import type { Callout } from './proximityGreetingController.ts'

const CSS = `
.ebnc-root{position:absolute;inset:0;z-index:2;overflow:hidden;pointer-events:none;user-select:none;-webkit-user-select:none}
.ebnc-root[hidden]{display:none}
.ebnc-frame{position:absolute;top:calc(max(8px,env(safe-area-inset-top)) + var(--ebnc-top,52px));bottom:calc(env(safe-area-inset-bottom,0px) + var(--ebnc-bottom,124px));
  left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right))}
.ebnc-pill{position:absolute;left:0;top:0;box-sizing:border-box;width:max-content;max-width:min(100%,400px);padding:6px 16px 8px;border:1px solid color-mix(in srgb,var(--c) 60%,transparent);
  border-radius:20px;background:rgba(14,16,22,.84);color:#f6ecd4;font:500 15px/1.28 "Avenir Next","Segoe UI",system-ui,sans-serif;text-align:center;
  opacity:0;visibility:hidden;transition:opacity .18s,visibility 0s .18s;will-change:transform}
.ebnc-pill.on{opacity:1;visibility:visible;transition:opacity .18s}
.ebnc-pill b{display:block;font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--c)}
.ebnc-pill i{margin-right:6px;padding:0 6px;border-radius:7px;background:var(--c);color:#14110e;font-style:normal}
.ebnc-pill[data-kind=siege]{--c:#ff8a72}
.ebnc-pill::after{content:"";position:absolute;left:var(--tail,50%);bottom:-5px;width:8px;height:8px;margin-left:-4px;background:inherit;border:solid color-mix(in srgb,var(--c) 60%,transparent);
  border-width:0 1px 1px 0;transform:rotate(45deg);clip-path:polygon(100% 0,100% 100%,0 100%)}
.ebnc-pill.docked::after{display:none}
@media (prefers-reduced-motion:reduce){.ebnc-pill,.ebnc-pill.on{transition:none}}
`

const TAG = { greet: '', tip: 'Tip', siege: 'Siege' } as const
/** pixels between the pill and the point it belongs to, and how quickly it follows (1/s) */
const LIFT = 12
const FOLLOW = 16
/** in sight while this near the picture's middle (1 = its edge): first number to come into sight, second to stay */
const SIGHT = { into: 0.92, stay: 1 } as const

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

export class SpeechBubbleOverlay {
  private readonly style = document.createElement('style')
  private readonly root = document.createElement('div')
  private readonly frame = document.createElement('div')
  private readonly pill = document.createElement('div')
  private readonly name = document.createElement('b')
  private readonly text = document.createElement('span')
  private readonly watch: ResizeObserver
  private readonly at = new THREE.Vector3()
  private on = false
  private seen = false
  /** the next placing jumps there: a new line does not glide in from the last speaker */
  private fresh = true
  private x = 0
  private y = 0
  // sizes are read when they change, never every frame
  private view = { w: 0, h: 0, left: 0, top: 0, width: 0, height: 0 }
  private size = { w: 0, h: 0 }

  /** `parent` has to be positioned and to cover the picture. `accent`: the faction's, 0xrrggbb. */
  constructor(parent: HTMLElement, accent: number) {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = 'ebnc-root'
    this.root.style.setProperty('--c', `#${accent.toString(16).padStart(6, '0')}`)
    this.frame.className = 'ebnc-frame'
    this.pill.className = 'ebnc-pill docked'
    this.pill.setAttribute('role', 'status')
    this.pill.append(this.name, this.text)
    this.frame.append(this.pill)
    this.root.append(this.frame)
    parent.append(this.root)
    this.watch = new ResizeObserver(() => {
      this.measure()
      this.fresh = true // (a turned phone: at its new place at once)
    })
    for (const e of [this.root, this.frame, this.pill]) this.watch.observe(e)
  }

  private measure(): void {
    const { root, frame, pill } = this
    this.view = { w: root.clientWidth, h: root.clientHeight, left: frame.offsetLeft, top: frame.offsetTop, width: frame.clientWidth, height: frame.clientHeight }
    this.size = { w: pill.offsetWidth, h: pill.offsetHeight }
  }

  /** Shows a line, or with null lets the last one fade. */
  show(c: Callout | null): void {
    if (c) {
      const tag = TAG[c.kind]
      this.name.textContent = c.speaker
      if (tag) {
        const t = document.createElement('i')
        t.textContent = tag
        this.name.prepend(t)
      }
      this.text.textContent = c.text
      this.pill.dataset.kind = c.kind
      this.measure()
      this.fresh = true
    }
    this.on = !!c
    this.pill.classList.toggle('on', this.on)
  }

  /** Once a frame while a line shows: the point over the speaker's head in the world, null when there is nobody. */
  place(point: { x: number; y: number; z: number } | null, camera: THREE.Camera, dt: number): void {
    if (!this.on) return
    const { view, size, at } = this
    let seen = false
    if (point) {
      at.set(point.x, point.y, point.z).applyMatrix4(camera.matrixWorldInverse)
      const ahead = at.z < 0
      at.applyMatrix4(camera.projectionMatrix)
      const edge = this.seen && !this.fresh ? SIGHT.stay : SIGHT.into
      seen = ahead && Math.abs(at.x) < edge && Math.abs(at.y) < edge
    }
    if (seen !== this.seen || this.fresh) this.pill.classList.toggle('docked', !seen)
    this.seen = seen
    const px = seen ? (at.x * 0.5 + 0.5) * view.w - view.left : view.width / 2
    const py = seen ? (0.5 - at.y * 0.5) * view.h - view.top - LIFT : size.h
    const x = clamp(px - size.w / 2, 0, Math.max(0, view.width - size.w))
    const y = clamp(py - size.h, 0, Math.max(0, view.height - size.h))
    const k = this.fresh ? 1 : 1 - Math.exp(-Math.max(0, dt) * FOLLOW)
    this.fresh = false
    this.x += (x - this.x) * k
    this.y += (y - this.y) * k
    this.pill.style.transform = `translate3d(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px,0)`
    if (seen) this.pill.style.setProperty('--tail', `${clamp(px - this.x, 20, Math.max(20, size.w - 20)).toFixed(1)}px`)
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on
  }

  dispose(): void {
    this.watch.disconnect()
    this.root.remove()
    this.style.remove()
  }
}
