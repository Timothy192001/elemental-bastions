/** The combo counter on screen (`ebco-` CSS; the rules are combo-count.ts): how many hits in a row, the time left to go on, a word as it grows, and at the end what it did.
 *  Nothing on the page is touched while there is nothing to show. */
import type { ElementId } from './elements.ts'
import { COUNT, countAlpha, countLeft, countWord, type ComboCount } from './combo-count.ts'

const CSS = `
#ebco{position:absolute;right:calc(50% - 330px);top:33%;z-index:5;pointer-events:none;opacity:0;text-align:right;color:#fff;font-family:system-ui,sans-serif;
  text-shadow:0 1px 3px rgba(0,0,0,.75),0 0 14px rgba(0,0,0,.35);--ebco:#ffd76a}
#ebco .ebco-n{display:flex;align-items:baseline;justify-content:flex-end;gap:7px;transform-origin:100% 60%;white-space:nowrap}
#ebco b{font-weight:900;font-size:46px;line-height:.95;font-style:italic;font-variant-numeric:tabular-nums;color:var(--ebco)}
#ebco span{font-weight:800;font-size:13px;letter-spacing:.14em;text-transform:uppercase}
#ebco .ebco-t{height:3px;width:92px;transition:opacity .12s;margin:5px 0 0 auto;border-radius:2px;background:rgba(0,0,0,.45);overflow:hidden}
#ebco .ebco-t i{display:block;height:100%;width:100%;background:var(--ebco);transform-origin:100% 50%}
#ebco small{display:block;height:16px;margin-top:3px;font-weight:700;font-size:13px;letter-spacing:.1em;text-transform:uppercase;font-style:italic}
#ebco.ebco-end small{color:var(--ebco)}
#ebco.ebco-over .ebco-t{opacity:0}
body.eb-phone #ebco{right:calc(50% - 178px);top:25%}
body.eb-phone #ebco b{font-size:32px}
body.eb-phone #ebco span{font-size:11px}
body.eb-phone #ebco .ebco-t{width:66px}
body.eb-phone #ebco small{font-size:11px;height:13px;margin-top:2px}
`
const COLOR: Record<ElementId, string> = { earth: '#e9c58e', water: '#7fdcff', fire: '#ffae4a', air: '#d3f7ee' }

export class ComboHud {
  private readonly root = document.createElement('div')
  private readonly num: HTMLElement
  private readonly pop: HTMLElement
  private readonly bar: HTMLElement
  private readonly word: HTMLElement
  private shown = -1
  private text = ''
  private alpha = 0

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebco-css')) {
      const s = document.createElement('style')
      s.id = 'ebco-css'
      s.textContent = CSS
      document.head.append(s)
    }
    this.root.id = 'ebco'
    this.root.setAttribute('aria-hidden', 'true')
    this.root.innerHTML = '<div class="ebco-n"><b>0</b><span>hits</span></div><div class="ebco-t"><i></i></div><small></small>'
    parent.append(this.root)
    this.num = this.root.querySelector('b')!
    this.pop = this.root.querySelector('.ebco-n')!
    this.bar = this.root.querySelector('i')!
    this.word = this.root.querySelector('small')!
  }

  /** Every frame. `calm`: Reduce Motion, the number does not jump. */
  draw(c: ComboCount, el: ElementId, on: boolean, calm: boolean): void {
    const a = on ? countAlpha(c) : 0
    if (a !== this.alpha) this.root.style.opacity = a.toFixed(2)
    this.alpha = a
    if (a <= 0) {
      this.shown = -1
      return
    }
    if (c.hits !== this.shown) {
      this.shown = c.hits
      this.num.textContent = String(c.hits)
      this.root.style.setProperty('--ebco', COLOR[el])
    }
    const say = countWord(c)
    if (say !== this.text) this.word.textContent = this.text = say
    this.root.classList.toggle('ebco-end', say === 'Finisher!')
    this.root.classList.toggle('ebco-over', c.over >= 0)
    const p = calm || c.over >= 0 ? 0 : Math.max(0, 1 - c.since / COUNT.pop)
    this.pop.style.transform = `scale(${(1 + (c.finisher ? 0.4 : 0.22) * p * p).toFixed(3)})`
    this.bar.style.transform = `scaleX(${countLeft(c).toFixed(3)})`
  }

  info(): { text: string; on: boolean; box: { x: number; y: number; w: number; h: number } } {
    const r = this.root.getBoundingClientRect()
    return { text: `${this.num.textContent} ${this.word.textContent}`.trim(), on: +this.root.style.opacity > 0, box: { x: r.x, y: r.y, w: r.width, h: r.height } }
  }
}
