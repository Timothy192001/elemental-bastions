// The order's place in the command bar (`siege-commander-orders`): a sixth button that opens and shuts with its drawer.
// The bar is found on the page by its class; it wears the bar's own clothes (`ebtc-`), and only its place is ours (`ebrc-`).
import type { CrewView } from './detail.ts'

/** Seconds between two looks for the bar, and between two looks at the crew. */
const EVERY = 0.15

// (over the drawer's middle column: on a phone the state card ends above it, and the raid's passing line begins right of it)
const CSS = `
.ebtc-grid .ebrc-pill{position:absolute;left:calc(var(--w) + var(--gap));bottom:calc(100% + var(--gap));width:var(--w);height:var(--h)}
.ebtc-grid .ebrc-pill[data-busy]{background:var(--d);border-color:var(--c)}
.ebtc-grid .ebrc-pill[aria-disabled=true] .ebtc-name{color:#cfc9bb}
.ebtc-grid .ebrc-pill.ebrc-over,.ebtc-grid .ebrc-pill:active{border-color:#fff;background:var(--d)}
.ebtc-grid .ebrc-pill.ebrc-no{animation:ebtc-no .28s}
/* a wide page: the surge gauge hangs over the first two columns */
@media (min-width:1240px) and (min-height:481px){.ebtc-grid .ebrc-pill{left:calc(2*(var(--w) + var(--gap)))}}
/* less wide, with a mouse: the gauge is there too, and the raid's passing line over the third column. Above the gauge, then */
@media (pointer:fine) and (min-width:676px) and (max-width:1239px) and (min-height:481px){.ebtc-grid .ebrc-pill{bottom:calc(100% + 104px)}}
/* (with a phone's bottom inset the state card at its tallest comes within a finger's breadth) */
@media (max-height:480px){.ebtc-grid .ebrc-pill{height:46px;bottom:calc(100% + 4px);padding:3px 5px 4px}.ebtc-grid .ebrc-pill .ebtc-long{display:none}.ebtc-grid .ebrc-pill .ebtc-short{display:inline}}
/* upright: the aim's line and the leap are over the right side */
@media (max-width:675px) and (orientation:portrait){.ebtc-grid .ebrc-pill{left:0}}
/* a small phone held sideways: beside the state card, which hangs lower there; the raid's passing line gives way while the drawer is open */
@media (max-width:760px) and (orientation:landscape){.ebtc-grid .ebrc-pill{left:max(calc(2*(var(--w) + var(--gap))),162px)}.ebct-root:has(.ebrc-pill:not([hidden])) .ebsx-say{opacity:0;transition:none}}
@media (prefers-reduced-motion:reduce){.ebtc-grid .ebrc-pill.ebrc-no{animation:none}}
`
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 6l5 5M10 9l5-5 5 5-3 3zM12.5 9.5L4 18l2 2 8.5-8.5"/></svg>'

/** What stands on the button: a word, or (empty) one to three dots for how much there is to do. */
export function words(v: CrewView): { state: string; pips: 1 | 2 | 3; off: boolean; why: string } {
  const pips = v.worst > 0.55 ? 3 : v.worst > 0.3 ? 2 : 1
  if (v.busy) return { state: `${Math.round(v.progress * 100)}%`, pips, off: v.wait > 0, why: 'they are at work' }
  if (v.wait > 0) return { state: `${Math.ceil(v.wait)} s`, pips, off: true, why: 'they are catching their breath' }
  if (!v.hurt) return { state: 'OK', pips, off: true, why: 'nothing to mend' }
  return { state: '', pips, off: false, why: `${v.hurt} ${v.hurt === 1 ? 'section is' : 'sections are'} damaged` }
}

export class CrewButton {
  private readonly style = document.createElement('style')
  private readonly el = document.createElement('button')
  private readonly page: HTMLElement
  private readonly give: () => boolean
  private readonly state: HTMLElement
  private readonly pips: HTMLElement
  private readonly shade: HTMLElement
  private readonly bar: HTMLElement
  private readonly cooldown: number
  private readonly watch = new MutationObserver(() => this.follow())
  private opener: HTMLButtonElement | null = null
  private wait = 0
  private was = ''

  /** `page`: the raid's root on the page. `give`: true when the order was taken. */
  constructor(page: HTMLElement, cooldown: number, give: () => boolean) {
    this.page = page
    this.cooldown = cooldown
    this.give = give
    this.style.textContent = CSS
    const { el } = this
    el.type = 'button'
    el.className = 'ebrc-pill'
    el.hidden = true
    el.innerHTML = `<i class="ebtc-shade"></i><span class="ebtc-line">${ICON}<span class="ebtc-state"></span><span class="ebtc-pips"><i></i><i></i><i></i></span><kbd>6</kbd></span>
      <span class="ebtc-name"><span class="ebtc-long">Mend Ramparts</span><span class="ebtc-short">Mend</span></span><i class="ebtc-bar"></i>`
    const $ = (s: string): HTMLElement => el.querySelector<HTMLElement>(s)!
    this.state = $('.ebtc-state')
    this.pips = $('.ebtc-pips')
    this.shade = $('.ebtc-shade')
    this.bar = $('.ebtc-bar')
    el.addEventListener('click', () => {
      this.order()
      // (Space and Enter are the hero's again)
      el.blur()
    })
    document.head.append(this.style)
  }

  /** The bar is there, on the page and not hidden. */
  get live(): boolean {
    return !!this.opener?.getClientRects().length
  }

  order(): void {
    if (this.give()) {
      // (a click without a pointer turns the drawer over)
      if (this.open) this.opener!.click()
      return
    }
    this.el.classList.remove('ebrc-no')
    void this.el.offsetWidth
    this.el.classList.add('ebrc-no')
  }

  private get open(): boolean {
    return this.opener?.getAttribute('aria-expanded') === 'true'
  }

  /** As the drawer does. */
  private follow(): void {
    this.el.hidden = !this.open
    this.wait = 0
    window.removeEventListener('pointermove', this.slide, true)
    window.removeEventListener('pointerup', this.slide, true)
    this.el.classList.remove('ebrc-over')
    if (this.el.hidden) return
    window.addEventListener('pointermove', this.slide, true)
    window.addEventListener('pointerup', this.slide, true)
  }

  /** The bar's own way: press its button, slide on to an order, let go. */
  private pressed = false
  // (the bar has turned its drawer already: a press that shut it begins nothing)
  private readonly press = (): void => void (this.pressed = this.open)
  private readonly slide = (e: PointerEvent): void => {
    if (!this.pressed) return
    const over = this.el.contains(document.elementFromPoint(e.clientX, e.clientY))
    this.el.classList.toggle('ebrc-over', over && e.type === 'pointermove')
    if (e.type !== 'pointerup') return
    this.pressed = false
    if (over) this.order()
  }

  private find(): void {
    if (this.opener?.isConnected) return
    this.watch.disconnect()
    this.opener = this.page.querySelector<HTMLButtonElement>('.ebtc-open')
    if (!this.opener) return
    this.opener.addEventListener('pointerdown', this.press)
    this.watch.observe(this.opener, { attributes: true, attributeFilter: ['aria-expanded'] })
    this.opener.parentElement!.append(this.el)
    this.follow()
  }

  /** Once a frame, real seconds; writes only what changed. */
  update(dt: number, view: () => CrewView): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    this.find()
    if (this.el.hidden) return
    const v = view()
    const w = words(v)
    const shade = v.busy ? 0 : v.wait / this.cooldown
    const now = `${w.state}|${w.pips}|${w.off}|${w.why}|${shade.toFixed(2)}|${v.progress.toFixed(2)}`
    if (now === this.was) return
    this.was = now
    const { el } = this
    this.state.textContent = w.state
    this.pips.hidden = !!w.state
    this.pips.dataset.n = String(w.pips)
    this.shade.style.transform = `scaleY(${shade.toFixed(2)})`
    this.bar.style.transform = `scaleX(${v.progress.toFixed(2)})`
    el.toggleAttribute('data-busy', v.busy)
    el.setAttribute('aria-disabled', String(w.off))
    el.title = `Mend Ramparts. The engineers on the wall run to its worst sections and the gate. Now: ${w.why}${w.state ? `. ${w.state}` : ''}`
    el.setAttribute('aria-label', el.title)
  }

  dispose(): void {
    this.watch.disconnect()
    window.removeEventListener('pointermove', this.slide, true)
    window.removeEventListener('pointerup', this.slide, true)
    this.opener?.removeEventListener('pointerdown', this.press)
    this.el.remove()
    this.style.remove()
  }
}
