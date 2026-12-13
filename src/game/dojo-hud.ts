// Combat depth Step 36: the Dojo's read-out panel (right side, under the radar's column on a computer; above the
// pad on a phone): the last timing ("PERFECT", "parry 0.05 s early"), the window strip with where your press landed,
// combo hits, last damage, the dummy's Balance, and a Reset button. `ebj-` CSS.

import { dojoStrip, type DojoRead } from './dojo.ts'

const CSS = `
#ebj-dojo { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); z-index: 6; width: 230px; pointer-events: auto;
  background: rgba(14, 10, 8, 0.72); border: 1px solid rgba(255, 213, 106, 0.5); border-radius: 8px; padding: 8px 10px;
  font: 600 12px/1.35 system-ui, sans-serif; color: #f1e6cc; text-shadow: 0 1px 2px #000; }
#ebj-dojo[hidden] { display: none; }
#ebj-dojo .ebj-line { font-size: 14px; min-height: 19px; }
#ebj-dojo .ebj-line.perfect { color: #ffd56a; } #ebj-dojo .ebj-line.good { color: #9fe3a0; } #ebj-dojo .ebj-line.miss { color: #ff9a7a; }
#ebj-dojo .ebj-strip { position: relative; height: 10px; margin: 6px 0; background: rgba(255,255,255,0.08); border-radius: 3px; overflow: hidden; }
#ebj-dojo .ebj-strip i { position: absolute; top: 0; bottom: 0; left: 0; }
#ebj-dojo .ebj-strip .p { background: rgba(120, 220, 140, 0.45); } #ebj-dojo .ebj-strip .pp { background: rgba(255, 213, 106, 0.85); }
#ebj-dojo .ebj-strip b { position: absolute; top: -2px; bottom: -2px; width: 3px; background: #fff; box-shadow: 0 0 4px #fff; }
#ebj-dojo .ebj-cap { display: flex; justify-content: space-between; font-size: 10px; opacity: 0.7; }
#ebj-dojo .ebj-stats { margin-top: 4px; }
#ebj-dojo button { margin-top: 6px; min-height: 44px; width: 100%; border-radius: 6px; border: 1px solid rgba(255,213,106,0.7); background: rgba(40, 28, 12, 0.9); color: #ffe6a8; font: 600 13px system-ui, sans-serif; letter-spacing: 0.1em; text-transform: uppercase; }
body.eb-phone #ebj-dojo { top: 64px; transform: none; right: 8px; width: 190px; font-size: 10px; padding: 6px 8px; }
body.eb-phone #ebj-dojo .ebj-line { font-size: 12px; }
`

export class DojoHud {
  private root: HTMLDivElement
  private line: HTMLElement
  private mark: HTMLElement
  private stats: HTMLElement
  resetTapped = false
  private lastKey = ''

  constructor(parent: HTMLElement, parryWindow: number, perfectWindow: number) {
    if (!document.getElementById('ebj-css')) {
      const st = document.createElement('style')
      st.id = 'ebj-css'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    const s = dojoStrip(parryWindow, perfectWindow)
    this.root = document.createElement('div')
    this.root.id = 'ebj-dojo'
    this.root.hidden = true
    // the strip runs right to left: the blow at the right edge, earlier presses further left
    this.root.innerHTML = `<div class="ebj-line">Practise on the dummy</div>
      <div class="ebj-strip"><i class="p" style="left:${(1 - s.parry) * 100}%;width:${s.parry * 100}%"></i><i class="pp" style="left:${(1 - s.perfect) * 100}%;width:${s.perfect * 100}%"></i><b hidden></b></div>
      <div class="ebj-cap"><span>early</span><span>parry · PERFECT | blow</span></div>
      <div class="ebj-stats"></div><button type="button">Reset</button>`
    this.line = this.root.querySelector('.ebj-line') as HTMLElement
    this.mark = this.root.querySelector('.ebj-strip b') as HTMLElement
    this.stats = this.root.querySelector('.ebj-stats') as HTMLElement
    const btn = this.root.querySelector('button') as HTMLButtonElement
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.resetTapped = true
    })
    btn.addEventListener('click', (e) => e.stopPropagation())
    parent.appendChild(this.root)
  }

  update(read: DojoRead | null, combo: number, lastDamage: number, balance: number): void {
    this.root.hidden = false
    if (read) {
      const key = read.line + read.mark
      if (key !== this.lastKey) {
        this.lastKey = key
        this.line.textContent = read.line
        this.line.className = `ebj-line ${read.tone}`
        this.mark.hidden = read.mark < 0
        if (read.mark >= 0) this.mark.style.left = `calc(${(1 - read.mark) * 100}% - 2px)`
      }
    }
    const t = `Combo ${combo} · last ${Math.round(lastDamage)} · dummy Balance ${Math.round(balance * 100)}%`
    if (this.stats.textContent !== t) this.stats.textContent = t
  }

  hide(): void {
    this.root.hidden = true
  }
}
