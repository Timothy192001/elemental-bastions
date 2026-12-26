// The line that says a wave begins or is over. One at a time; it goes by itself, no pointer ever meets it, and the page is
// written to once for each.
import type { Cue } from './rules.ts'

export class WaveBanner {
  private up: HTMLElement | null = null
  private readonly still: () => boolean

  constructor(still: () => boolean) {
    this.still = still
  }

  show(c: Cue): void {
    this.clear()
    const el = document.createElement('div')
    el.className = 'ebps-wave'
    el.dataset.kind = c.kind
    el.toggleAttribute('data-still', this.still())
    el.setAttribute('role', 'status')
    const title = document.createElement('b')
    title.textContent = c.title
    el.append(title, c.text)
    el.addEventListener('animationend', () => {
      if (this.up === el) this.clear()
    })
    document.body.append(el)
    this.up = el
  }

  clear(): void {
    this.up?.remove()
    this.up = null
  }
}
