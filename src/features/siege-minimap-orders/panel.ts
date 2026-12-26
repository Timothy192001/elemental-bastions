// The squads' row and the warnings, laid beside the Orders button of whichever drawer is on the page. It is only looked at;
// the page is written to only where something has changed.
import { DOING, VIEW, type SquadMark, type Warning } from './rules.ts'

interface Row {
  li: HTMLElement
  dot: HTMLElement
  name: HTMLElement
  men: HTMLElement
  place: HTMLElement
  was: string
}

const text = (e: HTMLElement, t: string): void => {
  if (e.textContent !== t) e.textContent = t
}

export class OrdersPanel {
  /** the drawer it is laid in */
  readonly drawer: HTMLElement
  private readonly root = document.createElement('div')
  private readonly list = document.createElement('ul')
  private readonly rows: Row[] = []
  private readonly warn = document.createElement('p')
  private readonly title = document.createElement('b')
  private readonly line = document.createElement('span')
  private shown: Warning | null = null
  private readonly opener: HTMLElement | null
  private open = false

  constructor(drawer: HTMLElement) {
    this.drawer = drawer
    this.opener = drawer.querySelector('.ebod-open')
    this.root.className = 'ebmo'
    this.list.className = 'ebmo-squads'
    this.list.setAttribute('aria-label', 'Your squads')
    for (let i = 0; i < VIEW.squads; i++) {
      const li = document.createElement('li')
      const [dot, name, men, place] = ['i', 'b', 'em', 'small'].map((t) => document.createElement(t))
      li.hidden = true
      li.append(dot, name, men, place)
      this.list.append(li)
      this.rows.push({ li, dot, name, men, place, was: '' })
    }
    this.list.hidden = true
    this.warn.className = 'ebmo-warn'
    this.warn.setAttribute('role', 'status')
    this.warn.hidden = true
    this.warn.append(this.title, this.line)
    this.root.append(this.list, this.warn)
    const before = drawer.querySelector('.ebod-drawer')
    drawer.insertBefore(this.root, before)
  }

  squads(marks: readonly SquadMark[]): void {
    this.rows.forEach((r, i) => {
      const m = marks[i] as SquadMark | undefined
      const key = m ? `${m.name}|${m.men}|${m.of}|${m.place}|${m.doing}` : ''
      if (key === r.was) return
      r.was = key
      r.li.hidden = !m
      if (!m) return
      r.dot.dataset.d = m.doing
      text(r.name, m.name)
      text(r.men, `${m.men}/${m.of}`)
      text(r.place, m.doing === 'back' ? 'Falling back' : m.place)
      r.li.setAttribute('aria-label', `${m.name}, ${m.men} of ${m.of}, ${m.place}, ${DOING[m.doing]}`)
    })
    if (this.list.hidden === marks.length > 0) this.list.hidden = !marks.length
  }

  /** Once a frame. */
  warning(w: Warning | null): void {
    const open = this.opener?.getAttribute('aria-expanded') === 'true'
    if (open !== this.open) document.body.classList.toggle('ebmo-open', (this.open = open))
    if (w === this.shown) return
    this.shown = w
    this.warn.hidden = !w
    document.body.classList.toggle('ebmo-warned', !!w)
    if (!w) return
    this.warn.dataset.g = String(w.grade)
    text(this.title, w.title)
    text(this.line, w.text)
  }

  dispose(): void {
    this.root.remove()
    document.body.classList.remove('ebmo-open', 'ebmo-warned')
  }
}
