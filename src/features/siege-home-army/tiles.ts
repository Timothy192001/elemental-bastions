// The field army's three orders in the Orders tray of a defense (`orders-drawer`, not changed: they are laid among its own
// tiles, and `clean-hud-orders` keeps them on its page behind More). Nothing of it is on the screen while the tray is shut.
// `ebha-` CSS.
import { onTap } from '../clean-hud-orders/tap.ts'
import { ORDERS, orderOf, type OrderId } from './rules.ts'
import type { HomeArmy } from './siege.ts'

/** seconds between two looks */
const EVERY = 0.15

export const CSS = `
.ebha-row{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ebod .ebha-row .ebod-tile{min-height:54px;gap:2px;padding:4px 3px}
.ebha-row .ebod-tile svg{width:20px;height:20px}
.ebha-row .ebod-tile small{white-space:nowrap}
/* one row more behind More, so the horn and the squads' view share one: the tray stays as high as it was */
.ebod.ebha.ebho.ebho-2 .ebod-tiles>.ebrh-tile{grid-column:span 1}
.ebod.ebha.ebho.ebho-2 .ebod-more .ebod-wide{grid-column:span 2}
`

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS: Readonly<Record<OrderId, string>> = {
  line: svg('<path d="M4 20V9M12 20V6M20 20V9M2 13h20M4 9l0-3M20 9V6M12 6V3"/>'),
  back: svg('<path d="M3 21v-9h3v3h3v-3h6v3h3v-3h3v9zM12 2v7M9 6l3 3 3-3"/>'),
  strike: svg('<path d="M3 5l7 7-7 7M21 12H10M17 8l4 4-4 4"/>'),
}

export class HomeTiles {
  readonly row = document.createElement('div')
  private readonly army: HomeArmy
  private readonly tiles = new Map<OrderId, HTMLButtonElement>()
  private root: HTMLElement | null = null
  private wait = 0

  constructor(army: HomeArmy) {
    this.army = army
    this.row.className = 'ebha-row'
    this.row.setAttribute('role', 'group')
    this.row.setAttribute('aria-label', 'Orders to the army outside the walls')
    for (const o of ORDERS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebod-tile'
      b.dataset.home = o.id
      b.innerHTML = `${ICONS[o.id]}<b>${o.name}</b><small>${o.does}</small>`
      b.setAttribute('aria-pressed', 'false')
      b.setAttribute('aria-keyshortcuts', o.key.slice(-1))
      onTap(b, () => this.give(o.id))
      this.tiles.set(o.id, b)
      this.row.append(b)
    }
  }

  get open(): boolean {
    const { root } = this
    return !!root?.isConnected && !root.hidden && !root.querySelector<HTMLElement>('.ebod-drawer')!.hidden
  }

  give(id: OrderId): void {
    const { root, army } = this
    if (!root) return
    const no = army.give(id)
    if (no !== null) {
      // the tray stays and says why, and another can be picked
      root.querySelector('.ebod-note')!.textContent = no
      return
    }
    army.say(orderOf(id).word)
    this.show()
    // an order given shuts the tray: the field is to be seen
    root.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** True: it was for one of the three. */
  key(code: string): boolean {
    const o = this.open && ORDERS.find((q) => q.key === code)
    if (!o) return false
    this.give(o.id)
    return true
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root?.isConnected) {
      this.root = document.querySelector<HTMLElement>('.ebod-siege')
      this.root?.querySelector('.ebod-tiles')?.append(this.row)
      this.root?.classList.add('ebha')
    }
    if (this.open) this.show()
  }

  /** Which one stands; none once nobody is left out there or the fight is inside. */
  private show(): void {
    const { army } = this
    const now = army.match.stage === 'outer' && army.left ? army.order : null
    for (const [id, b] of this.tiles) {
      const on = String(id === now)
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on)
    }
  }

  dispose(): void {
    this.row.remove()
    this.root?.classList.remove('ebha')
    this.root = null
  }
}
