// The two ways on, in the result that is on the page already: the end screen's row (`#end`), and for a 1v1 also the duel
// card that lies over it (`duel-balance-win-loss`). Rematch is those panels' own button; Change mode is put beside it.
const CSS = `
#end .row .ebrm-change{flex:1.3}
.ebdw .ebrm-row{flex-wrap:wrap}
@media (max-width:560px){#end .row .ebrm-change{flex:1}}
@media (max-width:480px){.ebdw .ebrm-row .ebdw-more{flex-basis:100%}}
`

export function addStyles(): () => void {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}

export class Panel {
  // (a live list: the card is made after the end screen, and again for each match)
  private readonly cards = document.getElementsByClassName('ebdw-row')
  private readonly change: () => void
  private readonly made: HTMLElement[] = []
  private card: Element | null = null
  private readonly rematch = document.getElementById('rematch')
  private readonly was: string

  constructor(change: () => void) {
    this.change = change
    this.was = this.rematch?.textContent ?? ''
    if (this.rematch) this.rematch.textContent = 'Rematch'
    this.put(document.getElementById('rechoose'))
    this.update()
  }

  private put(before: Element | null): void {
    if (!before) return
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebrm-change'
    b.textContent = 'Change mode'
    b.addEventListener('click', this.change)
    before.before(b)
    this.made.push(b)
  }

  /** Every frame of the result: the duel card may have come up since. */
  update(): void {
    const card = this.cards.length ? this.cards[0] : null
    if (card === this.card) return
    this.card = card
    if (!card) return
    card.classList.add('ebrm-row')
    this.put(card.querySelector('[data-do="base"]'))
  }

  dispose(): void {
    for (const b of this.made) b.remove()
    this.card?.classList.remove('ebrm-row')
    if (this.rematch) this.rematch.textContent = this.was
  }
}
