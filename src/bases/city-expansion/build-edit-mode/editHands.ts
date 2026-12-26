// Mouse, touch and keys of the edit mode, told apart and handed on as what the player means. Knows no pieces.
export interface Spot {
  /** 0..1 from the top left of the picture */
  u: number
  v: number
}

export interface HandsHost {
  /** The mouse moves with nothing pressed. */
  hover(at: Spot): void
  /** Pressed: true if this grabs a piece, false if it takes hold of the ground. */
  grab(at: Spot, touch: boolean): boolean
  /** Moved while holding what `grab` said. */
  dragPiece(at: Spot): void
  dropPiece(): void
  holdGround(at: Spot): void
  dragGround(at: Spot): void
  tap(at: Spot, touch: boolean): void
  /** The right button, clicked. */
  putBack(): void
  /** Radians; a factor above 1 goes farther off. */
  turnView(by: number): void
  zoom(k: number): void
  /** A key; true if it meant something. */
  key(e: KeyboardEvent): boolean
}

export const TOUCHY = {
  /** px a press may wander and still be a tap */
  tap: 7,
  touchTap: 12,
  /** radians a px of a right-button drag */
  turn: 0.006,
  wheel: 0.0012,
} as const

/** Keys that slide the view while they are held. */
const SLIDE: Readonly<Record<string, readonly [number, number]>> = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] }

interface Press {
  id: number
  touch: boolean
  button: number
  x: number
  y: number
  fromX: number
  fromY: number
  moved: boolean
  piece: boolean
}

export class EditHands {
  private readonly el: HTMLElement
  private readonly host: HandsHost
  private readonly touches = new Map<number, [number, number]>()
  private readonly held = new Set<string>()
  private press: Press | null = null
  private pinch: { gap: number; turn: number } | null = null
  private on = false

  constructor(el: HTMLElement, host: HandsHost) {
    this.el = el
    this.host = host
    el.style.touchAction = 'none'
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.move)
    el.addEventListener('pointerup', this.up)
    el.addEventListener('pointercancel', this.cancel)
    el.addEventListener('wheel', this.wheel, { passive: false })
    el.addEventListener('contextmenu', this.menu)
  }

  enable(on: boolean): void {
    if (on === this.on) return
    this.on = on
    this.release()
    const f = on ? 'addEventListener' : 'removeEventListener'
    // (first in line: the walk and the menu below listen to the same keys)
    window[f]('keydown', this.keyDown as EventListener, true)
    window[f]('keyup', this.keyUp as EventListener, true)
    window[f]('blur', this.release)
  }

  /** How the held keys slide the view: right, ahead. */
  slide(): [number, number] {
    let x = 0
    let y = 0
    for (const k of this.held) {
      x += SLIDE[k][0]
      y += SLIDE[k][1]
    }
    const n = Math.max(1, Math.hypot(x, y))
    return [x / n, y / n]
  }

  private at(e: { clientX: number; clientY: number }): Spot {
    const r = this.el.getBoundingClientRect()
    return { u: (e.clientX - r.left) / Math.max(1, r.width), v: (e.clientY - r.top) / Math.max(1, r.height) }
  }

  private readonly release = (): void => {
    if (this.press?.piece && this.press.moved) this.host.dropPiece()
    this.press = null
    this.pinch = null
    this.touches.clear()
    this.held.clear()
  }

  private readonly down = (e: PointerEvent): void => {
    if (!this.on || e.target !== this.el) return
    e.stopPropagation()
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
      // the pointer is gone already
    }
    const touch = e.pointerType !== 'mouse'
    if (touch) {
      this.touches.set(e.pointerId, [e.clientX, e.clientY])
      if (this.touches.size > 1) {
        // a second finger: what the first one held is let go where it is
        if (this.press?.piece && this.press.moved) this.host.dropPiece()
        this.press = null
        this.pinch = null
        this.spread()
        return
      }
    }
    if (this.press) return
    this.press = { id: e.pointerId, touch, button: e.button, x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, moved: false, piece: false }
  }

  private readonly move = (e: PointerEvent): void => {
    if (!this.on) return
    if (e.pointerType !== 'mouse') {
      if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, [e.clientX, e.clientY])
      if (this.touches.size > 1) return this.spread()
    }
    const p = this.press
    if (!p) {
      if (e.pointerType === 'mouse' && e.target === this.el) this.host.hover(this.at(e))
      return
    }
    if (e.pointerId !== p.id) return
    const dx = e.clientX - p.x
    p.x = e.clientX
    p.y = e.clientY
    if (!p.moved) {
      if (Math.hypot(p.x - p.fromX, p.y - p.fromY) < (p.touch ? TOUCHY.touchTap : TOUCHY.tap)) return
      p.moved = true
      if (p.button === 2) return
      const from = this.at({ clientX: p.fromX, clientY: p.fromY })
      p.piece = p.button === 0 && this.host.grab(from, p.touch)
      if (!p.piece) this.host.holdGround(from)
    }
    if (p.button === 2) this.host.turnView(-dx * TOUCHY.turn)
    else if (p.piece) this.host.dragPiece(this.at(e))
    else this.host.dragGround(this.at(e))
  }

  private readonly up = (e: PointerEvent): void => {
    this.touches.delete(e.pointerId)
    // (the finger that stays after a pinch does nothing until it is lifted)
    this.pinch = null
    const p = this.press
    if (!this.on || !p || p.id !== e.pointerId) return
    this.press = null
    if (p.moved) {
      if (p.piece) this.host.dropPiece()
    } else if (p.button === 0) this.host.tap(this.at(e), p.touch)
    else if (p.button === 2) this.host.putBack()
  }

  private readonly cancel = (e: PointerEvent): void => {
    this.touches.delete(e.pointerId)
    this.pinch = null
    if (this.press?.id !== e.pointerId) return
    if (this.press.piece && this.press.moved) this.host.dropPiece()
    this.press = null
  }

  /** Two fingers: apart and together zooms, round each other turns, side by side slides. */
  private spread(): void {
    const [a, b] = [...this.touches.values()]
    const mid = this.at({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 })
    const gap = Math.max(20, Math.hypot(b[0] - a[0], b[1] - a[1]))
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0])
    if (this.pinch) {
      this.host.dragGround(mid)
      this.host.zoom(this.pinch.gap / gap)
      const by = turn - this.pinch.turn
      this.host.turnView(Math.atan2(Math.sin(by), Math.cos(by)))
    }
    this.pinch = { gap, turn }
    this.host.holdGround(mid)
  }

  private readonly wheel = (e: WheelEvent): void => {
    if (!this.on) return
    e.preventDefault()
    e.stopPropagation()
    // (lines and pages as pixels)
    const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1)
    this.host.zoom(Math.exp(Math.max(-300, Math.min(300, px)) * TOUCHY.wheel))
  }

  private readonly menu = (e: Event): void => e.preventDefault()

  private readonly keyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey
    // Tab, and what a focused button does with Enter and Space, stay the page's
    const button = e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')
    if (plain && SLIDE[e.code]) this.held.add(e.code)
    else if (!button && this.host.key(e)) e.preventDefault()
    if (plain && e.code !== 'Tab') e.stopImmediatePropagation()
  }

  private readonly keyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code)
  }

  dispose(): void {
    this.enable(false)
    const { el } = this
    el.removeEventListener('pointerdown', this.down)
    el.removeEventListener('pointermove', this.move)
    el.removeEventListener('pointerup', this.up)
    el.removeEventListener('pointercancel', this.cancel)
    el.removeEventListener('wheel', this.wheel)
    el.removeEventListener('contextmenu', this.menu)
  }
}
