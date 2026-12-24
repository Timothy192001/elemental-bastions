// The phone's half of the hands: a thumbstick that comes up under the left thumb, and a look with any other finger.
// It takes the touches of its element; a mouse is left alone.
import { touchLookGain } from '../../../game/camera.ts'
import { type PadStick, dragStick, inStickZone, makeStick, stickWalk } from './padRules.ts'

const CSS = `
.ebcp-safe { position: absolute; pointer-events: none; z-index: 3; inset: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px); }
.ebcp-safe[hidden] { display: none; }
.ebcp-stick { position: absolute; left: 20px; bottom: 20px; width: 112px; height: 112px; box-sizing: border-box; border-radius: 50%; border: 1.5px solid rgba(255, 255, 255, 0.4);
  background: rgba(12, 15, 22, 0.24); opacity: 0.42; transition: opacity 0.16s; will-change: transform; }
.ebcp-stick[data-held] { opacity: 1; }
.ebcp-stick[data-sprint] { border-color: #ffd98a; box-shadow: 0 0 0 3px rgba(255, 217, 138, 0.26); }
.ebcp-stick i { position: absolute; left: 50%; top: 50%; width: 50px; height: 50px; margin: -25px 0 0 -25px; border-radius: 50%; background: rgba(255, 255, 255, 0.55); box-shadow: 0 1px 8px rgba(0, 0, 0, 0.35); will-change: transform; }
`
/** how far the knob goes (px) and where the stick waits (its middle from the usable screen's lower left corner) */
const KNOB = 40
const REST = 76

export class MobileCityPad {
  stick: PadStick | null = null
  private readonly el: HTMLElement
  private readonly touched: () => void
  private readonly style = document.createElement('style')
  private readonly safe = document.createElement('div')
  private readonly ring = document.createElement('div')
  private readonly knob = document.createElement('i')
  private thumb = -1
  /** the usable screen while the stick is held (px) */
  private edge = { left: 0, bottom: 0 }
  private readonly looks = new Map<number, { x: number; y: number; t: number }>()
  private lookX = 0
  private lookY = 0
  private on = true
  private upright = window.innerHeight > window.innerWidth

  /** Make it before anything else that listens on `el`: the touches it takes go no further. `touched`: one came down. */
  constructor(el: HTMLElement, touched: () => void) {
    this.el = el
    this.touched = touched
    this.style.textContent = CSS
    document.head.append(this.style)
    this.safe.className = 'ebcp-safe'
    this.ring.className = 'ebcp-stick'
    this.ring.append(this.knob)
    this.safe.append(this.ring)
    el.append(this.safe)
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.move)
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(t, this.up)
    window.addEventListener('resize', this.turned)
    window.addEventListener('blur', this.release)
    document.addEventListener('visibilitychange', this.release)
  }

  dispose(): void {
    const { el } = this
    el.removeEventListener('pointerdown', this.down)
    el.removeEventListener('pointermove', this.move)
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.removeEventListener(t, this.up)
    window.removeEventListener('resize', this.turned)
    window.removeEventListener('blur', this.release)
    document.removeEventListener('visibilitychange', this.release)
    this.safe.remove()
    this.style.remove()
  }

  enable(on: boolean): void {
    this.on = on
    this.release()
  }

  /** Is the resting stick to be seen? (A held one always is.) */
  show(on: boolean): void {
    const hide = !on && !this.stick
    if (this.safe.hidden !== hide) this.safe.hidden = hide
  }

  /** A finger that looks from somewhere else: a button it dragged on from (px). */
  look(dx: number, dy: number): void {
    this.lookX += dx
    this.lookY += dy
  }

  /** What the fingers did since the last call. */
  read(): { moveX: number; moveY: number; sprint: boolean; lookX: number; lookY: number } {
    const [moveX, moveY] = this.stick ? stickWalk(this.stick) : [0, 0]
    const out = { moveX, moveY, sprint: this.stick?.sprint ?? false, lookX: this.lookX, lookY: this.lookY }
    this.lookX = this.lookY = 0
    return out
  }

  release = (): void => {
    this.thumb = -1
    this.stick = null
    this.looks.clear()
    this.lookX = this.lookY = 0
    this.draw()
  }

  /** The page changed its size: a phone turned round lets go, a browser's bar coming or going does not. */
  private turned = (): void => {
    const upright = window.innerHeight > window.innerWidth
    if (upright !== this.upright) this.release()
    this.upright = upright
    if (!this.stick) return
    const s = this.safe.getBoundingClientRect()
    this.edge = { left: s.left, bottom: s.bottom }
    this.draw()
  }

  private down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') return
    // (another reader of the same element would take this finger for a stick or a look of its own)
    e.stopImmediatePropagation()
    if (!this.on) return
    this.touched()
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea')) return
    const r = this.el.getBoundingClientRect()
    if (!this.stick && inStickZone(e.clientX - r.left, e.clientY - r.top, r.width, r.height)) {
      this.safe.hidden = false
      const s = this.safe.getBoundingClientRect()
      this.edge = { left: s.left, bottom: s.bottom }
      this.thumb = e.pointerId
      this.stick = makeStick(e.clientX, e.clientY)
      this.draw()
    } else this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp })
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // the finger is gone already
    }
  }

  private move = (e: PointerEvent): void => {
    if (this.stick && e.pointerId === this.thumb) {
      dragStick(this.stick, e.clientX, e.clientY, this.edge.left, this.edge.bottom)
      this.draw()
      return
    }
    const was = this.looks.get(e.pointerId)
    if (!was) return
    const dx = e.clientX - was.x
    const dy = e.clientY - was.y
    // slow drags are exact, quick ones turn far, as in a match
    const gain = touchLookGain(Math.hypot(dx, dy), e.timeStamp - was.t)
    this.look(dx * gain, dy * gain)
    was.x = e.clientX
    was.y = e.clientY
    was.t = e.timeStamp
  }

  private up = (e: PointerEvent): void => {
    this.looks.delete(e.pointerId)
    if (e.pointerId !== this.thumb) return
    this.thumb = -1
    this.stick = null
    this.draw()
  }

  private draw(): void {
    const s = this.stick
    this.ring.toggleAttribute('data-held', !!s)
    this.ring.toggleAttribute('data-sprint', !!s?.sprint)
    this.ring.style.transform = s ? `translate(${s.ox - this.edge.left - REST}px, ${s.oy - this.edge.bottom + REST}px)` : ''
    this.knob.style.transform = s ? `translate(${s.x * KNOB}px, ${s.y * KNOB}px)` : ''
  }
}
