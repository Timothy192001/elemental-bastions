// The horn's tile in the Orders drawer (`src/features/orders-drawer`, not changed: the tile is put among its own). Nothing of
// it is on the screen while the drawer is shut. `ebrh-` CSS.
import { shareOf, stateOf, wordOf, type Rally } from './rules.ts'

/** px a finger may slide in a tap; seconds between two looks at the clock; seconds a "why not" stays */
const SLIP = 14
const EVERY = 0.15
const SAY = 2

export const CSS = `
.ebod .ebrh-tile{overflow:hidden;min-height:46px;gap:1px;padding:4px 3px 8px}
.ebod .ebrh-tile svg{width:18px;height:18px}
.ebrh-tile b{font-size:12px}
.ebrh-tile small{white-space:nowrap}
.ebod .ebrh-tile[data-is=wait]{border-color:rgba(243,230,200,.16);background:transparent}
.ebrh-tile[data-is=wait] :is(b,small){color:#b0a68f}
.ebrh-tile[data-is=wait] svg{opacity:.45}
.ebrh-bar{position:absolute;left:6px;right:6px;bottom:4px;height:3px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}
.ebrh-bar i{display:block;height:100%;border-radius:2px;background:#f1ce88;transform-origin:0 50%}
.ebrh-tile[data-is=wait] .ebrh-bar i{background:#b0a68f}
.ebrh-tile[data-is=ready] .ebrh-bar{visibility:hidden}
/* it shares a row with the toggle, or in a siege with what is there: the drawer grows as little as it can */
.ebod .ebrh-in .ebod-tile[data-id=guns]{grid-column:span 3}
.ebod-siege .ebrh-in .ebod-tile[data-id=guns]{grid-column:span 2;gap:6px;padding:4px 6px}
.ebod-siege .ebrh-in .ebod-tile[data-id=guns]::after{min-width:34px}
.ebod-siege .ebrh-wide .ebrh-tile{grid-column:span 2}
.ebod-siege .ebrh-wide+.ebod-more .ebod-wide{grid-column:span 2}
`

const HTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8c1 7 6 11 12 10l1 3 5-9-4-1-1 3c-5 1-8-2-9-7zM19 4l2-2M21 8h2M15 5V2"/></svg><b>War Horn</b><small></small><span class="ebrh-bar" aria-hidden="true"><i></i></span>`

export class HornTile {
  readonly root = document.createElement('button')
  private readonly call: () => string | null
  private readonly small: HTMLElement
  private readonly bar: HTMLElement
  private finger: { id: number; x: number; y: number } | null = null
  private home: HTMLElement | null = null
  private wait = 0
  private why = ''
  private whyFor = 0
  private share = -1

  /** `call`: null: it sounds; else why not. */
  constructor(call: () => string | null) {
    this.call = call
    const { root } = this
    root.type = 'button'
    root.className = 'ebod-tile ebrh-tile'
    root.title = 'Squads near you: faster and harder blows for 10 seconds'
    root.setAttribute('aria-keyshortcuts', 'R')
    root.innerHTML = HTML
    this.small = root.querySelector('small')!
    this.bar = root.querySelector('i')!
    // (as the drawer's own tiles: any finger's tap counts, and a phone sends no click for a second one)
    root.addEventListener('pointerdown', (e) => {
      if (!this.finger && e.button <= 0) this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
    })
    root.addEventListener('pointerup', (e) => {
      const f = this.finger
      if (f?.id !== e.pointerId) return
      this.finger = null
      if (Math.hypot(e.clientX - f.x, e.clientY - f.y) <= SLIP) this.press()
    })
    root.addEventListener('pointercancel', (e) => {
      if (this.finger?.id === e.pointerId) this.finger = null
    })
    // Enter, Space and screen readers click without a pointer
    root.addEventListener('click', (e) => {
      if (e.detail === 0) this.press()
    })
  }

  /** The drawer is open, so the tile can be seen. */
  get open(): boolean {
    return this.root.isConnected && this.root.checkVisibility()
  }

  press(): void {
    const no = this.call()
    this.wait = 0
    this.why = no ?? ''
    this.whyFor = no ? SAY : 0
    // an order given shuts the drawer: the field is to be seen
    if (no === null) this.root.closest('.ebod')?.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** Once a frame, real seconds. The drawer comes with the battle and may be made anew. */
  update(dt: number, { horn }: Rally): void {
    this.whyFor -= dt
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root.isConnected && !this.settle()) return
    if (this.home!.parentElement?.hidden) return
    const is = stateOf(horn)
    if (this.root.dataset.is !== is) {
      this.root.dataset.is = is
      this.root.setAttribute('aria-disabled', String(is !== 'ready'))
      this.root.setAttribute('aria-pressed', String(is === 'on'))
    }
    const text = this.whyFor > 0 ? this.why : wordOf(horn)
    if (this.small.textContent !== text) this.small.textContent = text
    const share = Math.round(shareOf(horn) * 100) / 100
    if (share !== this.share) this.bar.style.transform = `scaleX(${(this.share = share)})`
  }

  private settle(): boolean {
    const tiles = document.querySelector<HTMLElement>(':is(.ebod-raid,.ebod-siege) .ebod-tiles')
    if (!tiles) return false
    this.home = tiles
    tiles.classList.add('ebrh-in')
    if (!tiles.querySelector('[data-id=guns]')) tiles.classList.add('ebrh-wide')
    tiles.append(this.root)
    return true
  }

  dispose(): void {
    this.root.remove()
    this.home?.classList.remove('ebrh-in', 'ebrh-wide')
  }
}
