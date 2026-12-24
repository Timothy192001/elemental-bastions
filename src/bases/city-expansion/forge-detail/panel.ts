// The Forge panel: a sheet at the side of the screen, so that the plinth with the chosen piece stays in sight. Choose a
// piece, see it as it is or as its next tier would be, pick a design, and pay for it in Gold and Essence. It decides
// nothing: orders go to `onOrder`, and it draws whatever the host's bench holds afterwards.
import type { StatId } from '../../core/index.ts'
import { DESIGNS, DESIGN_IDS, SLOTS, itemStats, quote, type Blueprint, type ForgeQuote, type ForgeTab } from '../../blacksmith/index.ts'
import { FACTION_INFO, STATS } from '../../factions/picker/index.ts'
import { MAX_TIER, blueprintById, blueprintsFor, raiseOrder, refusalText, tierName, type Bench, type DesignId, type ForgeOrder, type OrderResult, type SlotId } from './bench.ts'
import { addStyles } from './styles.ts'

export interface ForgePanelProps {
  read(): Bench
  onOrder(order: ForgeOrder): OrderResult
  /** The plinth should show this piece at this tier. */
  onShow(slot: SlotId, tier: number): void
  onClose(): void
  parent: HTMLElement
}

const TABS: readonly { id: ForgeTab; label: string }[] = [{ id: 'hero', label: 'Hero' }, { id: 'army', label: 'Army' }, { id: 'gadgets', label: 'Gadgets' }]

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export class ForgePanel {
  private readonly p: ForgePanelProps
  private readonly root: HTMLElement
  private readonly said: HTMLElement
  private readonly content: HTMLElement
  private chosen = ''
  private design: DesignId = 'even'
  /** Look at the piece as it is, or as the next tier would be. */
  private ahead = true
  private opened = false
  private back: HTMLElement | null = null
  private drawn = ''

  constructor(p: ForgePanelProps) {
    this.p = p
    addStyles()
    this.root = make('div', 'ebfd-root')
    this.root.hidden = true
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Forge')
    this.content = make('div', '')
    this.content.style.display = 'contents'
    this.said = make('div', 'ebfd-said')
    this.said.setAttribute('aria-live', 'polite')
    this.root.append(this.content, this.said)
    // nothing done on the sheet reaches the game behind it
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'click', 'wheel'] as const) {
      this.root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    }
    p.parent.append(this.root)
  }

  get isOpen(): boolean {
    return this.opened
  }

  open(slot?: SlotId): void {
    const b = this.p.read()
    const id = slot ? `${b.faction}-${slot}` : this.chosen
    if (!this.opened) {
      this.opened = true
      this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null
      document.addEventListener('keydown', this.onKey, true)
      document.addEventListener('keyup', this.onKeyUp, true)
      document.exitPointerLock?.()
    }
    this.root.hidden = false
    this.root.style.setProperty('--ebfd-c', FACTION_INFO[b.faction].color)
    this.pick(blueprintById(id)?.faction === b.faction ? id : `${b.faction}-hero-weapon`)
    this.root.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }

  close(): void {
    if (!this.opened) return
    this.opened = false
    this.root.hidden = true
    document.removeEventListener('keydown', this.onKey, true)
    document.removeEventListener('keyup', this.onKeyUp, true)
    if (this.back?.isConnected) this.back.focus({ preventScroll: true })
    this.back = null
    this.p.onClose()
  }

  dispose(): void {
    if (this.opened) this.close()
    this.root.remove()
  }

  /** The host's bench may have changed by itself (gold came in): draw it again if so. */
  refresh(): void {
    if (this.opened && this.drawn !== this.mark()) this.draw()
  }

  private mark(): string {
    const b = this.p.read()
    return `${b.level} ${b.resources.gold} ${b.resources.essence} ${JSON.stringify(b.items)} ${this.chosen} ${this.design} ${this.ahead}`
  }

  private readonly onKeyUp = (e: KeyboardEvent): void => e.stopPropagation()

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.close()
      return
    }
    // (typing on the sheet moves nobody about)
    e.stopImmediatePropagation()
    if (e.key === 'Tab') {
      const all = [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled)')]
      const at = all.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
      return
    }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const row = (document.activeElement as HTMLElement | null)?.closest('.ebfd-tabs,.ebfd-pieces,.ebfd-designs,.ebfd-look')
    if (!step || !row) return
    e.preventDefault()
    const all = [...row.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const next = all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]
    next?.click()
    next?.focus()
    if (next?.dataset.key) this.focus(next.dataset.key)
  }

  private focus(key: string): void {
    this.root.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true })
  }

  private pick(id: string): void {
    const b = this.p.read()
    this.chosen = id
    this.design = b.items[id]?.design ?? 'even'
    this.ahead = !b.items[id]?.tier
    this.show()
  }

  /** Puts the chosen piece on the plinth and draws the sheet. */
  private show(): void {
    const b = this.p.read()
    const blueprint = blueprintById(this.chosen)
    if (!blueprint) return
    const tier = b.items[this.chosen]?.tier ?? 0
    this.p.onShow(blueprint.slot, Math.max(1, Math.min(MAX_TIER, this.ahead ? tier + 1 : tier)))
    this.draw()
  }

  private order(o: ForgeOrder, name: string): void {
    const r = this.p.onOrder(o)
    if (!r.ok) {
      this.said.textContent = refusalText(r.refusal, 0)
      this.draw()
      return
    }
    // look at what was made, not at what could come next
    this.ahead = false
    this.show()
    this.said.textContent = `${name}: ${tierName(r.tier)}, ${DESIGNS[o.design].name}`
  }

  private button(cls: string, text: string, key: string, press: () => void): HTMLButtonElement {
    const b = make('button', cls, text)
    b.type = 'button'
    b.dataset.key = key
    b.addEventListener('click', press)
    return b
  }

  private draw(): void {
    const at = this.p.read()
    const b = blueprintById(this.chosen)
    if (!b) return
    this.drawn = this.mark()
    const held = (document.activeElement as HTMLElement | null)?.dataset?.key
    const scroll = this.root.querySelector('.ebfd-body')?.scrollTop ?? 0
    const have = at.items[b.id]
    const tier = have?.tier ?? 0

    const head = make('div', 'ebfd-head')
    const title = make('h2', '', 'Forge')
    title.append(make('small', '', `Workshop level ${at.level}`))
    const purse = make('div', 'ebfd-purse')
    purse.append(make('span', 'ebfd-gold', `${at.resources.gold.toLocaleString('en-US')} gold`), make('span', 'ebfd-essence', `${at.resources.essence.toLocaleString('en-US')} essence`))
    head.append(title, purse, this.button('ebfd-close', 'Close', 'close', () => this.close()))

    const tabs = make('div', 'ebfd-tabs')
    tabs.setAttribute('role', 'tablist')
    const tab = SLOTS[b.slot].tab
    for (const t of TABS) {
      const e = this.button('ebfd-tab', t.label, `tab-${t.id}`, () => this.pick(blueprintsFor(at.faction, t.id)[0].id))
      e.setAttribute('role', 'tab')
      e.setAttribute('aria-selected', String(t.id === tab))
      tabs.append(e)
    }

    const pieces = make('div', 'ebfd-pieces')
    for (const one of blueprintsFor(at.faction, tab)) {
      const e = this.button('ebfd-piece', '', `piece-${one.id}`, () => this.pick(one.id))
      e.setAttribute('aria-pressed', String(one.id === b.id))
      const made = at.items[one.id]?.tier ?? 0
      const pips = make('span', 'ebfd-pips')
      pips.setAttribute('role', 'img')
      pips.setAttribute('aria-label', made ? `Tier ${made} of ${MAX_TIER}` : 'Not made yet')
      for (let i = 0; i < MAX_TIER; i++) pips.append(make('i', i < made ? 'on' : ''))
      e.append(make('span', '', one.name), pips)
      pieces.append(e)
    }

    const raise = raiseOrder(at, b.id, this.design)
    const q = quote(at, raise)
    const body = make('div', 'ebfd-body')
    body.append(this.titleOf(b, tier, q.result.tier), make('p', 'ebfd-lore', b.lore), this.stats(b, tier, have?.design ?? 'even', this.ahead ? q.result.tier : tier), this.designs(tier))

    const foot = make('div', 'ebfd-foot')
    const label = tier === 0 ? `Forge ${tierName(1)}` : tier < MAX_TIER ? `Raise to ${tierName(q.result.tier)}` : 'Finished'
    foot.append(this.orderButton('ebfd-forge', label, 'forge', q, at, () => this.order(raise, b.name)))
    if (tier > 0 && have.design !== this.design) {
      const o: ForgeOrder = { action: 'reshape', blueprint: b.id, design: this.design }
      foot.append(this.orderButton('ebfd-reshape', 'Reshape', 'reshape', quote(at, o), at, () => this.order(o, b.name)))
    }
    this.content.replaceChildren(head, tabs, pieces, body, foot)
    body.scrollTop = scroll
    if (held && this.opened) {
      this.focus(held)
      // (its button is gone or shut: stay on the sheet)
      if (!this.root.contains(document.activeElement)) this.focus(`piece-${b.id}`)
    }
  }

  private titleOf(b: Blueprint, tier: number, next: number): HTMLElement {
    const row = make('div', 'ebfd-title')
    const words = make('div', '')
    const line = make('p', '')
    line.append(make('b', '', tier ? tierName(tier) : 'Not made yet'), ` ${SLOTS[b.slot].label.toLowerCase()}`)
    words.append(make('h3', '', b.name), line)
    row.append(words)
    if (tier > 0 && tier < MAX_TIER) {
      const look = make('div', 'ebfd-look')
      look.setAttribute('role', 'group')
      look.setAttribute('aria-label', 'On the plinth')
      for (const [ahead, text] of [[false, 'Yours'], [true, tierName(next)]] as const) {
        const e = this.button('', text, `look-${ahead}`, () => {
          this.ahead = ahead
          this.show()
        })
        e.setAttribute('aria-pressed', String(this.ahead === ahead))
        look.append(e)
      }
      row.append(look)
    }
    return row
  }

  private stats(b: Blueprint, tier: number, design: DesignId, shown: number): HTMLElement {
    const box = make('div', 'ebfd-stats')
    const now = itemStats(b, tier, design)
    const then = itemStats(b, shown, this.design)
    for (const s of STATS) {
      const id: StatId = s.key
      if (!now[id] && !then[id]) continue
      const row = make('div', '')
      const value = make('span', '')
      value.append(`+${now[id]}`)
      if (then[id] !== now[id]) value.append(' → ', make('b', then[id] > now[id] ? 'up' : 'down', `+${then[id]}`))
      row.append(make('span', '', s.label), value)
      box.append(row)
    }
    return box
  }

  private designs(tier: number): HTMLElement {
    const row = make('div', 'ebfd-designs')
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', 'Design')
    for (const id of DESIGN_IDS) {
      const e = this.button('ebfd-design', DESIGNS[id].name, `design-${id}`, () => {
        this.design = id
        this.draw()
      })
      e.setAttribute('aria-pressed', String(id === this.design))
      const { toward } = DESIGNS[id]
      e.title = toward ? `Leans toward ${toward}` : tier ? 'As the blueprint has it' : 'The blueprint’s own balance'
      row.append(e)
    }
    return row
  }

  private orderButton(cls: string, label: string, key: string, q: ForgeQuote, at: Bench, press: () => void): HTMLButtonElement {
    const b = this.button(cls, label, key, press)
    b.disabled = q.refusal !== null
    if (q.refusal && q.refusal !== 'gold' && q.refusal !== 'essence') {
      if (q.refusal !== 'top-tier') b.append(make('span', '', refusalText(q.refusal, q.result.tier)))
      return b
    }
    const price = make('span', '')
    price.append(
      make('i', at.resources.gold < q.cost.gold ? 'short' : 'ebfd-gold', `${q.cost.gold.toLocaleString('en-US')} gold`), '  ',
      make('i', at.resources.essence < q.cost.essence ? 'short' : 'ebfd-essence', `${q.cost.essence} essence`),
    )
    for (const i of price.querySelectorAll('i')) i.style.fontStyle = 'normal'
    b.append(price)
    return b
  }
}
