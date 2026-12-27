// The portcullis' line in the Orders drawer of a defence (`src/features/orders-drawer`, not changed: the tile is put among
// its own). Nothing of it is on the screen while the drawer is shut. `ebpc-` CSS.
import { stageOf, type Iron } from './rules.ts'

/** px a finger may slide in a tap; seconds between two looks; seconds a "why not" stays */
const SLIP = 14
const EVERY = 0.15
const SAY = 2.4

export const CSS = `
.ebod .ebpc-tile{position:relative;grid-column:1/-1;flex-direction:row;justify-content:flex-start;gap:10px;min-height:46px;padding:4px 12px 8px;text-align:left;overflow:hidden}
.ebpc-tile span{flex:1;min-width:0}
.ebpc-tile b,.ebpc-tile small{display:block;white-space:nowrap}
.ebpc-tile small{margin-top:2px}
.ebpc-tile em{flex:none;min-width:58px;padding:5px 8px;border-radius:12px;background:rgba(255,255,255,.12);text-align:center;font-style:normal}
.ebod .ebpc-tile[aria-pressed=true] em{background:#f1ce88;color:#21180c}
.ebpc-tile i{position:absolute;left:12px;right:12px;bottom:4px;height:3px;border-radius:2px;background:#f1ce88;transform-origin:0 50%}
.ebpc-tile[data-worn="1"] i{background:#ffb35c}
.ebpc-tile:is([data-worn="2"],[data-worn="3"]) i{background:#ff7d5c}
.ebod .ebpc-tile[aria-disabled=true]{border-color:rgba(243,230,200,.16);background:transparent}
.ebpc-tile[aria-disabled=true] :is(b,small,em){color:#b0a68f}
`

const HTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V9a9 9 0 0 1 18 0v12M8 5v14l1 2M12 3v16M16 5v14l-1 2M4 10h16M4 15h16"/></svg><span><b>Portcullis</b><small></small></span><em></em><i aria-hidden="true"></i>'

export interface Winch {
  readonly iron: Iron
  readonly fallen: boolean
  readonly pikesN: number
  /** null: done; else why not */
  order(): string | null
}

/** What stands on the tile: how it is, and what a tap does. */
export function wordsOf(w: Winch): { is: string; act: string } {
  const { phase } = w.iron
  if (w.fallen) return { is: 'Fallen with the gate', act: '\u2013' }
  if (phase === 'broken') return { is: w.pikesN ? 'Broken. Pikes hold the gate' : 'Broken', act: '\u2013' }
  if (phase === 'raised') return { is: 'Up. The gate takes every blow', act: 'Drop' }
  if (phase === 'rising') return { is: 'Being wound up', act: 'Drop' }
  if (phase === 'falling') return { is: 'Falling', act: '\u2013' }
  const worn = stageOf(w.iron)
  return { is: w.pikesN ? 'Down. Pikes in the gateway' : worn === 2 ? 'Down, and badly buckled' : worn ? 'Down, and dented' : 'Down before the gate', act: 'Raise' }
}

export class PortcullisTile {
  readonly root = document.createElement('button')
  private readonly of: Winch
  private readonly small: HTMLElement
  private readonly act: HTMLElement
  private readonly bar: HTMLElement
  private finger: { id: number; x: number; y: number } | null = null
  private wait = 0
  private why = ''
  private whyFor = 0

  constructor(of: Winch) {
    this.of = of
    const { root } = this
    root.type = 'button'
    root.className = 'ebod-tile ebpc-tile'
    root.innerHTML = HTML
    this.small = root.querySelector('small')!
    this.act = root.querySelector('em')!
    this.bar = root.querySelector('i')!
    // (as the drawer's own tiles: any finger's tap counts, and a phone sends no click for a second one)
    root.addEventListener('pointerdown', (e) => {
      if (!this.finger && e.button <= 0) this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
    })
    root.addEventListener('pointerup', (e) => {
      const f = this.finger
      if (f?.id !== e.pointerId) return
      this.finger = null
      if ((e.clientX - f.x) ** 2 + (e.clientY - f.y) ** 2 <= SLIP * SLIP) this.press()
    })
    root.addEventListener('pointercancel', (e) => {
      if (this.finger?.id === e.pointerId) this.finger = null
    })
    // Enter, Space and screen readers click without a pointer
    root.addEventListener('click', (e) => {
      if (e.detail === 0) this.press()
    })
  }

  private press(): void {
    const no = this.of.order()
    this.wait = 0
    this.why = no ?? ''
    this.whyFor = no ? SAY : 0
    // an order given shuts the drawer: the gate is to be seen
    if (no === null) this.root.closest('.ebod')?.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')?.click()
  }

  /** Once a frame, real seconds. The drawer comes with the siege and may be made anew. */
  update(dt: number): void {
    this.whyFor -= dt
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    const { root, of } = this
    if (!root.isConnected) {
      const tiles = document.querySelector('.ebod-siege .ebod-tiles')
      if (!tiles) return
      tiles.append(root)
    }
    // (shut, it opens with the words as they are now)
    if (root.closest<HTMLElement>('.ebod-drawer')?.hidden) return void (this.wait = 0)
    const { is, act } = wordsOf(of)
    set(root, 'aria-pressed', String(of.iron.phase === 'down'))
    set(root, 'aria-disabled', String(act === '\u2013'))
    set(root, 'data-worn', String(of.fallen ? 3 : stageOf(of.iron)))
    text(this.small, this.whyFor > 0 ? this.why : is)
    text(this.act, act)
    const share = `scaleX(${of.fallen ? 0 : Math.round((of.iron.hp / of.iron.max) * 100) / 100})`
    if (this.bar.style.transform !== share) this.bar.style.transform = share
  }

  dispose(): void {
    this.root.remove()
  }
}

const set = (e: Element, name: string, value: string): void => {
  if (e.getAttribute(name) !== value) e.setAttribute(name, value)
}
const text = (e: Element, words: string): void => {
  if (e.textContent !== words) e.textContent = words
}
