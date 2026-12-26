// The button and its drawer on the page. Any finger's tap counts (a phone sends no click for a second finger while the left
// thumb walks). Writes only what changed, and looks at the battle only a few times a second.
import { DRAWER, type Tile, type TileId } from './rules.ts'

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS: Readonly<Record<TileId | 'open', string>> = {
  open: '<path d="M6 22V3M6 4c4-2 7 2 13 0v9c-6 2-9-2-13 0"/>',
  charge: '<path d="M4 12h15M13 6l6 6-6 6M4 7h4M4 17h4"/>',
  hold: '<path d="M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6z"/>',
  flank: '<path d="M5 21V10c0-4 3-6 7-6h7M15 1l4 3-4 4M12 21v-6"/>',
  rally: '<path d="M12 21V4M12 5l7 3-7 4M5 21h14"/>',
  guns: '<path d="M3 13l13-6 3 5-13 5z"/><circle cx="9" cy="18" r="3"/>',
}

/** One more thing the drawer can do: a button elsewhere on the page that it keeps out of sight. */
export interface Chip {
  id: string
  label: string
  pressed?: boolean
  off?: boolean
  wide?: boolean
}

export interface DrawerPort {
  tiles: readonly Tile[]
  /** the order that stands, or null */
  standing(): TileId | null
  /** null: given; else why not */
  give(id: TileId): string | null
  chips(): readonly Chip[]
  press(chip: string): void
  /** it has just opened, or shut */
  opened?(on: boolean): void
  /** another view has the place of the drawer: the button puts it away */
  other?: { on(): boolean; close(): void }
}

const attr = (e: HTMLElement, name: string, value: string): void => {
  if (e.getAttribute(name) !== value) e.setAttribute(name, value)
}

export class OrdersDrawer {
  readonly root = document.createElement('div')
  private readonly port: DrawerPort
  private readonly opener: HTMLButtonElement
  private readonly word: HTMLElement
  private readonly state: HTMLElement
  private readonly drawer: HTMLElement
  private readonly more: HTMLElement
  private readonly note: HTMLElement
  private readonly tiles = new Map<TileId, HTMLButtonElement>()
  private finger: { id: number; x: number; y: number; on: HTMLButtonElement } | null = null
  private open = false
  private left = 0
  private wait = 0
  private was = ''
  private chipsWere = ''

  constructor(cls: string, port: DrawerPort) {
    this.port = port
    const { root } = this
    root.className = `ebod ${cls}${port.tiles.some((t) => t.id === 'guns') ? ' ebod-guns' : ''}`
    root.innerHTML = `<button type="button" class="ebod-open" aria-expanded="false" aria-haspopup="true">${svg(ICONS.open)}<span><b>Orders</b><small></small></span></button>
      <div class="ebod-drawer" role="group" aria-label="Orders to your army" hidden><div class="ebod-tiles">${port.tiles.map((t) => `<button type="button" class="ebod-tile" data-id="${t.id}" aria-pressed="false">${svg(ICONS[t.id])}${t.id === 'guns' ? `<span><b>${t.name}</b><small>${t.does}</small></span>` : `<b>${t.name}</b><small>${t.does}</small>`}</button>`).join('')}</div>
      <div class="ebod-more" hidden></div><p class="ebod-note" role="status"></p></div>`
    const $ = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!
    this.opener = $('.ebod-open')
    this.word = $('.ebod-open b')
    this.state = $('.ebod-open small')
    this.drawer = $('.ebod-drawer')
    this.more = $('.ebod-more')
    this.note = $('.ebod-note')
    for (const b of root.querySelectorAll<HTMLButtonElement>('.ebod-tile')) this.tiles.set(b.dataset.id as TileId, b)
    root.addEventListener('pointerdown', this.down)
    root.addEventListener('pointerup', this.up)
    root.addEventListener('pointercancel', this.lost)
    // Enter, Space and screen readers click without a pointer
    root.addEventListener('click', (e) => {
      const b = e.detail === 0 && (e.target as Element).closest('button')
      if (b) this.act(b)
    })
    // a press here is neither a look about nor a step; and once the drawer is gone, no click meets what lay under it
    for (const t of ['mousedown', 'touchstart'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    root.addEventListener('touchend', (e) => e.cancelable && e.preventDefault(), { passive: false })
    root.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  get isOpen(): boolean {
    return this.open
  }

  toggle(on = !this.open): void {
    if (on === this.open) return
    this.open = on
    this.drawer.hidden = !on
    attr(this.opener, 'aria-expanded', String(on))
    this.port.opened?.(on)
    this.left = DRAWER.open
    this.wait = 0
    this.say('')
    if (on) this.update(0)
  }

  /** The button's own press: opens, shuts, or puts the other view away. */
  button(): void {
    const { other } = this.port
    if (other?.on()) other.close()
    else this.toggle()
    this.wait = 0
  }

  give(id: TileId): void {
    const no = this.port.give(id)
    this.wait = 0
    if (no === null) {
      this.toggle(false)
      return
    }
    // it cannot be given now: the drawer says why, and another can be picked
    this.toggle(true)
    this.say(no)
  }

  /** A digit's tile, or false. */
  digit(n: number): boolean {
    const t = this.port.tiles[n - 1]
    if (!t) return false
    this.give(t.id)
    return true
  }

  private say(text: string): void {
    if (this.note.textContent !== text) this.note.textContent = text
    this.left = DRAWER.open
  }

  private act(b: HTMLElement): void {
    if (b === this.opener) this.button()
    else if (b.dataset.id) this.give(b.dataset.id as TileId)
    else if (b.dataset.chip && b.getAttribute('aria-disabled') !== 'true') {
      this.toggle(false)
      this.port.press(b.dataset.chip)
    }
    // (Space and Enter are the hero's again)
    b.blur()
  }

  private readonly down = (e: PointerEvent): void => {
    e.stopPropagation()
    const on = (e.target as Element).closest('button')
    if (!on || this.finger || e.button > 0) return
    this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, on }
    on.classList.add('ebod-hit')
    this.left = DRAWER.open
    try {
      on.setPointerCapture(e.pointerId)
    } catch {
      // the finger is gone already
    }
  }

  private readonly up = (e: PointerEvent): void => {
    const f = this.finger
    if (f?.id !== e.pointerId) return
    this.lost(e)
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) <= DRAWER.slip && f.on.isConnected) this.act(f.on)
  }

  private readonly lost = (e: PointerEvent): void => {
    if (this.finger?.id !== e.pointerId) return
    this.finger.on.classList.remove('ebod-hit')
    this.finger = null
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    if (this.open && (this.left -= dt) <= 0) this.toggle(false)
    if ((this.wait -= dt) > 0) return
    this.wait = DRAWER.every
    const now = this.port.standing()
    const other = !!this.port.other?.on()
    const key = `${now}|${other}`
    if (key !== this.was) {
      this.was = key
      this.word.textContent = other ? 'Close' : 'Orders'
      this.state.textContent = other ? 'Squad by squad' : now ? this.port.tiles.find((t) => t.id === now)?.name ?? '' : ''
      for (const [id, b] of this.tiles) attr(b, 'aria-pressed', String(id === now))
    }
    if (this.open) this.showChips()
  }

  private showChips(): void {
    const chips = this.port.chips()
    const ids = chips.map((c) => `${c.id}:${c.label}`).join('|')
    if (ids !== this.chipsWere) {
      this.chipsWere = ids
      this.more.hidden = !chips.length
      this.more.replaceChildren(...chips.map((c) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = c.wide ? 'ebod-chip ebod-wide' : 'ebod-chip'
        b.dataset.chip = c.id
        b.textContent = c.label
        return b
      }))
    }
    chips.forEach((c, i) => {
      const b = this.more.children[i] as HTMLElement
      if (c.pressed !== undefined) attr(b, 'aria-pressed', String(c.pressed))
      attr(b, 'aria-disabled', String(!!c.off))
    })
  }

  dispose(): void {
    this.root.remove()
  }
}
