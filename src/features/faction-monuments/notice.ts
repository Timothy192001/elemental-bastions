// The one line this feature says: a blessing taken, or at work. `ebfm-` CSS.
const CSS = `
.ebfm-say{position:fixed;z-index:42;left:50%;bottom:calc(88px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(520px,calc(100vw - 32px));margin:0;
  padding:9px 16px;border:1px solid var(--c,#e2b84a);border-radius:12px;background:rgba(20,17,14,.92);color:#f3e6c8;font:500 14px/1.35 "Avenir Next","Segoe UI",sans-serif;text-align:center;text-wrap:pretty;pointer-events:none;
  opacity:0;transition:opacity .25s}
.ebfm-say.on{opacity:1}
.ebfm-say b{color:var(--c,#e2b84a)}
/* in a fight the middle is the fighters': at the left, under the panel that is there */
.ebfm-say.fight{left:calc(10px + env(safe-area-inset-left,0px));bottom:auto;top:var(--top,200px);transform:none;max-width:250px;padding:7px 12px;font-size:13px;text-align:left}
/* (upright, the raid says its own just below: one line is what fits between) */
@media (orientation:portrait){.ebfm-say.fight.raid{max-width:none;white-space:nowrap;padding:6px 10px}}
@media (prefers-reduced-motion:reduce){.ebfm-say{transition:none}}
`
const LASTS = 4.5
/** The match's goal card on phones, and the raid's state. */
const PANELS = '#ebx-brief, .ebcw-state'

export class Notice {
  private readonly style = document.createElement('style')
  private readonly line = document.createElement('p')
  private left = 0
  private fight = false

  constructor() {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.line.className = 'ebfm-say'
    this.line.setAttribute('role', 'status')
    document.body.append(this.line)
  }

  say(title: string, text: string, color: string, fight: boolean): void {
    const b = document.createElement('b')
    b.textContent = title
    this.line.replaceChildren(b, ` ${text}`)
    this.line.style.setProperty('--c', color)
    this.line.classList.toggle('fight', fight)
    this.line.classList.add('on')
    this.left = LASTS
    this.fight = fight
    this.line.classList.toggle('raid', fight && !!document.querySelector('.ebcw-state'))
    this.place()
  }

  /** In a fight: under the panel at the left, whichever there is. */
  private place(): void {
    if (!this.fight) return
    let low = 0
    for (const panel of document.querySelectorAll(PANELS)) low = Math.max(low, panel.getBoundingClientRect().bottom)
    if (low > 0) this.line.style.setProperty('--top', `${Math.round(low) + 8}px`)
    else this.line.style.removeProperty('--top')
  }

  update(dt: number): void {
    if (this.left <= 0) return
    this.left -= dt
    if (this.left <= 0) this.line.classList.remove('on')
    // (the panel may still be changing with what we tell of)
    else if (this.left > LASTS - 0.3) this.place()
  }

  hush(): void {
    this.left = 0
    this.line.classList.remove('on')
  }

  dispose(): void {
    this.line.remove()
    this.style.remove()
  }
}
