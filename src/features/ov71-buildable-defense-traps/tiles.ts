// The three tiles in the Orders drawer (`src/features/orders-drawer`; clean-hud-orders keeps them behind its More tile). The
// page has no button of this while the drawer is shut. `ebot-` CSS.
import { KINDS, RULES, TRAPS, lies, type TrapField, type TrapKind } from './rules.ts'

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
// (each in the outline its mark has on the ground)
const ICONS: Readonly<Record<TrapKind, string>> = {
  'ember-mine': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 5.4v1.6M12 17v1.6M5.4 12H7M17 12h1.6"/>',
  'frost-snare': '<path d="M12 2.5l8.2 4.7v9.6L12 21.500l-8.200-4.700V7.200z"/><path d="M12 7v10M7.700 9.500l8.600 5M16.300 9.500l-8.600 5"/>',
  'stone-spikes': '<path d="M12 2.500L21.500 12 12 21.500 2.500 12z"/><path d="M8.300 15l1.700-5 2 5 2-7 1.900 7"/>',
}
const TONE: Readonly<Record<TrapKind, string>> = { 'ember-mine': '#ff8a4d', 'frost-snare': '#7fd6ff', 'stone-spikes': '#ffc861' }
/** px a finger may slide in a tap; seconds between two looks at the traps */
export const SLIP = 14
const EVERY = 0.15
export const KEYS: readonly string[] = ['KeyZ', 'KeyX', 'KeyC']

export const CSS = `
.ebot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:6px;grid-column:1/-1}
.ebod-siege .ebot{margin-top:0}
.ebot h4{grid-column:1/-1;margin:2px 2px 0;font-size:11px;font-weight:600;line-height:1.1;color:#d8cdb2}
.ebod .ebot-tile{display:grid;grid-template-columns:22px minmax(0,1fr);gap:0 5px;align-content:center;min-width:0;min-height:48px;padding:4px 5px;border-radius:12px;border:1px solid color-mix(in srgb,var(--c) 60%,transparent);background:color-mix(in srgb,var(--c) 14%,transparent);text-align:left}
.ebod .ebot-tile svg{grid-row:1/3;align-self:center;width:22px;height:22px;color:var(--c)}
.ebot-tile b{align-self:end;font-size:11.5px;font-weight:700;line-height:1.1;white-space:nowrap}
.ebot-tile small{font-size:11px;font-weight:500;line-height:1.15;color:#d8cdb2;white-space:nowrap}
.ebod .ebot-tile[aria-disabled=true]{border-color:rgba(243,230,200,.16);background:transparent}
.ebot-tile[aria-disabled=true] :is(b,small){color:#b0a68f}
.ebot-tile[aria-disabled=true] svg{opacity:.45}
/* only while a trap is in the hand: a line beside the Orders button (a base siege: under it), that no finger meets */
.ebod .ebot-say{position:absolute;top:54px;width:max-content;max-width:min(236px,calc(100vw - 24px));margin:0;padding:6px 10px;border-radius:10px;border-left:3px solid var(--c);background:rgba(17,15,12,.94);color:#f7f1e3;font-size:12px;font-weight:600;line-height:1.25;pointer-events:none}
.ebod-raid .ebot-say{right:122px;top:24px;transform:translateY(-50%);max-width:min(300px,calc(100vw - 226px))}
.ebod-siege{position:relative}
.ebod-siege .ebot-say{left:0}
@media (max-height:480px) and (min-width:600px){.ebot h4{display:none}.ebod .ebot-tile{min-height:46px}}
`

export class TrapTiles {
  readonly root = document.createElement('div')
  private readonly say = document.createElement('p')
  private readonly field: TrapField
  private readonly drawer: string
  private readonly tiles: readonly HTMLButtonElement[]
  private finger: { id: number; x: number; y: number; on: HTMLButtonElement } | null = null
  private wait = 0

  constructor(field: TrapField, drawer: string, pick: (kind: TrapKind) => void) {
    this.field = field
    this.drawer = drawer
    const { root, say } = this
    root.className = 'ebot'
    root.setAttribute('role', 'group')
    root.setAttribute('aria-label', 'Traps you place yourself')
    root.innerHTML = `<h4>Place anywhere</h4>${KINDS.map((k, i) => `<button type="button" class="ebot-tile" data-trap="${k}" aria-keyshortcuts="${KEYS[i].slice(3)}" style="--c:${TONE[k]}">${svg(ICONS[k])}<b>${TRAPS[k].name}</b><small></small></button>`).join('')}`
    this.tiles = [...root.querySelectorAll<HTMLButtonElement>('.ebot-tile')]
    say.className = 'ebot-say'
    say.setAttribute('role', 'status')
    say.hidden = true
    const press = (b: HTMLButtonElement): void => {
      this.wait = 0
      if (b.getAttribute('aria-disabled') !== 'true') pick(b.dataset.trap as TrapKind)
    }
    // (as the drawer's own tiles: any finger's tap counts, and a phone sends no click for a second one)
    root.addEventListener('pointerdown', (e) => {
      const on = (e.target as Element).closest<HTMLButtonElement>('.ebot-tile')
      if (on && !this.finger && e.button <= 0) this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, on }
    })
    root.addEventListener('pointerup', (e) => {
      const f = this.finger
      if (f?.id !== e.pointerId) return
      this.finger = null
      if ((e.clientX - f.x) ** 2 + (e.clientY - f.y) ** 2 <= SLIP * SLIP) press(f.on)
    })
    root.addEventListener('pointercancel', (e) => {
      if (this.finger?.id === e.pointerId) this.finger = null
    })
    // Enter, Space and screen readers click without a pointer
    root.addEventListener('click', (e) => {
      const b = e.detail === 0 && (e.target as Element).closest<HTMLButtonElement>('.ebot-tile')
      if (b) press(b)
    })
  }

  /** The drawer is out, on the page these are on. */
  get seen(): boolean {
    return this.root.isConnected && this.root.checkVisibility()
  }

  /** The drawer is out, whatever page. */
  get out(): boolean {
    return !!this.opener(true)
  }

  private opener(open: boolean): HTMLElement | null {
    return document.querySelector<HTMLElement>(`${this.drawer} .ebod-open[aria-expanded=${open}]`)
  }

  shut(): void {
    this.opener(true)?.click()
  }

  /** The line while a trap is carried; null: nothing in the hand. */
  tell(kind: TrapKind | null, text = ''): void {
    const { say } = this
    if (say.hidden !== (kind === null)) say.hidden = kind === null
    if (!kind) return
    if (!say.isConnected) document.querySelector(this.drawer)?.append(say)
    if (say.textContent === text) return
    say.textContent = text
    say.style.setProperty('--c', TONE[kind])
  }

  /** Once a frame, real seconds. The drawer comes with the fight and may be made anew. */
  update(dt: number, live: boolean): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root.isConnected) {
      const note = document.querySelector(`${this.drawer} .ebod-drawer>.ebod-note`)
      if (!note) return
      note.before(this.root)
    }
    if (!this.out) return
    const { traps } = this.field
    for (let i = 0; i < KINDS.length; i++) {
      let left = 0
      for (let k = 0; k < traps.length; k++) if (traps[k].kind === KINDS[i] && !lies(traps[k])) left++
      const can = live && this.field.next(KINDS[i]) !== null
      const text = !live ? 'Not now' : !can ? 'Going off' : left === RULES.each ? TRAPS[KINDS[i]].does : left ? `${left} left` : 'Move oldest'
      const b = this.tiles[i]
      if (b.getAttribute('aria-disabled') !== String(!can)) b.setAttribute('aria-disabled', String(!can))
      const small = b.lastElementChild!
      if (small.textContent !== text) small.textContent = text
    }
  }

  dispose(): void {
    this.root.remove()
    this.say.remove()
  }
}
