// The ladder inside the Arena doors' own screen: one button in its head turns the doors into the four tiers and back.
// It goes with that screen; nothing of it is anywhere else.
import { stampSvg } from '../../art/faction-crests.ts'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import {
  BOUTS, TIERS, boutName, challengers, hasTrophy, isChampion, isOpen, isWon, medalName, nextBout, skillName, stakes, stepBout,
  type Bout, type Won,
} from './rules.ts'

const MEDAL = '<svg class="eblt-medal" viewBox="0 0 16 20" aria-hidden="true"><path d="M4 0h3l1 5 1-5h3l-2 8H6z"/><circle cx="8" cy="13" r="6"/></svg>'
const LOCK = '<svg class="eblt-lock" viewBox="0 0 16 20" aria-hidden="true"><path d="M4 9V6a4 4 0 0 1 8 0v3h1v9H3V9zm2 0h4V6a2 2 0 0 0-4 0z"/></svg>'
const CUP = '<svg class="eblt-cup" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12v2h4c0 5-2 7-5 7.5A6 6 0 0 1 13 15v3h4v3H7v-3h4v-3a6 6 0 0 1-4-3.5C4 11 2 9 2 4h4zm0 4H4c.2 1.7 1 2.9 2.3 3.4zm12 0-.3 3.4C19 8.9 19.8 7.7 20 6z"/></svg>'

export interface BoardHost {
  won(): Won
  /** The player's own faction. */
  own(): FactionId
  fight(b: Bout): void
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  if (e instanceof HTMLButtonElement) e.type = 'button'
  return e
}

export class Board {
  readonly root: HTMLElement
  on = false
  private readonly host: BoardHost
  private readonly title: HTMLElement
  private readonly back: HTMLElement
  private readonly doors: HTMLButtonElement[]
  private readonly toggle = make('button', 'ebag-back eblt-toggle')
  private readonly body = make('div', 'eblt-board')
  private readonly tiers = new Map<FactionId, HTMLElement>()
  private readonly bouts = new Map<Bout, HTMLButtonElement>()
  private readonly head = make('h3', 'eblt-head')
  private readonly names = make('p', 'eblt-names')
  private readonly line = make('p', 'eblt-line')
  private readonly note = make('p', 'eblt-note')
  private readonly go = make('button', 'eblt-go')
  private readonly heading: string
  private pick: Bout = BOUTS[0]
  /** the door that was picked before the ladder was opened */
  private door = 0

  constructor(root: HTMLElement, host: BoardHost) {
    this.root = root
    this.host = host
    this.title = root.querySelector('.ebag-head h2')!
    this.back = root.querySelector('.ebag-back')!
    this.doors = [...root.querySelectorAll<HTMLButtonElement>('.ebag-door')]
    this.heading = this.title.textContent ?? ''

    const list = make('div', 'eblt-tiers')
    list.setAttribute('role', 'radiogroup')
    list.setAttribute('aria-label', 'Bout')
    for (const t of TIERS) {
      const tier = make('div', 'eblt-tier')
      tier.style.setProperty('--l', FACTION_TOKENS[t.house].hud.accent)
      const house = make('div', 'eblt-house')
      house.innerHTML = `${stampSvg(t.house)}<b>${FACTION_NAMES[t.house]}</b><span>${skillName(t)}</span>${CUP}`
      const row = make('div', 'eblt-bouts')
      for (const b of BOUTS.filter((x) => x.tier === t)) {
        const at = make('button', `eblt-bout ${b.medal}`)
        at.dataset.bout = b.id
        at.setAttribute('role', 'radio')
        at.innerHTML = `${MEDAL}${LOCK}<span>${b.mode}</span>`
        at.addEventListener('click', () => this.choose(b))
        row.append(at)
        this.bouts.set(b, at)
      }
      tier.append(house, row)
      list.append(tier)
      this.tiers.set(t.house, tier)
    }
    const card = make('div', 'eblt-card')
    const say = make('div', 'eblt-say')
    say.setAttribute('aria-live', 'polite')
    say.append(this.head, this.names, this.line, this.note)
    card.append(say, this.go)
    this.body.append(list, card)
    this.toggle.addEventListener('click', () => (this.on ? this.close() : this.open()))
    this.go.addEventListener('click', () => {
      if (isOpen(this.host.won(), this.pick)) this.host.fight(this.pick)
    })
    root.classList.add('eblt-in')
    // (last in the page's order: the first `.ebag-back` stays the way back to the base)
    this.title.parentElement!.append(this.toggle)
    root.append(this.body)
    this.label()
  }

  get isVisible(): boolean {
    return !this.root.hidden && this.root.isConnected
  }

  open(): void {
    if (this.on) return
    this.on = true
    this.door = Math.max(0, this.doors.findIndex((d) => d.getAttribute('aria-checked') === 'true'))
    // (Enter reaches the team modes' door before it reaches us: at the 1v1 door it lets it pass)
    this.doors[0]?.click()
    this.root.classList.add('eblt-on')
    this.root.scrollTop = 0
    this.pick = nextBout(this.host.won()) ?? BOUTS[BOUTS.length - 1]
    this.draw()
    this.bouts.get(this.pick)?.focus({ preventScroll: true })
  }

  /** The doors again, as they were. */
  close(): void {
    if (!this.on) return
    this.on = false
    this.root.classList.remove('eblt-on')
    this.doors[this.door]?.click()
    this.label()
    if (this.isVisible) this.toggle.focus({ preventScroll: true })
  }

  /** The words in the head; also when the screen comes up, for a medal may have been won since. */
  label(): void {
    const won = this.host.won()
    this.title.textContent = !this.on ? this.heading : isChampion(won) ? 'Champion of the Arena' : 'Championship'
    this.toggle.textContent = this.on ? 'All doors' : `Championship ${won.length}/${BOUTS.length}`
  }

  private choose(b: Bout): void {
    this.pick = b
    this.draw()
  }

  private draw(): void {
    const won = this.host.won()
    this.label()
    for (const [house, e] of this.tiers) e.classList.toggle('won', hasTrophy(won, house))
    for (const [b, e] of this.bouts) {
      const state = isWon(won, b) ? 'won' : isOpen(won, b) ? 'open' : 'locked'
      e.dataset.state = state
      e.setAttribute('aria-checked', String(b === this.pick))
      e.setAttribute('aria-label', `${boutName(b)}, ${state === 'won' ? `${medalName(b.medal)} won` : state}`)
      e.tabIndex = b === this.pick ? 0 : -1
    }
    const own = this.host.own()
    const c = challengers(this.pick, own)
    const { house } = this.pick.tier
    this.body.style.setProperty('--l', FACTION_TOKENS[house].hud.accent)
    this.body.style.setProperty('--foe', FACTION_TOKENS[c.foe].hud.accent)
    this.head.textContent = `${boutName(this.pick)}, ${skillName(this.pick.tier)}`
    this.names.textContent = c.names
    this.line.textContent = `\u201c${c.line}\u201d`
    const guest = c.foe === house ? '' : `${FACTION_NAMES[house]} does not fight its own: ${FACTION_NAMES[c.foe]} stands in. `
    this.note.textContent = guest + stakes(won, this.pick)
    const open = isOpen(won, this.pick)
    this.go.textContent = open ? 'Challenge' : 'Locked'
    this.go.setAttribute('aria-disabled', String(!open))
  }

  /** A key while the screen is up, before its own keys see it. */
  key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const focus = document.activeElement
    const stop = (): void => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    if (!this.on) {
      // the screen's own Tab goes round its four stops; ours comes after the last of them
      if (e.key === 'Tab' && (focus === this.toggle || focus === this.back) && e.shiftKey === (focus === this.toggle)) {
        stop()
        ;(focus === this.toggle ? this.back : this.toggle).focus()
      } else if (e.key === 'Tab' && focus === this.toggle) {
        stop()
        this.doors.find((d) => d.tabIndex === 0)?.focus()
      } else if (focus === this.toggle && (e.key === 'Enter' || e.key === ' ')) this.press(e)
      return
    }
    if (e.key === 'Escape') {
      stop()
      if (!e.repeat) this.close()
    } else if (e.key === 'Tab') {
      stop()
      const stops = [this.bouts.get(this.pick)!, this.go, this.back, this.toggle]
      const at = stops.indexOf(focus as HTMLButtonElement)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (/^Arrow/.test(e.key)) {
      stop()
      this.choose(stepBout(this.pick, e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1))
      this.bouts.get(this.pick)?.focus()
    } else if (e.key === 'Enter' && !(focus === this.go || focus === this.back || focus === this.toggle)) {
      stop()
      if (!e.repeat) this.go.click()
    } else this.press(e)
  }

  /** The button that has the focus is pressed by the browser; nobody else gets the key. */
  private press(e: KeyboardEvent): void {
    if (e.repeat) e.preventDefault()
    e.stopImmediatePropagation()
  }

  dispose(): void {
    this.close()
    this.root.classList.remove('eblt-in')
    this.toggle.remove()
    this.body.remove()
  }
}
