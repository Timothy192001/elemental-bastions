// "Volley Focus" in the raid's Orders drawer: one more small button in its last rows, there only while the drawer is open.
// The drawer lays those rows anew whenever one of its own changes; ours goes back in before the picture is drawn.
export const NAME = 'Volley Focus'

export class FocusChip {
  readonly button = document.createElement('button')
  private readonly page: ParentNode
  private readonly watch = new MutationObserver(() => this.sit())
  private rows: HTMLElement | null = null
  private finger: { id: number; x: number; y: number } | null = null

  /** `page`: the raid's; `flip`: turns it over and says how it stands now. */
  constructor(page: ParentNode, on: boolean, flip: () => boolean) {
    this.page = page
    const b = this.button
    b.type = 'button'
    // (the drawer's own look for a small button that is on or off)
    b.className = 'ebod-chip ebwa-focus'
    // (two words, two lines where a column is as narrow as on a phone)
    b.style.padding = '3px 10px'
    b.textContent = NAME
    b.title = 'Every wall-archer at one mark: rams first, then whoever is nearest the gate'
    b.setAttribute('aria-pressed', String(on))
    const press = (): void => {
      b.setAttribute('aria-pressed', String(flip()))
      // an order is given and the drawer shuts, as with all its others
      const open = b.closest('.ebod')?.querySelector<HTMLElement>('.ebod-open[aria-expanded=true]')
      open?.click()
    }
    // (the drawer swallows the clicks of a touch: a tap is counted as it does)
    b.addEventListener('pointerdown', (e) => {
      if (e.button <= 0) this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY }
    })
    b.addEventListener('pointercancel', () => (this.finger = null))
    b.addEventListener('pointerup', (e) => {
      const f = this.finger
      this.finger = null
      if (f?.id === e.pointerId && Math.hypot(e.clientX - f.x, e.clientY - f.y) <= 14) press()
    })
    // Enter, Space and screen readers click without a pointer
    b.addEventListener('click', (e) => {
      if (e.detail === 0) press()
    })
  }

  /** Looks for the drawer until it is there (another feature's: without it the archers shoot as they do by themselves). */
  find(): void {
    if (this.rows?.isConnected) return
    this.watch.disconnect()
    this.rows = this.page.querySelector<HTMLElement>('.ebod-raid .ebod-more')
    if (!this.rows) return
    this.watch.observe(this.rows, { childList: true })
    this.sit()
  }

  private sit(): void {
    if (this.rows && this.rows.lastElementChild !== this.button) this.rows.append(this.button)
  }

  dispose(): void {
    this.watch.disconnect()
    this.button.remove()
  }
}
