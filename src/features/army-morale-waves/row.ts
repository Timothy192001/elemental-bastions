// Morale's row in the Orders drawer (`src/features/orders-drawer`, not changed). It is only looked at: nothing in it can be
// pressed, and with the drawer shut nothing of it is on the screen. `ebaw-` CSS.
import { WORDS, whole, type Army, type Heart } from './rules.ts'

/** squads at most; seconds between two looks */
const MOST = 6
const EVERY = 0.25

export const CSS = `
.ebaw{display:flex;align-items:center;gap:8px;grid-column:1/-1;height:18px;margin:0 2px;font-size:11px;font-weight:600;line-height:1;white-space:nowrap;pointer-events:none}
.ebod-raid .ebaw{margin-bottom:6px}
.ebaw>b{flex:none;font-weight:700;color:#d8cdb2}
.ebaw>em{flex:none;min-width:38px;font-style:normal}
.ebaw ul{flex:1;display:flex;gap:8px;min-width:0;margin:0;padding:0;list-style:none}
.ebaw li{flex:1 1 0;display:flex;align-items:center;gap:4px;min-width:0;color:#e8dfca}
.ebaw li[hidden]{display:none}
/* a phone held sideways has no height to spare: the four orders give up what the row takes, and stay over 44 px */
@media (orientation:landscape) and (max-height:500px){
  .ebaw{height:14px}
  .ebod-raid .ebaw{margin-bottom:5px}
  .ebod-drawer:has(>.ebaw) .ebod-tile:is([data-id=charge],[data-id=hold],[data-id=flank],[data-id=rally]){min-height:50px;gap:1px;padding:3px}
  .ebod-drawer:has(>.ebaw) .ebod-tile:is([data-id=charge],[data-id=hold],[data-id=flank],[data-id=rally]) svg{width:16px;height:16px}
}
/* high, steady and low by shape as well as by colour */
.ebaw i{flex:none;width:7px;height:7px;background:#d8cdb2;clip-path:polygon(0 30%,100% 30%,100% 70%,0 70%)}
.ebaw [data-m=high] i{background:#8fd48a;clip-path:polygon(50% 0,100% 100%,0 100%)}
.ebaw [data-m=low] i{background:#ff8a70;clip-path:polygon(0 0,100% 0,50% 100%)}
.ebaw s{flex:1;min-width:8px;height:5px;border-radius:3px;background:rgba(255,255,255,.16);overflow:hidden;text-decoration:none}
.ebaw u{display:block;height:100%;border-radius:3px;background:#d8cdb2;transform-origin:0 50%;text-decoration:none}
.ebaw [data-m=high] u{background:#8fd48a}
.ebaw [data-m=low] u{background:#ff8a70}
`

interface Cell { li: HTMLElement; name: Text; bar: HTMLElement; heart: Heart | null; share: number; mood: string }

export class MoraleRow {
  readonly root = document.createElement('div')
  private readonly word = document.createElement('em')
  private readonly cells: Cell[] = []
  private readonly drawer: string
  private home: HTMLElement | null = null
  private wait = 0
  private said = ''

  /** `drawer`: whose Orders drawer it lies in, a selector. */
  constructor(drawer: string) {
    this.drawer = drawer
    this.root.className = 'ebaw'
    this.root.setAttribute('role', 'group')
    this.root.setAttribute('aria-label', 'Morale of your squads')
    const title = document.createElement('b')
    title.textContent = 'Morale'
    const list = document.createElement('ul')
    for (let i = 0; i < MOST; i++) {
      const [li, sign, track, bar] = ['li', 'i', 's', 'u'].map((t) => document.createElement(t))
      const name = document.createTextNode('')
      li.hidden = true
      track.append(bar)
      li.append(sign, name, track)
      list.append(li)
      this.cells.push({ li, name, bar, heart: null, share: -1, mood: '' })
    }
    this.root.append(title, this.word, list)
  }

  /** Once a frame, real seconds. The drawer comes with the battle and may be made anew. */
  update(dt: number, { squads }: Army): void {
    // (just opened: at once)
    const shut = !this.home || this.home.hidden
    if ((this.wait -= dt) > 0 && !(this.wasShut && !shut)) return
    this.wait = EVERY
    this.wasShut = shut
    if (!this.root.isConnected && !this.settle()) return
    if (this.home!.hidden) return
    let n = 0
    for (const h of squads) if (h.men && n < MOST) this.show(this.cells[n++], h)
    for (; n < MOST; n++) this.show(this.cells[n], null)
    const all = whole(squads)
    // (the word by the same marks as a squad's own)
    const text = all === null ? '' : WORDS[all >= 0.64 ? 'high' : all <= 0.36 ? 'low' : 'steady']
    if (text !== this.said) this.word.textContent = this.said = text
  }
  private wasShut = true

  private show(c: Cell, h: Heart | null): void {
    if (h !== c.heart) {
      c.heart = h
      c.li.hidden = !h
      if (h) c.name.data = h.name.replace('Squad ', '')
      c.mood = ''
    }
    if (!h) return
    const share = Math.round(h.value * 25) / 25
    if (share !== c.share) c.bar.style.transform = `scaleX(${(c.share = share)})`
    if (h.mood === c.mood) return
    c.li.dataset.m = c.mood = h.mood
    c.li.setAttribute('aria-label', `${h.name}: ${WORDS[h.mood]}`)
  }

  private settle(): boolean {
    const drawer = document.querySelector<HTMLElement>(`${this.drawer} .ebod-drawer`)
    if (!drawer) return false
    this.home = drawer
    drawer.prepend(this.root)
    return true
  }

  dispose(): void {
    this.root.remove()
  }
}
