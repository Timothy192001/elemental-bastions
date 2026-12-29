// The three orders in the Orders tray (`orders-drawer`, not changed), on `clean-hud-orders`' page behind More. They have the
// place of the plans before the wall (`siege-battle-plans`), which cannot be given in here: one row there at a time, so the
// tray is no longer than it was. Nothing of it is on the screen while the tray is shut. `ebib-` CSS.
import type { CommandId } from '../../bases/siege/commands/index.ts'
import { DETOURS, detourOf, type DetourId } from './rules.ts'
import type { StreetFight } from './siege.ts'

/** px a finger may slide in a tap; seconds between two looks */
const SLIP = 14
const EVERY = 0.15

export const CSS = `
.ebib-row{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ebib-row[hidden],.ebod-tiles:has(>.ebib-row:not([hidden]))>.ebbp-row{display:none!important}
.ebod .ebib-row .ebod-tile{min-height:54px;gap:2px;padding:4px 3px}
.ebib-row .ebod-tile svg{width:20px;height:20px}
.ebib-row .ebod-tile small{white-space:nowrap}
/* the champion's bar (\`siege-champions\`) runs across the open tray on a phone held upright, right over these */
body.eb-phone.ebib-open #ebw-bar{visibility:hidden}
`

const svg = (inner: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS: Readonly<Record<DetourId, string>> = {
  guns: svg('<path d="M4 14l11-6 2 4-11 6zM7 17l-1 4M11 15l2 6"/><path d="M3 4l18 17"/>'),
  help: svg('<circle cx="8" cy="7" r="3"/><path d="M3 20c0-5 2-8 5-8s5 3 5 8M16 9l5 5M21 9l-5 5"/>'),
  split: svg('<path d="M12 21v-7M12 14L5 5M12 14l7-9M5 10V5h5M19 10V5h-5"/>'),
}

/** The tray's own tile for an order to everybody. */
const TILE_OF: Partial<Record<CommandId, string>> = { 'attack-wall': 'charge', regroup: 'hold', scatter: 'flank', 'follow-hero': 'rally' }

export class StreetTiles {
  readonly row = document.createElement('div')
  private readonly fight: StreetFight
  private readonly tiles = new Map<DetourId, HTMLButtonElement>()
  private root: HTMLElement | null = null
  private wait = 0
  /** what we last wrote on the Orders button; '' while it is not ours */
  private word = ''
  private wasOpen = false

  constructor(fight: StreetFight) {
    this.fight = fight
    this.row.className = 'ebib-row'
    this.row.hidden = true
    for (const d of DETOURS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebod-tile'
      b.dataset.street = d.id
      b.innerHTML = `${ICONS[d.id]}<b>${d.name}</b><small>${d.does}</small>`
      // (a phone's small tiles show the name alone)
      b.setAttribute('aria-label', `${d.name}: ${d.does}`)
      b.setAttribute('aria-pressed', 'false')
      b.setAttribute('aria-keyshortcuts', d.key.slice(-1))
      this.tap(b, () => this.give(d.id))
      this.tiles.set(d.id, b)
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

  /** Is the tray open, with our row in it? */
  get open(): boolean {
    const { root } = this
    return !!root?.isConnected && !root.hidden && !this.row.hidden && !root.querySelector<HTMLElement>('.ebod-drawer')!.hidden
  }

  give(id: DetourId): void {
    const { root } = this
    if (!root) return
    const no = this.fight.give(id)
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

  /** True: it was for one of ours. */
  key(code: string): boolean {
    const d = this.open && DETOURS.find((x) => x.key === code)
    if (!d) return false
    this.give(d.id)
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
    const out = this.fight.match.stage !== 'inner'
    if (this.row.hidden !== out) this.row.hidden = out
    const { open } = this
    if (open !== this.wasOpen) {
      this.wasOpen = open
      document.body.classList.toggle('ebib-open', open)
    }
    if (this.root) this.show()
  }

  private show(): void {
    const { detour, part, taken } = this.fight
    const root = this.root!
    const word = detour ? detourOf(detour).word[part] : ''
    if (!word && !this.word) return
    // (while the button says "Close", the squads' own cards have the tray's place)
    if (root.closest('.ebod-full')) return
    for (const [id, b] of this.tiles) {
      const on = String(id === detour)
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on)
    }
    const state = root.querySelector('.ebod-open small')!
    if (word) {
      for (const b of root.querySelectorAll('.ebod-tiles>[aria-pressed=true]:is([data-id],.ebho-order)')) b.setAttribute('aria-pressed', 'false')
      if (state.textContent !== word) state.textContent = word
      this.word = word
      return
    }
    // it is over. The tray writes its order anew only when that is another than before, so what stands now is put back here
    if (state.textContent === this.word) {
      const tile = taken && root.querySelector(`.ebod-tiles>[data-id=${TILE_OF[taken]}]`)
      if (tile) tile.setAttribute('aria-pressed', 'true')
      state.textContent = tile ? tile.querySelector('b')!.textContent : ''
    }
    this.word = ''
  }

  dispose(): void {
    this.row.remove()
    document.body.classList.remove('ebib-open')
    this.root = null
  }
}
