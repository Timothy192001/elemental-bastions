// What is added to the Marketplace's own screen, whichever door it was opened by (the city's Stations have one too):
// essence for gold on its Materials shelf, and a rest after each trade, so that a double tap pays once.
import { commit, readMarket } from '../../bases/city-expansion/marketplace-shop/index.ts'
import { iconSvg } from '../../bases/city-expansion/marketplace-shop/icons.ts'
import { vaultOf } from '../../bases/integration/stage2/rules.ts'
import { ESSENCE_PRICE, buyEssence, essenceRefusal, mostEssence, type EssenceRefusal } from './essence.ts'

/** Milliseconds after a trade in which the same button takes no other press: a second tap of the same finger. */
export const TWICE = 450

/** Which buttons rest. By their keys, for the screen is drawn anew after each trade. */
export class Rest {
  private readonly last = new Map<string, number>()

  /** False: too soon after the last one. `at`: when the finger tapped, ms. */
  press(key: string, at: number): boolean {
    if (at - (this.last.get(key) ?? -Infinity) < TWICE) return false
    this.last.set(key, at)
    return true
  }
}

const KEY = 'essence'
const NO: Readonly<Record<EssenceRefusal, string>> = { unknown: 'Not for sale', vault: 'No room in your vault', gold: 'Not enough gold' }
const num = (n: number): string => n.toLocaleString('en-US')

export class Counter {
  private readonly rest = new Rest()
  private readonly eye = new MutationObserver(() => this.draw())
  private root: Element | null = null

  constructor() {
    window.addEventListener('click', this.press, true)
  }

  /** The shop that is on the page now, if any. */
  look(root: Element | null): void {
    if (root === this.root) return
    this.eye.disconnect()
    this.root = root
    const main = root?.querySelector('.ebms-main')
    if (!main) return
    this.eye.observe(main, { childList: true })
    this.draw()
  }

  /** On the window, so before the shop's own listener. */
  private readonly press = (e: MouseEvent): void => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('.ebms-root .ebms-do') : null
    if (!b || b.getAttribute('aria-disabled') === 'true' || this.rest.press(b.dataset.key ?? '', e.timeStamp)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  /** The shelf is drawn anew at each press, and the card with it. */
  private draw(): void {
    const { root } = this
    const grid = root?.querySelector('.ebms-grid')
    if (!root || !grid || root.querySelector('#ebms-tab-materials')?.getAttribute('aria-selected') !== 'true' || grid.querySelector('.ebow-essence')) return
    const m = readMarket()
    const many = root.querySelector<HTMLElement>('.ebms-many [aria-pressed="true"]')?.dataset.key?.slice('many:'.length)
    // (at least one, so the card can say why not)
    const n = many === 'max' ? Math.max(1, mostEssence(m)) : Number(many) || 1
    const refusal = essenceRefusal(m, n)
    const no = refusal && NO[refusal]
    const card = document.createElement('section')
    card.className = 'ebms-card ebow-essence'
    card.innerHTML = `${iconSvg('essence')}<div><h3>Elemental Essence</h3><p>For upgrades, the forge and ammunition.</p></div>
      <span class="ebms-have">${num(m.profile.wallet.essence)} / ${num(vaultOf(m.profile).essence)}</span>
      <div class="ebms-pay"><span>${num(n * ESSENCE_PRICE)} gold${no ? `<small class="no">${no}</small>` : n > 1 ? `<small>${ESSENCE_PRICE} gold each</small>` : ''}</span>
      <button type="button" class="ebms-do" data-key="${KEY}" aria-label="Buy ${n} Elemental Essence${no ? `: ${no}` : ''}"${no ? ' aria-disabled="true"' : ''}>Buy ${n}</button></div>`
    if (!no) card.querySelector('button')!.addEventListener('click', () => this.buy(n))
    grid.prepend(card)
  }

  private buy(n: number): void {
    const { root } = this
    if (!root) return
    const m = readMarket()
    const next = buyEssence(m, n)
    const say = next === m ? 'That changed in the meantime. Look again.'
      : commit(m, next) ? `Bought ${n} Elemental Essence for ${num(n * ESSENCE_PRICE)} gold.` : 'This device does not keep saves, so nothing was traded.'
    // (a press on its own tab is how the shop is asked to draw its purse and shelf anew)
    const main = root.querySelector('.ebms-main')!
    const { scrollTop } = main
    root.querySelector<HTMLElement>('#ebms-tab-materials')!.click()
    this.draw()
    main.scrollTop = scrollTop
    root.querySelector('.ebms-say')!.textContent = say
    root.querySelector<HTMLElement>(`[data-key="${KEY}"]`)?.focus({ preventScroll: true })
  }

  dispose(): void {
    this.look(null)
    window.removeEventListener('click', this.press, true)
    for (const e of document.querySelectorAll('.ebow-essence')) e.remove()
  }
}
