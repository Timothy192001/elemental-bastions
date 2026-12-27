// The Orders tray (`src/features/orders-drawer`, not changed) with the orders on its first page and everything else behind
// More; in an attack also Retreat and Focus Target. Nothing of it is on the screen while the tray is shut.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { ORDERS } from '../../bases/siege/hud/index.ts'
import type { CommandId } from '../../bases/siege/commands/index.ts'
import { EXTRAS, HUD, giveExtra, stands, tileNow, type Extra, type ExtraId, type Given } from './rules.ts'
import { onTap } from './tap.ts'

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS = {
  retreat: svg('<path d="M20 12H5M11 6l-6 6 6 6M20 7h-4M20 17h-4"/>'),
  focus: svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'),
  more: svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
}

const attr = (e: Element, name: string, value: string): void => {
  if (e.getAttribute(name) !== value) e.setAttribute(name, value)
}
const text = (e: Element, words: string): void => {
  if (e.textContent !== words) e.textContent = words
}

function tile(cls: string, icon: string, name: string, does = ''): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = `ebod-tile ${cls}`
  b.innerHTML = `${icon}<b>${name}</b>${does ? `<small>${does}</small>` : ''}`
  return b
}

export class Tray {
  /** the Orders button and its tray, as they stand on the page */
  readonly root: HTMLElement
  private readonly opener: HTMLElement
  private readonly state: HTMLElement
  private readonly drawer: HTMLElement
  private readonly tiles: HTMLElement
  private readonly note: HTMLElement
  private readonly more = tile('ebho-more', ICONS.more, 'More')
  private readonly extras = new Map<ExtraId, HTMLButtonElement>()
  /** the siege being stormed; null where the added orders have no meaning */
  private readonly match: SiegeMatch | null
  private second = false
  private wasShut = true
  private wait = 0
  private given: Given | null = null
  /** the tray's own tile that was lit when ours was given (one of ours after another leaves it as it is) */
  private dimmed: string | null = null

  constructor(root: HTMLElement, match: SiegeMatch | null) {
    this.root = root
    this.match = match
    const $ = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!
    this.opener = $('.ebod-open')
    this.state = $('.ebod-open small')
    this.drawer = $('.ebod-drawer')
    this.tiles = $('.ebod-tiles')
    this.note = $('.ebod-note')
    root.classList.add('ebho')
    if (match) for (const x of EXTRAS) this.tiles.append(this.extra(x))
    this.more.setAttribute('aria-expanded', 'false')
    onTap(this.more, () => this.page(!this.second))
    this.tiles.append(this.more)
  }

  private extra(x: Extra): HTMLButtonElement {
    const b = tile('ebho-order', ICONS[x.id], x.name, x.does)
    b.dataset.order = x.id
    b.setAttribute('aria-pressed', 'false')
    b.setAttribute('aria-keyshortcuts', x.key.slice(-1))
    onTap(b, () => this.give(x.id))
    this.extras.set(x.id, b)
    return b
  }

  get isOpen(): boolean {
    return !this.drawer.hidden && !this.root.hidden && this.root.isConnected
  }

  get onMore(): boolean {
    return this.second
  }

  /** The page behind More, or the orders again. */
  page(second: boolean): void {
    if (second === this.second) return
    this.second = second
    this.root.classList.toggle('ebho-2', second)
    this.more.innerHTML = second ? `${ICONS.back}<b>Orders</b>` : `${ICONS.more}<b>More</b>`
    this.more.setAttribute('aria-expanded', String(second))
  }

  give(id: ExtraId): void {
    const m = this.match
    if (!m) return
    const got = giveExtra(m, id, this.command)
    if (typeof got === 'string') {
      // it cannot be given now: the tray stays and says why, and another can be picked
      text(this.note, got)
      return
    }
    this.given = got
    this.show()
    // an order given shuts the tray: the field is to be seen
    if (this.isOpen) this.opener.click()
  }

  /** Through the siege's own order wheel, out of sight, as the tray's other orders go: so the captain calls it out. */
  private readonly command = (id: CommandId): string | null => {
    const page = this.root.closest('.ebsg-root')
    const opener = page?.querySelector<HTMLElement>('.ebsg-order')
    const wheel = page?.querySelector<HTMLElement>('.ebsg-wheel')
    const spoke = page?.querySelector<HTMLElement>(`.ebsg-ring [aria-label="${ORDERS[id].name}"]`)
    if (!opener || !wheel || !spoke) return 'Not now.'
    if (wheel.hidden) opener.click()
    if (wheel.hidden) return 'Not now.'
    spoke.click()
    if (wheel.hidden) return null
    const why = wheel.querySelector('.ebsg-mid')?.textContent || 'Not ready yet.'
    opener.click()
    return why
  }

  /** Our order on the button and lit in the tray, in place of the one before it. */
  private show(): void {
    const { given } = this
    // (while it says "Close", the squads' own cards have its place)
    if (!given || this.root.closest('.ebod-full')) return
    for (const b of this.tiles.querySelectorAll<HTMLElement>('[data-id][aria-pressed=true]')) {
      this.dimmed = b.dataset.id!
      b.setAttribute('aria-pressed', 'false')
    }
    for (const x of EXTRAS) {
      attr(this.extras.get(x.id)!, 'aria-pressed', String(x.id === given.id))
      if (x.id === given.id) text(this.state, x.name)
    }
  }

  /** Another order stands. The tray writes its own only when it is a new one to it: what we dimmed is lit again here. */
  private clear(): void {
    const was = this.given!
    const { dimmed } = this
    this.given = this.dimmed = null
    for (const b of this.extras.values()) attr(b, 'aria-pressed', 'false')
    if (this.state.textContent !== EXTRAS.find((x) => x.id === was.id)!.name) return
    const again = dimmed && dimmed === tileNow(this.match!) ? this.tiles.querySelector(`[data-id=${dimmed}]`) : null
    again?.setAttribute('aria-pressed', 'true')
    text(this.state, again?.querySelector('b')?.textContent ?? '')
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    const shut = this.drawer.hidden
    if (shut !== this.wasShut) {
      this.wasShut = shut
      // it opens with the orders, each where the thumb knows it to be
      if (!shut) this.page(false)
    }
    if ((this.wait -= dt) > 0 || !this.given) return
    this.wait = HUD.every
    if (stands(this.match!, this.given)) this.show()
    else this.clear()
  }

  /** Before anybody else hears it. True: it was for one of ours. */
  key(code: string): boolean {
    if (!this.isOpen) return false
    // (the horn sounds only where it can be seen: its page comes up first, then it hears the key itself)
    if (code === 'KeyR') this.page(true)
    const x = this.match && EXTRAS.find((e) => e.key === code)
    if (!x) return false
    this.page(false)
    this.give(x.id)
    return true
  }

  dispose(): void {
    if (this.given) this.clear()
    this.root.classList.remove('ebho', 'ebho-2')
    this.more.remove()
    for (const b of this.extras.values()) b.remove()
  }
}
