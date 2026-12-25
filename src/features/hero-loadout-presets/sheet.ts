// The sheet behind "Edit": the aura the hero has now, and the three loadouts with all that is in them. Writing over one and
// clearing one ask once more on the button itself.
import { button, make, trio } from './dom.ts'
import type { View } from './live.ts'
import { AURA_IDS, AURA_NAMES, nameOf, type AuraId } from './rules.ts'
import type { Piece } from './wear.ts'

export interface SheetActs {
  view(): View | null
  /** Each gives a sentence for the player if something was not done. */
  wear(at: number): string | null
  save(at: number): string | null
  clear(at: number): string | null
  aura(id: AuraId): string | null
  closed(): void
}

const pieceText = (p: Piece | null): string => (!p ? 'As carried' : p.tier ? `${p.name}, tier ${p.tier}` : `${p.name}, not made yet`)
const HINT = 'Weapon and gauntlets always have the tier your Blacksmith gave them.'

export class LoadoutSheet {
  private readonly root = make('div', 'ebhl-root')
  private readonly acts: SheetActs
  private from: HTMLElement | null = null
  private note = ''
  /** the button that asks once more, by its key */
  private asked = ''

  constructor(acts: SheetActs) {
    this.acts = acts
    const { root } = this
    root.hidden = true
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Loadouts')
    // nothing done here reaches what lies underneath
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
      root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    }
    document.body.append(root)
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  open(from: HTMLElement): void {
    if (this.isOpen) return
    this.from = from
    this.note = this.asked = ''
    this.root.hidden = false
    this.draw()
    this.root.scrollTop = 0
    this.root.querySelector<HTMLElement>('[data-key="close"]')?.focus({ preventScroll: true })
  }

  close(): void {
    if (!this.isOpen) return
    this.root.hidden = true
    if (this.from?.isConnected) this.from.focus({ preventScroll: true })
    this.from = null
    this.acts.closed()
  }

  private do(act: () => string | null): void {
    this.asked = ''
    this.note = act() ?? ''
    this.draw()
  }

  private keyed(key: string, text: string, press: () => void): HTMLButtonElement {
    const b = button('', text, press)
    b.dataset.key = key
    return b
  }

  /** A button that asks once more before it takes something away. */
  private twice(key: string, text: string, again: string, act: () => string | null): HTMLButtonElement {
    return this.keyed(key, this.asked === key ? again : text, () => {
      if (this.asked === key) return this.do(act)
      this.asked = key
      this.draw()
    })
  }

  private draw(): void {
    const v = this.acts.view()
    if (!v) return this.close()
    const { faction: f } = v
    const active = document.activeElement
    const key = active instanceof HTMLElement && this.root.contains(active) ? active.dataset.key : undefined
    this.root.style.setProperty('--c', v.accent)

    const title = make('h2', '', 'Loadouts')
    title.append(make('small', '', `Kept with ${v.base}`))
    const head = make('div', 'ebhl-head')
    head.append(title, this.keyed('close', 'Done', () => this.close()))

    const auras = make('div', 'ebhl-auras')
    auras.setAttribute('role', 'group')
    auras.setAttribute('aria-label', 'Aura')
    for (const id of AURA_IDS) {
      const b = this.keyed(`aura-${id}`, AURA_NAMES[f][id], () => this.do(() => this.acts.aura(id)))
      b.setAttribute('aria-pressed', String(id === v.aura))
      auras.append(b)
    }

    const cards = make('div', 'ebhl-cards')
    v.places.forEach((l, i) => {
      const card = make('section', `ebhl-card${v.worn[i] ? ' on' : ''}`)
      const name = make('h3', '', l ? `${i + 1}. ${nameOf(f, l)}` : `${i + 1}. Empty`)
      const acts = make('div', 'ebhl-acts')
      if (l) {
        name.append(trio(f, l))
        const facts = make('dl')
        for (const [what, is] of [['Aura', AURA_NAMES[f][l.aura]], ['Weapon', pieceText(v.weapons[i])], ['Gauntlets', pieceText(v.gauntlets)]]) {
          const row = make('div')
          row.append(make('dt', '', what), make('dd', '', is))
          facts.append(row)
        }
        const on = this.keyed(`wear-${i}`, v.worn[i] ? 'On' : 'Put on', () => this.do(() => this.acts.wear(i)))
        on.disabled = v.worn[i]
        const save = this.twice(`save-${i}`, 'Update', 'Replace?', () => this.acts.save(i))
        save.disabled = v.worn[i]
        acts.append(on, save, this.twice(`clear-${i}`, 'Clear', 'Clear it?', () => this.acts.clear(i)))
        card.append(name, facts, acts)
      } else {
        acts.append(this.keyed(`save-${i}`, 'Save what is on now', () => this.do(() => this.acts.save(i))))
        card.append(name, make('p', '', 'Outfit, aura and weapon, for one tap later.'), acts)
      }
      cards.append(card)
    })

    const note = make('p', `ebhl-note${this.note ? ' bad' : ''}`, this.note || HINT)
    note.setAttribute('role', 'status')
    this.root.replaceChildren(head, auras, cards, note)
    if (key) (this.root.querySelector<HTMLElement>(`[data-key="${key}"]:not(:disabled)`) ?? this.root.querySelector<HTMLElement>('[data-key="close"]'))?.focus({ preventScroll: true })
  }

  /** A key while it is open: nobody else hears it, but for the browser's own (with Ctrl, Cmd or Alt). */
  key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.type !== 'keydown') return
    if (e.key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) this.close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    }
  }

  dispose(): void {
    this.close()
    this.root.remove()
  }
}
