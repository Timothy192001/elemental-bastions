// The hands of a base walker: keys, mouse, touch and controller, read once a frame as a `WalkerInput`.
// Left thumb on the left part of the screen walks, a drag anywhere else looks; WASD or the arrows walk, a mouse drag
// (or a captured mouse) looks, E or Enter uses the prompt; left stick, right stick and A on a controller.
//
// A finger is told of twice, as a pointer and as a touch, and neither can be relied on alone. Which comes first is the
// browser's affair; one that takes a drag for a gesture of its own cancels the pointer after a few pixels; and a panel
// may keep the pointer to itself and let the touch through. So whichever comes first makes the `Finger`, the other joins
// it, and it walks or looks until either says that it lifted. Held back in `touchmove`, the drag stays ours.
import { BUTTON, PAD, deadzone, isDown, lookCurve } from '../../game/gamepad.ts'
import { STICK, moveVector } from '../../game/stick.ts'
import { ThumbRing } from './thumb-ring.ts'
import { type WalkerInput, noInput } from './walker.ts'

export const HANDS = {
  /** the share of the width where a thumb walks, and how far it goes for a full push (px) */
  walkSide: 0.45,
  stick: 60,
  /** pushed this far, to its rim, the stick sprints (share of a full push); short of that a full push only walks:
   *  `stick.ts` has it from 0.85 on for a thumb, 0.92 on a controller */
  sprint: 0.97,
  /** px of look a second with the right stick all the way over */
  padYaw: PAD.lookYaw,
  padPitch: PAD.lookYaw * 0.6,
  /** a touch and a pointer that came down this near to each other are the same finger (px) */
  same: 30,
} as const

/** The keys held as a stick (right, ahead), at most 1 long. */
export function keyStick(keys: ReadonlySet<string>): [number, number] {
  const on = (a: string, b: string): number => (keys.has(a) || keys.has(b) ? 1 : 0)
  const x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')
  const y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')
  const k = 1 / Math.max(1, Math.hypot(x, y))
  return [x * k, y * k]
}

/** A thumb `dx, dy` px from where it came down (y down the screen) as a stick. */
export function thumbStick(dx: number, dy: number): { x: number; y: number; sprint: boolean } {
  const push = Math.hypot(dx, dy) / HANDS.stick
  const k = 1 / (HANDS.stick * Math.max(1, push))
  const [x, y] = moveVector(dx * k, -dy * k)
  return { x, y, sprint: push >= HANDS.sprint }
}

export interface ControlOptions {
  /** true: a click captures the mouse and it looks without a button held */
  captureMouse?: boolean
  /** true: a ring shows under the walking thumb while it is down (`el` has to be positioned, and no canvas) */
  ring?: boolean
}

/** A press on one of these is its own. */
const PRESSED = 'button, a, input, select, textarea'

/** What is down on the field: a finger, or the mouse with a button held. */
interface Finger {
  /** its pointer and its touch, each once it is known */
  pointer: number | null
  touch: number | null
  /** the browser let go of its pointer: only the touch tells of it now */
  cancelled: boolean
  /** it came down where a thumb walks */
  left: boolean
  readonly from: readonly [number, number]
  readonly at: [number, number]
}

export class WalkerControls {
  /** false while a panel is open: nothing is read */
  private on = true
  private readonly el: HTMLElement
  private readonly capture: boolean
  private readonly keys = new Set<string>()
  private readonly fingers = new Set<Finger>()
  /** the one that walks; every other looks */
  private walk: Finger | null = null
  /** where each touch that is not (or not yet) a finger of ours came down, and whether that was on the bare field */
  private readonly touches = new Map<number, { x: number; y: number; bare: boolean }>()
  private readonly ring: ThumbRing | null
  private lookX = 0
  private lookY = 0
  private wheel = 0
  private used = false
  private padUsed = false

  constructor(el: HTMLElement, o: ControlOptions = {}) {
    this.el = el
    this.capture = o.captureMouse ?? false
    this.ring = o.ring ? new ThumbRing(el) : null
    for (const { style } of [el, ...el.querySelectorAll('canvas')]) {
      style.touchAction = 'none'
      style.userSelect = 'none'
      style.setProperty('-webkit-user-select', 'none')
      style.setProperty('-webkit-touch-callout', 'none')
    }
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.move)
    el.addEventListener('pointerup', this.up)
    el.addEventListener('pointercancel', this.lost)
    el.addEventListener('lostpointercapture', this.lost)
    el.addEventListener('touchstart', this.touchStart, { passive: true })
    el.addEventListener('touchmove', this.touchMove, { passive: false })
    el.addEventListener('touchend', this.touchEnd)
    el.addEventListener('touchcancel', this.touchEnd)
    el.addEventListener('contextmenu', this.menu)
    el.addEventListener('wheel', this.roll, { passive: false })
    window.addEventListener('keydown', this.keyDown)
    window.addEventListener('keyup', this.keyUp)
    window.addEventListener('blur', this.release)
  }

  dispose(): void {
    const el = this.el
    this.enable(false)
    el.removeEventListener('pointerdown', this.down)
    el.removeEventListener('pointermove', this.move)
    el.removeEventListener('pointerup', this.up)
    el.removeEventListener('pointercancel', this.lost)
    el.removeEventListener('lostpointercapture', this.lost)
    el.removeEventListener('touchstart', this.touchStart)
    el.removeEventListener('touchmove', this.touchMove)
    el.removeEventListener('touchend', this.touchEnd)
    el.removeEventListener('touchcancel', this.touchEnd)
    el.removeEventListener('contextmenu', this.menu)
    el.removeEventListener('wheel', this.roll)
    window.removeEventListener('keydown', this.keyDown)
    window.removeEventListener('keyup', this.keyUp)
    window.removeEventListener('blur', this.release)
    this.ring?.dispose()
  }

  /** Off while a building's panel is open. */
  enable(on: boolean): void {
    this.on = on
    this.release()
    if (!on && document.pointerLockElement === this.el) document.exitPointerLock()
  }

  /** What the hands did since the last call. */
  read(dt: number): WalkerInput {
    const out = noInput()
    const pad = this.pad()
    const padUse = !!pad && isDown(pad.buttons[BUTTON.a], BUTTON.a)
    const padEdge = padUse && !this.padUsed
    // (followed while off too: the press that closed a panel must not open it again)
    this.padUsed = padUse
    if (!this.on) return out
    ;[out.moveX, out.moveY] = keyStick(this.keys)
    out.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    if (this.walk) {
      const { from, at } = this.walk
      const t = thumbStick(at[0] - from[0], at[1] - from[1])
      out.moveX += t.x
      out.moveY += t.y
      out.sprint ||= t.sprint
    }
    out.lookX = this.lookX
    out.lookY = this.lookY
    out.wheel = this.wheel
    out.interact = this.used || padEdge
    if (pad) {
      const [mx, my] = moveVector(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), STICK.padDead, STICK.padFull)
      out.moveX += mx
      out.moveY += my
      out.sprint ||= Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) >= HANDS.sprint
      const [lx, ly] = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0)
      out.lookX += lookCurve(lx) * HANDS.padYaw * dt
      out.lookY += lookCurve(ly) * HANDS.padPitch * dt
    }
    this.lookX = this.lookY = this.wheel = 0
    this.used = false
    return out
  }

  private pad(): Gamepad | null {
    if (typeof navigator.getGamepads !== 'function') return null
    for (const p of navigator.getGamepads()) if (p?.connected && p.mapping === 'standard') return p
    return null
  }

  private release = (): void => {
    this.keys.clear()
    // (a thumb that stays down goes on when it next moves, if we are on then)
    for (const f of this.fingers) if (f.touch !== null) this.touches.set(f.touch, { x: f.from[0], y: f.from[1], bare: true })
    this.fingers.clear()
    this.walk = null
    this.ring?.hide()
    this.lookX = this.lookY = this.wheel = 0
    this.used = false
  }

  /** Something came down on the field at `x, y`. */
  private press(x: number, y: number, thumb: boolean): Finger {
    const r = this.el.getBoundingClientRect()
    const f: Finger = {
      pointer: null, touch: null, cancelled: false, left: thumb && x - r.left < r.width * HANDS.walkSide, from: [x, y], at: [x, y],
    }
    this.fingers.add(f)
    this.lead(f)
    return f
  }

  /** A finger has just come down: on the left it walks, if nobody does. */
  private lead(f: Finger): void {
    if (f.left) this.walk ??= f
    this.mark()
  }

  private mark(): void {
    if (!this.ring) return
    if (!this.walk) return this.ring.hide()
    const { from, at } = this.walk
    const r = this.el.getBoundingClientRect()
    this.ring.show(from[0] - r.left, from[1] - r.top, at[0] - from[0], at[1] - from[1], HANDS.stick)
  }

  /** A finger or the mouse is at `x, y` now (told twice, by pointer and touch, it counts once). */
  private drag(f: Finger, x: number, y: number): void {
    if (f === this.walk) {
      f.at[0] = x
      f.at[1] = y
      return this.mark()
    }
    this.lookX += x - f.at[0]
    this.lookY += y - f.at[1]
    f.at[0] = x
    f.at[1] = y
  }

  private lift(f: Finger | undefined): void {
    if (!f || !this.fingers.delete(f)) return
    if (f === this.walk) this.walk = null
    this.mark()
  }

  private byPointer(id: number): Finger | undefined {
    for (const f of this.fingers) if (f.pointer === id) return f
    return undefined
  }

  private byTouch(id: number): Finger | undefined {
    for (const f of this.fingers) if (f.touch === id) return f
    return undefined
  }

  /** The finger at `x, y` of which the other kind of event has not been heard. */
  private half(missing: 'pointer' | 'touch', x: number, y: number): Finger | undefined {
    let best: Finger | undefined
    let near: number = HANDS.same
    for (const f of this.fingers) {
      if (f[missing] !== null) continue
      const d = Math.hypot(x - f.at[0], y - f.at[1])
      if (d >= near) continue
      best = f
      near = d
    }
    return best
  }

  private down = (e: PointerEvent): void => {
    if (!this.on) return
    const mouse = e.pointerType === 'mouse'
    const { clientX: x, clientY: y } = e
    const known = mouse ? undefined : this.half('pointer', x, y)
    // The first finger on the glass: any other we still know of has left it, and its release never came. Kept, it would
    // be the walking thumb for good, and every thumb after it would only look. (One whose pointer was taken away is told
    // of by its touch, and one whose pointer is still to come has only just come down.)
    if (!mouse && e.isPrimary) {
      for (const f of [...this.fingers]) if (f !== known && f.pointer !== null && !(f.cancelled && f.touch !== null)) this.lift(f)
    }
    // a button over the field (the prompt) keeps its own press: captured here, it would never be clicked
    if (e.target instanceof Element && e.target.closest(PRESSED)) return
    if (mouse && this.capture) {
      // (some browsers refuse, or give nothing back: a drag still looks)
      void Promise.resolve(this.el.requestPointerLock()).catch(() => {})
    }
    const f = known ?? this.press(x, y, !mouse)
    f.pointer = e.pointerId
    // (its touch came first, on something that is not the bare field but lets the press through)
    if (!mouse && f.touch === null) {
      for (const [id, t] of this.touches) {
        if (Math.hypot(t.x - x, t.y - y) >= HANDS.same) continue
        f.touch = id
        this.touches.delete(id)
        break
      }
    }
    // (it may have come down as a look, while one that never lifted was still the walking thumb)
    this.lead(f)
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // the pointer is gone already
    }
  }

  private move = (e: PointerEvent): void => {
    if (!this.on) return
    if (document.pointerLockElement === this.el) {
      this.lookX += e.movementX
      this.lookY += e.movementY
      return
    }
    const f = this.byPointer(e.pointerId)
    if (f) this.drag(f, e.clientX, e.clientY)
  }

  private up = (e: PointerEvent): void => this.lift(this.byPointer(e.pointerId))

  /** The browser let go of a pointer: a finger is followed by its touch all the same, and that says when it lifts. */
  private lost = (e: PointerEvent): void => {
    // A finger is captured by what it came down on until we take it over: that one's loss, heard here on its way up, is
    // our gain.
    if (e.type === 'lostpointercapture' && e.target !== this.el) return
    const f = this.byPointer(e.pointerId)
    if (f && f.touch !== null) f.cancelled = true
    else this.lift(f)
  }

  private touchStart = (e: TouchEvent): void => {
    // whoever is no longer on the glass has left it, whether we were told or not
    const down = new Set(Array.from(e.touches, (t) => t.identifier))
    for (const f of [...this.fingers]) if (f.touch !== null && !down.has(f.touch)) this.lift(f)
    for (const id of [...this.touches.keys()]) if (!down.has(id)) this.touches.delete(id)
    for (const t of Array.from(e.changedTouches)) {
      const { identifier: id, clientX: x, clientY: y } = t
      const known = this.on ? this.half('touch', x, y) : undefined
      if (known) {
        known.touch = id
        this.lead(known)
        continue
      }
      const { target } = t
      if (target instanceof Element && target.closest(PRESSED)) continue
      // A panel over the field may keep its presses to itself, and does so by the pointer: on one, wait for that.
      const bare = target === this.el || (target instanceof HTMLCanvasElement && target.parentNode === this.el)
      if (this.on && bare) this.press(x, y, true).touch = id
      else this.touches.set(id, { x, y, bare })
    }
  }

  private touchMove = (e: TouchEvent): void => {
    for (const t of Array.from(e.changedTouches)) {
      const { identifier: id, clientX: x, clientY: y } = t
      const was = this.touches.get(id)
      let f = this.byTouch(id)
      if (!f && !was?.bare) continue
      if (e.cancelable) e.preventDefault()
      if (!this.on) continue
      if (!f && was) {
        // Down since before the gates opened, or a panel closed. (One that looks must not swing the view by all it did
        // meanwhile.)
        this.touches.delete(id)
        f = this.press(was.x, was.y, true)
        f.touch = id
        if (f !== this.walk) {
          f.at[0] = x
          f.at[1] = y
        }
      }
      if (f) this.drag(f, x, y)
    }
  }

  private touchEnd = (e: TouchEvent): void => {
    for (const { identifier: id } of Array.from(e.changedTouches)) {
      this.touches.delete(id)
      this.lift(this.byTouch(id))
    }
  }

  private menu = (e: Event): void => e.preventDefault()

  private roll = (e: WheelEvent): void => {
    if (!this.on) return
    e.preventDefault()
    this.wheel += e.deltaY
  }

  private keyDown = (e: KeyboardEvent): void => {
    if (!this.on || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
    this.keys.add(e.code)
    if (e.code.startsWith('Arrow')) e.preventDefault()
    if (e.code === 'KeyE' || e.code === 'Enter') this.used = true
  }

  private keyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code)
  }
}
