// Fast travel on the page: the button by the minimap, the Ramparts' sign on it, the list of stops, and the dark between two
// places. It decides nothing: travel.ts says what is shown.
import type { Fade, FadePhase, Stop, StopId } from './rules.ts'

const NS = 'http://www.w3.org/2000/svg'
/** 24 x 24 line drawings; the first four are the signs of the city's compass. */
const SIGNS: Readonly<Record<StopId | 'travel', string>> = {
  'war-gate': 'M5 20V11a7 7 0 0 1 14 0v9M12 4v16M5 13h14',
  blacksmith: 'M4 7h16v3c-4 0-6 1-6 4l2 4H8l2-4c0-2-5-2-6-7z',
  marketplace: 'M4 11l2-6h12l2 6zM6.5 11v8h11v-8',
  training: 'M5 4l12 12M19 4L7 16M14 19l6-6M10 19l-6-6',
  ramparts: 'M4 20V6h4v3h2.500V6h3v3H16V6h4v14zM4 13h16',
  travel: 'M12 21V3M12 5h6l3 2.500-3 2.500h-6M12 11H6l-3 2.500L6 16h6M8 21h8',
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function picture(id: keyof typeof SIGNS): SVGElement {
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('d', SIGNS[id])
  svg.append(path)
  return svg
}

function button(cls: string, text: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

export function openButton(press: () => void): HTMLButtonElement {
  const b = button('ebft-open', '', () => {
    // (Enter and Space belong to the walk again)
    b.blur()
    press()
  })
  b.append(picture('travel'))
  b.title = 'Quick Travel'
  b.setAttribute('aria-label', 'Quick Travel')
  b.setAttribute('aria-haspopup', 'dialog')
  // (a finger on it is not one that walks, and a click on it reads no signpost)
  for (const type of ['pointerdown', 'click'] as const) b.addEventListener(type, (e) => e.stopPropagation())
  return b
}

export function rampartsPin(): HTMLElement {
  const pin = make('span', 'ebft-pin')
  pin.append(picture('ramparts'))
  return pin
}

export interface SheetHost {
  stops: readonly { stop: Stop; far: number | null }[]
  go(stop: Stop): void
  map(): void
  close(): void
}

/** The list of stops, over the city. */
export class Sheet {
  private readonly layer = make('div', 'ebft-layer')
  private readonly host: SheetHost
  private readonly picks: HTMLButtonElement[]
  private readonly all: HTMLButtonElement[]

  constructor(root: HTMLElement, host: SheetHost) {
    this.host = host
    const { layer } = this
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Quick Travel')
    const sheet = make('section', 'ebft-sheet')
    const head = make('header')
    const map = button('', 'City map', () => host.map())
    const shut = button('', 'Close', () => host.close())
    head.append(make('h2', '', 'Quick Travel'), map, shut)
    const list = make('div', 'ebft-stops')
    this.picks = host.stops.map(({ stop, far }) => {
      const b = button('', '', () => far !== null && host.go(stop))
      b.dataset.stop = stop.id
      if (far === null) b.setAttribute('aria-disabled', 'true')
      b.append(picture(stop.id), make('span', '', stop.name), make('small', '', far === null ? 'Here' : `${Math.round(far)} m`))
      return b
    })
    this.all = [...this.picks, map, shut]
    list.append(...this.picks)
    sheet.append(head, list)
    layer.append(sheet)
    for (const type of ['pointerdown', 'pointermove', 'wheel', 'click'] as const) layer.addEventListener(type, (e) => {
      e.stopPropagation()
      if (type === 'click' && e.target === layer) host.close()
    }, { passive: true })
    root.append(layer)
    this.picks.find((b) => !b.hasAttribute('aria-disabled'))?.focus({ preventScroll: true })
  }

  /** The next or the last button (arrows, Tab, a controller's cross). */
  step(by: number): void {
    const i = this.all.findIndex((b) => b === document.activeElement)
    this.all[(Math.max(0, i) + by + this.all.length) % this.all.length].focus()
  }

  act(): void {
    this.all.find((b) => b === document.activeElement)?.click()
  }

  /** Every key is the list's while it is open. */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key]
    if (by) {
      e.preventDefault()
      this.step(by)
    } else if (e.repeat) e.preventDefault()
    else if (e.key === 'Escape') {
      e.preventDefault()
      this.host.close()
    } else if (/^Digit[1-9]$/.test(e.code)) this.picks[Number(e.code[5]) - 1]?.click()
  }

  dispose(): void {
    this.layer.remove()
  }
}

/** The dark, with the name of the place one goes to. The browser fades it by itself: no work in the frame. */
export class Veil {
  private readonly el: HTMLElement
  private readonly times: Pick<Fade['times'], 'out' | 'in'>

  constructor(root: HTMLElement, name: string, times: Fade['times']) {
    const el = (this.el = make('div', 'ebft-veil', name))
    el.setAttribute('role', 'status')
    for (const type of ['pointerdown', 'click'] as const) el.addEventListener(type, (e) => e.stopPropagation())
    this.times = times
    // (a little ahead of the clock: it is dark before anybody moves)
    el.style.setProperty('--t', `${times.out * 0.9}s`)
    root.append(el)
    void el.offsetWidth
    el.classList.add('ebft-dark')
  }

  show(phase: FadePhase): void {
    if (phase === 'over') return this.dispose()
    if (phase !== 'in') return
    this.el.style.setProperty('--t', `${this.times.in * 0.95}s`)
    // (what is seen again can be touched again)
    this.el.style.pointerEvents = 'none'
    this.el.classList.remove('ebft-dark')
  }

  dispose(): void {
    this.el.remove()
  }
}
