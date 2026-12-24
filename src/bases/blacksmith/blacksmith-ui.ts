// The Blacksmith's screen: three tabs, a card for each blueprint, and the chosen piece with its design, what it
// changes and what it costs. It decides nothing and stores nothing: an order goes to `onForge`, and the host
// answers with the bench as it is afterwards.
import type { StatId } from '../core/index.ts'
import { FACTION_INFO, STATS, emblemSvg } from '../factions/picker/index.ts'
import {
  CAP, DESIGNS, DESIGN_IDS, MAX_TIER, SLOTS, TIER_NAMES, blueprintsFor, gearStats, itemStats, quote, rawGearStats,
  type Bench, type Blueprint, type DesignId, type ForgeOrder, type ForgeRefusal, type ForgeTab, type GearKind,
} from './blacksmith.ts'
import { addStyles } from './styles.ts'

export interface BlacksmithProps {
  /** Forge pressed, on an order that can be paid. Usually `(order, bench) => forge(bench, order)` plus saving it.
   *  Return the new bench to show it, or nothing and call `update` later. */
  onForge: (order: ForgeOrder, bench: Bench) => Bench | void
  onClose?: () => void
  /** Where the overlay goes; the page's body by default. */
  parent?: HTMLElement
}

export interface Blacksmith {
  open(bench: Bench, tab?: ForgeTab): void
  /** The bench changed (paid, forged, gold came in): draw it again. */
  update(bench: Bench): void
  close(): void
  readonly isOpen: boolean
  /** Takes the overlay off the page for good. */
  destroy(): void
}

const TABS: readonly { id: ForgeTab; label: string }[] = [
  { id: 'hero', label: 'Hero Gear' },
  { id: 'army', label: 'Army Weapons' },
  { id: 'gadgets', label: 'Gadgets' },
]

const ICONS: Record<GearKind, string> = {
  weapon: '<path d="M38 6h4v4L20 32l-4-4ZM11 27l10 10M15 33l-8 8"/>',
  armor: '<path d="M24 5 41 11v12c0 10-7 17-17 20C14 40 7 33 7 23V11ZM24 13v22M14 22h20"/>',
  gadget: '<circle cx="24" cy="24" r="8"/><path d="M24 5v7M24 36v7M5 24h7M36 24h7M11 11l5 5M32 32l5 5M37 11l-5 5M16 32l-5 5"/>',
}

const icon = (k: GearKind): string =>
  `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, key: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.dataset.key = key
  b.addEventListener('click', press)
  return b
}

function refusalText(why: ForgeRefusal, tier: number): string {
  switch (why) {
    case 'workshop-level': return `Needs Workshop level ${tier}`
    case 'gold': return 'Not enough gold'
    case 'essence': return 'Not enough essence'
    case 'top-tier': return 'Highest tier reached'
    default: return 'Not available'
  }
}

export function createBlacksmith(props: BlacksmithProps): Blacksmith {
  addStyles(document)
  let bench: Bench | null = null
  let isOpen = false
  let tab: ForgeTab = 'hero'
  let chosen = ''
  let design: DesignId = 'even'
  let returnFocus: HTMLElement | null = null

  const root = make('div', 'ebbs-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Blacksmith')
  const head = make('div', 'ebbs-head')
  const crest = make('span', 'ebbs-crest')
  const title = make('div', 'ebbs-title')
  const level = make('span', '')
  title.append(make('h2', '', 'Blacksmith'), level)
  const purse = make('div', 'ebbs-purse')
  const gold = make('span', 'ebbs-gold')
  const essence = make('span', 'ebbs-essence')
  purse.append(gold, essence)
  head.append(crest, title, purse, button('ebbs-close', 'Close', 'close', shut))

  const tabs = make('div', 'ebbs-tabs')
  tabs.setAttribute('role', 'tablist')
  const tabButtons = TABS.map(({ id, label }) => {
    const b = button('ebbs-tab', label, `tab-${id}`, () => pickTab(id))
    b.setAttribute('role', 'tab')
    b.id = `ebbs-tab-${id}`
    b.setAttribute('aria-controls', 'ebbs-body')
    tabs.append(b)
    return b
  })
  const body = make('div', 'ebbs-body')
  body.id = 'ebbs-body'
  body.setAttribute('role', 'tabpanel')
  const cards = make('div', 'ebbs-cards')
  const detail = make('div', 'ebbs-detail')
  body.append(cards, detail)
  const said = make('div', 'ebbs-said')
  said.setAttribute('aria-live', 'polite')
  root.append(head, tabs, body, said)
  ;(props.parent ?? document.body).append(root)

  /** The design a piece has, or would be offered first. */
  const designOf = (id: string): DesignId => bench?.items[id]?.design ?? 'even'

  function pickTab(id: ForgeTab): void {
    if (!bench) return
    tab = id
    choose(blueprintsFor(bench.faction, tab)[0].id)
  }

  function choose(id: string): void {
    chosen = id
    design = designOf(id)
    said.textContent = ''
    draw()
  }

  function order(o: ForgeOrder, name: string): void {
    if (!bench || !isOpen) return
    const { result, refusal } = quote(bench, o)
    if (refusal) return
    const next = props.onForge(o, bench)
    if (!next) return
    update(next)
    if (next.items[o.blueprint]?.tier === result.tier && next.items[o.blueprint]?.design === result.design) {
      said.textContent = `${name}: ${TIER_NAMES[result.tier - 1]}, ${DESIGNS[result.design].name}`
    }
  }

  function pips(tier: number): HTMLElement {
    const p = make('span', 'ebbs-pips')
    p.setAttribute('role', 'img')
    p.setAttribute('aria-label', tier ? `Tier ${tier} of ${MAX_TIER}` : 'Not made yet')
    for (let i = 0; i < MAX_TIER; i++) p.append(make('i', i < tier ? 'on' : ''))
    return p
  }

  function card(b: Blueprint, at: Bench): HTMLElement {
    const el = button('ebbs-card', '', `card-${b.id}`, () => choose(b.id))
    el.innerHTML = icon(SLOTS[b.slot].kind)
    el.setAttribute('aria-pressed', String(b.id === chosen))
    const words = make('span', 'ebbs-words')
    words.append(make('b', '', b.name), make('small', '', SLOTS[b.slot].label), pips(at.items[b.id]?.tier ?? 0))
    el.append(words)
    return el
  }

  /** A bar's gear, out of the cap: what it is, and what it would be. */
  function statRow(label: string, now: number, next: number, over: boolean): HTMLElement {
    const row = make('div', 'ebbs-row')
    const value = make('span', 'ebbs-value')
    value.append(`+${now}`)
    if (next !== now) value.append(' → ', make('b', next > now ? 'up' : 'down', `+${next}`))
    if (over) value.append(make('em', '', ' cap'))
    const track = make('div', 'ebbs-track')
    const part = (cls: string, from: number, to: number): void => {
      const i = make('i', cls)
      i.style.left = `${(from / CAP.wearer) * 100}%`
      i.style.width = `${((to - from) / CAP.wearer) * 100}%`
      track.append(i)
    }
    part('', 0, Math.min(now, next))
    if (next !== now) part(next > now ? 'up' : 'down', Math.min(now, next), Math.max(now, next))
    row.append(make('span', '', label), value, track)
    return row
  }

  function price(cost: { gold: number; essence: number }, at: Bench): HTMLElement {
    const p = make('span', 'ebbs-price')
    p.append(
      make('span', `ebbs-gold${at.resources.gold < cost.gold ? ' short' : ''}`, `${cost.gold} gold`),
      make('span', `ebbs-essence${at.resources.essence < cost.essence ? ' short' : ''}`, `${cost.essence} essence`),
    )
    return p
  }

  function drawDetail(b: Blueprint, at: Bench): void {
    const slot = SLOTS[b.slot]
    const have = at.items[b.id]
    const tier = have?.tier ?? 0
    const raise: ForgeOrder = { action: 'raise', blueprint: b.id, design }
    const reshape: ForgeOrder = { action: 'reshape', blueprint: b.id, design }
    const up = quote(at, raise)
    const re = quote(at, reshape)
    // At the top there is only the design left to change.
    const shown = up.refusal === 'top-tier' ? { tier, design } : up.result

    const about = make('div', 'ebbs-about')
    const h = make('h3', '', b.name)
    const tierLine = make('p', 'ebbs-tier', tier ? TIER_NAMES[tier - 1] : 'Not made yet')
    if (shown.tier > tier) tierLine.append(' → ', make('b', '', TIER_NAMES[shown.tier - 1]))
    about.append(h, tierLine, make('p', 'ebbs-lore', b.lore))

    const designs = make('div', 'ebbs-designs')
    designs.setAttribute('role', 'group')
    designs.setAttribute('aria-label', 'Design')
    for (const d of DESIGN_IDS) {
      const chip = button('ebbs-chip', DESIGNS[d].name, `design-${d}`, () => {
        design = d
        draw()
      })
      const toward = DESIGNS[d].toward
      chip.append(make('small', '', toward ? labelOf(toward) : 'As drawn'))
      chip.setAttribute('aria-pressed', String(d === design))
      designs.append(chip)
    }

    const items = { ...at.items, [b.id]: shown }
    const now = gearStats(at.faction, slot.wearer, at.items)
    const next = gearStats(at.faction, slot.wearer, items)
    const raw = rawGearStats(at.faction, slot.wearer, items)
    const own = itemStats(b, shown.tier, shown.design)
    const stats = make('div', 'ebbs-stats')
    stats.append(make('p', 'ebbs-note', `All ${slot.wearer} gear together, up to +${CAP.wearer} a bar`))
    for (const { key } of STATS) stats.append(statRow(labelOf(key), now[key], next[key], own[key] > 0 && raw[key] > CAP.wearer))

    const foot = make('div', 'ebbs-foot')
    if (tier && have.design !== design) {
      const r = button('ebbs-reshape', '', 'reshape', () => order(reshape, b.name))
      r.append(make('span', '', re.refusal ? refusalText(re.refusal, tier) : `Reshape to ${DESIGNS[design].name}`), price(re.cost, at))
      r.disabled = !!re.refusal
      foot.append(r)
    }
    const f = button('ebbs-forge', '', 'forge', () => order(raise, b.name))
    f.append(make('span', '', up.refusal ? refusalText(up.refusal, up.result.tier) : tier ? `Upgrade to ${TIER_NAMES[tier]}` : 'Forge'))
    if (up.refusal !== 'top-tier') f.append(price(up.cost, at))
    f.disabled = !!up.refusal
    foot.append(f)

    const left = make('div', 'ebbs-left')
    left.append(about, designs)
    detail.replaceChildren(left, stats, foot)
  }

  const labelOf = (s: StatId): string => (s === 'recovery' ? 'Recovery' : STATS.find((x) => x.key === s)!.label)

  function draw(): void {
    if (!bench) return
    const at = bench
    const active = document.activeElement
    const key = active instanceof HTMLElement && root.contains(active) ? active.dataset.key : undefined
    root.style.setProperty('--ebbs-c', FACTION_INFO[at.faction].color)
    crest.innerHTML = emblemSvg(at.faction)
    level.textContent = `${FACTION_INFO[at.faction].name} Workshop, level ${at.level}`
    gold.textContent = `${at.resources.gold} gold`
    essence.textContent = `${at.resources.essence} essence`
    TABS.forEach(({ id }, i) => {
      tabButtons[i].setAttribute('aria-selected', String(id === tab))
      tabButtons[i].tabIndex = id === tab ? 0 : -1
    })
    body.setAttribute('aria-labelledby', `ebbs-tab-${tab}`)
    const list = blueprintsFor(at.faction, tab)
    const b = list.find((x) => x.id === chosen) ?? list[0]
    chosen = b.id
    cards.replaceChildren(...list.map((x) => card(x, at)))
    drawDetail(b, at)
    if (key) {
      // the pressed button was drawn again (or is gone, or can no longer be pressed)
      const again = root.querySelector<HTMLButtonElement>(`[data-key="${key}"]:not(:disabled)`)
      ;(again ?? root.querySelector<HTMLButtonElement>(`[data-key="card-${chosen}"]`))?.focus({ preventScroll: true })
    }
  }

  function update(next: Bench): void {
    const other = next.faction !== bench?.faction
    const was = designOf(chosen)
    bench = next
    // keep a design being tried out, unless the piece itself changed under it
    if (other || designOf(chosen) !== was) design = designOf(chosen)
    if (!isOpen) return
    if (other) pickTab(tab)
    else draw()
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      shut()
    } else if (e.key === 'Tab') {
      const stops = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.tabIndex >= 0)
      const i = stops.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      stops[i < 0 ? 0 : (i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const i = tabButtons.indexOf(document.activeElement as HTMLButtonElement)
      if (i < 0) return
      e.preventDefault()
      const to = (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length
      tabButtons[to].focus()
      pickTab(TABS[to].id)
    } else if (e.key === 'Enter' && e.repeat) {
      // a key held down must not go on forging
      e.preventDefault()
    }
  }

  function shut(): void {
    if (!isOpen) return
    isOpen = false
    window.removeEventListener('keydown', onKey, true)
    root.hidden = true
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
    props.onClose?.()
  }

  // nothing done on this screen reaches the game underneath
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
  }

  return {
    open(next, at = 'hero') {
      if (isOpen) return update(next)
      isOpen = true
      bench = next
      if (document.pointerLockElement) document.exitPointerLock()
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      root.hidden = false
      window.addEventListener('keydown', onKey, true)
      pickTab(at)
      body.scrollTop = 0
      tabButtons[TABS.findIndex((t) => t.id === at)].focus({ preventScroll: true })
    },
    update,
    close: shut,
    get isOpen() { return isOpen },
    destroy() {
      shut()
      root.remove()
    },
  }
}
