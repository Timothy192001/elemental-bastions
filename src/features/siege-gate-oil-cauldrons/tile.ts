// The cauldrons' tile in the Orders drawer (`src/features/orders-drawer`, not changed: the tile is put among its own). Nothing
// of it is on the screen while the drawer is shut. `ebgo-` CSS.
import { shareOf, stateOf, wordOf, type Cauldrons } from './rules.ts'

/** px a finger may slide in a tap; seconds between two looks at the clock; seconds a "why not" stays */
const SLIP = 14
const EVERY = 0.15
const SAY = 2

export const CSS = `
.ebod .ebgo-tile{overflow:hidden;min-height:46px;gap:1px;padding:4px 2px 8px}
.ebod .ebgo-tile svg{width:18px;height:18px}
.ebgo-tile b{font-size:12px}
.ebgo-tile small{white-space:nowrap}
.ebod .ebgo-tile[data-is=wait]{border-color:rgba(243,230,200,.16);background:transparent}
.ebgo-tile[data-is=wait] :is(b,small){color:#b0a68f}
.ebgo-tile[data-is=wait] svg{opacity:.45}
.ebgo-bar{position:absolute;left:6px;right:6px;bottom:4px;height:3px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}
.ebgo-bar i{display:block;height:100%;border-radius:2px;background:#b0a68f;transform-origin:0 50%}
.ebgo-tile:not([data-is=wait]) .ebgo-bar{visibility:hidden}
/* it shares the toggle's row: the drawer grows as little as it can */
.ebod .ebod-tiles.ebgo-in .ebod-tile[data-id=guns]{grid-column:span 2;gap:6px;padding:4px 6px}
.ebod .ebod-tiles.ebgo-in .ebod-tile[data-id=guns]::after{min-width:34px}
.ebod .ebod-tiles.ebgo-in:not(.ebrh-in) .ebgo-tile{grid-column:span 2}
.ebod.ebod-siege .ebod-tiles.ebgo-in+.ebod-more .ebod-wide{grid-column:1/-1}
`

const HTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h14M5 4c-1 8 1 11 5 11s6-3 5-11M17 6c4 0 4 4 4 6M21 16v1M18 19v1M21 21v1"/></svg><b>Cauldrons</b><small></small><span class="ebgo-bar" aria-hidden="true"><i></i></span>`

export class CauldronTile {
  readonly root = document.createElement('button')
  private readonly vats: Cauldrons
  private readonly small: HTMLElement
  private readonly bar: HTMLElement
  private finger: { id: number; x: number; y: number } | null = null
  private home: HTMLElement | null = null
  private wait = 0
  private why = ''
  private whyFor = 0
  private share = -1

  constructor(vats: Cauldrons) {
    this.vats = vats
    const { root } = this
    root.type = 'button'
    root.className = 'ebod-tile ebgo-tile'
    root.title = `${vats.brew.name} on whoever stands at the gate. The crew pours by itself on a crowd of three.`
    root.setAttribute('aria-keyshortcuts', 'Y')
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
    const no = this.vats.pour()
    this.wait = 0
    this.why = no ?? ''
    this.whyFor = no ? SAY : 0
    // an order given shuts the drawer: the gate is to be seen
    if (no === null) this.root.closest('.ebod')?.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** Once a frame, real seconds. The drawer comes with the battle and may be made anew. */
  update(dt: number): void {
    this.whyFor -= dt
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root.isConnected && !this.settle()) return
    if (this.home!.parentElement?.hidden) return
    const { vats, root } = this
    const no = vats.front.shut()
    const is = no ? 'wait' : stateOf(vats)
    if (root.dataset.is !== is) {
      root.dataset.is = is
      root.setAttribute('aria-disabled', String(is !== 'ready'))
      root.setAttribute('aria-pressed', String(is === 'on'))
    }
    const text = this.whyFor > 0 ? this.why : no ?? wordOf(vats)
    if (this.small.textContent !== text) this.small.textContent = text
    const share = Math.round(shareOf(vats) * 100) / 100
    if (share !== this.share) this.bar.style.transform = `scaleX(${(this.share = share)})`
  }

  private settle(): boolean {
    const tiles = document.querySelector<HTMLElement>(':is(.ebod-raid,.ebod-siege) .ebod-tiles')
    if (!tiles) return false
    this.home = tiles
    tiles.classList.add('ebgo-in')
    tiles.append(this.root)
    return true
  }

  dispose(): void {
    this.root.remove()
    this.home?.classList.remove('ebgo-in')
  }
}
