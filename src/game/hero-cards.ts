// Hero cards (MASTER_PLAN 9.3): the five heroes of Last Stand down the left edge of the HUD, each with
// its element colour, name, health and downed state. `ebr-` CSS, injected once. Only shown in Last Stand.

import { HEROES, HERO_ORDER, cardLine, type HeroId } from './heroes.ts'
import { HARMONY } from './harmonist.ts'
import type { ElementId } from './elements.ts'

export interface HeroCardView {
  hero: HeroId
  player: boolean
  alive: boolean
  hp: number
  maxHp: number
  /** Seconds left before a downed hero bleeds out (0 when up or gone). */
  bleedLeft: number
  /** The element in use (the Harmonist's changes). */
  el: ElementId
  /** Kanade as a bot (9.7): his Storm meter 0..1, -1 while he is in the storm. */
  storm?: number
}

const CSS = `
#ebr-cards { position: absolute; left: max(14px, env(safe-area-inset-left)); top: 118px; display: flex; flex-direction: column; gap: 5px; z-index: 6; pointer-events: none; zoom: var(--eb-hud, 1); }
#ebr-cards[hidden] { display: none; }
.ebr-card { display: grid; grid-template-columns: 6px 1fr; gap: 0 7px; width: 148px; padding: 5px 8px 5px 0; background: rgba(16, 13, 10, 0.72); border: 1px solid rgba(240, 212, 138, 0.22); border-radius: 7px; overflow: hidden; }
.ebr-card.me { border-color: rgba(240, 212, 138, 0.7); }
.ebr-card.down { background: rgba(70, 10, 10, 0.78); animation: ebr-pulse 1.6s ease-in-out infinite; }
.ebr-card.gone { opacity: 0.45; }
.ebr-stripe { grid-row: 1 / span 2; border-radius: 0 3px 3px 0; }
.ebr-top { display: flex; justify-content: space-between; gap: 6px; font-size: 12px; line-height: 1.2; color: #f3e6c8; white-space: nowrap; }
.ebr-top b { font-weight: 600; }
.ebr-top em { font-style: normal; color: #d8c79c; font-variant-numeric: tabular-nums; }
.ebr-bar { height: 4px; margin-top: 3px; background: rgba(255, 255, 255, 0.12); border-radius: 2px; overflow: hidden; }
.ebr-bar i { display: block; height: 100%; background: #e8d08a; }
.ebr-card.down .ebr-bar i { background: #ff5a4a; }
@keyframes ebr-pulse { 50% { background: rgba(120, 18, 18, 0.85); } }
@media (max-height: 500px) {
  #ebr-cards { top: max(126px, calc(env(safe-area-inset-top) + 122px)); left: max(8px, env(safe-area-inset-left)); gap: 3px; }
  .ebr-card { width: 118px; padding: 2px 6px 2px 0; gap: 0 5px; grid-template-columns: 4px 1fr; border-radius: 5px; }
  .ebr-top { font-size: 10px; line-height: 1.1; }
  .ebr-bar { height: 3px; margin-top: 2px; }
  /* room for the cards: the long class line in the vitals panel goes while they show */
  body.ebr-on #trait { display: none; }
}
`

function cssHex(n: number): string {
  return '#' + n.toString(16).padStart(6, '0')
}

/** The stripe: the element's colour, or for the Harmonist all four with the one in use brightest. */
function stripe(hero: HeroId, el: ElementId): string {
  if (hero !== 'harmonist') return cssHex(HARMONY.colors[el])
  const c = HARMONY.colors
  return `linear-gradient(${cssHex(c.fire)} 25%, ${cssHex(c.water)} 25% 50%, ${cssHex(c.earth)} 50% 75%, ${cssHex(c.air)} 75%)`
}

export class HeroCards {
  private root: HTMLDivElement
  private cards = new Map<HeroId, { box: HTMLDivElement; line: HTMLElement; fill: HTMLElement; stripe: HTMLElement; key: string }>()

  constructor(parent: HTMLElement) {
    if (!document.getElementById('ebr-style')) {
      const st = document.createElement('style')
      st.id = 'ebr-style'
      st.textContent = CSS
      document.head.appendChild(st)
    }
    this.root = document.createElement('div')
    this.root.id = 'ebr-cards'
    this.root.hidden = true
    this.root.setAttribute('aria-label', 'Heroes')
    for (const h of HERO_ORDER) {
      const box = document.createElement('div')
      box.className = 'ebr-card'
      box.innerHTML = `<span class="ebr-stripe"></span><div class="ebr-top"><b>${HEROES[h].name}</b><em></em></div><div class="ebr-bar"><i></i></div>`
      this.root.appendChild(box)
      this.cards.set(h, {
        box,
        stripe: box.querySelector('.ebr-stripe') as HTMLElement,
        line: box.querySelector('em') as HTMLElement,
        fill: box.querySelector('i') as HTMLElement,
        key: '',
      })
    }
    parent.appendChild(this.root)
  }

  show(on: boolean): void {
    this.root.hidden = !on
    document.body.classList.toggle('ebr-on', on)
  }

  /** The player's card goes first, then the allies in roster order. */
  update(list: readonly HeroCardView[]): void {
    const order = [...list].sort((a, b) => (a.player ? -1 : b.player ? 1 : HERO_ORDER.indexOf(a.hero) - HERO_ORDER.indexOf(b.hero)))
    order.forEach((v, i) => {
      const c = this.cards.get(v.hero)
      if (!c) return
      c.box.style.display = ''
      const share = v.maxHp > 0 ? v.hp / v.maxHp : 0
      const storm = v.storm === undefined || !v.alive ? '' : v.storm < 0 ? ' · STORM' : v.storm >= 1 ? ' · Storm ready' : ` · Storm ${Math.floor(v.storm * 100)}%`
      const line = (v.player && v.alive ? 'You · ' : '') + cardLine(v.alive, share, v.bleedLeft) + storm
      const state = v.alive ? 'up' : v.bleedLeft > 0 ? 'down' : 'gone'
      const key = `${i}|${line}|${state}|${v.el}|${Math.round(share * 50)}`
      if (key === c.key) return
      c.key = key
      c.box.style.order = String(i)
      c.box.className = `ebr-card${v.player ? ' me' : ''}${state === 'down' ? ' down' : state === 'gone' ? ' gone' : ''}`
      c.stripe.style.background = stripe(v.hero, v.el)
      c.line.textContent = line
      c.fill.style.width = `${Math.max(0, Math.min(1, v.alive ? share : 0)) * 100}%`
    })
    for (const h of HERO_ORDER) if (!list.some((v) => v.hero === h)) this.cards.get(h)!.box.style.display = 'none'
  }
}
