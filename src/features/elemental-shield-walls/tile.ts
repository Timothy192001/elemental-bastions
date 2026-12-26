// The Hold Line tile of the Orders drawer (`src/features/orders-drawer`, not changed) says how the shield walls stand: ready,
// how long they hold, how long until the next. No tile, no button is added: the words take the place of its second line, and a
// thin bar runs along its foot. `ebes-` CSS.
import { shareOf, stateOf, wordOf, type ShieldWalls } from './rules.ts'

/** px a finger may slide in a tap (as the drawer's own); seconds between two looks at the clock */
const SLIP = 14
const EVERY = 0.15

export const CSS = `
.ebod .ebes-hold{overflow:hidden}
.ebes-hold small:not(.ebes-word){display:none}
.ebod .ebes-word{white-space:nowrap}
.ebes-hold[data-shields=wait] .ebes-word{color:#b0a68f}
.ebes-hold[data-shields=on] .ebes-word{color:#fff}
.ebes-bar{position:absolute;left:6px;right:6px;bottom:3px;height:3px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}
.ebes-bar i{display:block;height:100%;border-radius:2px;background:#f1ce88;transform-origin:0 50%}
.ebes-hold[data-shields=wait] .ebes-bar i{background:#b0a68f}
.ebes-hold[data-shields=ready] .ebes-bar{visibility:hidden}
`

export class HoldTile {
  /** Hold Line was pressed since it was last asked. */
  private asked = false
  private readonly at: string
  private readonly word = document.createElement('small')
  private readonly bar = document.createElement('span')
  private readonly fill = document.createElement('i')
  private tile: HTMLElement | null = null
  private finger = { id: -1, x: 0, y: 0 }
  private wait = 0
  private share = -1

  /** `root`: the drawer's own class in this battle. */
  constructor(root: 'ebod-raid' | 'ebod-siege') {
    this.at = `.${root} .ebod-tile[data-id=hold]`
    this.word.className = 'ebes-word'
    this.bar.className = 'ebes-bar'
    this.bar.setAttribute('aria-hidden', 'true')
    this.bar.append(this.fill)
  }

  /** The tile can be seen: the drawer is open. */
  get open(): boolean {
    return !!this.tile?.isConnected && this.tile.checkVisibility()
  }

  /** The drawer's button is on the screen, open or shut. */
  get there(): boolean {
    return !!this.tile?.isConnected && !this.tile.closest<HTMLElement>('.ebod')?.hidden
  }

  press(): void {
    this.asked = true
  }

  /** Whether it was pressed; the drawer has given the order by now, or said why not. */
  take(): boolean {
    const was = this.asked
    this.asked = false
    return was
  }

  private readonly down = (e: PointerEvent): void => {
    if (this.finger.id >= 0 || e.button > 0) return
    this.finger.id = e.pointerId
    this.finger.x = e.clientX
    this.finger.y = e.clientY
  }

  private readonly up = (e: PointerEvent): void => {
    if (this.finger.id !== e.pointerId) return
    this.finger.id = -1
    if (Math.hypot(e.clientX - this.finger.x, e.clientY - this.finger.y) <= SLIP) this.press()
  }

  private readonly lost = (e: PointerEvent): void => {
    if (this.finger.id === e.pointerId) this.finger.id = -1
  }

  /** Enter, Space and screen readers click without a pointer. */
  private readonly click = (e: MouseEvent): void => {
    if (e.detail === 0) this.press()
  }

  /** Once a frame, real seconds. The drawer comes with the battle and may be made anew. */
  update(dt: number, walls: ShieldWalls): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.tile?.isConnected && !this.settle()) return
    if (this.tile!.closest<HTMLElement>('.ebod-drawer')?.hidden) return
    const is = stateOf(walls)
    if (this.tile!.dataset.shields !== is) this.tile!.dataset.shields = is
    const text = wordOf(walls)
    if (this.word.textContent !== text) this.word.textContent = text
    const share = Math.round(shareOf(walls) * 100) / 100
    if (share !== this.share) this.fill.style.transform = `scaleX(${(this.share = share)})`
  }

  private settle(): boolean {
    this.leave()
    const tile = document.querySelector<HTMLElement>(this.at)
    if (!tile) return false
    this.tile = tile
    tile.classList.add('ebes-hold')
    tile.append(this.word, this.bar)
    tile.addEventListener('pointerdown', this.down)
    tile.addEventListener('pointerup', this.up)
    tile.addEventListener('pointercancel', this.lost)
    tile.addEventListener('click', this.click)
    return true
  }

  private leave(): void {
    const { tile } = this
    this.tile = null
    this.finger.id = -1
    this.word.remove()
    this.bar.remove()
    if (!tile) return
    tile.classList.remove('ebes-hold')
    delete tile.dataset.shields
    tile.removeEventListener('pointerdown', this.down)
    tile.removeEventListener('pointerup', this.up)
    tile.removeEventListener('pointercancel', this.lost)
    tile.removeEventListener('click', this.click)
  }

  dispose(): void {
    this.leave()
  }
}
