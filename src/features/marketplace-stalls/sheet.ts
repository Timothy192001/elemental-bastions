// The shop sheet: today's six wares, the pouch, and one button that does what can be done with the one that is chosen. A
// tap looks, a second one on that button pays, so no Coin is spent by a slip. It decides nothing itself.
import type { FestId, Icon, Ware } from './stock.ts'
import type { OfferView, Said, StallView } from './trade.ts'

/** 24 x 24 line drawings. */
const ICONS: Readonly<Record<Icon, string>> = {
  outfit: 'M8 3l-5 3 2 6 2-1v10h10V11l2 1 2-6-5-3-4 4z M12 7v14',
  trail: 'M10 3h4 M10.5 3v5L6 14a5 5 0 0 0 4 7h4a5 5 0 0 0 4-7l-4.5-6V3 M8 15h8',
  stance: 'M6 4h12 M6 20h12 M8 4v16 M16 4v16 M14 9.5a2.7 2.7 0 1 0 0 5',
  gold: 'M9 3h6l-1.5 4C18 9 20 13 19 17c-.6 3-3 4-7 4s-6.4-1-7-4c-1-4 1-8 5.5-10z M12 11v6',
  essence: 'M12 2l5 8-5 12-5-12z M7 10h10',
  timber: 'M7 17a3 3 0 1 0 .01 0z M17 17a3 3 0 1 0 .01 0z M12 8.5a3 3 0 1 0 .01 0z',
  stone: 'M3 13h8v7H3z M13 13h8v7h-8z M8 4h8v7H8z',
  iron: 'M3 19l2-5h6l2 5z M12 19l1-5h6l2 5z M7.5 11l2-5h5l2 5z',
  rocket: 'M9 9l3-6 3 6v7H9z M12 16v6 M5 5l1 1 M19 5l-1 1 M4 11h2 M18 11h2',
  lantern: 'M9 4h6 M9 20h6 M9 4c-5 5-5 11 0 16 M15 4c5 5 5 11 0 16 M12 4v16 M12 1.5V4',
}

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

function picture(icon: Icon): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('d', ICONS[icon])
  svg.append(path)
  return svg
}

export interface SheetHost {
  view(): StallView
  buy(o: OfferView): Said
  wear(id: string): Said
  /** lets one out of the pouch; the sheet is closed for it */
  use(id: FestId): void
  /** a ware is looked at, or none */
  look(id: string | null): void
  close(): void
}

/** Seconds after something was paid for in which the button takes no other press: a second tap of the same finger. */
const TWICE = 0.45

const TABS = [['today', 'Today'], ['pouch', 'Pouch']] as const
type Tab = (typeof TABS)[number][0]

export class Sheet {
  private readonly layer = make('div', 'ebdm-layer')
  private readonly until = make('small')
  private readonly coins = make('span', 'ebdm-coins')
  private readonly tabs: HTMLButtonElement[]
  private readonly list = make('div', 'ebdm-list')
  private readonly line = make('p')
  private readonly main: HTMLButtonElement
  private readonly root: HTMLElement
  private readonly host: SheetHost
  private tab: Tab = 'today'
  private at: string | null = null
  private now: StallView
  private clock = 0
  private rest = 0

  /** `root`: the city's layer on the page. It is open from the start. */
  constructor(root: HTMLElement, accent: string, host: SheetHost) {
    this.root = root
    this.host = host
    this.now = host.view()
    const { layer } = this
    layer.style.setProperty('--c', accent)
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Daily Stall')
    const sheet = make('section', 'ebdm-sheet')
    const head = make('header')
    const title = make('h2', '', 'Daily Stall')
    title.append(this.until)
    head.append(title, this.coins, button('ebdm-close', 'Close', () => host.close()))
    const tabs = make('div', 'ebdm-tabs')
    tabs.setAttribute('role', 'group')
    tabs.setAttribute('aria-label', 'Shelf')
    this.tabs = TABS.map(([id, name]) => button('', name, () => this.turnTo(id)))
    tabs.append(...this.tabs)
    this.list.setAttribute('role', 'group')
    this.list.setAttribute('aria-label', 'Wares')
    this.line.setAttribute('role', 'status')
    this.main = button('ebdm-main', '', () => this.act())
    const foot = make('div', 'ebdm-foot')
    foot.append(this.line, this.main)
    sheet.append(head, tabs, this.list, foot)
    layer.append(sheet)
    // (a finger here is not one that walks or looks about; beside the sheet it closes it)
    for (const type of ['pointerdown', 'pointermove', 'wheel', 'click'] as const) layer.addEventListener(type, (e) => {
      e.stopPropagation()
      if (type === 'click' && e.target === layer) host.close()
    }, { passive: true })
    root.append(layer)
    root.classList.add('ebdm-on')
    this.draw()
    layer.tabIndex = -1
    layer.focus({ preventScroll: true })
  }

  private turnTo(tab: Tab): void {
    this.tab = tab
    this.at = null
    this.host.look(null)
    this.list.scrollTop = 0
    this.draw()
  }

  private pick(id: string): void {
    if (id !== this.at) this.rest = 0 // (another ware is meant)
    this.at = id
    this.host.look(this.tab === 'today' ? id : null)
    this.draw()
  }

  private get offer(): OfferView | undefined {
    return this.tab === 'today' ? this.now.offers.find((o) => o.ware.id === this.at) : undefined
  }

  /** What the one big button does now. */
  act(): void {
    if (this.main.hidden || this.main.disabled || this.rest > 0) return
    if (this.tab === 'pouch') return this.host.use(this.now.pouch.find((p) => p.ware.id === this.at)!.ware.fest!.id)
    const o = this.offer
    if (!o) return
    const said = o.state === 'owned' ? this.host.wear(o.ware.id) : this.host.buy(o)
    if (said.ok) this.rest = TWICE
    this.draw(said)
  }

  /** The next or the last of what is on the shelf (a controller's cross). */
  step(by: number): void {
    const all = [...this.list.querySelectorAll<HTMLButtonElement>('button')]
    if (!all.length) return
    const i = all.findIndex((b) => b.dataset.ware === this.at)
    const next = all[i < 0 ? 0 : (i + by + all.length) % all.length]
    this.pick(next.dataset.ware!)
    this.list.querySelector<HTMLElement>(`[data-ware="${this.at}"]`)?.focus()
  }

  shelf(): void {
    this.turnTo(this.tab === 'today' ? 'pouch' : 'today')
  }

  /** Once a frame: the clock on the page, and midnight. */
  update(dt: number): void {
    if (this.rest > 0) this.rest -= dt
    this.clock += dt
    if (this.clock < 1) return
    this.clock = 0
    const { day, until, coins } = this.host.view()
    if (day !== this.now.day) {
      this.at = null
      this.host.look(null)
      this.draw({ ok: true, text: 'A new day: the stall has new stock.' })
    } else if (coins !== this.now.coins) this.draw()
    else if (until !== this.now.until) {
      this.now.until = until
      this.until.textContent = until
    }
  }

  private draw(said: Said | null = null): void {
    const v = (this.now = this.host.view())
    const again = this.layer.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.ware : undefined
    this.until.textContent = v.until
    this.coins.textContent = `${v.coins} Coins`
    const kept = v.pouch.reduce((n, p) => n + p.n, 0)
    TABS.forEach(([id, name], i) => {
      this.tabs[i].setAttribute('aria-pressed', String(id === this.tab))
      this.tabs[i].textContent = id === 'pouch' && kept ? `${name} (${kept})` : name
    })
    if (this.tab === 'today') this.list.replaceChildren(...v.offers.map((o) => this.card(o.ware, o)))
    else if (v.pouch.length) this.list.replaceChildren(...v.pouch.map((p) => this.card(p.ware, p.n)))
    else this.list.replaceChildren(make('p', 'ebdm-empty', 'Your pouch is empty. Rockets and lanterns from the stall are kept here.'))
    if (this.tab === 'pouch' && !v.pouch.some((p) => p.ware.id === this.at)) this.at = null
    if (again) this.list.querySelector<HTMLElement>(`[data-ware="${again}"]`)?.focus({ preventScroll: true })
    this.foot(said)
  }

  private card(ware: Ware, o: OfferView | number): HTMLButtonElement {
    const b = button('ebdm-ware', '', () => this.pick(ware.id))
    b.dataset.ware = ware.id
    b.style.setProperty('--s', `#${ware.swatch.toString(16).padStart(6, '0')}`)
    b.setAttribute('aria-pressed', String(ware.id === this.at))
    const small = make('i')
    if (typeof o === 'number') small.append(make('em', '', `${o} left`))
    else {
      b.dataset.state = o.state
      const word = { buy: `${o.cost} Coins`, short: `${o.cost} Coins`, sold: 'Sold out', owned: 'Yours', worn: 'Worn' }[o.state]
      small.append(make('em', '', word))
      if (o.deal && (o.state === 'buy' || o.state === 'short')) {
        small.append(make('s', '', String(ware.price)))
        b.append(make('u', '', 'Deal'))
      }
    }
    b.prepend(picture(ware.icon), make('b', '', ware.name), small)
    return b
  }

  private foot(said: Said | null): void {
    const o = this.offer
    const p = this.tab === 'pouch' ? this.now.pouch.find((x) => x.ware.id === this.at) : undefined
    const { main, line } = this
    main.hidden = !o && !p
    main.disabled = !!o && !['buy', 'owned'].includes(o.state)
    main.textContent = p ? 'Let one go' : !o ? '' : { buy: `Buy for ${o.cost}`, short: `${o.lack} more Coins`, sold: 'Sold out', owned: 'Wear', worn: 'Worn' }[o.state]
    line.classList.toggle('bad', said?.ok === false)
    line.textContent = said?.text ?? (p ? p.ware.note : o ? `${o.ware.sort}. ${o.ware.note}${o.left > 1 ? ` ${o.left} left today.` : ''}`
      : this.tab === 'today' ? 'Coins come from bounties and new ranks. Tap a ware to look at it.' : '')
  }

  /** Every key is the sheet's while it is open: Escape closes it, Tab goes round in it. */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.host.close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const all = [...this.layer.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => !b.hidden)
      const i = all.indexOf(document.activeElement as HTMLButtonElement)
      all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
    } else if (/^Arrow/.test(e.key)) {
      e.preventDefault()
      this.step(e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 2 : -2)
    }
  }

  dispose(): void {
    this.layer.remove()
    this.root.classList.remove('ebdm-on')
    // (the keys walk again)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
}
