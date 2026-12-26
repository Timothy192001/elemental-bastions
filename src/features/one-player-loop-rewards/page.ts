// What of it is on the page: the report on coming home (it goes by itself), and inside the base's own screen a stone
// cell in its bar and the barracks wings among its upgrades. Nothing stays on any HUD. CSS prefix ebhr-.
import { FACTION_COLORS } from '../../bases/core/index.ts'
import { HOUSING, baseLevel, type Profile } from '../../bases/integration/stage2/profile.ts'
import { shortNumber } from '../../bases/ui/progress-hud/index.ts'
import { buildWing, changeWords, holdings, wingCost } from './rules.ts'
import { changeProfile, type Report } from './save.ts'

/** How long the report stays (drawn seconds). */
const STAYS = 9
/** Milliseconds after a wing was paid for in which the button takes no other press: a second tap of the same finger. */
const TWICE = 450

const CSS = `
.ebhr-card{position:fixed;z-index:60;left:50%;top:calc(max(8px,env(safe-area-inset-top)) + 56px);transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(440px,calc(100vw - 24px));padding:9px 16px 10px;
  border:1px solid var(--c);border-radius:12px;background:rgba(20,17,14,.95);color:#f3e6c8;font:400 13px/1.35 "Avenir Next","Segoe UI",sans-serif;text-align:center;pointer-events:none;text-wrap:balance;transition:opacity .4s}
.ebhr-card.gone{opacity:0}
/* (the new player's guide has the same place: it waits these few seconds) */
body:has(.ebhr-card:not([hidden])) .ebgd-hint{visibility:hidden}
.ebhr-card b{display:block;font:600 17px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebhr-card strong{display:block;margin:3px 0;color:#ffd98a;font-size:14px}
.ebhr-card i{font-style:normal;white-space:nowrap}
.ebhr-card span{color:#d3c7ac}
@media (max-width:640px){.ebst-root .ebph-bar:has(.ebhr-stone){grid-template-columns:repeat(4,minmax(0,1fr))}
  .ebst-root .ebph-bar:has(.ebhr-stone) .ebph-cell{padding:0 6px;gap:5px;border-top:0;border-left:1px solid rgba(243,230,200,.12)}
  .ebst-root .ebph-bar:has(.ebhr-stone) .ebph-cell:nth-child(n+5){border-top:1px solid rgba(243,230,200,.12)}
  .ebst-root .ebph-bar:has(.ebhr-stone) .ebph-cell:nth-child(4n+1){border-left:0}
  .ebst-root .ebph-bar:has(.ebhr-stone) svg{width:18px;height:18px}}
@media (min-width:641px) and (max-width:900px){.ebst-root .ebph-bar:has(.ebhr-stone) .ebph-cell{padding:0 8px}}
`

export function addStyles(): () => void {
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

const make = (tag: string, cls: string, text = ''): HTMLElement => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.textContent = text
  return e
}

/** "490 gold, 90 essence, 30 stone. Army 4 of 22. Base level 1." */
export function standing(p: Profile, f: Report['faction']): string {
  const h = holdings(p, f)
  const n = (v: number): string => v.toLocaleString('en-US')
  return `${n(h.gold)} gold, ${n(h.essence)} essence, ${n(h.stone)} stone. Army ${n(h.army)} of ${n(h.cap)}. Base level ${baseLevel(p)}.`
}

let up: HTMLElement | null = null
let hide: (() => void) | null = null
let step: ((dt: number) => void) | null = null

/** The report, below whatever bar is at the top of the page. */
export function showReport(r: Report, p: Profile, under: Element | null): void {
  hide?.()
  const card = make('div', 'ebhr-card')
  card.setAttribute('role', 'status')
  card.style.setProperty('--c', `#${FACTION_COLORS[r.faction].accent.toString(16).padStart(6, '0')}`)
  const bottom = under?.getBoundingClientRect().bottom ?? 0
  if (bottom > 0 && bottom < innerHeight / 2) card.style.top = `${Math.round(bottom + 8)}px`
  const gains = make('strong', '')
  // (a line breaks between two gains, never between a number and what it counts)
  changeWords(r.gained).forEach((w, i, all) => gains.append(...(i ? [' '] : []), make('i', '', i < all.length - 1 ? `${w} ·` : w)))
  card.append(make('b', '', r.title), gains, make('span', '', `Your base now: ${standing(p, r.faction)}`))
  document.body.append(card)
  up = card
  let left = STAYS
  let going = false
  step = (dt) => {
    if (card.hidden) return
    left -= dt
    if (left < 0.4 && !going) {
      going = true
      card.classList.add('gone')
    }
    if (left <= 0) hide?.()
  }
  hide = () => {
    step = up = null
    card.remove()
    hide = null
  }
}

export const hideReport = (): void => hide?.()

export const reportUp = (): boolean => !!up

/** Out of a dialog's way, and back after it with the time it had left. */
export function asideReport(on: boolean): void {
  if (up && up.hidden !== on) up.hidden = on
}

/** Every frame: it goes by itself, by what has been drawn (the city's first pictures can take seconds on a phone). */
export const stepReport = (dt: number): void => step?.(dt)

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 13h8v7H3zM13 13h8v7h-8zM8 5h8v8H8z"/></svg>'

/** Stone and wings on the base's own screen. That screen draws itself anew whenever something changed, and ours with it. */
export class BaseParts {
  private root: HTMLElement | null = null
  private readonly eye = new MutationObserver(() => this.draw())
  private readonly read: () => Profile
  private stone = -1
  private paid = -Infinity

  constructor(read: () => Profile) {
    this.read = read
  }

  /** A few times a second while that screen is open. */
  look(): void {
    const root = document.querySelector<HTMLElement>('.ebst-root:not([hidden])')
    const main = root?.querySelector('.ebst-main')
    if (!root || !main) return
    if (root !== this.root) {
      this.eye.disconnect()
      this.root = root
      this.eye.observe(main, { childList: true })
    }
    this.draw()
  }

  private draw(): void {
    const { root } = this
    if (!root) return
    const p = this.read()
    const fresh = p.stone !== this.stone
    this.stone = p.stone
    const after = root.querySelector('.ebph-essence')
    let cell = root.querySelector<HTMLElement>('.ebhr-stone')
    if (after && (!cell || fresh)) {
      if (!cell) {
        cell = make('div', 'ebph-cell ebhr-stone')
        cell.setAttribute('role', 'img')
        cell.style.setProperty('--c', '#b9b2a4')
        cell.innerHTML = `${ICON}<span class="ebph-text"><span class="ebph-line"><span class="ebph-value"></span></span><span class="ebph-label">Stone</span></span>`
        after.after(cell)
      }
      cell.setAttribute('aria-label', `Stone: ${p.stone}`)
      cell.querySelector('.ebph-value')!.textContent = shortNumber(p.stone)
    }
    const grid = root.querySelector('[role="tab"][aria-selected="true"]')?.textContent === 'Upgrades' ? root.querySelector('.ebst-main .ebst-grid') : null
    const card = root.querySelector('.ebhr-wings')
    if (!grid || (card && !fresh)) return
    const next = this.wings(p)
    const focused = card?.contains(document.activeElement)
    if (card) card.replaceWith(next)
    else grid.append(next)
    const button = next.querySelector('button')
    if (focused && button) (button.disabled ? root.querySelector<HTMLElement>('.ebst-main') : button)?.focus({ preventScroll: true })
  }

  private wings(p: Profile): HTMLElement {
    const { wings, beds } = p.housing
    const cost = wingCost(p)
    const card = make('article', 'ebst-card ebhr-wings')
    card.append(
      make('b', '', `Barracks wings, ${wings} of ${HOUSING.mostWings}`),
      make('p', '', `Now ${wings * HOUSING.perWing + beds} more army cap: ${wings * HOUSING.perWing} from wings, ${beds} of ${HOUSING.mostBeds} from sieges won.`),
      make('p', '', cost === null ? 'Every wing stands.' : `The next wing holds ${HOUSING.perWing} more soldiers. Stone comes from the Arena, attacks and defenses.`),
    )
    if (cost !== null) {
      const row = make('div', 'ebst-row')
      const b = make('button', 'ebst-do', 'Build') as HTMLButtonElement
      b.type = 'button'
      b.disabled = p.stone < cost
      b.addEventListener('click', () => {
        if (performance.now() - this.paid < TWICE) return
        if (changeProfile(buildWing)) this.paid = performance.now()
        this.draw()
      })
      row.append(make('span', '', `${cost} stone`), b)
      card.append(row)
    }
    return card
  }

  dispose(): void {
    this.eye.disconnect()
    for (const e of document.querySelectorAll('.ebhr-stone,.ebhr-wings')) e.remove()
    this.root = null
  }
}
