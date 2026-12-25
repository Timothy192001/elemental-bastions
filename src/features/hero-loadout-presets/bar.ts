// The row on the Wardrobe and on the War Gate: three loadouts, each put on with one tap (an empty one keeps what the hero has
// on), and the way to the sheet. It draws and says what was pressed; what that does is live.ts's.
import { button, make, trio } from './dom.ts'
import { nameOf } from './rules.ts'
import type { View } from './live.ts'

export interface BarActs {
  view(): View | null
  /** A place was tapped. Gives a sentence for the player if something was not done. */
  tap(at: number): string | null
  edit(from: HTMLElement): void
}

/** How long a sentence stays, ms. */
const SAY = 6000

export class LoadoutBar {
  readonly root = make('div', 'ebhl-bar')
  private readonly acts: BarActs
  private readonly chips: HTMLButtonElement[]
  readonly editButton: HTMLButtonElement
  private readonly line = make('p', 'ebhl-say')
  private timer = 0

  constructor(places: number, acts: BarActs) {
    this.acts = acts
    this.root.setAttribute('role', 'group')
    this.root.setAttribute('aria-label', 'Loadouts')
    this.chips = Array.from({ length: places }, (_, i) => button('ebhl-chip', '', () => this.press(i)))
    this.editButton = button('ebhl-chip ebhl-edit', 'Edit', () => acts.edit(this.editButton))
    this.editButton.setAttribute('aria-label', 'Edit loadouts')
    this.editButton.setAttribute('aria-haspopup', 'dialog')
    this.line.setAttribute('role', 'status')
    this.line.hidden = true
    this.line.addEventListener('click', () => this.say(''))
    this.root.append(...this.chips, this.editButton, this.line)
  }

  press(at: number): void {
    this.say(this.acts.tap(at) ?? '')
    this.draw()
  }

  draw(): void {
    const v = this.acts.view()
    if (!v) return
    this.root.style.setProperty('--c', v.accent)
    this.chips.forEach((b, i) => {
      const l = v.places[i]
      b.classList.toggle('empty', !l)
      if (l) {
        const name = nameOf(v.faction, l)
        b.replaceChildren(`${i + 1}`, trio(v.faction, l), make('span', 'ebhl-name', name))
        b.setAttribute('aria-pressed', String(v.worn[i]))
        b.setAttribute('aria-label', `Loadout ${i + 1}: ${name}`)
      } else {
        b.replaceChildren(`Save ${i + 1}`)
        b.removeAttribute('aria-pressed')
        b.setAttribute('aria-label', `Loadout ${i + 1} is empty: save what your hero has on`)
      }
    })
  }

  say(text: string): void {
    window.clearTimeout(this.timer)
    this.line.textContent = text
    this.line.hidden = !text
    if (text) this.timer = window.setTimeout(() => this.say(''), SAY)
  }

  dispose(): void {
    window.clearTimeout(this.timer)
    this.root.remove()
  }
}
