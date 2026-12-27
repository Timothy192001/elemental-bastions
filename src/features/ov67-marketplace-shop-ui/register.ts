// The Marketplace, opened from where a player runs short: the base's Build panel and its Upgrades. Nothing new on the HUD.
// README.md.
import { createMarketplace, type Marketplace, type ShopTab } from '../../bases/city-expansion/marketplace-shop/index.ts'
import { KeyGate } from '../city-stations/key-gate.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Counter } from './counter.ts'

/** Seconds between two looks at the page. */
const BEAT = 0.25

const CSS = '.ebct-builder .ebow-row{margin:6px 0 0}.ebct-builder .ebow-door{flex:1;min-height:44px}'

class Shop {
  private readonly ctx: FeatureContext
  private readonly style = document.createElement('style')
  private readonly counter = new Counter()
  /** On the window from the start, so ahead of the city's and the base screen's keys: Escape would leave them. */
  private readonly gate = new KeyGate([window, document], () => false)
  // (lists that keep themselves up to date: a look at the page makes nothing)
  private readonly builders = document.getElementsByClassName('ebct-builder')
  private readonly bases = document.getElementsByClassName('ebst-root')
  private readonly shops = document.getElementsByClassName('ebms-root')
  private readonly eye = new MutationObserver(() => this.offer())
  private builder: Element | null = null
  private base: Element | null = null
  private market: Marketplace | null = null
  private wait = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.style.textContent = CSS
    document.head.append(this.style)
  }

  /** Every frame in the base. */
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = BEAT
    const builder = this.builders[0] ?? null
    if (builder !== this.builder) {
      this.builder = builder
      if (builder) this.build(builder)
    }
    const base = this.bases[0] ?? null
    if (base !== this.base) this.watch(base)
    this.counter.look(this.shops[0] ?? null)
  }

  /** A row of the Build panel, there only while something is being built. */
  private build(panel: Element): void {
    const row = document.createElement('div')
    row.className = 'ebct-row ebow-row'
    row.append(this.door('Marketplace', '', 'materials'))
    panel.append(row)
  }

  private watch(base: Element | null): void {
    this.eye.disconnect()
    this.base = base
    const main = base?.querySelector('.ebst-main')
    if (main) this.eye.observe(main, { childList: true })
    this.offer()
  }

  /** A card among the base's Upgrades ("dressed" stone: the Stone in that screen's bar is another store). That screen draws itself anew when something has changed, and the card with it. */
  private offer(): void {
    const grid = this.base?.querySelector('.ebst-main .ebst-grid')
    if (!grid || this.base!.querySelector('[role="tab"][aria-selected="true"]')?.textContent !== 'Upgrades' || grid.querySelector('.ebow-offer')) return
    const card = document.createElement('article')
    card.className = 'ebst-card ebow-offer'
    card.innerHTML = `<b>Marketplace</b><p>Buy and sell essence, timber, dressed stone and iron. Materials pay up to half of an upgrade's gold.</p>
      <div class="ebst-row"><span>Paid in gold</span></div>`
    card.querySelector('.ebst-row')!.append(this.door('Open', 'ebst-do', 'materials', 'Open the Marketplace'))
    grid.prepend(card)
  }

  private door(text: string, cls: string, tab: ShopTab, label = text): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `ebow-door ${cls}`.trim()
    b.textContent = text
    b.setAttribute('aria-haspopup', 'dialog')
    b.setAttribute('aria-label', label)
    b.addEventListener('click', () => this.open(tab))
    return b
  }

  private open(tab: ShopTab): void {
    if (this.market) return
    const inCity = this.ctx.mode === 'city'
    const market = createMarketplace({
      onClose: () => {
        this.market = null
        this.gate.hold(null)
        market.destroy()
        this.counter.look(null)
        if (!inCity) return
        this.ctx.hook('cityHold', false)
        // (the walk has its keys again, not the button in the panel)
        document.querySelector<HTMLElement>('.ebct-root canvas')?.focus({ preventScroll: true })
      },
    })
    const { result, keys } = this.gate.collect(() => market.open(tab))
    if (!result) return market.destroy() // (no faction yet)
    this.market = market
    this.gate.hold(keys)
    if (inCity) this.ctx.hook('cityHold', true)
    this.counter.look(this.shops[0] ?? null)
  }

  /** Another screen or mode: nothing of ours stays open. */
  leave(): void {
    this.market?.close()
    this.wait = 0
  }

  dispose(): void {
    this.leave()
    this.watch(null)
    this.counter.dispose()
    this.gate.dispose()
    this.style.remove()
    for (const e of document.querySelectorAll('.ebow-row,.ebow-offer')) e.remove()
  }
}

let on: Shop | null = null

const plugin: FeaturePlugin = {
  id: 'ov67-marketplace-shop-ui',
  label: 'Marketplace in the base',
  modes: ['city', 'base'],

  mount(ctx) {
    const mine = (on = new Shop(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update(_ctx, dt) {
    on?.update(dt)
  },

  onModeChange() {
    on?.leave()
  },
}

export default plugin
