// The reading sheet: four chapters, one page at a time, and one button that claims the Coins of a page that is new. It
// decides nothing itself.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { emblemShapes } from '../../bases/city-details/banners-emblems-water/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Claim } from './book.ts'
import { CHAPTERS, PAGES, REWARD, nameOf, pagesOf, type Page } from './lore.ts'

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

/** A faction's emblem as an SVG path in a square of -1..1. */
export const emblemPath = (f: FactionId): string => emblemShapes(f)
  .flatMap(({ outline, holes = [] }) => [outline, ...holes])
  .map((ring) => `M${ring.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L')}Z`).join('')

function emblem(f: FactionId): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '-1.05 -1.05 2.1 2.1')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('d', emblemPath(f))
  path.setAttribute('fill-rule', 'evenodd')
  svg.append(path)
  return svg
}

/** What is said once a page has been claimed. */
export function saidOf(page: Page, { coins, chapter, failed }: Claim): string {
  if (failed) return 'This device could not keep the page, so nothing was paid.'
  if (!coins) return 'You have this page already.'
  return chapter ? `+${coins} Coins. ${nameOf(page.faction)} is complete!` : `+${coins} Coins. Page found.`
}

export interface SheetHost {
  found(): ReadonlySet<string>
  coins(): number
  claim(page: Page): Claim
  close(): void
}

export class Sheet {
  private readonly layer = make('div', 'eblr-layer')
  private readonly count = make('small')
  private readonly coins = make('span', 'eblr-coins')
  private readonly tabs: { button: HTMLButtonElement; count: HTMLElement }[]
  private readonly leaf = make('article', 'eblr-page')
  private readonly kicker = make('span')
  private readonly title = make('h3')
  private readonly text = make('p')
  private readonly said = make('p', 'eblr-said')
  private readonly main: HTMLButtonElement
  private readonly root: HTMLElement
  private readonly host: SheetHost
  private at: number

  /** `root`: the city's layer on the page. It is open from the start, at page `at`. */
  constructor(root: HTMLElement, at: number, host: SheetHost) {
    this.root = root
    this.host = host
    this.at = at
    const { layer } = this
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'The Chronicle')
    const sheet = make('section', 'eblr-sheet')
    const head = make('header')
    const title = make('h2', '', 'The Chronicle')
    title.append(this.count)
    head.append(title, this.coins, button('', 'Close', () => host.close()))
    const tabs = make('div', 'eblr-tabs')
    tabs.setAttribute('role', 'group')
    tabs.setAttribute('aria-label', 'Chapters')
    this.tabs = CHAPTERS.map((f) => {
      const b = button('', '', () => this.chapter(f))
      const n = make('small')
      const name = make('span', '', nameOf(f))
      name.append(n)
      b.style.setProperty('--c', FACTION_TOKENS[f].hud.accent)
      b.append(emblem(f), name)
      tabs.append(b)
      return { button: b, count: n }
    })
    this.leaf.tabIndex = 0
    this.leaf.append(this.kicker, this.title, this.text)
    this.said.setAttribute('role', 'status')
    this.main = button('eblr-main', '', () => this.claim())
    const back = button('eblr-turn', '\u2039', () => this.turn(-1))
    const on = button('eblr-turn', '\u203a', () => this.turn(1))
    back.setAttribute('aria-label', 'Previous page')
    on.setAttribute('aria-label', 'Next page')
    const foot = make('div', 'eblr-foot')
    foot.append(back, on, this.said, this.main)
    sheet.append(head, tabs, this.leaf, foot)
    layer.append(sheet)
    // (a finger here is not one that walks or looks about; beside the sheet it closes it)
    for (const type of ['pointerdown', 'pointermove', 'wheel', 'click'] as const) layer.addEventListener(type, (e) => {
      e.stopPropagation()
      if (type === 'click' && e.target === layer) host.close()
    }, { passive: true })
    root.append(layer)
    root.classList.add('eblr-on')
    this.draw()
    layer.tabIndex = -1
    layer.focus({ preventScroll: true })
  }

  /** The next page or the last one, on into the next chapter and round. */
  turn(by: number): void {
    this.go((this.at + by + PAGES.length) % PAGES.length)
  }

  /** The next chapter or the last one (a controller's shoulders). */
  shelf(by: number): void {
    const i = CHAPTERS.indexOf(PAGES[this.at].faction)
    this.chapter(CHAPTERS[(i + by + CHAPTERS.length) % CHAPTERS.length])
  }

  /** At its first page that is not found yet. */
  private chapter(f: FactionId): void {
    const found = this.host.found()
    const pages = pagesOf(f)
    this.go(PAGES.indexOf(pages.find((p) => !found.has(p.id)) ?? pages[0]))
  }

  private go(at: number): void {
    this.at = at
    this.leaf.scrollTop = 0
    this.draw()
  }

  scroll(by: number): void {
    this.leaf.scrollTop += by
  }

  /** The Coins of this page, once. */
  claim(): void {
    const page = PAGES[this.at]
    if (this.host.found().has(page.id)) return
    const claim = this.host.claim(page)
    this.draw(saidOf(page, claim), !!claim.failed)
  }

  /** What a controller's main button does: claim, or read on. */
  act(): void {
    if (this.host.found().has(PAGES[this.at].id)) this.turn(1)
    else this.claim()
  }

  private draw(said = '', bad = false): void {
    const found = this.host.found()
    const page = PAGES[this.at]
    const pages = pagesOf(page.faction)
    this.layer.style.setProperty('--c', FACTION_TOKENS[page.faction].hud.accent)
    this.count.textContent = `${found.size} of ${PAGES.length} pages found`
    this.coins.textContent = `${this.host.coins()} Coins`
    CHAPTERS.forEach((f, i) => {
      const of = pagesOf(f)
      const n = of.filter((p) => found.has(p.id)).length
      this.tabs[i].count.textContent = n === of.length ? `All ${n}` : `${n} of ${of.length}`
      this.tabs[i].button.setAttribute('aria-pressed', String(f === page.faction))
    })
    this.kicker.textContent = `${nameOf(page.faction)}, page ${pages.indexOf(page) + 1} of ${pages.length}`
    this.title.textContent = page.title
    this.text.textContent = page.text
    const has = found.has(page.id)
    this.main.textContent = has ? 'Found' : `Claim ${REWARD.page} Coins`
    // (not `disabled`: the focus would be lost with it)
    this.main.setAttribute('aria-disabled', String(has))
    this.said.classList.toggle('bad', bad)
    this.said.textContent = said || (has ? '' : 'New page')
  }

  /** Every key is the sheet's while it is open: Escape closes it, the arrows turn and scroll, Tab goes round in it. */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    const does: Readonly<Record<string, () => void>> = {
      Escape: () => this.host.close(),
      ArrowLeft: () => this.turn(-1),
      ArrowRight: () => this.turn(1),
      ArrowUp: () => this.scroll(-60),
      ArrowDown: () => this.scroll(60),
      Tab: () => {
        const all = [...this.layer.querySelectorAll<HTMLElement>('button')]
        const i = all.indexOf(document.activeElement as HTMLElement)
        all[i < 0 ? (e.shiftKey ? all.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus()
      },
    }
    const act = does[e.key]
    if (!act) return
    e.preventDefault()
    act()
  }

  dispose(): void {
    this.layer.remove()
    this.root.classList.remove('eblr-on')
    // (the keys walk again)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
}
