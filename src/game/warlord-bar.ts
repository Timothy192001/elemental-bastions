// The warlord's health bar (MASTER_PLAN 9.4 extra): a boss bar across the top of the HUD while a Legion
// warlord lives in Last Stand, with his element and a slam warning. `ebw-` CSS, injected once.

import { ELEMENTS, type ElementId } from './elements.ts'
import { WARLORD } from './legion.ts'

export interface WarlordView {
  hp: number
  maxHp: number
  el: ElementId
  /** True while his War Slam is winding up. */
  slam: boolean
  // combat-depth 32: a rival captain uses the same bar: own name, life pips, a balance bar under it
  name?: string
  pips?: number
  pipsMax?: number
  balance?: number
}

const CSS = `
#ebw-bar { position: absolute; left: 50%; top: 146px; transform: translateX(-50%); width: min(420px, 46vw); z-index: 6; pointer-events: none; zoom: var(--eb-hud, 1); text-align: center; }
#ebw-bar[hidden] { display: none; }
.ebw-name { font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; color: #e9dcc0; text-shadow: 0 1px 3px #000; }
.ebw-name b { color: var(--ebw-el); font-weight: 600; }
.ebw-track { position: relative; height: 9px; margin-top: 3px; background: rgba(12, 10, 16, 0.78); border: 1px solid rgba(138, 79, 216, 0.75); border-radius: 5px; overflow: hidden; box-shadow: 0 0 10px rgba(138, 79, 216, 0.45); }
.ebw-track i { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, #5d2fa8, #a978f0); transition: width 0.15s linear; }
#ebw-bar.slam .ebw-track { animation: ebw-flash 0.25s steps(2) infinite; }
/* combat-depth 32: rival pips and balance */
.ebw-pips { color: #ffd56a; margin-left: 6px; letter-spacing: 0.2em; }
.ebw-bal { position: relative; height: 3px; margin: 2px 8% 0; background: rgba(12, 10, 16, 0.7); border-radius: 2px; overflow: hidden; }
.ebw-bal i { position: absolute; inset: 0 auto 0 0; background: #f0c05a; }
#ebw-bar.rival .ebw-track { border-color: rgba(230, 180, 90, 0.8); box-shadow: 0 0 10px rgba(230, 170, 80, 0.45); }
#ebw-bar.rival .ebw-track i { background: linear-gradient(90deg, #a8442f, #f0a060); }
@keyframes ebw-flash { 50% { border-color: #ffd36a; box-shadow: 0 0 14px rgba(255, 190, 80, 0.8); } }
@media (max-height: 500px) {
  #ebw-bar { top: max(64px, calc(env(safe-area-inset-top) + 60px)); width: min(300px, 40vw); }
  .ebw-name { font-size: 10px; }
  .ebw-track { height: 6px; margin-top: 2px; }
}
`

export class WarlordBar {
  private root: HTMLDivElement
  private fill: HTMLElement
  private name: HTMLElement
  private lastW = -1
  private lastSlam = false
  private bal: HTMLElement // combat-depth 32
  private lastKey = ''

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebw-css')) {
      const style = document.createElement('style')
      style.id = 'ebw-css'
      style.textContent = CSS
      document.head.appendChild(style)
    }
    this.root = document.createElement('div')
    this.root.id = 'ebw-bar'
    this.root.hidden = true
    this.root.innerHTML = '<div class="ebw-name"></div><div class="ebw-track"><i></i></div><div class="ebw-bal" hidden><i></i></div>'
    this.name = this.root.querySelector('.ebw-name') as HTMLElement
    this.fill = this.root.querySelector('.ebw-track i') as HTMLElement
    this.bal = this.root.querySelector('.ebw-bal') as HTMLElement
    parent.appendChild(this.root)
  }

  /** Show the bar for a living warlord, or hide it (null). */
  update(v: WarlordView | null): void {
    if (!v) {
      if (!this.root.hidden) this.root.hidden = true
      return
    }
    this.root.hidden = false
    const key = `${v.el}|${v.name ?? ''}|${v.pips ?? -1}`
    if (key !== this.lastKey) {
      this.lastKey = key
      const def = ELEMENTS[v.el]
      this.root.style.setProperty('--ebw-el', `#${def.accent.toString(16).padStart(6, '0')}`)
      const pips = v.pips !== undefined ? `<span class="ebw-pips">${'◆'.repeat(v.pips)}${'◇'.repeat(Math.max(0, (v.pipsMax ?? v.pips) - v.pips))}</span>` : ''
      this.name.innerHTML = v.name ? `<b>${v.name}</b>${pips}` : `${WARLORD.title} · <b>${def.name}</b>`
      this.root.classList.toggle('rival', !!v.name)
      this.bal.hidden = v.balance === undefined
    }
    if (v.balance !== undefined) (this.bal.firstElementChild as HTMLElement).style.width = `${Math.round(Math.max(0, Math.min(1, v.balance)) * 100)}%`
    const w = Math.round(Math.max(0, Math.min(1, v.hp / Math.max(1, v.maxHp))) * 1000) / 10
    if (w !== this.lastW) {
      this.lastW = w
      this.fill.style.width = `${w}%`
    }
    if (v.slam !== this.lastSlam) {
      this.lastSlam = v.slam
      this.root.classList.toggle('slam', v.slam)
    }
  }

  hide(): void {
    this.root.hidden = true
  }
}
