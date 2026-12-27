// The end cards of Attack and Defend: three numbers in sight without scrolling, and two ways on, Rematch and Return to Base.
// There is no card of our own: the end screen (`#end`), the campaign's summary over it and the raid's scorecard get them.
import type { Fact } from './rules.ts'

/** A press this soon (ms) was still meant for the fight. */
export const EARLY = 450
const AGAIN = 'Rematch'
const HOME = 'Return to Base'

const byId = (id: string): HTMLElement | null => document.getElementById(id)

function strip(facts: readonly Fact[]): HTMLElement {
  const list = document.createElement('ul')
  list.className = 'ebps-facts'
  list.setAttribute('aria-label', 'How it went')
  for (const f of facts) {
    const item = document.createElement('li')
    const value = document.createElement('b')
    value.textContent = f.value
    item.append(value, f.label)
    list.append(item)
  }
  return list
}

/** A base siege's end screen, from the frame after it came up until it goes. */
export class SiegePage {
  private readonly facts: readonly Fact[]
  private readonly strip: HTMLElement
  private readonly shown = performance.now()
  private readonly again = byId('rematch')
  private readonly was: string
  /** (a live list: the campaign's summary comes up a moment later) */
  private readonly cards = document.getElementsByClassName('ebcf-card')
  private card: Element | null = null

  /** `base`: it was fought for the player's base, and that is where it leads back to. */
  constructor(facts: readonly Fact[], won: boolean, base: boolean) {
    this.facts = facts
    const { again } = this
    const back = byId('rechoose')
    const setup = byId('resetup')
    this.was = again?.textContent ?? ''
    this.strip = strip(facts)
    byId('endbody')?.after(this.strip)
    if (again) {
      again.hidden = false
      again.textContent = AGAIN
    }
    // (a siege is set up at the War Gate, not in the match setup)
    if (setup) setup.hidden = true
    if (back && base) back.textContent = HOME
    ;(won ? back : again)?.focus({ preventScroll: true })
    byId('end')?.addEventListener('click', this.early, true)
  }

  private readonly early = (e: Event): void => {
    if (performance.now() - this.shown > EARLY) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  /** Every frame. */
  update(): void {
    const card = this.cards.length ? this.cards[0] : null
    if (card === this.card) return
    this.card = card
    if (card) this.campaign(card)
  }

  /** The campaign's summary has the time already; it gets the other two, and a rematch between its own two buttons. (They go
   *  when it goes: on the way home it stays up until the city is there.) */
  private campaign(card: Element): void {
    const list = card.querySelector('.ebcf-facts')
    const rows = this.facts.slice(0, 2).map((f) => {
      const row = document.createElement('div')
      const label = document.createElement('dt')
      const value = document.createElement('dd')
      label.textContent = f.label
      value.textContent = f.value
      row.append(label, value)
      return row
    })
    list?.prepend(...rows)
    const at = performance.now()
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = AGAIN
    b.addEventListener('click', () => {
      if (performance.now() - at > EARLY) this.again?.click()
    })
    card.querySelector('.ebcf-home')?.after(b)
  }

  dispose(): void {
    this.strip.remove()
    if (this.again) this.again.textContent = this.was
    byId('end')?.removeEventListener('click', this.early, true)
  }
}

/** The raid's scorecard. (It keeps early presses off by itself, and each raid makes a new one.) */
export function raidPage(card: Element, facts: readonly Fact[]): void {
  const lines = card.querySelectorAll(':scope>p')
  ;(lines[lines.length - 1] ?? card.querySelector('h3'))?.after(strip(facts))
  const again = card.querySelector('[data-end=again]')
  const leave = card.querySelector('[data-end=leave]')
  if (again) again.textContent = AGAIN
  if (leave) leave.textContent = HOME
}
