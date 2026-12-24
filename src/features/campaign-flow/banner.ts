// What a campaign siege came to, over the end screen, with the way back to the city. It goes there by itself after
// `HOME_AFTER` seconds. While it is up no key reaches the game.
import type { Summary } from './flow.ts'
import { button, make } from './page.ts'

export const HOME_AFTER = 12
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>'

export interface BannerActs {
  home(): void
  /** To the end screen underneath. */
  report(): void
}

export class Banner {
  private readonly root = make('div', 'ebcf-root')
  private readonly homeButton: HTMLButtonElement
  private readonly acts: BannerActs
  private readonly before = document.activeElement
  private left = HOME_AFTER
  private told = -1
  private going = false

  constructor(s: Summary, still: boolean, acts: BannerActs) {
    this.acts = acts
    const { root } = this
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', s.title)
    root.toggleAttribute('data-won', s.won)
    root.classList.toggle('ebcf-still', still)

    const card = make('div', 'ebcf-card')
    card.append(make('h2', '', s.title), make('p', '', s.line))
    const stars = make('ul', 'ebcf-stars')
    for (const star of s.stars) {
      const li = make('li')
      li.innerHTML = STAR
      li.toggleAttribute('data-held', star.held)
      li.toggleAttribute('data-fresh', star.fresh)
      const text = make('span', '', star.text)
      if (star.fresh) text.append(make('small', '', 'New star'))
      li.append(text)
      stars.append(li)
    }
    card.append(stars)
    if (s.rewards.length) {
      const gains = make('ul', 'ebcf-gains')
      for (const r of s.rewards) {
        const li = make('li', '', r.text)
        li.toggleAttribute('data-loss', r.loss)
        gains.append(li)
      }
      card.append(gains)
    }
    const facts = make('dl', 'ebcf-facts')
    for (const f of s.facts) {
      const row = make('div')
      row.append(make('dt', '', f.label), make('dd', '', f.value))
      facts.append(row)
    }
    this.homeButton = button('ebcf-home', '', () => this.go())
    this.homeButton.setAttribute('aria-label', 'Return to your city')
    const row = make('div', 'ebcf-acts')
    row.append(this.homeButton, button('', 'Full report', () => acts.report()))
    card.append(facts, row)
    root.append(card)
    document.body.append(root)
    window.addEventListener('keydown', this.onKey, true)
    window.addEventListener('keyup', this.onKey, true)
    this.homeButton.focus({ preventScroll: true })
    this.update(0)
  }

  /** Every frame, seconds; a hidden page has none, so nobody comes back to a banner that is gone. */
  update(dt: number): void {
    if (this.going) return
    this.left -= dt
    if (this.left <= 0) return this.go()
    const n = Math.ceil(this.left)
    if (n !== this.told) this.homeButton.textContent = `Return to your city (${(this.told = n)})`
  }

  private go(): void {
    if (this.going) return
    this.going = true
    for (const b of this.root.querySelectorAll('button')) b.disabled = true
    this.homeButton.textContent = 'To your city\u2026'
    this.acts.home()
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    // (the browser's own Tab, Enter and Space on the buttons still work)
    e.stopImmediatePropagation()
    if (e.type !== 'keydown') return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) this.go()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const all = [...this.root.querySelectorAll<HTMLElement>('button')]
      const at = all.indexOf(document.activeElement as HTMLElement)
      all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus()
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('keyup', this.onKey, true)
    this.root.remove()
    if (this.before instanceof HTMLElement && this.before.isConnected) this.before.focus({ preventScroll: true })
  }
}
