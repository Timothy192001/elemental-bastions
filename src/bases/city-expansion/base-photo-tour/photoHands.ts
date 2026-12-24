// The hands of the photo mode: mouse, touch, keys and controller. While it is up nothing it takes reaches the game: keys
// are caught before anybody else hears them (only their release goes on, so that none stays held), and what lands on the
// photo layer stays there.
import { BUTTON, deadzone, isDown, lookCurve } from '../../../game/gamepad.ts'

export interface HandEvents {
  /** Shares of the picture's height, right and down. */
  turn(dx: number, dy: number): void
  slide(dx: number, dy: number): void
  /** Above 1 comes nearer. */
  zoom(k: number): void
  tap(): void
  key(act: 'tour' | 'snap' | 'hide' | 'exit'): void
}

export const HANDS = {
  /** Pixels a finger may slip and still tap. */
  slip: 9,
  wheel: 0.0014,
  /** Shares of the picture's height a second, with a key or a stick held all the way. */
  held: 0.45,
  /** Twice as near (or far) in this many seconds, with a trigger held. */
  double: 0.8,
} as const

const ACTS: Readonly<Record<string, 'tour' | 'snap' | 'hide' | 'exit'>> = { KeyT: 'tour', KeyP: 'snap', KeyH: 'hide', Escape: 'exit' }
const PAD_ACTS = [[BUTTON.a, 'snap'], [BUTTON.y, 'tour'], [BUTTON.x, 'hide'], [BUTTON.b, 'exit']] as const
const TURNS: Readonly<Record<string, readonly [number, number, number]>> = {
  ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, -1, 0], ArrowDown: [0, 1, 0], Equal: [0, 0, 1], NumpadAdd: [0, 0, 1], Minus: [0, 0, -1], NumpadSubtract: [0, 0, -1],
}

interface Finger {
  x: number
  y: number
  slides: boolean
}

export class PhotoHands {
  private readonly el: HTMLElement
  private readonly root: HTMLElement
  private readonly on: HandEvents
  private readonly fingers = new Map<number, Finger>()
  private readonly held = new Set<string>()
  /** What a pad's buttons were: one that was down already when the mode opened does nothing until it is let go. */
  private pad: boolean[] | null = null
  private slipped = 0
  private readonly stop = new AbortController()

  constructor(root: HTMLElement, surface: HTMLElement, on: HandEvents) {
    this.root = root
    this.el = surface
    this.on = on
    const { signal } = this.stop
    surface.addEventListener('pointerdown', this.down, { signal })
    surface.addEventListener('pointermove', this.move, { signal })
    surface.addEventListener('pointerup', this.up, { signal })
    surface.addEventListener('pointercancel', this.lost, { signal })
    surface.addEventListener('lostpointercapture', this.lost, { signal })
    root.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
    root.addEventListener('wheel', this.roll, { signal, passive: false })
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      root.addEventListener(type, (e) => e.stopPropagation(), { signal, passive: true })
    }
    window.addEventListener('keydown', this.keyDown, { signal, capture: true })
    window.addEventListener('keyup', this.keyUp, { signal, capture: true })
    window.addEventListener('blur', this.release, { signal })
  }

  dispose(): void {
    this.stop.abort()
    this.release()
  }

  /** What is held down goes on turning. */
  update(dt: number): void {
    let [x, y, z] = [0, 0, 0]
    for (const code of this.held) {
      const [a, b, c] = TURNS[code]
      x += a
      y += b
      z += c
    }
    const pad = this.readPad()
    if (pad) {
      x += pad.x
      y += pad.y
      z += pad.z
      if (pad.sx || pad.sy) this.on.slide(-pad.sx * HANDS.held * dt, -pad.sy * HANDS.held * dt)
    }
    if (x || y) this.on.turn(-x * HANDS.held * dt, -y * HANDS.held * dt)
    if (z) this.on.zoom(2 ** ((z * dt) / HANDS.double))
    if (pad?.act) this.on.key(pad.act)
  }

  private readPad(): { x: number; y: number; z: number; sx: number; sy: number; act: 'tour' | 'snap' | 'hide' | 'exit' | null } | null {
    let pad: Gamepad | null = null
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') pad ??= p
    if (!pad) {
      this.pad = null
      return null
    }
    const now = pad.buttons.map((b, i) => isDown(b, i))
    const was = this.pad ?? now
    this.pad = now
    const [lx, ly] = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
    const [rx, ry] = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0)
    return {
      x: lookCurve(rx), y: lookCurve(ry), z: (pad.buttons[BUTTON.rt]?.value ?? 0) - (pad.buttons[BUTTON.lt]?.value ?? 0),
      sx: lookCurve(lx), sy: lookCurve(ly),
      act: PAD_ACTS.find(([i]) => now[i] && !was[i])?.[1] ?? null,
    }
  }

  private release = (): void => {
    this.fingers.clear()
    this.held.clear()
  }

  private down = (e: PointerEvent): void => {
    if (!this.fingers.size) this.slipped = 0
    else this.slipped = Infinity
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, slides: e.button === 2 || e.button === 1 || e.shiftKey })
    this.el.focus({ preventScroll: true })
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // the pointer is gone already
    }
  }

  private move = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId)
    if (!f) return
    const h = Math.max(1, this.el.clientHeight)
    const dx = e.clientX - f.x
    const dy = e.clientY - f.y
    if (this.slipped < HANDS.slip) {
      this.slipped = Math.hypot(dx, dy)
      if (this.slipped < HANDS.slip) return
    }
    const other = [...this.fingers.values()].find((o) => o !== f)
    if (other) {
      // two fingers: apart zooms, together they slide
      const before = Math.hypot(f.x - other.x, f.y - other.y)
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      if (before > 20 && after > 20) this.on.zoom(after / before)
      this.on.slide(dx / h / 2, dy / h / 2)
    } else if (f.slides) this.on.slide(dx / h, dy / h)
    else this.on.turn(dx / h, dy / h)
    f.x = e.clientX
    f.y = e.clientY
  }

  private up = (e: PointerEvent): void => {
    const tapped = this.fingers.has(e.pointerId) && this.fingers.size === 1 && this.slipped < HANDS.slip && e.button === 0
    this.fingers.delete(e.pointerId)
    if (tapped) this.on.tap()
  }

  private lost = (e: PointerEvent): void => {
    this.fingers.delete(e.pointerId)
  }

  private roll = (e: WheelEvent): void => {
    e.preventDefault()
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
    this.on.zoom(Math.exp(-Math.max(-300, Math.min(300, px)) * HANDS.wheel * (e.ctrlKey ? 6 : 1)))
  }

  private keyDown = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code in TURNS) {
      e.preventDefault()
      this.held.add(e.code)
      return
    }
    // Tab goes round the photo mode's own buttons; Enter and Space press them
    if (e.code === 'Tab') {
      e.preventDefault()
      const all = [...this.root.querySelectorAll('button')]
      const i = all.indexOf(this.root.ownerDocument.activeElement as HTMLButtonElement)
      all[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + all.length) % all.length]?.focus()
      return
    }
    const act = ACTS[e.code]
    if (act && !e.repeat) {
      e.preventDefault()
      this.on.key(act)
    }
  }

  private keyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code)
  }
}
