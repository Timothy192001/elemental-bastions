// The stations' own few pieces of page: the button and the prompts in the city, the drawer with the whole list, and one
// short message. They decide nothing: `Deck` (deck.ts) says what is shown.
import { NEAR_KEYS, STATIONS, stationsAt, type StationId, type StationInfo } from './rules.ts'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

const keyName = (code: string): string => code.replace('Key', '')

/** The button and the prompts, in one visit's own layer. */
export class CityHud {
  readonly root: HTMLElement
  private readonly opener: HTMLButtonElement
  private readonly near = make('div', 'ebcs-near')
  private readonly pick: (id: StationId) => void
  private offered: readonly StationInfo[] = stationsAt(null)

  constructor(root: HTMLElement, list: () => void, pick: (id: StationId) => void) {
    this.root = root
    this.pick = pick
    this.opener = button('ebcs-open', 'Stations', list)
    this.opener.setAttribute('aria-haspopup', 'dialog')
    this.near.hidden = true
    // (a finger on them is not one that walks)
    for (const e of [this.opener, this.near]) e.addEventListener('pointerdown', (p) => p.stopPropagation())
    root.append(this.opener, this.near)
  }

  show(on: boolean, offered: readonly StationInfo[]): void {
    // (asked some ten times a second: the page is only written to when something is different)
    if (this.opener.hidden === on) this.opener.hidden = !on
    if (!on) offered = stationsAt(null)
    if (offered === this.offered) return
    this.offered = offered
    this.near.replaceChildren(...offered.map((s, i) => {
      const b = button('', '', () => this.pick(s.id))
      b.append(make('kbd', '', keyName(NEAR_KEYS[i])), s.name)
      return b
    }))
    this.near.hidden = offered.length === 0
  }

  dispose(): void {
    this.opener.remove()
    this.near.remove()
    this.root.classList.remove('ebcs-touring')
  }
}

/** Every station in one list. */
export class Drawer {
  private readonly root = make('div', 'ebcs-drawer')
  private readonly close: () => void
  private readonly buttons: HTMLButtonElement[] = []

  constructor(accent: string, pick: (id: StationId) => void, close: () => void) {
    this.close = close
    const { root } = this
    root.style.setProperty('--c', accent)
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Stations')
    const panel = make('section')
    const head = make('header')
    const shut = button('', 'Close', close)
    head.append(make('h2', '', 'Stations'), shut)
    const list = make('div', 'ebcs-list')
    for (const s of STATIONS) {
      const b = button('', s.name, () => pick(s.id))
      b.dataset.station = s.id
      b.append(make('small', '', s.line))
      list.append(b)
      this.buttons.push(b)
    }
    this.buttons.push(shut)
    panel.append(head, list)
    root.append(panel)
    root.addEventListener('click', (e) => {
      if (e.target === root) close()
    })
    document.body.append(root)
    window.addEventListener('keydown', this.key, true)
    this.buttons[0].focus({ preventScroll: true })
  }

  dispose(): void {
    window.removeEventListener('keydown', this.key, true)
    this.root.remove()
  }

  private readonly key = (e: KeyboardEvent): void => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key]
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (step) {
      e.preventDefault()
      const n = this.buttons.length
      const at = this.buttons.findIndex((b) => b === document.activeElement)
      this.buttons[(Math.max(0, at) + step + n) % n].focus()
    }
  }
}

/** One line over everything, for a few seconds. */
export class Say {
  private readonly line = make('p', 'ebcs-say')
  private timer = 0
  private waiting = false

  constructor() {
    this.line.setAttribute('role', 'status')
    this.line.hidden = true
    document.body.append(this.line)
  }

  /** '' takes it away. */
  show(text: string, seconds = 5): void {
    this.waiting = false
    this.put(text, seconds)
  }

  /** What somebody waits for; only shown if it takes a moment. `hush` takes it away again. */
  soon(text: string): void {
    this.show('')
    this.waiting = true
    this.timer = window.setTimeout(() => this.put(text, 60), 350)
  }

  /** The waiting is over; any other line stays. */
  hush(): void {
    if (this.waiting) this.show('')
  }

  private put(text: string, seconds: number): void {
    window.clearTimeout(this.timer)
    this.line.textContent = text
    this.line.hidden = !text
    if (text) this.timer = window.setTimeout(() => this.show(''), seconds * 1000)
  }

  dispose(): void {
    window.clearTimeout(this.timer)
    this.line.remove()
  }
}
