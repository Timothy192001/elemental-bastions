// The Cannons page of the War Room. The War Room's panel has no door for a page of somebody else's: a button goes in beside
// its tabs and the page beside its body, and whichever of the two is not wanted is not displayed. The room's own key
// handling finds the buttons by itself.
import type { FactionId } from '../../bases/core/index.ts'
import { cannonOffer, type Arsenal } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { newWallet } from '../../bases/economy/wallet/index.ts'
import { CANNON_NAMES } from '../../bases/city-expansion/wall-defense/wallCannons.ts'
import type { Bought, Purse } from './store.ts'
import { MOUNTS, refusalText, statsOf, tierName, tierOf } from './tiers.ts'

export interface ShopPorts {
  arsenal: () => Arsenal
  purse: () => Purse
  buy: (id: string) => Bought
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.append(...kids)
  return e
}

const WELCOME = 'The four cannons over the gate road. Upgrades stand on the wall when you defend the city.'

export class CannonPage {
  readonly root: HTMLElement
  private readonly faction: FactionId
  private readonly ports: ShopPorts
  private readonly tabs: HTMLElement
  private readonly tab: HTMLButtonElement
  private readonly page = el('section', 'ebwu-page')
  private readonly purse = el('p')
  private readonly said = el('p', 'ebwu-say', WELCOME)
  private readonly cards = el('ul', 'ebwu-cards')

  /** Null: this is not the panel it was made for. */
  static into(root: HTMLElement, faction: FactionId, ports: ShopPorts): CannonPage | null {
    const tabs = root.querySelector<HTMLElement>('.ebwr-tabs')
    const body = root.querySelector<HTMLElement>('.ebwr-body')
    return tabs && body ? new CannonPage(root, tabs, body, faction, ports) : null
  }

  private constructor(root: HTMLElement, tabs: HTMLElement, body: HTMLElement, faction: FactionId, ports: ShopPorts) {
    this.root = root
    this.tabs = tabs
    this.faction = faction
    this.ports = ports
    this.tab = el('button', 'ebwu-tab', 'Cannons')
    this.tab.type = 'button'
    this.tab.setAttribute('aria-pressed', 'false')
    this.tab.addEventListener('click', () => this.show(true))
    this.said.setAttribute('role', 'status')
    this.page.hidden = true
    this.page.setAttribute('aria-label', 'Wall cannons')
    this.page.append(el('div', 'ebwu-top', el('h3', '', `Wall cannons: ${CANNON_NAMES[faction].gun}`), this.purse), this.said, this.cards)
    tabs.append(this.tab)
    body.after(this.page)
    tabs.addEventListener('click', this.other)
    // (the arrow keys go from tab to tab without a click)
    tabs.addEventListener('focusin', this.other)
  }

  get open(): boolean {
    return !this.page.hidden
  }

  show(on: boolean): void {
    if (on === this.open) return
    this.page.hidden = !on
    this.root.classList.toggle('ebwu-on', on)
    this.tab.setAttribute('aria-pressed', String(on))
    if (!on) return
    this.said.textContent = WELCOME
    this.draw()
    this.page.scrollTop = 0
  }

  /** One of the room's own tabs is wanted. */
  private readonly other = (e: Event): void => {
    if ((e.target as HTMLElement | null)?.closest('[role=tab]')) this.show(false)
  }

  private draw(): void {
    const arsenal = this.ports.arsenal()
    const { gold, level } = this.ports.purse()
    this.purse.textContent = `${gold.toLocaleString('en-US')} gold, base level ${level}`
    this.cards.replaceChildren(...MOUNTS.map(({ id, name }) => {
      const t = tierOf(arsenal, id)
      const pips = el('span', 'ebwu-pips', ...[1, 2, 3].map((n) => el('i', n <= t ? 'on' : '')))
      pips.setAttribute('role', 'img')
      pips.setAttribute('aria-label', `Tier ${t} of 3`)
      const stats = el('dl')
      for (const s of statsOf(this.faction, t)) stats.append(el('div', '', el('dt', '', s.name), el('dd', '', s.now, ...(s.then ? [' → ', el('b', '', s.then)] : []))))
      const offer = cannonOffer(arsenal, id, newWallet({ gold, essence: 0 }), level)
      const b = el('button')
      b.type = 'button'
      b.dataset.cannon = id
      b.textContent = !offer ? 'Fully upgraded' : offer.blocked ? `${offer.gold.toLocaleString('en-US')} gold: ${refusalText(offer.blocked)}` : `${offer.name}: ${offer.gold.toLocaleString('en-US')} gold`
      const off = !offer || !!offer.blocked
      if (off) b.setAttribute('aria-disabled', 'true')
      b.addEventListener('click', () => {
        if (!off) this.buy(id)
      })
      return el('li', '', el('h4', '', name), el('div', 'ebwu-tier', pips, tierName(t)), stats, b)
    }))
  }

  private buy(id: string): void {
    this.said.textContent = this.ports.buy(id).text
    this.draw()
    this.cards.querySelector<HTMLElement>(`[data-cannon=${id}]`)?.focus({ preventScroll: true })
  }

  dispose(): void {
    this.show(false)
    this.tabs.removeEventListener('click', this.other)
    this.tabs.removeEventListener('focusin', this.other)
    this.tab.remove()
    this.page.remove()
  }
}
