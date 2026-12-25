// The ring under a walking thumb: there from the moment it comes down until it lifts, and never otherwise (`ebwk-` CSS).
// It takes no presses, and only its transform and opacity change, so showing it costs the page no layout.

const CSS = `
.ebwk-ring { position: absolute; left: 0; top: 0; z-index: 1; width: 112px; height: 112px; margin: -56px 0 0 -56px; box-sizing: border-box;
  border: 1.5px solid rgba(255, 243, 214, 0.38); border-radius: 50%; background: rgba(14, 16, 22, 0.16); opacity: 0;
  pointer-events: none; transition: opacity 0.14s; }
.ebwk-ring i { position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
  background: rgba(255, 243, 214, 0.42); }
`
/** How far the knob goes from the middle (px): its edge stays inside the ring. */
export const RING_REACH = 34

export class ThumbRing {
  private readonly style = document.createElement('style')
  private readonly ring = document.createElement('div')
  private readonly knob = document.createElement('i')
  private shown = false

  /** The parent has to be positioned. */
  constructor(parent: HTMLElement) {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.ring.className = 'ebwk-ring'
    this.ring.setAttribute('aria-hidden', 'true')
    this.ring.append(this.knob)
    parent.append(this.ring)
  }

  /** The thumb came down at `x, y` (px in the parent) and is `dx, dy` from there now; `full` px are a full push. */
  show(x: number, y: number, dx: number, dy: number, full: number): void {
    const k = RING_REACH / Math.max(full, Math.hypot(dx, dy))
    this.ring.style.transform = `translate(${x}px, ${y}px)`
    this.knob.style.transform = `translate(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px)`
    if (this.shown) return
    this.shown = true
    this.ring.style.opacity = '1'
  }

  hide(): void {
    if (!this.shown) return
    this.shown = false
    this.ring.style.opacity = '0'
  }

  dispose(): void {
    this.ring.remove()
    this.style.remove()
  }
}
