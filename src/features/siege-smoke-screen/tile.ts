// The order's tile in the Orders tray (`orders-drawer`, not changed), on `clean-hud-orders`' page behind More. Nothing of it is
// on the screen while the tray is shut. `ebvl-` CSS.
import { onTap } from '../clean-hud-orders/tap.ts'
import { SCREEN, VEIL, nameOf, wordOf } from './rules.ts'
import type { SmokeScreen } from './siege.ts'

/** Seconds between two looks. */
const EVERY = 0.15

export const CSS = `
.ebod .ebvl-tile{min-height:50px;gap:1px;padding:4px 3px}
.ebvl-tile[hidden]{display:none!important}
.ebvl-tile svg{width:20px;height:20px}
.ebvl-tile :is(b,small){white-space:nowrap}
.ebvl-tile b{font-variant-numeric:tabular-nums}
.ebod .ebvl-tile[data-is=wait]{border-color:rgba(243,230,200,.16);background:transparent}
.ebvl-tile[data-is=wait] :is(b,small){color:#b0a68f}
.ebvl-tile[data-is=wait] svg{opacity:.45}
/* it takes the third of the War Horn's three places, so the tray is no longer than it was */
.ebod.ebho.ebho-2 .ebod-tiles:has(>.ebvl-tile:not([hidden]))>.ebrh-tile{grid-column:span 2}
`

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 14a3.5 3.5 0 0 1 .6-6.9A5 5 0 0 1 15 6a4 4 0 0 1 3.6 8M3 18h11M8 22h12M18 18h3"/></svg>'

export class SmokeTile {
  readonly root = document.createElement('button')
  private readonly screen: SmokeScreen
  private readonly name: HTMLElement
  private readonly small: HTMLElement
  private wait = 0

  constructor(screen: SmokeScreen) {
    this.screen = screen
    const { root } = this
    root.type = 'button'
    root.className = 'ebod-tile ebvl-tile'
    root.title = `${VEIL[screen.match.o.attacker].name} round your foremost squad: nobody can aim into it or out of it`
    root.setAttribute('aria-keyshortcuts', SCREEN.key.slice(-1))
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
    const no = this.screen.give()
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
    const { root, screen } = this
    const gone = screen.match.stage !== 'outer'
    if (root.hidden !== gone) root.hidden = gone
    const { state } = screen
    if (root.dataset.is !== state) {
      root.dataset.is = state
      root.setAttribute('aria-disabled', String(state !== 'ready'))
      root.setAttribute('aria-pressed', String(state === 'on'))
    }
    // (a phone's small tiles show the name alone: so the seconds are in it)
    const name = nameOf(state, screen.left)
    if (this.name.textContent === name) return
    this.name.textContent = name
    const word = (this.small.textContent = wordOf(state, screen.road))
    root.setAttribute('aria-label', `Smoke Screen: ${word}${state === 'ready' ? '' : `, ${name}`}`)
  }

  dispose(): void {
    this.root.remove()
  }
}
