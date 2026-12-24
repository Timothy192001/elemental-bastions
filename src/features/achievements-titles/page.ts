// The page behind "Titles" in the main menu: which title to wear, and every achievement with how far along it is.
import { ACHIEVEMENTS, GROUPS, GROUP_IDS, titles, type Book, type Standing } from './rules.ts'

export interface PageHost {
  book(): Book
  standing(): Standing
  wear(title: string | null): void
  /** the page is gone */
  closed(): void
}

type Tab = 'titles' | 'achievements'
const TABS: readonly [Tab, string][] = [['titles', 'Titles'], ['achievements', 'Achievements']]

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export class TitlesPage {
  private readonly host: PageHost
  private readonly root = make('div', 'ebtl-page')
  private readonly sum = make('small')
  private readonly body = make('div', 'ebtl-body')
  private readonly tabs: HTMLButtonElement[]
  private readonly back = document.activeElement
  private tab: Tab = 'titles'

  constructor(host: PageHost) {
    this.host = host
    const { root, body } = this
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Titles and achievements')
    const head = make('header')
    const h = make('h2', '', 'Titles')
    h.append(this.sum)
    const row = make('div', 'ebtl-tabs')
    row.setAttribute('role', 'tablist')
    this.tabs = TABS.map(([id, name]) => {
      const b = make('button', '', name)
      b.type = 'button'
      b.setAttribute('role', 'tab')
      b.addEventListener('click', () => {
        this.tab = id
        this.paint()
        body.scrollTop = 0
      })
      row.append(b)
      return b
    })
    const close = make('button', 'ebtl-close', 'Close')
    close.type = 'button'
    close.addEventListener('click', () => this.close())
    head.append(h, row, close)
    body.setAttribute('role', 'tabpanel')
    const panel = make('section')
    panel.append(head, body)
    root.append(panel)
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close()
    })
    // (nothing of it is a press or a turn in the menu under it)
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'wheel'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    document.body.append(root)
    window.addEventListener('keydown', this.key, true)
    this.paint()
    this.tabs[0].focus({ preventScroll: true })
  }

  /** Again from the book. */
  paint(): void {
    const book = this.host.book()
    const all = titles(book)
    const got = ACHIEVEMENTS.filter((a) => book.unlocked[a.id]).length
    this.sum.textContent = `${all.filter((t) => t.earned).length} of ${all.length} titles, ${got} of ${ACHIEVEMENTS.length} achievements`
    this.tabs.forEach((b, i) => b.setAttribute('aria-selected', String(TABS[i][0] === this.tab)))
    this.body.replaceChildren(...(this.tab === 'titles' ? this.titles(book) : this.achievements(book)))
  }

  private titles(book: Book): HTMLElement[] {
    const list = make('ul', 'ebtl-list')
    list.setAttribute('role', 'radiogroup')
    list.setAttribute('aria-label', 'The title you wear')
    const row = (name: string | null, label: string, from: string, earned: boolean): void => {
      const li = make('li', 'bare')
      li.setAttribute('role', 'presentation')
      const b = make('button')
      b.type = 'button'
      b.disabled = !earned
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', String(book.worn === name))
      const top = make('b', '', label)
      top.append(make('span', '', book.worn === name ? 'Worn' : earned ? 'Wear' : 'Locked'))
      b.append(top, make('small', '', from))
      b.addEventListener('click', () => {
        const at = [...list.children].indexOf(li)
        this.host.wear(name)
        this.paint()
        this.body.querySelectorAll<HTMLElement>('.ebtl-list button')[at]?.focus({ preventScroll: true })
      })
      li.append(b)
      list.append(li)
    }
    row(null, 'No title', 'Just your name.', true)
    // (what can be worn comes first)
    const all = titles(book)
    for (const t of [...all.filter((t) => t.earned), ...all.filter((t) => !t.earned)]) row(t.name, t.name, t.from, t.earned)
    return [list]
  }

  private achievements(book: Book): HTMLElement[] {
    const standing = this.host.standing()
    return GROUP_IDS.flatMap((g) => {
      const of = ACHIEVEMENTS.filter((a) => a.group === g)
      const list = make('ul', 'ebtl-list')
      for (const a of of) {
        const done = !!book.unlocked[a.id]
        const at = done ? a.goal : Math.min(a.goal, a.at(book.counts, standing))
        const li = make('li', done ? 'got' : '')
        const top = make('b', '', a.name)
        top.append(make('span', '', done ? 'Reached' : a.goal > 1 ? `${at} / ${a.goal}` : ''))
        const line = make('p', '', a.line)
        if (a.title) line.append(' ', make('em', '', `Title: ${a.title}`))
        li.append(top, line)
        if (!done && a.goal > 1) {
          const bar = make('div', 'ebtl-bar')
          const fill = make('i')
          fill.style.width = `${(100 * at) / a.goal}%`
          bar.append(fill)
          li.append(bar)
        }
        list.append(li)
      }
      return [make('h3', '', `${GROUPS[g]}: ${of.filter((a) => book.unlocked[a.id]).length} of ${of.length}`), list]
    })
  }

  /** All keys are the page's while it is open; Tab stays in it. */
  private readonly key = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
      return
    }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key]
    if (!step) return
    // (the list of achievements has nothing to press: there the arrows scroll)
    if (this.tab === 'achievements' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return void this.body.scrollBy({ top: step * 80 })
    e.preventDefault()
    const all = [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    all[(Math.max(0, at) + step + all.length) % all.length].focus()
  }

  close(): void {
    if (!this.root.isConnected) return
    window.removeEventListener('keydown', this.key, true)
    this.root.remove()
    this.host.closed()
    if (this.back instanceof HTMLElement && this.back.isConnected) this.back.focus({ preventScroll: true })
  }
}
