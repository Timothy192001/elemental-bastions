// The tour's corner card (`ebtt-` CSS): the four places with their ticks, an arrow and the metres to the next one, and
// Skip Tour. Only that button takes a touch: a thumb on the rest of the card still walks and looks.
import type { TourStep, TourStepId } from './onboardingSteps.ts'

const CSS = `
.ebtt-card{position:absolute;z-index:5;top:calc(max(8px,env(safe-area-inset-top)) + var(--ebtt-top,56px));right:max(10px,env(safe-area-inset-right));box-sizing:border-box;width:236px;
  padding:0 12px 9px;border:1px solid rgba(243,230,200,.2);border-radius:12px;background:rgba(20,17,14,.8);color:#f3e6c8;font:500 14px/1.3 "Avenir Next","Segoe UI",sans-serif;
  pointer-events:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;transition:opacity .5s}
.ebtt-card *{box-sizing:border-box}
.ebtt-card[hidden],.ebtt-card [hidden]{display:none!important}
.ebtt-head{display:flex;align-items:center;justify-content:space-between;min-height:44px}
.ebtt-head strong{font-size:15px;color:#ffe3a6}
.ebtt-card button{pointer-events:auto;min-height:44px;margin:0 -12px 0 0;padding:0 12px;border:0;border-radius:12px;background:none;color:#e0d2b0;font:600 13px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebtt-card button:hover{color:#fff}
.ebtt-card button:focus-visible{outline:2px solid #ffd76a;outline-offset:-4px}
.ebtt-card ol{margin:0;padding:0;list-style:none}
.ebtt-card li{display:grid;grid-template-columns:18px 1fr;column-gap:8px;align-items:center;padding:2px 0;color:#c9bc9d}
.ebtt-tick{display:block;width:16px;height:16px;border:1.5px solid rgba(243,230,200,.45);border-radius:50%}
.ebtt-tick path{fill:none;stroke:#1a2410;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:14;stroke-dashoffset:14}
.ebtt-card li.ebtt-done{color:#a9d989}
.ebtt-done .ebtt-tick{border-color:#a9d989;background:#a9d989}
.ebtt-done .ebtt-tick path{stroke-dashoffset:0;transition:stroke-dashoffset .3s .05s}
.ebtt-card li.ebtt-now{color:#fff3d6;font-weight:650}
.ebtt-now .ebtt-tick{border-color:#ffd76a}
.ebtt-more{grid-column:2;font-size:13px;font-weight:500;color:#d9cba9}
.ebtt-way{display:flex;align-items:center;gap:5px;margin-top:2px;color:#ffd76a;font-weight:650;font-variant-numeric:tabular-nums}
.ebtt-way svg{width:16px;height:16px;fill:currentColor}
.ebtt-card p{margin:0}
.ebtt-bye{padding-bottom:3px;text-wrap:pretty}
.ebtt-card.ebtt-over{border-color:#a9d989}
.ebtt-card.ebtt-over .ebtt-head strong::after{content:" \\2713";color:#a9d989}
.ebtt-card.ebtt-out{opacity:0}
.ebtt-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ebtt-card.ebtt-still,.ebtt-card.ebtt-still *{transition:none!important}
/* a short phone: the card stays above the walk-up prompt */
@media (max-height:345px){.ebtt-more p{display:none}.ebtt-card{line-height:1.2;padding-bottom:6px}}
@media (prefers-reduced-motion:reduce){.ebtt-card,.ebtt-card *{transition:none!important}}
`

const TICK = '<svg class="ebtt-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4l2.7 2.7L12 5.6"/></svg>'
const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l5.2 12.2L8 11l-5.2 2.7z"/></svg>'

function addStyles(): void {
  if (document.getElementById('ebtt-css')) return
  const s = document.createElement('style')
  s.id = 'ebtt-css'
  s.textContent = CSS
  document.head.append(s)
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export class OnboardingToastHud {
  private readonly card = make('section', 'ebtt-card')
  private readonly title = make('strong')
  private readonly skip = make('button', '', 'Skip Tour')
  private readonly list = make('ol')
  private readonly bye = make('p', 'ebtt-bye')
  private readonly say = make('p', 'ebtt-say')
  private readonly rows = new Map<TourStepId, { li: HTMLLIElement; more: HTMLElement }>()
  private readonly way = make('span', 'ebtt-way')
  private readonly metres = make('span')
  private readonly arrow: SVGElement
  private far = -1
  private turn = NaN

  constructor(parent: HTMLElement, steps: readonly TourStep[], onSkip: () => void) {
    addStyles()
    const { card, skip, way, say } = this
    card.hidden = true
    card.setAttribute('aria-label', 'Base tour')
    say.setAttribute('role', 'status')
    skip.type = 'button'
    // (no focus from a click: Enter would then be both the walk's key and the button)
    skip.addEventListener('mousedown', (e) => e.preventDefault())
    skip.addEventListener('click', onSkip)
    const head = make('div', 'ebtt-head')
    head.append(this.title, skip)
    for (const s of steps) {
      const li = make('li')
      li.innerHTML = TICK
      const more = make('div', 'ebtt-more')
      more.append(make('p', '', s.text))
      li.append(make('span', '', s.title), more)
      this.list.append(li)
      this.rows.set(s.id, { li, more })
    }
    way.innerHTML = ARROW
    this.arrow = way.querySelector('svg')!
    way.append(this.metres)
    card.append(head, this.list, this.bye, say)
    parent.append(card)
  }

  get shown(): boolean {
    return !this.card.hidden
  }

  show(on: boolean, still = false): void {
    this.card.hidden = !on
    this.card.classList.toggle('ebtt-still', still)
  }

  /** The list as it is now; `next` is the place to go. */
  steps(done: readonly TourStepId[], next: TourStep): void {
    this.over(false)
    this.title.textContent = `Your base ${done.length}/${this.rows.size}`
    for (const [id, { li, more }] of this.rows) {
      const now = id === next.id
      li.classList.toggle('ebtt-done', done.includes(id))
      li.classList.toggle('ebtt-now', now)
      if (now) li.setAttribute('aria-current', 'step')
      else li.removeAttribute('aria-current')
      more.hidden = !now
      if (now) more.append(this.way)
    }
    this.say.textContent = `${done.length} of ${this.rows.size} visited. Next: ${next.title}. ${next.text}`
  }

  /** The way to the next place: metres, and radians clockwise from straight ahead. The page is touched only on a change. */
  lead(far: number, turn: number): void {
    const m = Math.round(far)
    if (m !== this.far) {
      this.far = m
      this.metres.textContent = `${m} m`
    }
    const deg = Math.round((turn * 180) / Math.PI / 4) * 4
    if (deg !== this.turn) {
      this.turn = deg
      this.arrow.style.transform = `rotate(${deg}deg)`
    }
  }

  /** All four seen: the last words in place of the list. */
  finish(): void {
    this.over(true)
    this.title.textContent = 'You know your base'
    this.bye.textContent = 'Train a squad, forge its weapons, then march from the War Gate.'
    this.say.textContent = 'Tour done.'
  }

  fade(on: boolean): void {
    this.card.classList.toggle('ebtt-out', on)
  }

  private over(on: boolean): void {
    this.card.classList.toggle('ebtt-over', on)
    this.list.hidden = this.skip.hidden = on
    this.bye.hidden = !on
    this.fade(false)
  }

  destroy(): void {
    this.card.remove()
  }
}
