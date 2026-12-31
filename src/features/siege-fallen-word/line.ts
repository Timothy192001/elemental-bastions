// The line itself. It is made once, and written to only when what it tells has changed.
import { RING, type Fall, type Told } from './rules.ts'
import { DOWN } from './styles.ts'

const R = 19
const ROUND = 2 * Math.PI * R

export class Line {
  private readonly el = document.createElement('div')
  private readonly title = document.createElement('b')
  private readonly more = document.createElement('span')
  private readonly number = document.createElement('span')
  private readonly arc: Element | null
  private told: Told = null
  private left = -1
  private ring = -1

  constructor() {
    this.el.className = 'ebyf'
    // (read out once, as it comes: not the number each second)
    this.el.setAttribute('role', 'status')
    const count = document.createElement('div')
    count.className = 'ebyf-count'
    count.setAttribute('aria-hidden', 'true')
    count.innerHTML = `<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="${R}"/><circle cx="22" cy="22" r="${R}" stroke-dasharray="${ROUND.toFixed(2)}"/></svg>`
    this.arc = count.querySelector('circle+circle')
    count.append(this.number)
    this.more.className = 'ebyf-more'
    const words = document.createElement('div')
    words.append(this.title, this.more)
    this.el.append(count, words)
  }

  show(f: Pick<Fall, 'told' | 'left' | 'ring'>, still: boolean): void {
    if (f.told !== this.told) {
      this.told = f.told
      document.body.classList.toggle(DOWN, f.told === 'down')
      if (!f.told) return this.el.remove()
      this.el.dataset.told = f.told
      this.el.toggleAttribute('data-still', still)
      this.title.textContent = f.told === 'down' ? 'You are down' : 'Back in the fight'
      this.more.textContent = f.told === 'down' ? 'Your squads fight on' : ''
      document.body.append(this.el)
    }
    if (f.told !== 'down') return
    if (f.left !== this.left) this.number.textContent = String((this.left = f.left))
    if (f.ring !== this.ring) this.arc?.setAttribute('stroke-dashoffset', (ROUND * (1 - (this.ring = f.ring) / RING)).toFixed(2))
  }

  clear(): void {
    if (this.told) this.show({ told: null, left: 0, ring: 0 }, true)
  }
}
