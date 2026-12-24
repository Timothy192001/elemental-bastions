// The Decorate button in the city and its panel. It decides nothing: `Decorating` (live.ts) is told what was pressed.
import { FACTION_COLORS, FACTION_IDS } from '../../bases/core/index.ts'
import { KIND_NAMES, PADS, STYLE_NAMES, choiceName, padOf, type CityDecor, type PadId, type PropChoice, type PropKind } from './props.ts'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(text: string, press: () => void): HTMLButtonElement {
  const b = make('button', '', text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

const colour = (n: number): string => `#${n.toString(16).padStart(6, '0')}`

export interface PanelHost {
  open(): void
  close(): void
  /** the pad that is looked at now */
  look(pad: PadId): void
  /** gives a sentence if it could not be kept */
  place(pad: PadId, choice: PropChoice | null): string | null
}

export class DecorPanel {
  private readonly opener: HTMLButtonElement
  private readonly layer = make('div', 'ebcu-layer')
  private readonly name = make('small')
  private readonly pads = make('div', 'ebcu-pads')
  private readonly kinds = make('div', 'ebcu-kinds')
  private readonly styles = make('div', 'ebcu-styles')
  private readonly clear: HTMLButtonElement
  private readonly line = make('p')
  private readonly root: HTMLElement
  private readonly host: PanelHost
  private decor: CityDecor | null = null
  private kind: PropKind = 'banner'
  pad: PadId = PADS[0].id

  constructor(root: HTMLElement, host: PanelHost) {
    this.root = root
    this.host = host
    this.opener = button('Decorate', () => host.open())
    this.opener.className = 'ebcu-open'
    this.opener.setAttribute('aria-haspopup', 'dialog')

    const { layer } = this
    layer.hidden = true
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Decorate the city')
    const panel = make('section', 'ebcu-panel')
    const head = make('header')
    const title = make('h2', '', 'Decorate')
    title.append(this.name)
    head.append(title, button('Done', () => host.close()))
    for (const p of PADS) {
      const b = button(p.name, () => this.turnTo(p.id))
      b.dataset.pad = p.id
      this.pads.append(b)
    }
    for (const [e, label] of [[this.pads, 'Place'], [this.kinds, 'What stands there'], [this.styles, 'Style']] as const) {
      e.setAttribute('role', 'group')
      e.setAttribute('aria-label', label)
    }
    this.clear = button('Clear', () => this.put(null))
    this.line.setAttribute('role', 'status')
    const foot = make('div', 'ebcu-foot')
    foot.append(this.line, this.clear)
    panel.append(head, this.pads, this.kinds, this.styles, foot)
    layer.append(panel)

    // (a finger on these is not one that walks or looks)
    for (const e of [this.opener, layer]) for (const type of ['pointerdown', 'pointermove', 'wheel', 'click'] as const) e.addEventListener(type, (ev) => ev.stopPropagation(), { passive: true })
    root.append(this.opener, layer)
  }

  get isOpen(): boolean {
    return !this.layer.hidden
  }

  open(name: string, decor: CityDecor): void {
    this.name.textContent = name
    this.decor = decor
    this.layer.hidden = false
    this.root.classList.add('ebcu-on')
    this.turnTo(this.pad)
    this.pads.querySelector<HTMLElement>(`[data-pad="${this.pad}"]`)?.focus()
  }

  close(): void {
    if (!this.isOpen) return
    this.layer.hidden = true
    this.root.classList.remove('ebcu-on')
    // (the keys walk again)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  private turnTo(id: PadId): void {
    this.pad = id
    this.kind = this.decor?.[id]?.kind ?? padOf(id).kinds[0]
    this.draw()
    this.host.look(id)
  }

  private put(choice: PropChoice | null): void {
    if (!this.decor) return
    const wrong = this.host.place(this.pad, choice)
    if (!wrong) this.decor = { ...this.decor, [this.pad]: choice }
    this.draw(wrong)
  }

  private draw(wrong: string | null = null): void {
    const { decor, pad, kind } = this
    if (!decor) return
    const { kinds } = padOf(pad)
    const now = decor[pad]
    const again = this.layer.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pick : undefined
    for (const b of this.pads.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.pad === pad))
    this.kinds.hidden = kinds.length < 2
    this.kinds.replaceChildren(...kinds.map((k) => this.option(k, KIND_NAMES[k], k === kind, () => {
      this.kind = k
      this.draw()
    })))
    this.styles.replaceChildren(...FACTION_IDS.map((style) => {
      const b = this.option(style, STYLE_NAMES[kind][style], now?.kind === kind && now.style === style, () => this.put({ kind, style }))
      b.style.setProperty('--c', colour(FACTION_COLORS[style].main))
      return b
    }))
    this.clear.disabled = !now
    this.line.textContent = wrong ?? choiceName(now)
    this.line.classList.toggle('bad', !!wrong)
    if (again) this.layer.querySelector<HTMLElement>(`[data-pick="${again}"]`)?.focus()
  }

  private option(pick: string, text: string, on: boolean, press: () => void): HTMLButtonElement {
    const b = button(text, press)
    b.dataset.pick = pick
    b.setAttribute('aria-pressed', String(on))
    return b
  }

  /** While it is open the keys are the panel's: Escape closes it, and nobody walks. */
  key(e: KeyboardEvent): void {
    if (!this.isOpen) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.host.close()
    } else if (e.key === 'Tab') {
      const all = [...this.layer.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.offsetParent)
      const at = all.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
    }
  }

  dispose(): void {
    this.close()
    this.opener.remove()
    this.layer.remove()
  }
}
