// The three plans in the Orders tray (`orders-drawer`, not changed: they are laid among its own tiles, and `clean-hud-orders`
// keeps them on its page behind More). Nothing of it is on the screen while the tray is shut but one word on the Orders
// button, which is there anyway. `ebbp-` CSS.
import { tileNow } from '../clean-hud-orders/rules.ts'
import { PLANS, planOf, type PlanId } from './rules.ts'
import type { BattlePlans } from './siege.ts'

/** px a finger may slide in a tap; seconds between two looks */
const SLIP = 14
const EVERY = 0.15

export const CSS = `
.ebbp-row{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ebod .ebbp-row .ebod-tile{min-height:54px;gap:2px;padding:4px 3px}
.ebbp-row .ebod-tile svg{width:20px;height:20px}
.ebbp-row .ebod-tile small{white-space:nowrap}
.ebod-open.ebbp-now{animation:ebbp-now .5s ease-out 2}
@keyframes ebbp-now{40%{filter:brightness(1.7)}}
@media (prefers-reduced-motion:reduce){.ebod-open.ebbp-now{animation:none}}
`

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS: Readonly<Record<PlanId, string>> = {
  pincer: svg('<path d="M9 21C3 17 3 9 9 5M15 21c6-4 6-12 0-16M5.5 5H9v3.5M18.5 5H15v3.5"/>'),
  feint: svg('<path d="M6 21V5M3 8l3-3 3 3" stroke-dasharray="3 2.6"/><path d="M11 21c7-2 8-7 8-14M15 10l4-4 3 4"/>'),
  column: svg('<path d="M12 2l5 2v4c0 3-2 4.5-5 6-3-1.5-5-3-5-6V4zM5 15l7 4 7-4M5 19l7 3 7-3"/>'),
}

export class PlanTiles {
  readonly row = document.createElement('div')
  private readonly plans: BattlePlans
  private readonly tiles = new Map<PlanId, HTMLButtonElement>()
  private root: HTMLElement | null = null
  private wait = 0
  /** what we last wrote on the Orders button; '' while it is not ours */
  private word = ''
  private turns = 0

  constructor(plans: BattlePlans) {
    this.plans = plans
    this.row.className = 'ebbp-row'
    for (const p of PLANS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebod-tile'
      b.dataset.plan = p.id
      b.innerHTML = `${ICONS[p.id]}<b>${p.name}</b><small>${p.does}</small>`
      b.setAttribute('aria-pressed', 'false')
      b.setAttribute('aria-keyshortcuts', p.key.slice(-1))
      this.tap(b, () => this.give(p.id))
      this.tiles.set(p.id, b)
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
    const { root } = this
    return !!root?.isConnected && !root.hidden && !root.querySelector<HTMLElement>('.ebod-drawer')!.hidden
  }

  give(id: PlanId): void {
    const { root } = this
    if (!root) return
    const no = this.plans.give(id)
    this.wait = 0
    if (no !== null) {
      // the tray stays and says why, and another can be picked
      root.querySelector('.ebod-note')!.textContent = no
      return
    }
    this.show()
    // an order given shuts the tray: the field is to be seen
    root.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** True: it was for one of the plans. */
  key(code: string): boolean {
    const p = this.open && PLANS.find((q) => q.key === code)
    if (!p) return false
    this.give(p.id)
    return true
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root?.isConnected) {
      this.root = document.querySelector<HTMLElement>('.ebod-siege')
      this.root?.querySelector('.ebod-tiles')?.append(this.row)
    }
    if (this.root) this.show()
  }

  private show(): void {
    const { plan, part, turns } = this.plans
    const root = this.root!
    const word = plan ? planOf(plan).word[part] : ''
    if (!word && !this.word) return
    // (while the button says "Close", the squads' own cards have the tray's place)
    if (root.closest('.ebod-full')) return
    for (const [id, b] of this.tiles) {
      const on = String(id === plan)
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on)
    }
    const state = root.querySelector('.ebod-open small')!
    if (word) {
      for (const b of root.querySelectorAll('.ebod-tiles>[aria-pressed=true]:is([data-id],.ebho-order)')) b.setAttribute('aria-pressed', 'false')
      if (state.textContent !== word) state.textContent = word
      if (turns !== this.turns) {
        const button = root.querySelector('.ebod-open')!
        button.classList.toggle('ebbp-now', part === 'strike')
      }
      this.turns = turns
      this.word = word
      return
    }
    // it is over. The tray writes its order anew only when that is another than before, so what stands now is put back here
    root.querySelector('.ebod-open')!.classList.remove('ebbp-now')
    if (state.textContent === this.word) {
      const id = this.plans.taken ? tileNow(this.plans.match) : null
      const tile = id && root.querySelector(`.ebod-tiles>[data-id=${id}]`)
      if (tile) tile.setAttribute('aria-pressed', 'true')
      state.textContent = tile ? tile.querySelector('b')!.textContent : ''
    }
    this.word = ''
  }

  dispose(): void {
    this.row.remove()
    this.root?.querySelector('.ebod-open')?.classList.remove('ebbp-now')
    this.root = null
  }
}
