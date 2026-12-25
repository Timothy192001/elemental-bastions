// The hands of a base walker: keys, mouse, touch and controller, read once a frame as a `WalkerInput`.
// Left thumb on the left part of the screen walks, a drag anywhere else looks; WASD or the arrows walk, a mouse drag
// (or a captured mouse) looks, E or Enter uses the prompt; left stick, right stick and A on a controller.
//
// A finger comes in as a pointer (so a panel that keeps its presses to itself still does) and is followed by its touch
// events too, as the match's stick is: a phone that takes a drag for a gesture of its own cancels the pointer after a few
// pixels, and then nobody walks and nobody looks. Held back in `touchmove`, the drag stays ours.
import { BUTTON, PAD, deadzone, isDown, lookCurve } from '../../game/gamepad.ts'
import { STICK, moveVector } from '../../game/stick.ts'
import { type WalkerInput, noInput } from './walker.ts'

export const HANDS = {
  /** the share of the width where a thumb walks, and how far it goes for a full push (px) */
  walkSide: 0.45,
  stick: 60,
  /** pushed this far the stick sprints (share of a full push) */
  sprint: 0.97,
  /** px of look a second with the right stick all the way over */
  padYaw: PAD.lookYaw,
  padPitch: PAD.lookYaw * 0.6,
  /** a touch this near to where a pointer just came down is the same finger (px) */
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
}

export class WalkerControls {
  /** false while a panel is open: nothing is read */
  private on = true
  private readonly el: HTMLElement
  private readonly capture: boolean
  private readonly keys = new Set<string>()
  private walkId = -1
  private walkFrom = [0, 0]
  private walkAt = [0, 0]
  /** the pointers that look, and where each was */
  private readonly looks = new Map<number, [number, number]>()
  /** the fingers that walk or look, by pointer: the id of its touch, once that is known */
  private readonly fingers = new Map<number, number | null>()
  private lookX = 0
  private lookY = 0
  private wheel = 0
  private used = false
  private padUsed = false

  constructor(el: HTMLElement, o: ControlOptions = {}) {
    this.el = el
    this.capture = o.captureMouse ?? false
    el.style.touchAction = 'none'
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
    if (this.walkId >= 0) {
      const t = thumbStick(this.walkAt[0] - this.walkFrom[0], this.walkAt[1] - this.walkFrom[1])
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
    this.looks.clear()
    this.fingers.clear()
    this.walkId = -1
    this.lookX = this.lookY = this.wheel = 0
    this.used = false
  }

  private down = (e: PointerEvent): void => {
    if (!this.on) return
    // The first finger on the glass: any other we still know of has left it, and its release never came. Kept, it would
    // be the walking thumb for good, and every thumb after it would only look.
    if (e.pointerType === 'touch' && e.isPrimary) for (const id of [...this.fingers.keys()]) this.lift(id)
    // a button over the field (the prompt) keeps its own press: captured here, it would never be clicked
    if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea')) return
    if (e.pointerType === 'mouse' && this.capture) {
      // (some browsers refuse, or give nothing back: a drag still looks)
      void Promise.resolve(this.el.requestPointerLock()).catch(() => {})
    }
    const r = this.el.getBoundingClientRect()
    if (e.pointerType !== 'mouse' && this.walkId < 0 && e.clientX - r.left < r.width * HANDS.walkSide) {
      this.walkId = e.pointerId
      this.walkFrom = [e.clientX, e.clientY]
      this.walkAt = [e.clientX, e.clientY]
    } else this.looks.set(e.pointerId, [e.clientX, e.clientY])
    if (e.pointerType === 'touch') this.fingers.set(e.pointerId, null)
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
    this.drag(e.pointerId, e.clientX, e.clientY)
  }

  /** A finger or the mouse is at `x, y` now (told twice, by pointer and touch, it counts once). */
  private drag(id: number, x: number, y: number): void {
    if (id === this.walkId) {
      this.walkAt = [x, y]
      return
    }
    const was = this.looks.get(id)
    if (!was) return
    this.lookX += x - was[0]
    this.lookY += y - was[1]
    was[0] = x
    was[1] = y
  }

  private lift(id: number): void {
    if (id === this.walkId) this.walkId = -1
    this.looks.delete(id)
    this.fingers.delete(id)
  }

  private up = (e: PointerEvent): void => this.lift(e.pointerId)

  /** The browser let go of a pointer: a finger is followed by its touch all the same, and that says when it lifts. */
  private lost = (e: PointerEvent): void => {
    if (typeof this.fingers.get(e.pointerId) !== 'number') this.lift(e.pointerId)
  }

  private touchStart = (e: TouchEvent): void => {
    for (const t of Array.from(e.changedTouches)) {
      let id = -1
      let near: number = HANDS.same
      for (const [finger, touch] of this.fingers) {
        const at = finger === this.walkId ? this.walkAt : this.looks.get(finger)
        if (touch !== null || !at) continue
        const d = Math.hypot(t.clientX - at[0], t.clientY - at[1])
        if (d >= near) continue
        id = finger
        near = d
      }
      if (id >= 0) this.fingers.set(id, t.identifier)
    }
  }

  private touchMove = (e: TouchEvent): void => {
    for (const t of Array.from(e.changedTouches)) {
      const id = this.fingerOf(t)
      if (id === null) continue
      if (e.cancelable) e.preventDefault()
      this.drag(id, t.clientX, t.clientY)
    }
  }

  private touchEnd = (e: TouchEvent): void => {
    for (const t of Array.from(e.changedTouches)) {
      const id = this.fingerOf(t)
      if (id !== null) this.lift(id)
    }
  }

  private fingerOf(t: Touch): number | null {
    for (const [finger, touch] of this.fingers) if (touch === t.identifier) return finger
    return null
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
