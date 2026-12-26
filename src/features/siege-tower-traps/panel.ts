// Choosing traps between two waves (`ebtx-` CSS): a button in the city's top row, where "Build" is on the walk, and a page
// with the gate road as it is seen from the wall, six pads on it, and the four traps for the pad that is picked. Everything
// else of the raid's page is hidden meanwhile, so it covers nothing.
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { PADS, TRAPS, TRAP_KINDS, refund, type SiegeTrapKind, type TrapLayout } from './rules.ts'
import type { Said } from './store.ts'
import { addStyles } from './styles.ts'

export const TRAPS_KEYCODE = 'KeyL'

export interface PanelPorts {
  layout: () => TrapLayout
  coins: () => number
  buy: (pad: string, kind: SiegeTrapKind) => Said
  sell: (pad: string) => Said
}

const ICONS: Readonly<Record<SiegeTrapKind, string>> = {
  'oil-trough': '<path d="M3 16h18l-2 5H5z"/><path d="M12 3c3 4 4.5 5.5 4.5 8a4.5 4.5 0 0 1-9 0c0-1.8 1-2.8 2-3.8.4 1.3 1 1.8 1.6 2C11 7 11 5 12 3z"/>',
  'snare-rune': '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 3 3-3M9 20.5l3-3 3 3M3 10.5l4-1-1-4M21 13.5l-4 1 1 4M3 13.5l4 1-1 4M21 10.5l-4-1 1-4"/>',
  'spike-barricade': '<path d="M3 21L6 5l3 16M9 21l3-18 3 18M15 21l3-16 3 16M2 15h20"/>',
  'gust-vent': '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2 2 0 1 1-2 2"/>',
}
const icon = (k: SiegeTrapKind): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`
const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
const tint = (k: SiegeTrapKind): string => css(FACTION_COLORS[TRAPS[k].faction].accent)

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  if (e instanceof HTMLButtonElement) e.type = 'button'
  return e
}

const HOW = 'Pick a pad on the road, then a trap for it. The raid waits.'

export class TrapPanel {
  readonly button = el('button', 'ebtx-open')
  readonly root = el('div', 'ebtx')
  private readonly city: HTMLElement
  private readonly ports: PanelPorts
  private readonly unstyle = addStyles()
  private readonly coins = el('span', 'ebtx-coins')
  private readonly say = el('p', 'ebtx-say')
  private readonly road = el('div', 'ebtx-road')
  private readonly shop = el('div', 'ebtx-shop')
  private pick = PADS[0].id
  /** the last frame's `quiet` and `over`, as one number */
  private was = -1

  /** Null: this is not the page it was made for. */
  static into(city: HTMLElement, faction: FactionId, ports: PanelPorts): TrapPanel | null {
    const top = city.querySelector<HTMLElement>('.ebct-top')
    return top && new TrapPanel(city, top, faction, ports)
  }

  private constructor(city: HTMLElement, top: HTMLElement, faction: FactionId, ports: PanelPorts) {
    this.city = city
    this.ports = ports
    const { root, button } = this
    root.style.setProperty('--c', css(FACTION_COLORS[faction].accent))
    root.hidden = true
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Siege traps')
    const card = el('div', 'ebtx-card')
    const head = el('header', '', '<h2>Traps before the War Gate</h2>')
    const close = el('button', 'ebtx-close', 'Back to the wall')
    this.say.setAttribute('role', 'status')
    this.road.setAttribute('role', 'group')
    this.road.setAttribute('aria-label', 'Pads on the gate road')
    head.append(this.coins, close)
    card.append(head, this.say, this.road, this.shop)
    root.append(card)
    button.setAttribute('aria-keyshortcuts', 'L')
    button.addEventListener('click', () => {
      this.show(true)
    })
    close.addEventListener('click', () => this.show(false))
    root.addEventListener('click', this.click)
    // a press here is not a look about, and a scroll no zoom
    for (const type of ['pointerdown', 'wheel'] as const) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    const build = top.querySelector('[data-do="build"]')
    if (build) build.before(button)
    else top.append(button)
    city.append(root)
    this.count()
  }

  get open(): boolean {
    return !this.root.hidden
  }

  show(on: boolean): void {
    if (on === this.open || (on && (this.button.hidden || this.button.disabled))) return
    this.root.hidden = !on
    this.city.classList.toggle('ebtx-on', on)
    if (!on) return this.city.querySelector('canvas')?.focus({ preventScroll: true })
    const layout = this.ports.layout()
    this.pick = PADS.find((p) => !layout[p.id])?.id ?? PADS[0].id
    this.say.textContent = HOW
    this.draw()
    this.padButton()?.focus({ preventScroll: true })
  }

  /** `quiet`: between waves. Once a frame; writes only what changed. */
  update(quiet: boolean, over: boolean): void {
    const now = (quiet ? 2 : 0) + (over ? 1 : 0)
    if (now === this.was) return
    this.was = now
    if (!quiet) this.show(false)
    this.button.hidden = over
    this.button.disabled = !quiet
    this.button.title = quiet ? '' : 'Between waves'
  }

  /** True: the key was for this. */
  key(e: KeyboardEvent): boolean {
    if (!this.open) {
      if (e.code !== TRAPS_KEYCODE || e.repeat || this.button.disabled || !this.button.getClientRects().length || getComputedStyle(this.button).visibility === 'hidden') return false
      this.show(true)
      return true
    }
    // Tab, Enter and Space go on to the buttons themselves; nothing else reaches the raid
    if (e.code === 'Escape' || e.code === TRAPS_KEYCODE) {
      if (!e.repeat) this.show(false)
      return true
    }
    return true
  }

  private padButton(): HTMLElement | null {
    return this.road.querySelector(`[data-pad="${this.pick}"]`)
  }

  private count(): void {
    const n = Object.keys(this.ports.layout()).length
    this.button.innerHTML = `Traps <b>${n}/${PADS.length}</b><kbd>L</kbd>`
  }

  private draw(): void {
    const layout = this.ports.layout()
    const coins = this.ports.coins()
    this.coins.textContent = `${coins} Coins`
    this.road.innerHTML = `<i>Raiders</i>${PADS.map((p) => {
      const k = layout[p.id]
      return `<button type="button" data-pad="${p.id}" aria-pressed="${p.id === this.pick}" aria-label="${p.name}: ${k ? TRAPS[k].name : 'empty'}"${k ? ` style="--t:${tint(k)}"` : ''}>${k ? icon(k) : '<b>+</b>'}<span>${p.name}</span></button>`
    }).join('')}<i class="ebtx-gate">War Gate</i>`
    const stands = layout[this.pick]
    if (stands) {
      const s = TRAPS[stands]
      this.shop.innerHTML = `<section class="ebtx-one" style="--t:${tint(stands)}"><h3>${icon(stands)}${s.name}</h3><p>${s.about} Armed again after ${s.cooldown} s. It stands here in every raid.</p>
        <button type="button" data-sell>Take it up: ${refund(stands)} Coins back</button></section>`
      return
    }
    this.shop.innerHTML = TRAP_KINDS.map((k) => {
      const s = TRAPS[k]
      const lack = s.price - coins
      return `<section style="--t:${tint(k)}"><h3>${icon(k)}${s.name}</h3><p>${s.about}</p>
        <button type="button" data-buy="${k}" aria-label="Lay ${s.name}, ${s.price} Coins"${lack > 0 ? ' aria-disabled="true"' : ''}>${lack > 0 ? `${lack} more Coins` : `Lay: ${s.price} Coins`}</button></section>`
    }).join('')
  }

  private readonly click = (e: MouseEvent): void => {
    e.stopPropagation()
    const b = (e.target as Element).closest<HTMLElement>('button')
    if (!b) return
    const { pad, buy } = b.dataset
    if (pad) {
      this.pick = pad
      this.draw()
      this.padButton()?.focus({ preventScroll: true })
    } else if (buy || b.dataset.sell !== undefined) {
      const said = buy ? this.ports.buy(this.pick, buy as SiegeTrapKind) : this.ports.sell(this.pick)
      this.say.textContent = said.text
      this.draw()
      this.count()
      // (the button that was pressed is another one now)
      ;(said.ok ? this.padButton() : this.shop.querySelector<HTMLElement>(`[data-buy="${buy}"]`))?.focus({ preventScroll: true })
    }
  }

  dispose(): void {
    this.show(false)
    this.button.remove()
    this.root.remove()
    this.unstyle()
  }
}
