// "Towers" on the Attack Planning map: how many of the catapults are built as elemental towers instead. The map knows
// rams and catapults only and is another module's, so the button is put into its head from outside, once it is open.
import { moreTowers, towersOf } from './flow.ts'
import { button } from './page.ts'

export class TowerPick {
  /** Kept from one map to the next, as the map keeps its plan. */
  private count = 0
  private root: HTMLElement | null = null
  private at: HTMLButtonElement | null = null
  private catapults: string[] = []

  /** The catapults built as towers, by the plan's ids. */
  get ids(): ReadonlySet<string> {
    return new Set(towersOf(this.catapults, this.count))
  }

  /** A few times a second. */
  look(): void {
    if (this.root && !this.root.isConnected) this.root = this.at = null
    if (!this.root) {
      const root = document.querySelector<HTMLElement>('.ebap-root')
      const suggest = root?.querySelector<HTMLElement>('[data-key="suggest"]')
      if (!root || !suggest) return
      this.root = root
      this.at = button('ebcf-towers', '', () => {
        this.count = moreTowers(this.count, this.catapults.length)
        this.show()
        this.tell()
      })
      suggest.before(this.at)
      this.catapults = []
    }
    if (this.root.hidden) return
    const now = [...this.root.querySelectorAll<HTMLElement>('.ebap-chip')].map((c) => c.dataset.key ?? '').filter((id) => id.startsWith('catapult-')).sort()
    if (now.join() === this.catapults.join() && this.at!.textContent) return
    this.catapults = now
    this.count = Math.min(this.count, now.length)
    this.show()
  }

  private show(): void {
    const at = this.at!
    at.hidden = !this.catapults.length
    at.textContent = `Towers ${this.count}/${this.catapults.length}`
    at.setAttribute('aria-pressed', String(this.count > 0))
    at.setAttribute('aria-label', `Elemental towers: ${this.count} of ${this.catapults.length} catapults. Press to change.`)
    this.root!.dataset.ebcfTowers = [...this.ids].join(' ')
  }

  private tell(): void {
    const line = this.root?.querySelector('.ebap-foot p')
    if (!line) return
    line.removeAttribute('data-bad')
    line.textContent = this.count
      ? `${this.count === 1 ? 'One catapult is' : `${this.count} catapults are`} built as a tower: it heals the squads near it, then fights beside them inside.`
      : 'Every catapult throws: at the wall, and at the defenders by it.'
  }

  dispose(): void {
    this.at?.remove()
    this.root?.removeAttribute('data-ebcf-towers')
    this.root = this.at = null
  }
}
