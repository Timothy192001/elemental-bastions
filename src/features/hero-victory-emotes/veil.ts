// What of the page makes room for the closing picture.
// In a match the moves nobody can use any more go, and the call ("K.O.") stands under the fighters, not on their faces.
// The raid's end card comes up at once and would lie over the hero. While the closing picture runs it waits, unseen, and
// comes in when that is over; one tap or key brings it at once. `ebhv-` on the city's page; adds no button.
export const VEIL = {
  /** s the picture has to itself: held, lost */
  held: 3.3,
  lost: 3.9,
} as const

const CSS = `
body.ebhv-film #ebe-hud,body.ebhv-film #touch,body.ebhv-film #hint,body.ebhv-film #lookmsg,body.ebhv-film .ebe-pillar,body.ebhv-film #eb-tac-stamina{opacity:0!important;pointer-events:none!important;transition:opacity .25s}
body.ebhv-film #touch *{pointer-events:none!important}
body.ebhv-film #ebd-call{top:auto!important;bottom:max(7vh,calc(env(safe-area-inset-bottom) + 16px));transform:translateX(-50%)!important;width:max-content;white-space:nowrap;font-size:clamp(17px,5vw,30px)!important}
.ebhv-wait .ebcw-end{opacity:0!important;pointer-events:none!important}
.ebhv-in .ebcw-end{animation:ebhv-in .4s ease-out}
@keyframes ebhv-in{from{opacity:0}}`

let sheet: HTMLStyleElement | null = null

function style(): void {
  if (!sheet) {
    sheet = document.createElement('style')
    sheet.textContent = CSS
  }
  if (!sheet.isConnected) document.head.append(sheet)
}

/** The match's page as the closing picture wants it, or as it was. */
export function film(on: boolean): void {
  if (on) style()
  document.body.classList.toggle('ebhv-film', on)
}

export class Veil {
  private readonly page: HTMLElement
  private left: number
  private readonly events = ['pointerdown', 'keydown'] as const

  constructor(page: HTMLElement, seconds: number) {
    this.page = page
    this.left = seconds
    style()
    page.classList.remove('ebhv-in')
    page.classList.add('ebhv-wait')
    for (const e of this.events) addEventListener(e, this.skip, true)
  }

  get up(): boolean {
    return this.left > 0
  }

  step(dt: number): void {
    if (this.up && (this.left -= dt) <= 0) this.lift()
  }

  private readonly skip = (e: Event): void => {
    if (e instanceof KeyboardEvent && (e.repeat || e.ctrlKey || e.metaKey || e.altKey)) return
    e.stopImmediatePropagation()
    if (e.cancelable) e.preventDefault()
    this.left = 0
    this.lift()
    if (e.type !== 'pointerdown') return
    // the click that belongs to this very tap must not land on the card that has just come up
    const eat = (c: Event): void => {
      c.stopImmediatePropagation()
      c.preventDefault()
    }
    addEventListener('click', eat, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', eat, true), 350)
  }

  private lift(): void {
    for (const e of this.events) removeEventListener(e, this.skip, true)
    if (!this.page.classList.contains('ebhv-wait')) return
    this.page.classList.remove('ebhv-wait')
    this.page.classList.add('ebhv-in')
  }

  /** The city, or the raid, is gone. */
  drop(): void {
    this.left = 0
    this.lift()
    this.page.classList.remove('ebhv-in')
  }

  static clean(): void {
    sheet?.remove()
    sheet = null
  }
}
