// What is on the page: the pill in the walkable city, a short note for a quest done, and the sheet with the day's four.
// Pill and note look for a free place among the city's other pieces, and stay away while there is none.
import { FULL_DAY, NO_LOOK_LEFT, PAY, QUEST_IDS, STAMPS, firstFree, nextLook, questText, untilMidnight, type Book, type Box, type QuestId, type Reward } from './rules.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { SLOTS } from '../../shop/catalog.ts'
import { ownedLooks, unworn, wear } from './store.ts'

/** Seconds a note stays. */
const LASTS = 4
/** What pill and note keep clear of: everything of the city's page that can be pressed or read. */
const CITY_PIECES = 'button,.ebcx-strip,.ebcx-disc,.ebnv-goal,.ebgd-hint,.ebtt-card,.ebct-hint:not(.gone),.ebwk-prompt,.ebcs-near'
const PAGE_PIECES = '.ebcs-say,.ebfm-say,.ebtl-toast.on,.ebhr-card,.ebcg-note.on,.ebqa button'

const ns = 'http://www.w3.org/2000/svg'
const RING = 2 * Math.PI * 9

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

const shown = (e: Element): boolean => e.getClientRects().length > 0

/** The pill and the note, in one visit's own layer. */
export class Tracker {
  readonly root: HTMLElement
  private readonly pill: HTMLButtonElement
  private readonly count = make('b')
  private readonly ring = document.createElementNS(ns, 'circle')
  private readonly note = make('p', 'ebdq-note')
  private readonly news: { title: string; text: string }[] = []
  private left = 0
  private at = ''

  constructor(root: HTMLElement, open: () => void) {
    this.root = root
    this.pill = button('ebdq-pill', '', open)
    // (never focused by a click: Enter is the city's)
    this.pill.tabIndex = -1
    this.pill.setAttribute('aria-haspopup', 'dialog')
    this.pill.addEventListener('mousedown', (e) => e.preventDefault())
    this.pill.addEventListener('pointerdown', (e) => e.stopPropagation())
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const back = document.createElementNS(ns, 'circle')
    for (const c of [back, this.ring]) for (const [k, v] of [['cx', 12], ['cy', 12], ['r', 9]] as const) c.setAttribute(k, String(v))
    this.ring.setAttribute('class', 'on')
    svg.append(back, this.ring)
    const words = make('span', '', 'Quests')
    words.append(this.count)
    this.pill.append(svg, words)
    this.pill.classList.add('off')
    this.note.setAttribute('role', 'status')
    root.append(this.pill, this.note)
  }

  paint(b: Book): void {
    const n = b.done.length
    const of = QUEST_IDS.length
    this.count.textContent = `${n}/${of}`
    this.pill.setAttribute('aria-label', `Daily quests: ${n} of ${of} done`)
    this.pill.classList.toggle('full', n === of)
    this.ring.setAttribute('stroke-dasharray', `${(RING * n) / of} ${RING}`)
  }

  tell(title: string, text: string): void {
    this.news.push({ title, text })
  }

  /** Every beat, seconds. `free`: the player walks, and nothing lies over the city. */
  update(dt: number, free: boolean): void {
    const stations = this.root.querySelector('.ebcs-open')
    if (!free || (stations && !shown(stations))) {
      this.pill.classList.add('off')
      this.note.classList.remove('on')
      return
    }
    const taken: Box[] = []
    const add = (e: Element): void => {
      if (e === this.pill || !shown(e)) return
      const r = e.getBoundingClientRect()
      taken.push({ x: r.x, y: r.y, w: r.width, h: r.height })
    }
    this.root.querySelectorAll(CITY_PIECES).forEach(add)
    document.querySelectorAll(PAGE_PIECES).forEach(add)

    const css = getComputedStyle(this.pill)
    const safe = (side: string): number => parseFloat(css.getPropertyValue(`--${side}`)) || 0
    const l = Math.max(10, safe('l'))
    const area: Box = { x: l, y: 6 + safe('t'), w: innerWidth - l - Math.max(10, safe('r')), h: innerHeight - 12 - safe('t') - safe('b') }

    // beside "Stations", or else down the left edge, but not down where the thumb walks
    const s = stations?.getBoundingClientRect()
    const w = this.pill.offsetWidth
    const h = this.pill.offsetHeight
    const spots = [{ x: Math.ceil((s?.right ?? l - 8) + 8), y: Math.round(s?.top ?? 64) }]
    for (let y = Math.ceil((s?.bottom ?? 64) + 8); y + h < innerHeight * 0.62; y += 6) spots.push({ x: l, y })
    const spot = firstFree(w, h, spots, area, taken)
    this.move(this.pill, spot)
    this.pill.classList.toggle('off', !spot)
    if (spot) taken.push({ ...spot, w, h })
    this.tellNews(dt, area, taken)
  }

  private tellNews(dt: number, area: Box, taken: readonly Box[]): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.news.shift()
    const now = this.news[0]
    if (!now) return this.note.classList.remove('on')
    if (this.note.dataset.of !== now.title + now.text) {
      this.note.dataset.of = now.title + now.text
      this.note.replaceChildren(make('b', '', now.title), now.text)
    }
    const w = this.note.offsetWidth
    const h = this.note.offsetHeight
    const spots: { x: number; y: number }[] = []
    for (let y = 100; y + h < innerHeight * 0.9; y += 8) spots.push({ x: Math.round((innerWidth - w) / 2), y })
    const spot = firstFree(w, h, spots, area, taken)
    this.move(this.note, spot)
    this.note.classList.toggle('on', !!spot)
    if (spot && this.left <= 0) this.left = LASTS
  }

  /** (writes only what has changed) */
  private move(e: HTMLElement, spot: { x: number; y: number } | null): void {
    if (!spot) return
    const to = `translate(${spot.x}px,${spot.y}px)`
    if (e === this.pill) {
      if (to === this.at) return
      this.at = to
    }
    if (e.style.transform !== to) e.style.transform = to
  }

  dispose(): void {
    this.pill.remove()
    this.note.remove()
  }
}

/** What a finished quest is told as. */
export function newsOf(id: QuestId, day: string, r: Reward): { title: string; text: string } {
  const more = [`+${r.coins} Mastery Coins`]
  if (r.look) more.push(`New look: ${r.look.name}`)
  else if (r.full) more.push('All four done')
  return { title: questText(id, day).name, text: more.join('. ') }
}

/** The day's four in one sheet over the city. */
export class QuestSheet {
  private readonly root = make('div', 'ebdq-sheet')
  private readonly book: () => Book
  private readonly faction: FactionId
  private readonly close: () => void
  private readonly body = make('section')

  constructor(city: HTMLElement, faction: FactionId, book: () => Book, close: () => void) {
    this.book = book
    this.faction = faction
    this.close = close
    const { root } = this
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Daily quests')
    root.append(this.body)
    // (nothing underneath hears of a finger up here)
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'contextmenu', 'click'] as const) root.addEventListener(t, (e) => e.stopPropagation())
    root.addEventListener('click', (e) => {
      if (e.target === root) close()
    })
    this.paint()
    city.append(root)
    this.body.querySelector('button')?.focus({ preventScroll: true })
  }

  paint(): void {
    const b = this.book()
    const head = make('header')
    const h = make('h2', '', 'Daily Quests')
    h.append(make('small', '', `New ones in ${untilMidnight(new Date())}`))
    head.append(h, button('', 'Close', this.close))
    const list = make('ul')
    for (const id of QUEST_IDS) {
      const done = b.done.includes(id)
      const { name, how } = questText(id, b.day)
      const li = make('li', done ? 'done' : '')
      li.dataset.quest = id
      const words = make('div')
      words.append(make('b', '', name), make('small', '', how))
      li.append(words, make('span', '', done ? '✓ Done' : `+${PAY[id]}`))
      if (!done) li.lastElementChild!.setAttribute('aria-label', `${PAY[id]} Mastery Coins`)
      list.append(li)
    }
    this.body.replaceChildren(head, list, this.foot(b))
  }

  private foot(b: Book): HTMLElement {
    const foot = make('footer')
    const words = make('div')
    const next = nextLook(this.faction, ownedLooks())
    const what = next ? `${next.name} (${SLOTS.find((s) => s.id === next.slot)!.name.toLowerCase().replace(/s$/, '')})` : `${NO_LOOK_LEFT} coins`
    words.append(make('b', '', `All four on one day: +${FULL_DAY} and a stamp`), make('small', '', `${STAMPS} stamps: ${what}. A missed day costs none.`))
    const stamps = make('div', 'ebdq-stamps')
    stamps.setAttribute('role', 'img')
    stamps.setAttribute('aria-label', `${b.stamps} of ${STAMPS} stamps`)
    for (let i = 0; i < STAMPS; i++) stamps.append(make('i', i < b.stamps ? 'on' : ''))
    foot.append(words, stamps)
    const look = unworn(b)
    if (look) {
      const put = button('ebdq-wear', `Wear ${look.name}`, () => {
        wear(look.id)
        this.paint()
        this.body.querySelector('button')?.focus({ preventScroll: true })
      })
      foot.append(put)
    }
    return foot
  }

  /** While it is open the keys are the sheet's. (Keys let go still reach the city, or its hero would walk on.) */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const all = [...this.body.querySelectorAll('button')]
      all[(all.indexOf(document.activeElement as HTMLButtonElement) + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus()
    }
  }

  dispose(): void {
    this.root.remove()
  }
}
