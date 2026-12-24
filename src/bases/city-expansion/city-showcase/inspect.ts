// Hands on the view: one finger or the left button turns, two fingers pinch and slide, the wheel zooms, the right
// button (or Shift) slides. While a flight is on, a tap ends it.

export interface InspectHandlers {
  /** A flight has the camera. */
  busy(): boolean
  tap(): void
  /** Shares of the surface's height. */
  turn(dx: number, dy: number): void
  slide(dx: number, dy: number): void
  zoom(k: number): void
}

const TAP = 10

export function attachInspect(surface: HTMLElement, h: InspectHandlers): () => void {
  const down = new Map<number, { x: number; y: number; slide: boolean }>()
  let moved = 0
  const touchAction = surface.style.touchAction
  surface.style.touchAction = 'none'

  const press = (e: PointerEvent): void => {
    if (down.size === 0) moved = 0
    down.set(e.pointerId, { x: e.clientX, y: e.clientY, slide: e.button === 2 || e.shiftKey })
    try {
      surface.setPointerCapture(e.pointerId)
    } catch {
      // The pointer is gone already.
    }
    e.preventDefault()
  }
  const move = (e: PointerEvent): void => {
    const p = down.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    moved += Math.abs(dx) + Math.abs(dy)
    const other = [...down].find(([id]) => id !== e.pointerId)?.[1]
    if (!h.busy()) {
      const size = Math.max(1, surface.clientHeight)
      if (other) {
        const before = Math.hypot(p.x - other.x, p.y - other.y)
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
        if (before > 20 && after > 20) h.zoom(after / before)
        // Each finger is half of the slide.
        h.slide(dx / size / 2, dy / size / 2)
      } else if (p.slide) h.slide(dx / size, dy / size)
      else h.turn(dx / size, dy / size)
    }
    p.x = e.clientX
    p.y = e.clientY
  }
  const lift = (e: PointerEvent): void => {
    if (!down.delete(e.pointerId)) return
    if (e.type === 'pointerup' && down.size === 0 && moved < TAP && h.busy()) h.tap()
  }
  const wheel = (e: WheelEvent): void => {
    e.preventDefault()
    if (!h.busy()) h.zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY)) * 0.0016))
  }
  const menu = (e: Event): void => e.preventDefault()

  surface.addEventListener('pointerdown', press)
  surface.addEventListener('pointermove', move)
  surface.addEventListener('pointerup', lift)
  surface.addEventListener('pointercancel', lift)
  surface.addEventListener('wheel', wheel, { passive: false })
  surface.addEventListener('contextmenu', menu)
  return () => {
    surface.removeEventListener('pointerdown', press)
    surface.removeEventListener('pointermove', move)
    surface.removeEventListener('pointerup', lift)
    surface.removeEventListener('pointercancel', lift)
    surface.removeEventListener('wheel', wheel)
    surface.removeEventListener('contextmenu', menu)
    surface.style.touchAction = touchAction
    down.clear()
  }
}
