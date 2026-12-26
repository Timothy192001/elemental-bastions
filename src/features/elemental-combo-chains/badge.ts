// The chain on the page (`ebkc-` CSS): a mark for each of its five links and its name; in a raid the number too. In a match
// the game counts the hits in a row itself (`#ebco`), so there it lies right under that count and says no second number.
// It comes with the second link and goes by itself; it takes no touch, and a frame without a link touches nothing.
import { CHAIN, surgeAt, type Surge } from './rules.ts'

const CSS = `
.ebkc{position:absolute;z-index:5;pointer-events:none;user-select:none;-webkit-user-select:none;opacity:0;visibility:hidden;transition:opacity .3s,visibility 0s .3s;text-align:right;white-space:nowrap;--c:#fff;
  color:#fff;font:800 11px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.1em;text-transform:uppercase;text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 5px rgba(0,0,0,.75)}
.ebkc.on{opacity:1;visibility:visible;transition:opacity .08s}
.ebkc-in{transform-origin:100% 50%}
.ebkc b{display:none;font:italic 900 34px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:0;color:var(--c);font-variant-numeric:tabular-nums}
.ebkc-marks{display:flex;justify-content:flex-end;gap:5px;padding:2px 2px 6px}
.ebkc-marks i{width:8px;height:8px;rotate:45deg;border-radius:1px;background:rgba(0,0,0,.45);box-shadow:0 0 0 1px rgba(255,255,255,.4)}
.ebkc-marks i.lit{background:var(--c);box-shadow:0 0 0 1px rgba(0,0,0,.45),0 0 7px var(--c)}
.ebkc[data-surge=surge] span,.ebkc[data-surge=finisher] span{color:var(--c)}
.ebkc-match{right:calc(50% - 330px);top:calc(33% + 78px)}
/* (on a phone never past the left edge of the moves: the third reaches 222 of their units in from the right) */
body.eb-phone .ebkc-match{right:max(calc(50% - 178px),calc(max(4px,env(safe-area-inset-right)) + 232*var(--ebe-u,1px)));top:calc(25% + 58px)}
.ebkc-raid{right:max(16px,env(safe-area-inset-right));top:26%}
.ebkc-raid b{display:block}
@media (max-height:480px){.ebkc-raid{top:76px}}
/* upright: under the Sound button, which stands a fixed way from the top */
@media (max-width:600px) and (orientation:portrait){body.eb-phone .ebkc-match{right:calc(50% - 178px);top:max(calc(25% + 58px),calc(env(safe-area-inset-top) + 294px))}}
@media (max-height:480px),(max-width:480px){.ebkc{font-size:10px}.ebkc b{font-size:26px}.ebkc-marks i{width:7px;height:7px}}
`

const POP: Readonly<Record<Surge, number>> = { none: 1.12, surge: 1.35, finisher: 1.6 }

export class Badge {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly inner = document.createElement('div')
  private readonly num = document.createElement('b')
  private readonly word = document.createElement('span')
  private readonly marks: HTMLElement[] = []
  private shown = false
  /** what the page shows: only what differs is written */
  private n = 0
  private said = ''
  private surge = ''
  private color = -1

  constructor(parent: HTMLElement, raid: boolean) {
    const { root, inner } = this
    this.style.textContent = CSS
    document.head.append(this.style)
    root.className = `ebkc ebkc-${raid ? 'raid' : 'match'}`
    root.setAttribute('aria-hidden', 'true')
    inner.className = 'ebkc-in'
    const row = document.createElement('div')
    row.className = 'ebkc-marks'
    for (let i = 0; i < CHAIN.finisher; i++) this.marks.push(row.appendChild(document.createElement('i')))
    inner.append(this.num, row, this.word)
    root.append(inner)
    parent.append(root)
  }

  link(n: number, word: string, color: number, calm: boolean): void {
    if (n < CHAIN.from) return
    const { root } = this
    const surge = surgeAt(n)
    if (n !== this.n) {
      this.num.textContent = String(n)
      for (let i = 0; i < this.marks.length; i++) if (i < n !== i < this.n) this.marks[i].classList.toggle('lit', i < n)
      this.n = n
    }
    if (word !== this.said) this.word.textContent = this.said = word
    if (surge !== this.surge) root.dataset.surge = this.surge = surge
    if (color !== this.color) root.style.setProperty('--c', `#${(this.color = color).toString(16).padStart(6, '0')}`)
    if (!this.shown) root.classList.add('on')
    this.shown = true
    if (!calm) this.inner.animate([{ transform: `scale(${POP[surge]})` }, { transform: 'scale(1)' }], { duration: surge === 'none' ? 160 : 340, easing: 'cubic-bezier(.2,.8,.3,1)' })
  }

  hide(): void {
    if (this.shown) this.root.classList.remove('on')
    this.shown = false
  }

  dispose(): void {
    this.root.remove()
    this.style.remove()
  }
}
