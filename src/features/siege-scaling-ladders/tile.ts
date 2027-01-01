// The order's tile in the Orders tray (`orders-drawer`, not changed), on `clean-hud-orders`' page behind More. Nothing of it is
// on the screen while the tray is shut. `ebzl-` CSS.
import { onTap } from '../clean-hud-orders/tap.ts'
import { nameOf, wordOf } from './rules.ts'
import type { Escalade } from './siege.ts'

/** Seconds between two looks. */
const EVERY = 0.15

export const CSS = `
.ebod .ebzl-tile{min-height:50px;gap:1px;padding:4px 3px}
.ebzl-tile[hidden]{display:none!important}
.ebzl-tile svg{width:20px;height:20px}
.ebzl-tile :is(b,small){white-space:nowrap}
.ebzl-tile b{font-variant-numeric:tabular-nums}
.ebod .ebzl-tile[data-is=wait]{border-color:rgba(243,230,200,.16);background:transparent}
.ebzl-tile[data-is=wait] :is(b,small){color:#b0a68f}
.ebzl-tile[data-is=wait] svg{opacity:.45}
/* it takes the third of the War Horn's three places, so the tray is no longer than it was; if another order has done so too, the second */
.ebod.ebho.ebho-2 .ebod-tiles:has(>.ebzl-tile:not([hidden]))>.ebrh-tile{grid-column:span 2}
.ebod.ebho.ebho-2 .ebod-tiles:has(>.ebzl-tile:not([hidden])):has(>.ebvl-tile:not([hidden]))>.ebrh-tile{grid-column:span 1}
`

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 22 10 2M15 22 18 2M9.4 6h8M8.8 10h8M8.2 14h8M7.6 18h8"/></svg>'

export class LadderTile {
  readonly root = document.createElement('button')
  private readonly escalade: Escalade
  private readonly name: HTMLElement
  private readonly small: HTMLElement
  private wait = 0

  constructor(escalade: Escalade) {
    this.escalade = escalade
    const { root } = this
    root.type = 'button'
    root.className = 'ebod-tile ebzl-tile'
    root.title = 'The squad at the wall climbs it: its blades fight the guards and the turrets up there'
    root.setAttribute('aria-keyshortcuts', '-')
    root.innerHTML = `${ICON}<b></b><small></small>`
    this.name = root.querySelector('b')!
    this.small = root.querySelector('small')!
    onTap(root, () => this.press())
  }

  private get tray(): HTMLElement | null {
    return this.root.closest<HTMLElement>('.ebod')
  }

  /** Is the tray open, with this siege's tile in it (on either page)? */
  get open(): boolean {
    const { tray } = this
    return !!tray?.isConnected && !tray.hidden && !this.root.hidden && !tray.querySelector<HTMLElement>('.ebod-drawer')!.hidden
  }

  press(): void {
    const { tray } = this
    if (!tray) return
    const no = this.escalade.give()
    this.show()
    if (no !== null) {
      // the tray stays and says why, and another can be picked
      const note = tray.querySelector('.ebod-note')!
      note.textContent = no
      // (on a phone held sideways the tray is longer than the page, and its last line out of sight)
      note.scrollIntoView({ block: 'nearest' })
      return
    }
    // an order given shuts the tray: the field is to be seen
    tray.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** Once a frame, real seconds. The tray comes with the battle and may be made anew. */
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root.isConnected) document.querySelector('.ebod-siege .ebod-tiles')?.append(this.root)
    if (this.root.isConnected) this.show()
  }

  private show(): void {
    const { root, escalade } = this
    const gone = escalade.match.stage !== 'outer'
    if (root.hidden !== gone) root.hidden = gone
    const { state } = escalade
    if (root.dataset.is !== state) {
      root.dataset.is = state
      root.setAttribute('aria-disabled', String(state !== 'ready'))
      root.setAttribute('aria-pressed', String(state === 'on'))
    }
    // (a phone's small tiles show the name alone: so the seconds are in it)
    const name = nameOf(state, escalade.left)
    const word = wordOf(state, escalade.up)
    if (this.name.textContent === name && this.small.textContent === word) return
    this.name.textContent = name
    this.small.textContent = word
    root.setAttribute('aria-label', `Ladders: ${word}${state === 'wait' ? `, ${name}` : ''}`)
  }

  dispose(): void {
    this.root.remove()
  }
}
