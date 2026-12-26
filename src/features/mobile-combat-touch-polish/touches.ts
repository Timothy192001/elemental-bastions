// Listens to the fingers ahead of everybody else (window, capture phase) and keeps the controls honest:
//   - a second finger or a shaking thumb on a button is no second press
//   - a finger the browser forgot, or that lifted off a button that had meanwhile been drawn anew, lets go of what it held
//   - an order to the army is given by any finger's tap (a phone makes a click for a lone finger only, and one thumb is
//     nearly always on the stick), and only once
// It never moves the hero or the camera itself: the controls keep their own listeners.
import { Fingers, GUARD_FRAMES, GUARD_TIME, isTap, type Held, type Kind } from './fingers.ts'

export type Controls = Partial<Record<Kind, string>>

const MOVES = ['charge', 'dodge', 'guard', 'tap'] as const
const THROWS = '.ebwd-throw'

/** A match: the fight buttons, the older touch pad, the siege's own. */
export const FIGHT: Controls = {
  dodge: '#ebe-touch .ebe-dodge',
  guard: '#ebe-touch .ebe-block',
  charge: '#ebe-touch .ebe-mv:not(.ebe-dodge, .ebe-block)',
  tap: '#ebe-touch .ebe-turn',
  hold: '#btn-attack, #btn-jump',
  pad: '#stick, #lookpad',
}
/** The base: the War Gate's orders and the throws from its wall. Walking and looking there are not ours. */
export const BASE: Controls = {
  charge: THROWS,
  order: '.ebga button, .ebga-gate button, .ebtc-pill, .ebwd-pill, .ebwd-take, .ebwd-leave, .ebcw button, .ebut button, .ebrc-pill',
}

export const DOWN = 'ebtp-down'

type Watched = Held<Element>
/** No finger is left on the glass. */
const NONE: ArrayLike<Touch> = []

/** The game has seen this tap of Block for as long as it can parry. */
const seen = (h: Watched): boolean => h.frames >= GUARD_FRAMES && h.time >= GUARD_TIME
const all = (): boolean => true
const isDown = (touches: TouchList, id: number): boolean => {
  for (let i = 0; i < touches.length; i++) if (touches[i].identifier === id) return true
  return false
}

export class Touches {
  readonly fingers = new Fingers<Element>()
  private controls: Controls | null = null
  private readonly win: EventTarget
  private readonly ordered: () => void
  /** pointers whose press did not count: nothing of theirs is passed on */
  private readonly mute = new Set<number>()
  /** Block, let go before the game had seen it */
  private late: Watched[] = []
  /** Block pressed again while it was still up: the game must see it down for a frame, or it is no new press */
  private again: { held: Watched; frames: number } | null = null
  private passing = false
  /** a touchcancel of our own is on its way to a control */
  private telling = false

  /** `ordered`: an order has just been given by a tap. */
  constructor(win: EventTarget, ordered: () => void = () => {}) {
    this.win = win
    this.ordered = ordered
  }

  /** What is watched from now on; null: nothing, and not one listener is left. */
  watch(controls: Controls | null): void {
    if (controls === this.controls) return
    this.releaseAll()
    const { win } = this
    if (!this.controls && controls) {
      win.addEventListener('pointerdown', this.down as EventListener, true)
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) win.addEventListener(t, this.up as EventListener, true)
      win.addEventListener('touchstart', this.touchDown as EventListener, { capture: true, passive: true })
      win.addEventListener('touchmove', this.touchMove as EventListener, { capture: true, passive: true })
      for (const t of ['touchend', 'touchcancel']) win.addEventListener(t, this.touchUp as EventListener, { capture: true, passive: false })
    } else if (!controls) {
      win.removeEventListener('pointerdown', this.down as EventListener, true)
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) win.removeEventListener(t, this.up as EventListener, true)
      win.removeEventListener('touchstart', this.touchDown as EventListener, true)
      win.removeEventListener('touchmove', this.touchMove as EventListener, true)
      for (const t of ['touchend', 'touchcancel']) win.removeEventListener(t, this.touchUp as EventListener, true)
    }
    this.controls = controls
  }

  /** Once a frame, before the game reads its buttons. `still`: the world is held, and it reads none in this frame. */
  frame(dt = 1 / 60, still = false): void {
    if (still) return
    if (this.again && ++this.again.frames >= GUARD_FRAMES) this.deliver(this.again.held)
    for (const h of this.fingers.held) {
      h.frames++
      h.time += dt
    }
    if (!this.late.length) return
    let any = false
    for (const h of this.late) {
      h.frames++
      h.time += dt
      if (seen(h)) any = true
    }
    if (any) this.settle(seen)
  }

  private deliver(h: Watched): void {
    this.again = null
    h.frames = h.time = 0
    this.passing = true
    try {
      h.on.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true, cancelable: true }), { pointerId: h.pointer, pointerType: h.finger ? 'touch' : 'mouse', isPrimary: false, button: 0, clientX: h.x, clientY: h.y }))
    } finally {
      this.passing = false
    }
  }

  /** Every control as if no finger were on it (another screen, a call, the app put away). */
  releaseAll(): void {
    this.again = null
    this.settle(() => true)
    for (const h of this.fingers.clear()) this.release(h)
    this.mute.clear()
  }

  private settle(due: (h: Watched) => boolean): void {
    if (!this.late.length) return
    const out = this.late.filter(due)
    this.late = this.late.filter((h) => !out.includes(h))
    for (const h of out) this.release(h)
  }

  private find(target: EventTarget | null, kinds: readonly Kind[]): { on: Element; kind: Kind } | null {
    const at = target as Element | null
    if (!this.controls || typeof at?.closest !== 'function') return null
    for (const kind of kinds) {
      const q = this.controls[kind]
      const on = q && at.closest(q)
      if (on) return { on, kind }
    }
    return null
  }

  /** Tells the control what it would have been told had the browser not lost the finger: a cancelled touch throws nothing.
   *  `left`: the fingers still on the glass. The event has all three lists of a real one, for others on the window read them. */
  private release(h: Watched, left: ArrayLike<Touch> = NONE): void {
    if (h.kind === 'order' || !this.fingers.by(h.on)) h.on.classList.remove(DOWN)
    if (h.kind === 'order') return
    if (h.pointer >= 0) {
      h.on.dispatchEvent(Object.assign(new Event('pointercancel', { bubbles: true }), { pointerId: h.pointer }))
      return
    }
    this.telling = true
    try {
      h.on.dispatchEvent(Object.assign(new Event('touchcancel', { bubbles: true }), { touches: left, targetTouches: NONE, changedTouches: [{ identifier: h.touch, clientX: h.x, clientY: h.y }] }))
    } finally {
      this.telling = false
    }
  }

  private down = (e: PointerEvent): void => {
    if (this.passing) return // (a press of our own)
    const finger = e.pointerType === 'touch'
    if (finger && e.isPrimary) for (const h of this.fingers.alone()) this.release(h)
    this.mute.delete(e.pointerId)
    const c = this.find(e.target, MOVES)
    if (!c || (!finger && e.button > 0)) return
    const up = c.kind === 'guard' && this.late.length > 0
    if (up) this.settle(all)
    if (!this.fingers.land({ ...c, pointer: e.pointerId, finger, x: e.clientX, y: e.clientY }, e.timeStamp / 1000)) {
      this.mute.add(e.pointerId)
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    // (what is done next is not done behind a guard that only a tap has left up)
    if (c.kind !== 'guard') this.settle(all)
    if (up) {
      this.again = { held: this.fingers.by(c.on)!, frames: 0 }
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    try {
      // to the button, not to the drawing in it that the finger met: that one is drawn anew as the set turns, and with it
      // the end of the touch would be gone
      c.on.setPointerCapture(e.pointerId)
    } catch {
      // the finger is gone already
    }
  }

  private up = (e: PointerEvent): void => {
    if (this.mute.has(e.pointerId) || this.late.some((h) => h.pointer === e.pointerId)) {
      if (e.type === 'lostpointercapture') this.mute.delete(e.pointerId)
      e.stopImmediatePropagation()
      return
    }
    const h = this.fingers.liftPointer(e.pointerId, e.timeStamp / 1000)
    if (!h) return
    if (this.again?.held === h && e.type !== 'pointerup') this.again = null
    if (h.kind === 'guard' && e.type === 'pointerup' && !seen(h)) {
      this.late.push(h)
      e.stopImmediatePropagation()
    } else if (!h.on.contains(e.target as Node | null)) this.release(h)
  }

  private touchDown = (e: TouchEvent): void => {
    for (const t of e.changedTouches) {
      const c = this.find(t.target, ['order', 'hold', 'pad'])
      if (!c) {
        const m = this.find(t.target, MOVES)
        if (m) this.fingers.link(m.on, t.identifier)
      } else if (this.fingers.land({ ...c, touch: t.identifier, x: t.clientX, y: t.clientY }, e.timeStamp / 1000) && c.kind !== 'pad') {
        c.on.classList.add(DOWN)
        if (c.kind === 'hold') this.settle(all)
      }
    }
    this.check(e.touches)
  }

  private touchMove = (e: TouchEvent): void => this.check(e.touches)

  private touchUp = (e: TouchEvent): void => {
    if (this.telling || !e.touches) return // one of our own
    const given: Element[] = []
    for (const t of e.changedTouches) {
      const h = this.fingers.liftTouch(t.identifier, e.timeStamp / 1000)
      if (h && h.kind !== 'pad' && !this.fingers.by(h.on)) h.on.classList.remove(DOWN)
      if (h?.kind === 'order' && e.type === 'touchend') {
        const r = h.on.getBoundingClientRect()
        const inside = t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom
        if (isTap(h, t.clientX, t.clientY, inside)) given.push(h.on)
      }
    }
    // (no click of the browser's own after it: neither here nor on what lies here once the order has closed its page)
    if (this.find(e.target, ['order']) && e.cancelable) e.preventDefault()
    // one of two thumbs on Punch or Jump lifts: it is still held
    if (e.targetTouches.length > 0 && this.find(e.target, ['hold'])) {
      if (e.cancelable) e.preventDefault()
      e.stopImmediatePropagation()
    }
    this.check(e.touches)
    for (const on of given) {
      if (!on.isConnected || (on as HTMLButtonElement).disabled) continue
      on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
      this.ordered()
    }
  }

  private check(touches: TouchList | undefined): void {
    if (!touches || !this.fingers.held.length) return
    // (asked first: nothing is made while a thumb moves and all is well)
    let well = true
    for (const h of this.fingers.held) if (h.touch >= 0 && !isDown(touches, h.touch)) well = false
    if (well) return
    for (const h of this.fingers.lost((id) => isDown(touches, id))) this.release(h, touches)
  }
}
