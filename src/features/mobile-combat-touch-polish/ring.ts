// The ring round the button under the thumb while its move charges (`ebtp-` CSS): wide enough to be seen past the thumb,
// round once as the charge is full. No button: it takes no touches, and it is on the page only while something charges.
import type { ChargeElement, ChargeView } from '../../game/hold-charge.ts'

const COLORS: Readonly<Record<ChargeElement, string>> = { stone: '#e8c07a', flame: '#ff8a3c', tide: '#7fd0ff', gale: '#e6fbff' }

export const RING = {
  /** past the button's edge (px); a thumb covers about as much */
  past: 15,
  /** kept clear of the screen's edge (px) */
  edge: 4,
  /** the thinnest ring there is */
  least: 26,
} as const

/** The ring's radius round a button of `w` x `h` whose middle is (x, y), on a page of `W` x `H`. */
export function ringRadius(x: number, y: number, w: number, h: number, W: number, H: number): number {
  return Math.max(RING.least, Math.min(Math.max(w, h) / 2 + RING.past, Math.min(x, y, W - x, H - y) - RING.edge))
}

/** What the thumb is told: once as the move begins to charge, once as it is full. */
export type Tick = 'begin' | 'full' | null

export const RING_CSS = `
.ebtp-ring{position:absolute;z-index:9;pointer-events:none;transform:translate(-50%,-50%) rotate(-90deg)}
.ebtp-ring circle{fill:none;stroke-width:5;stroke:rgba(12,10,8,.62)}
.ebtp-ring circle+circle{stroke:var(--a);stroke-width:4;stroke-linecap:round;stroke-dasharray:1 1}
.ebtp-ring.full circle+circle{stroke:#fff7d6;stroke-width:6;filter:drop-shadow(0 0 5px var(--a))}
.ebtp-ring.full:not(.calm){animation:ebtp-full .5s ease-in-out infinite alternate}
@keyframes ebtp-full{to{opacity:.68}}
`

export class ChargeRing {
  private svg: SVGSVGElement | null = null
  private arc: SVGCircleElement | null = null
  private on: Element | null = null
  private step = -1

  /** Once a frame. `button`: the one a finger holds; `host`: where the ring goes (it fills the page). */
  update(v: ChargeView, button: Element | null, host: () => Element | null, calm: () => boolean): Tick {
    if (!v.on || !button) {
      this.hide()
      return null
    }
    let tick: Tick = null
    if (this.on !== button) {
      this.hide()
      if (!this.show(button, host(), calm(), COLORS[v.el])) return null
      tick = 'begin'
    }
    const step = Math.floor(Math.min(1, v.level) * 100 + 1e-6)
    if (step === this.step) return tick
    this.step = step
    this.arc!.style.strokeDashoffset = String((100 - step) / 100)
    if (step < 100) return tick
    this.svg!.classList.add('full')
    return 'full'
  }

  private show(button: Element, host: Element | null, calm: boolean, color: string): boolean {
    if (!host) return false
    if (!this.svg) {
      const NS = 'http://www.w3.org/2000/svg'
      this.svg = document.createElementNS(NS, 'svg')
      this.svg.setAttribute('aria-hidden', 'true')
      this.svg.append(document.createElementNS(NS, 'circle'), (this.arc = document.createElementNS(NS, 'circle')))
      this.arc.setAttribute('pathLength', '1')
    }
    const b = button.getBoundingClientRect()
    const o = host.getBoundingClientRect()
    const x = b.left + b.width / 2
    const y = b.top + b.height / 2
    const r = ringRadius(x, y, b.width, b.height, window.innerWidth, window.innerHeight)
    const size = 2 * r + 8
    const { svg } = this
    svg.setAttribute('class', `ebtp-ring${calm ? ' calm' : ''}`)
    svg.setAttribute('width', String(size))
    svg.setAttribute('height', String(size))
    for (const c of svg.children) {
      for (const k of ['cx', 'cy']) c.setAttribute(k, String(size / 2))
      c.setAttribute('r', String(r))
    }
    svg.style.left = `${x - o.left}px`
    svg.style.top = `${y - o.top}px`
    svg.style.setProperty('--a', color)
    host.append(svg)
    this.on = button
    this.step = -1
    return true
  }

  hide(): void {
    if (!this.on) return
    this.svg?.remove()
    this.on = null
  }
}
