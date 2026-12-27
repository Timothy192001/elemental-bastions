// The list on the page (prefix `ebop-`): small, under the city's name, and every touch but one on its cross goes through it.
import { STEPS, nextStep, type Progress } from './rules.ts'

const CSS = `
.ebop{position:absolute;z-index:2;left:max(12px,env(safe-area-inset-left));top:calc(66px + env(safe-area-inset-top,0px));box-sizing:border-box;width:max-content;max-width:min(320px,calc(100vw - 24px));padding:8px 46px 9px 12px;
  border:1px solid rgba(243,230,200,.22);border-radius:12px;background:rgba(20,17,14,.62);color:#f3e6c8;font:500 13px/1.3 "Avenir Next","Segoe UI",sans-serif;pointer-events:none;user-select:none;-webkit-user-select:none;animation:ebop-in .45s ease-out}
.ebop[hidden]{display:none}
.ebop strong{display:block;margin-bottom:3px;color:#ffe3a6;font-size:13px}
.ebop strong small{margin-left:7px;color:#cbbd9c;font-size:12px;font-variant-numeric:tabular-nums}
.ebop ol{margin:0;padding:0;list-style:none}
.ebop li{position:relative;padding-left:19px;color:#d8caaa}
.ebop li::before{content:"";position:absolute;left:1px;top:.32em;box-sizing:border-box;width:10px;height:10px;border:1.5px solid rgba(243,230,200,.55);border-radius:50%}
.ebop li.next{color:#fff4dc}
.ebop li.next::before{border-color:#ffd76a}
.ebop li.done{color:#a99c80}
.ebop li.done::before{left:3px;top:.18em;width:5px;height:9px;border:solid #a9e67c;border-width:0 2px 2px 0;border-radius:0;transform:rotate(45deg)}
.ebop p{margin:0;color:#d8caaa;font-size:12.5px;text-wrap:pretty}
.ebct-root .ebop button{position:absolute;right:0;top:0;display:block;width:44px;height:44px;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:12px;background:none;box-shadow:none;color:#d8caaa;font:500 15px/44px system-ui,sans-serif;text-align:center;pointer-events:auto;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebct-root .ebop button:hover{color:#fff4dc}
.ebct-root .ebop button:focus-visible{outline:2px solid #ffd76a;outline-offset:-6px}
/* (at once, and not at the next look) */
:is(.ebct-building,.ebct-defend,.ebct-manning) .ebop{display:none}
@keyframes ebop-in{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.ebop{animation:none}}
/* the compass and the map, once somebody has turned them on (city-hud-clean): under the one, beside the other */
.ebhc-show-nav .ebop{top:var(--ebcx-under,132px)}
@media (max-width:480px){.ebhc-show-nav .ebop{max-width:calc(100vw - 176px)}}
`

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = make('style')
  s.id = 'ebop-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

export class Banner {
  private readonly el = make('section', 'ebop')
  private readonly body = make('div')

  /** `onClose`: the cross. The list is made hidden. */
  constructor(root: HTMLElement, p: Progress, onClose: () => void) {
    const { el, body } = this
    el.hidden = true
    el.setAttribute('aria-label', 'First steps in your base')
    body.setAttribute('aria-live', 'polite')
    const close = make('button', '', '✕')
    close.type = 'button'
    close.setAttribute('aria-label', 'Hide the first steps for good')
    close.addEventListener('click', onClose)
    // a press on it is no drag on the base, nor a tap on what stands behind it
    for (const type of ['pointerdown', 'mousedown', 'click'] as const) close.addEventListener(type, stop)
    el.append(body, close)
    this.paint(p)
    root.append(el)
  }

  /** Only when something was done: every write works out the page's styles anew. */
  paint(p: Progress): void {
    const next = nextStep(p)
    const title = make('strong', '', next ? 'First steps' : 'Your base is under way')
    if (!next) return this.body.replaceChildren(title, make('p', '', 'Built, trained and marched. The rest is yours.'))
    title.append(make('small', '', `${p.done.length}/${STEPS.length}`))
    const list = make('ol')
    for (const s of STEPS) {
      const done = p.done.includes(s.id)
      const li = make('li', done ? 'done' : s === next ? 'next' : '', s.title)
      if (done) li.setAttribute('aria-label', `${s.title}: done`)
      if (s === next) li.append(make('p', '', s.how))
      list.append(li)
    }
    this.body.replaceChildren(title, list)
  }

  show(on: boolean): void {
    if (this.el.hidden === on) this.el.hidden = !on
  }

  dispose(): void {
    this.el.remove()
  }
}

const stop = (e: Event): void => e.stopPropagation()
