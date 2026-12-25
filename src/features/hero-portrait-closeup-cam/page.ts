// What is on the page: the "Inspect Hero" button, and while it is open the layer that has the fingers and the bar of shots.
import { SHOTS, VIEW, raise, type Box, type Free, type ShotId } from './rules.ts'

const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="10" r="2.6"/><path d="M7.500 17c.8-2.300 2.400-3.400 4.500-3.400s3.700 1.100 4.500 3.400"/></svg>'

/** What the button keeps clear of: all that can be pressed or read in the city. */
const PIECES = 'button,.ebct-hint:not(.gone),.ebgd-hint,.ebtt-card,.ebwk-prompt,.ebcs-near,.ebnv-goal,.ebcx-disc,.ebcx-strip,.ebdq-note.on'

const boxOf = (e: Element): Box => {
  const r = e.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}

export class Opener {
  readonly button = document.createElement('button')
  readonly host: HTMLElement
  private up: number | null = 0

  constructor(host: HTMLElement, press: () => void) {
    this.host = host
    const b = this.button
    b.type = 'button'
    b.className = 'ebic-open'
    b.innerHTML = `${ICON}<span>Inspect Hero</span>`
    b.title = 'See your hero up close'
    b.addEventListener('click', press)
    host.append(b)
  }

  /** Clear of its neighbours, which come and go: now and then, not every frame. */
  place(): void {
    const { button: b, host } = this
    const now = boxOf(b)
    if (!now.w) return // (not the moment for it: see styles.ts)
    const home = { ...now, y: now.y + (this.up ?? 0) }
    const taken = [...host.querySelectorAll(PIECES)].filter((e) => e !== b && e.getClientRects().length > 0).map(boxOf)
    const up = raise(home, taken, innerHeight * 0.3, this.up)
    if (up === this.up) return
    this.up = up
    b.toggleAttribute('data-off', up === null)
    b.style.transform = up ? `translateY(${-up}px)` : ''
  }

  remove(): void {
    this.button.remove()
  }
}

export interface Hands {
  turn(dx: number, dy: number): void
  /** over 1: more in the picture */
  zoom(by: number): void
  shot(id: ShotId): void
  done(): void
}

/** How long the line at the top stays (ms), and a key's turn (px of drag). */
const TIP = 4500
const STEP = 24

export class Bar {
  readonly layer = document.createElement('div')
  private readonly bar = document.createElement('div')
  private readonly buttons = new Map<ShotId, HTMLButtonElement>()
  private readonly fingers = new Map<number, { x: number; y: number }>()
  private readonly host: HTMLElement
  private readonly hands: Hands
  private readonly timer: number
  private readonly focusWas = document.activeElement
  private left: Free = { x: 0, y: 0, w: 1, h: 1 }
  private wide = 0
  private high = 0

  constructor(host: HTMLElement, hands: Hands) {
    this.host = host
    this.hands = hands
    const { layer, bar } = this
    layer.className = 'ebic-layer'
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Your hero up close')
    const tip = document.createElement('p')
    tip.className = 'ebic-tip'
    tip.textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to turn, pinch to zoom' : 'Drag to turn, scroll to zoom'
    this.timer = window.setTimeout(() => tip.classList.add('gone'), TIP)
    bar.className = 'ebic-bar'
    bar.setAttribute('role', 'group')
    bar.setAttribute('aria-label', 'What to look at')
    const add = (text: string, press: () => void): HTMLButtonElement => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = text
      b.addEventListener('click', press)
      bar.append(b)
      return b
    }
    for (const s of SHOTS) this.buttons.set(s.id, add(s.label, () => hands.shot(s.id)))
    this.buttons.get('hands')!.title = 'Press again for the other hand'
    add('Done', () => hands.done()).className = 'ebic-done'
    layer.append(tip, bar)
    // (the city and the Wardrobe hear their own layers: nobody walks, turns or sets a waypoint under this one)
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'wheel', 'contextmenu'] as const) layer.addEventListener(type, (e) => e.stopPropagation())
    layer.addEventListener('pointerdown', this.down)
    layer.addEventListener('pointermove', this.move)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) layer.addEventListener(type, this.up)
    layer.addEventListener('wheel', (e) => {
      e.preventDefault()
      hands.zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * VIEW.wheel))
    }, { passive: false })
    layer.addEventListener('contextmenu', (e) => e.preventDefault())
    host.append(layer)
    host.classList.add('ebic-on')
  }

  get held(): boolean {
    return this.fingers.size > 0
  }

  show(id: ShotId): void {
    for (const [k, b] of this.buttons) b.setAttribute('aria-pressed', String(k === id))
  }

  /** What the bar leaves of the page; measured again only when the page has another size. */
  free(): Free {
    if (this.wide === innerWidth && this.high === innerHeight) return this.left
    this.wide = innerWidth
    this.high = innerHeight
    const h = Math.max(1, innerHeight)
    this.left = { x: 0, y: 0, w: 1, h: Math.max(0.4, (this.bar.getBoundingClientRect().top || h) / h) }
    return this.left
  }

  /** Every key while it is open: nobody else is to hear one. */
  key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const { hands } = this
    e.stopImmediatePropagation()
    const n = /^(?:Digit|Numpad)([123])$/.exec(e.code)?.[1]
    if (e.key === 'Escape') {
      if (!e.repeat) hands.done()
    } else if (n) {
      if (!e.repeat) hands.shot(SHOTS[Number(n) - 1].id)
    } else if (e.key === 'ArrowLeft') hands.turn(-STEP, 0)
    else if (e.key === 'ArrowRight') hands.turn(STEP, 0)
    else if (e.key === 'ArrowUp') hands.turn(0, -STEP)
    else if (e.key === 'ArrowDown') hands.turn(0, STEP)
    else if (e.key === '+' || e.key === '=') hands.zoom(1 / 1.15)
    else if (e.key === '-') hands.zoom(1.15)
    else if (e.key === 'Tab') {
      const all = [...this.bar.querySelectorAll('button')]
      const i = all.indexOf(document.activeElement as HTMLButtonElement)
      all[(i + (e.shiftKey ? all.length - 1 : 1) + (i < 0 && e.shiftKey ? 1 : 0)) % all.length].focus({ preventScroll: true })
    } else return // (Enter and Space press the button that has the focus)
    e.preventDefault()
  }

  /** `opener`: has the focus again in a panel; in the city Enter and Space belong to the walk. */
  remove(opener: HTMLElement | null): void {
    window.clearTimeout(this.timer)
    this.fingers.clear()
    this.host.classList.remove('ebic-on')
    this.layer.remove()
    const to = opener ?? this.focusWas
    if (opener || (to instanceof HTMLElement && to.isConnected && !to.closest('.ebic-open'))) (to as HTMLElement).focus({ preventScroll: true })
  }

  private readonly down = (e: PointerEvent): void => {
    if (e.target instanceof Element && e.target.closest('.ebic-bar')) return
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try {
      this.layer.setPointerCapture(e.pointerId)
    } catch {
      // the pointer is gone already
    }
  }

  private readonly move = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId)
    if (!f) return
    const two = this.fingers.size > 1
    const was = two ? this.apart() : 0
    const dx = e.clientX - f.x
    const dy = e.clientY - f.y
    f.x = e.clientX
    f.y = e.clientY
    if (two) this.hands.zoom(Math.max(8, was) / Math.max(8, this.apart()))
    else this.hands.turn(dx, dy)
  }

  private readonly up = (e: PointerEvent): void => void this.fingers.delete(e.pointerId)

  private apart(): number {
    const [a, b] = [...this.fingers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
}

