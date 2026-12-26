// One line in the Orders drawer (`src/features/orders-drawer`, not changed: the line is put into it). It is only looked at:
// nothing can be pressed, and nothing of it is on the screen while the drawer is shut. `ebfb-` CSS.
import { titleOf, wordOf, type BannerClock } from './rules.ts'

/** seconds between two looks at the clock */
const EVERY = 0.15

export const CSS = `
.ebfb-row{position:relative;grid-column:1/-1;display:flex;align-items:center;gap:6px;min-height:24px;padding:2px 8px 5px;border-radius:8px;background:rgba(255,255,255,.06);overflow:hidden;font-size:12px;line-height:1.1;white-space:nowrap}
.ebod .ebfb-row svg{width:14px;height:14px}
.ebfb-row b{font-weight:700}
.ebfb-row span{margin-left:auto;font-weight:500;color:#d8cdb2;font-variant-numeric:tabular-nums}
.ebfb-row i{position:absolute;left:0;right:0;bottom:0;height:3px;background:#f1ce88;transform:scaleX(0);transform-origin:0 50%}
.ebfb-row[data-is=fought] span{color:#ffb08a}
.ebfb-row[data-is=fought] i{background:#ff8a5c}
.ebfb-row:is([data-is=morale],[data-is=ours]) :is(svg,b){color:#a9e2a0}
.ebfb-row[data-is=morale] i{background:#8fd48a}
/* a low phone held sideways: the stick begins right under the drawer */
@media (orientation:landscape) and (max-height:385px){
  .ebod-siege .ebod-drawer:has(>.ebfb-row){padding:5px 8px;row-gap:3px}
  .ebfb-row{min-height:19px;padding:1px 8px 3px}
}
`

const HTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 22V2M6 3h13l-4 5 4 5H6"/></svg><b></b><span></span><i aria-hidden="true"></i>'

const text = (e: HTMLElement, t: string): void => {
  if (e.textContent !== t) e.textContent = t
}

export class BannerRow {
  readonly root = document.createElement('div')
  private readonly name: HTMLElement
  private readonly word: HTMLElement
  private readonly bar: HTMLElement
  private drawer: HTMLElement | null = null
  private wait = 0
  private share = -1

  constructor() {
    const { root } = this
    root.className = 'ebfb-row'
    root.setAttribute('role', 'group')
    root.setAttribute('aria-label', 'Banner')
    root.innerHTML = HTML
    this.name = root.querySelector('b')!
    this.word = root.querySelector('span')!
    this.bar = root.querySelector('i')!
  }

  /** Once a frame, real seconds. The drawer comes with the siege and may be made anew. */
  update(dt: number, clock: BannerClock, squads: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = EVERY
    if (!this.root.isConnected && !this.settle()) return
    if (this.drawer!.hidden) {
      // (it opens with the line as it is now, not as it was)
      this.wait = 0
      return
    }
    if (this.root.dataset.is !== clock.state) this.root.dataset.is = clock.state
    text(this.name, titleOf(clock))
    text(this.word, wordOf(clock, squads))
    const share = Math.round(clock.share * 100) / 100
    if (share !== this.share) this.bar.style.transform = `scaleX(${(this.share = share)})`
  }

  private settle(): boolean {
    const drawer = document.querySelector<HTMLElement>('.ebod-siege .ebod-drawer')
    if (!drawer) return false
    this.drawer = drawer
    drawer.insertBefore(this.root, drawer.querySelector('.ebod-note'))
    return true
  }

  dispose(): void {
    this.root.remove()
  }
}
