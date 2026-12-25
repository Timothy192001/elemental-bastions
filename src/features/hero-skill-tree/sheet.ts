// The skill tree's page: a tab a faction, a column a branch, and below them the skill that is chosen, with its button.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import {
  BRANCHES, BRANCH_NAMES, COSTS, PAY_LINE, TIERS, TREES, describe, pointsLeft, skillState, spentOn, takeBack, unlock, type Branch, type Mastery,
} from './rules.ts'
import type { Saved } from './store.ts'

export interface SheetHost {
  load(): Saved
  /** what went wrong, for the player, or null */
  change(slot: string, change: (m: Mastery) => Mastery): string | null
  /** the page is gone */
  closed(): void
}

const TABS: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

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

export const points = (n: number): string => `${n} point${n === 1 ? '' : 's'}`

interface Tile { branch: Branch; tier: number; el: HTMLButtonElement; note: HTMLElement; name: Text }

export class SkillSheet {
  private readonly host: SheetHost
  private readonly root = make('div', 'ebsk')
  private readonly sum = make('small')
  private readonly tabs: HTMLButtonElement[]
  private readonly counts = {} as Record<Branch, HTMLElement>
  private readonly tiles: Tile[] = []
  private readonly words = make('p')
  private readonly reset: HTMLButtonElement
  private readonly go: HTMLButtonElement
  private readonly back = document.activeElement
  private faction: FactionId
  private at: Tile
  private problem: string | null = null

  constructor(host: SheetHost, faction: FactionId) {
    this.host = host
    this.faction = faction
    const { root } = this
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Elemental mastery')
    const head = make('h2', '', 'Elemental mastery')
    head.append(this.sum)
    const row = make('div', 'ebsk-tabs')
    row.setAttribute('role', 'tablist')
    this.tabs = TABS.map((f) => {
      const b = button('', FACTION_NAMES[f], () => this.turn(f))
      b.setAttribute('role', 'tab')
      b.style.setProperty('--f', FACTION_TOKENS[f].hud.accent)
      row.append(b)
      return b
    })
    const tree = make('div', 'ebsk-tree')
    for (const branch of BRANCHES) {
      const col = make('div', 'ebsk-branch')
      const h = make('h3', '', BRANCH_NAMES[branch])
      h.append((this.counts[branch] = make('span')))
      col.append(h)
      for (let tier = 0; tier < TIERS; tier++) {
        const name = document.createTextNode('')
        const note = make('small')
        const tile: Tile = { branch, tier, name, note, el: button('ebsk-skill', '', () => this.choose(tile)) }
        tile.el.append(name, note)
        col.append(tile.el)
        this.tiles.push(tile)
      }
      tree.append(col)
    }
    this.at = this.tiles[0]
    this.words.setAttribute('aria-live', 'polite')
    this.reset = button('ebsk-reset', 'Take back', () => this.change((m) => takeBack(m, this.faction)))
    this.go = button('ebsk-go', '', () => {
      const { branch, tier } = this.at
      this.change((m) => unlock(m, this.faction, branch, tier))
    })
    const foot = make('div', 'ebsk-foot')
    foot.append(this.words, this.reset, this.go)
    const panel = make('section')
    panel.append(head, row, button('ebsk-close', 'Close', () => this.close()), tree, foot)
    root.append(panel)
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close()
    })
    // (nothing of it is a press or a turn in the menu under it)
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'wheel'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    document.body.append(root)
    addEventListener('keydown', this.key, true)
    this.turn(faction)
    this.at.el.focus({ preventScroll: true })
  }

  /** Another faction's tree, at the first skill that can be unlocked. */
  private turn(f: FactionId): void {
    this.faction = f
    this.problem = null
    const { mastery } = this.host.load()
    const find = (...states: string[]): Tile | undefined => this.tiles.find((t) => states.includes(skillState(mastery, f, t.branch, t.tier)))
    this.at = find('open') ?? find('dear') ?? this.tiles[0]
    this.paint()
  }

  private choose(t: Tile): void {
    this.at = t
    this.problem = null
    this.paint()
  }

  private change(change: (m: Mastery) => Mastery): void {
    this.problem = this.host.change(this.host.load().slot, change)
    this.paint()
    // (its button may be off now: the keys go on from the skill)
    this.at.el.focus({ preventScroll: true })
  }

  paint(): void {
    const { faction, at } = this
    const { name, mastery: m } = this.host.load()
    const left = pointsLeft(m)
    this.sum.replaceChildren(make('b', '', `${left} victory point${left === 1 ? '' : 's'}`), ` · ${name}`)
    this.root.style.setProperty('--f', FACTION_TOKENS[faction].hud.accent)
    this.tabs.forEach((b, i) => b.setAttribute('aria-selected', String(TABS[i] === faction)))
    for (const b of BRANCHES) this.counts[b].textContent = `${m.trees[faction][b]}/${TIERS}`
    for (const t of this.tiles) {
      const state = skillState(m, faction, t.branch, t.tier)
      t.name.data = TREES[faction][t.branch][t.tier].name
      t.note.textContent = state === 'learned' ? '\u2713 Learned' : state === 'locked' ? 'Locked' : points(COSTS[t.tier])
      t.el.dataset.state = state
      t.el.setAttribute('aria-pressed', String(t === at))
    }
    const skills = TREES[faction][at.branch]
    const skill = skills[at.tier]
    const state = skillState(m, faction, at.branch, at.tier)
    const cost = COSTS[at.tier]
    const why = this.problem ?? (state === 'locked' ? `Needs ${skills[at.tier - 1].name} first.` : state === 'dear' ? PAY_LINE : `Works whenever you play ${FACTION_NAMES[faction]} (in Trial 2 only health does).`)
    this.words.replaceChildren(make('b', '', skill.name), describe(skill.gives), make('small', '', why))
    this.go.disabled = state !== 'open'
    this.go.textContent = state === 'learned' ? 'Learned' : state === 'locked' ? 'Locked' : state === 'dear' ? `Needs ${cost - left} more` : `Unlock: ${points(cost)}`
    this.reset.disabled = !spentOn(m, faction)
  }

  /** All keys are the page's while it is open; Tab and the arrows stay in it. */
  private readonly key = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
      return
    }
    const here = document.activeElement
    const tile = this.tiles.findIndex((t) => t.el === here)
    const tab = this.tabs.indexOf(here as HTMLButtonElement)
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0]
    if (e.key !== 'Tab' && !dx && !dy) return
    e.preventDefault()
    if (tile >= 0 && (dx || dy)) {
      const { tier } = this.tiles[tile]
      const col = Math.floor(tile / TIERS) + dx
      const row = tier + dy
      if (col >= 0 && col < BRANCHES.length && row >= 0 && row < TIERS) return this.tiles[col * TIERS + row].el.focus()
      if (dx) return
      return (row < 0 ? this.tabs[TABS.indexOf(this.faction)] : this.go.disabled ? this.at.el : this.go).focus()
    }
    if (tab >= 0 && dx) return this.tabs[(tab + dx + TABS.length) % TABS.length].focus()
    if (tab >= 0 && dy > 0) return this.at.el.focus()
    const all = [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : dx || dy
    all[(Math.max(0, all.indexOf(here as HTMLButtonElement)) + step + all.length) % all.length].focus()
  }

  close(): void {
    if (!this.root.isConnected) return
    removeEventListener('keydown', this.key, true)
    this.root.remove()
    this.host.closed()
    if (this.back instanceof HTMLElement && this.back.isConnected) this.back.focus({ preventScroll: true })
  }
}
