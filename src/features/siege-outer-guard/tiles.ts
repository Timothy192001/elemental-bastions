// The guard's three orders in the Orders tray (`orders-drawer`, not changed: they are laid among its own tiles, and
// `clean-hud-orders` keeps them on its page behind More). Nothing of it is on the screen while the tray is shut. `ebou-` CSS.
import { ORDERS, orderOf, type OrderId } from './rules.ts'
import type { OuterGuard } from './siege.ts'

/** px a finger may slide in a tap; seconds between two looks */
const SLIP = 14
const EVERY = 0.15

export const CSS = `
.ebou-row{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 6px}
.ebou-row>p{grid-column:1/-1;margin:0 2px;font-size:11px;font-weight:600;line-height:14px;color:#d8cdb2;white-space:nowrap}
.ebou-row>p b{color:#f7f1e3}
body .ebod.ebod-siege .ebou-row.ebou-row .ebod-tile{min-height:50px;gap:1px;padding:3px}
.ebou-row .ebod-tile svg{width:18px;height:18px}
/* (a phone's small tray shows names alone: how long until they can go again is worth its line) */
body .ebod.ebod-siege .ebou-row.ebou-row .ebou-wait>small{display:block}
.ebou-row .ebod-tile small{white-space:nowrap}
.ebod .ebou-row .ebod-tile[aria-disabled=true]{border-color:rgba(243,230,200,.16);background:transparent}
.ebou-row .ebod-tile[aria-disabled=true] :is(b,small){color:#b0a68f}
.ebou-row .ebod-tile[aria-disabled=true] svg{opacity:.45}
/* the squads' row is the garrison's: the guard has its own line here, and six squads side by side lose their names */
.ebou-on .ebmo-squads .ebou-not{display:none}
/* a phone held sideways: the horn's row takes "Squad by squad" in as well, so that the page ends where the glass does */
@media (max-height:480px) and (orientation:landscape){
  .ebou-row{row-gap:2px}
  body .ebod.ebod-siege .ebou-row.ebou-row .ebod-tile{min-height:46px}
  .ebou-row .ebod-tile svg{display:none}
  body .ebod.ebho.ebho-2.ebou-on .ebod-tiles>.ebrh-tile{grid-column:span 2}
  body .ebod.ebho.ebho-2.ebou-on .ebod-more .ebod-wide{grid-column:3;min-width:0}
  body .ebod.ebod-siege.ebho.ebho-2.ebou-on :is(.ebho-more,.ebrh-tile){min-height:46px}
}
@media (max-height:380px) and (orientation:landscape){.ebou-row>p{display:none}}
`

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS: Readonly<Record<OrderId, string>> = {
  hold: svg('<path d="M4 7l3-2 3 2v3c0 2-1 3-3 4-2-1-3-2-3-4zM14 7l3-2 3 2v3c0 2-1 3-3 4-2-1-3-2-3-4zM4 19h16"/>'),
  charge: svg('<path d="M12 21V4M7 9l5-5 5 5M4 20l3-5M20 20l-3-5"/>'),
  back: svg('<path d="M12 3v9M8 8.5l4 4 4-4M4 20v-4h4v2h3v-2h2v2h3v-2h4v4"/>'),
}

const text = (e: Element, words: string): void => {
  if (e.textContent !== words) e.textContent = words
}
const attr = (e: Element, name: string, value: string): void => {
  if (e.getAttribute(name) !== value) e.setAttribute(name, value)
}

export class GuardTiles {
  readonly row = document.createElement('div')
  private readonly guard: OuterGuard
  private readonly head = document.createElement('p')
  private readonly count = document.createElement('b')
  private readonly now = document.createElement('span')
  private readonly tiles = new Map<OrderId, HTMLButtonElement>()
  private root: HTMLElement | null = null
  private drawer: HTMLElement | null = null
  private wait = 0
  private wasShut = true

  constructor(guard: OuterGuard) {
    this.guard = guard
    this.row.className = 'ebou-row'
    this.row.setAttribute('role', 'group')
    this.row.setAttribute('aria-label', 'Outer guard')
    this.head.append('Outer guard ', this.count, this.now)
    this.row.append(this.head)
    for (const o of ORDERS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebod-tile'
      b.dataset.guard = o.id
      b.innerHTML = `${ICONS[o.id]}<b>${o.name}</b><small>${o.does}</small>`
      b.setAttribute('aria-pressed', 'false')
      b.setAttribute('aria-keyshortcuts', o.key.slice(-1))
      this.tap(b, () => this.give(o.id))
      this.tiles.set(o.id, b)
      this.row.append(b)
    }
  }

  /** As the tray's own tiles: any finger's tap counts, for a phone sends no click for a second one. */
  private tap(b: HTMLElement, act: () => void): void {
    let finger: { id: number; x: number; y: number } | null = null
    b.addEventListener('pointerdown', (e) => {
      if (!finger && e.button <= 0) finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
    })
    b.addEventListener('pointercancel', (e) => {
      if (finger?.id === e.pointerId) finger = null
    })
    b.addEventListener('pointerup', (e) => {
      const f = finger
      if (f?.id !== e.pointerId) return
      finger = null
      if (Math.hypot(e.clientX - f.x, e.clientY - f.y) <= SLIP) act()
    })
    // Enter, Space and screen readers click without a pointer
    b.addEventListener('click', (e) => {
      if (e.detail === 0) act()
    })
  }

  get open(): boolean {
    return !!this.root?.isConnected && !this.root.hidden && !this.drawer!.hidden
  }

  give(id: OrderId): void {
    const { root } = this
    if (!root) return
    const no = this.guard.give(id)
    this.show()
    // it cannot be given now: the tray stays and says why. Given: it shuts, for the field is to be seen
    if (no !== null) text(root.querySelector('.ebod-note')!, no)
    else root.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** True: it was for one of these orders. */
  key(code: string): boolean {
    const o = this.open && ORDERS.find((q) => q.key === code)
    if (!o) return false
    this.give(o.id)
    return true
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    // (just opened: at once)
    const shut = !this.drawer || this.drawer.hidden
    const opened = this.wasShut && !shut
    this.wasShut = shut
    if ((this.wait -= dt) > 0 && !opened) return
    this.wait = EVERY
    if (!this.root?.isConnected) {
      this.root = document.querySelector<HTMLElement>('.ebod-siege')
      this.drawer = this.root?.querySelector<HTMLElement>('.ebod-drawer') ?? null
      this.root?.querySelector('.ebod-tiles')?.append(this.row)
      this.root?.classList.add('ebou-on')
    }
    if (!this.open) return
    this.show()
    this.garrison()
  }

  /** `siege-minimap-orders` numbers all squads in the order they came, the garrison's first: only those stay in its row. */
  private garrison(): void {
    const own = this.guard.match.lanes.squads.length
    for (const li of this.root!.querySelectorAll('.ebmo-squads>li:not([hidden])')) {
      const n = Number(/\d+$/.exec(li.querySelector('b')?.textContent ?? '')?.[0] ?? 0)
      if (li.classList.contains('ebou-not') !== n > own) li.classList.toggle('ebou-not')
    }
  }

  private show(): void {
    const { guard: g } = this
    const shut = !!g.shut
    text(this.count, `${g.left} of ${g.total}`)
    text(this.now, shut ? '' : `, ${orderOf(g.order).now}`)
    for (const o of ORDERS) {
      const b = this.tiles.get(o.id)!
      const tired = o.id === 'charge' && g.wait > 0
      attr(b, 'aria-pressed', String(!shut && g.order === o.id))
      attr(b, 'aria-disabled', String(shut || tired))
      if (o.id !== 'charge') continue
      text(b.querySelector('small')!, tired && !shut ? `In ${Math.ceil(g.wait)} s` : o.does)
      if (b.classList.contains('ebou-wait') !== (tired && !shut)) b.classList.toggle('ebou-wait')
    }
  }

  dispose(): void {
    this.row.remove()
    this.root?.classList.remove('ebou-on')
    for (const li of this.root?.querySelectorAll('.ebou-not') ?? []) li.classList.remove('ebou-not')
    this.root = this.drawer = null
  }
}
