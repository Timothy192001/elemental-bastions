// The staging panel (`ebsp-` CSS): three roads, three formations, one button. It lies over the War Gate, is taken off the page with the answer and leaves nothing behind.
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { FIRE_TEXT, FORMATIONS, FORMATION_INFO, LANES, LANE_INFO, roadsOf, summary, type Formation, type LaneId, type Staging } from './rules.ts'

const CSS = `
.ebsp{position:fixed;inset:0;z-index:41;display:grid;place-items:center;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;color:#f7f1e3;font:500 14px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;background:rgba(8,9,12,.78);
  padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.ebsp *{box-sizing:border-box}
.ebsp-card{width:min(860px,100%);display:grid;gap:12px;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);grid-template-areas:"head head" "roads forms" "foot foot";padding:16px;border-radius:18px;background:#111217;border:1px solid rgba(243,230,200,.28);box-shadow:0 18px 60px rgba(0,0,0,.55);animation:ebsp-in .16s ease-out}
.ebsp-head{grid-area:head;display:flex;align-items:center;justify-content:space-between;gap:12px}
.ebsp-head>div{min-width:0}
.ebsp h2{margin:0;font:600 23px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebsp-foe{margin:3px 0 0;font-size:13px;line-height:1.3;color:#d9d2c0;overflow-wrap:anywhere}
.ebsp button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;min-height:44px;border-radius:12px}
.ebsp button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebsp-back{flex:none;min-width:64px;padding:0 14px;border:1px solid rgba(255,255,255,.26);background:transparent}
.ebsp-roads{grid-area:roads;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ebsp-forms{grid-area:forms;display:grid;grid-auto-rows:1fr;gap:8px}
.ebsp-roads button,.ebsp-forms button{position:relative;border:1px solid rgba(243,230,200,.22);background:#1a1b21;text-align:left}
.ebsp-roads button{display:flex;flex-direction:column;padding:6px 8px 9px}
.ebsp-roads svg{display:block;width:100%;height:120px;margin-bottom:4px;color:#5d5547}
.ebsp b{display:block;font-size:16px;line-height:1.2}
.ebsp-roads span,.ebsp-forms span{display:block;font-size:13px;line-height:1.3;color:#d9d2c0}
.ebsp-forms button{display:grid;grid-template-columns:58px minmax(0,1fr);align-items:center;gap:10px;padding:7px 10px}
.ebsp-forms svg{display:block;width:58px;height:46px;color:#a79c88}
.ebsp .ebsp-with{border-color:color-mix(in srgb,var(--me) 65%,transparent);border-style:dashed}
.ebsp button[aria-checked=true]{border-color:var(--me);box-shadow:inset 0 0 0 1px var(--me);background:color-mix(in srgb,var(--me) 20%,#15161b)}
.ebsp [aria-checked=true] svg,.ebsp-with svg{color:#b7a98d}
.ebsp-forms [aria-checked=true] svg,.ebsp-men{color:var(--me)}
.ebsp kbd{position:absolute;top:7px;right:9px;font:700 12px/1 system-ui;color:#d9d2c0}
.ebsp-foot{grid-area:foot;display:flex;align-items:center;justify-content:space-between;gap:14px}
.ebsp-foot p{margin:0;min-width:0;font-size:14px;line-height:1.3}
.ebsp-foot p[data-warn]{color:#ffc27a}
.ebsp .ebsp-go{flex:none;min-height:50px;min-width:180px;padding:0 22px;border:0;background:var(--me);color:#14110e;font-weight:700;font-size:17px}
.ebsp-go:active{filter:brightness(.9)}
@media (hover:hover){.ebsp button:hover{border-color:#fff}.ebsp-go:hover{filter:brightness(1.1)}}
@media (pointer:coarse){.ebsp kbd{display:none}}
@media (max-height:480px) and (min-width:561px){.ebsp-card{padding:10px 14px;gap:8px}.ebsp-roads svg{height:98px}.ebsp-forms button{padding:4px 10px}.ebsp h2{font-size:21px}.ebsp .ebsp-go{min-height:46px}}
@media (max-width:560px){.ebsp-card{grid-template-columns:minmax(0,1fr);grid-template-areas:"head" "roads" "forms" "foot";padding:14px}.ebsp-foot{flex-direction:column;align-items:stretch;gap:10px}.ebsp-foot p{min-height:37px}.ebsp-roads svg{height:132px}.ebsp-roads button{padding:6px 7px 9px}.ebsp-roads b{font-size:15px}}
@keyframes ebsp-in{from{opacity:0;transform:translateY(8px)}}
@media (prefers-reduced-motion:reduce){.ebsp-card{animation:none}}
`

/** Each road from above, the wall at the top: 0-100, 0-120. */
const ROAD: Readonly<Record<LaneId, string>> = {
  left: 'M62 112C44 92 34 76 34 56S44 30 46 18', center: 'M50 112C40 92 38 82 50 60S52 36 50 18', right: 'M38 112C56 92 66 76 66 56S56 30 54 18',
}
const WALL: Readonly<Record<LaneId, string>> = {
  left: '<path d="M0 10h36M58 10h42" stroke-width="11"/><path d="m37 6 6 5-4 5m10-11 3 6-4 5" stroke-width="2"/>',
  center: '<path d="M0 10h34M66 10h34" stroke-width="11"/><path d="M38 16V9a12 7 0 0 1 24 0v7" stroke-width="4"/>',
  right: '<path d="M0 10h42M64 10h36" stroke-width="11"/><path d="m43 6 6 5-4 5m10-11 3 6-4 5" stroke-width="2"/>',
}
const TRAPS: Readonly<Record<LaneId, readonly (readonly [number, number])[]>> = { left: [[37, 40]], center: [[45, 72], [51, 38]], right: [[63, 40]] }
const FOOT: Readonly<Record<LaneId, number>> = { left: 49, center: 43, right: 51 }

/** Squads as dots, from the middle of the first. */
const MEN: Readonly<Record<Formation, readonly (readonly [number, number])[]>> = {
  wall: [[-6, 0], [6, 0], [-6, 11], [6, 11]], wedge: [[0, 0], [-10, 9], [10, 9], [0, 18]], split: [[0, 0], [0, 12]],
}
const dots = (f: Formation, x: number, y: number, r: number): string => MEN[f].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="${r}"/>`).join('')
const ICON: Readonly<Record<Formation, string>> = {
  wall: `<path d="M13 11h32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>${dots('wall', 29, 21, 4.4)}`,
  wedge: dots('wedge', 29, 14, 4.4),
  split: `${dots('split', 14, 18, 4.4)}${dots('split', 44, 18, 4.4)}`,
}

const road = (l: LaneId): string => `<svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
<g fill="none" stroke="#a79c88">${WALL[l]}</g><path d="${ROAD[l]}" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/>
${TRAPS[l].map(([x, y]) => `<path d="m${x} ${y - 5} 5 5-5 5-5-5z" fill="#ff8a5c"/>`).join('')}<g class="ebsp-men" fill="currentColor"></g></svg>`

/** Two rows as on the panel. (Not the numbers: at the gate 1 to 3 are the hero's loadouts, whatever lies over it.) */
const KEYS = { roads: 'qwe', forms: 'asd' } as const
const kbd = (k: string): string => `<kbd aria-hidden="true">${k.toUpperCase()}</kbd>`
const traps = (n: number): string => (n === 1 ? '1 trap' : `${n} traps`)

/** A tap that was still meant for the button before it (ms). */
const EARLY = 250

export interface StagingPanelProps {
  faction: FactionId | null
  /** Who is attacked, and what the last button says. */
  foe: string
  go: string
  start: Staging
  /** Once: the plan, or null for Back. */
  done(plan: Staging | null): void
}

export class StagingPanel {
  /** What is chosen so far. */
  plan: Staging
  private readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly p: StagingPanelProps
  private readonly was = document.activeElement
  private readonly since = performance.now()
  private readonly say: HTMLElement
  private over = false

  constructor(p: StagingPanelProps) {
    this.p = p
    this.plan = p.start
    const { root } = this
    this.style.textContent = CSS
    document.head.append(this.style)
    root.className = 'ebsp'
    root.style.setProperty('--me', p.faction ? `#${FACTION_COLORS[p.faction].accent.toString(16).padStart(6, '0')}` : '#e2b84a')
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Stage the attack')
    root.innerHTML = `<div class="ebsp-card">
<div class="ebsp-head"><div><h2>Stage the attack</h2><p class="ebsp-foe"></p></div><button type="button" class="ebsp-back" data-do="back">Back</button></div>
<div class="ebsp-roads" role="radiogroup" aria-label="Way in">${LANES.map((l, i) => {
    const { name, target, fire, traps: n } = LANE_INFO[l]
    return `<button type="button" role="radio" data-lane="${l}">${road(l)}${kbd(KEYS.roads[i])}<b>${name}</b><span>${target}</span><span>${FIRE_TEXT[fire]}</span><span>${traps(n)}</span></button>`
  }).join('')}</div>
<div class="ebsp-forms" role="radiogroup" aria-label="Formation">${FORMATIONS.map((f, i) =>
    `<button type="button" role="radio" data-formation="${f}"><svg viewBox="0 0 58 46" fill="currentColor" aria-hidden="true">${ICON[f]}</svg>${kbd(KEYS.forms[i])}<div><b>${FORMATION_INFO[f].name}</b><span>${FORMATION_INFO[f].text}</span></div></button>`).join('')}</div>
<div class="ebsp-foot"><p role="status"></p><button type="button" class="ebsp-go" data-do="go">${p.go}</button></div></div>`
    root.querySelector('.ebsp-foe')!.textContent = p.foe
    this.say = root.querySelector('.ebsp-foot p')!
    root.addEventListener('click', this.click)
    // nothing done here reaches what lies under it
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    document.body.append(root)
    this.draw()
    root.querySelector<HTMLElement>('.ebsp-go')!.focus({ preventScroll: true })
  }

  private readonly click = (e: MouseEvent): void => {
    if (performance.now() - this.since < EARLY) return
    const b = (e.target as Element).closest<HTMLElement>('button')
    if (!b) return
    const { lane, formation } = b.dataset
    if (lane) this.choose({ lane: lane as LaneId })
    else if (formation) this.choose({ formation: formation as Formation })
    else this.end(b.dataset.do === 'go' ? this.plan : null)
  }

  private choose(part: Partial<Staging>): void {
    this.plan = { ...this.plan, ...part }
    this.draw()
  }

  private draw(): void {
    const { plan, root } = this
    const roads = roadsOf(plan)
    for (const b of root.querySelectorAll<HTMLElement>('[data-lane]')) {
      const l = b.dataset.lane as LaneId
      b.setAttribute('aria-checked', String(l === plan.lane))
      b.classList.toggle('ebsp-with', l !== plan.lane && roads.includes(l))
      b.querySelector('.ebsp-men')!.innerHTML = roads.includes(l) ? dots(plan.formation, FOOT[l], 90, 4.6) : ''
    }
    for (const b of root.querySelectorAll<HTMLElement>('[data-formation]')) b.setAttribute('aria-checked', String(b.dataset.formation === plan.formation))
    const { text, warn } = summary(plan, this.p.faction)
    this.say.textContent = text
    this.say.toggleAttribute('data-warn', warn)
  }

  /** Every key is the panel's while it is up. */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    if (e.ctrlKey || e.metaKey || e.altKey) return
    // (one still held down from the button before must not choose)
    if (e.key === 'Enter' || e.key === ' ') return void (e.repeat && e.preventDefault())
    const all = [...this.root.querySelectorAll<HTMLElement>('button')]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : /^Arrow(Right|Down)$/.test(e.key) ? 1 : /^Arrow(Left|Up)$/.test(e.key) ? -1 : 0
    const k = e.key.toLowerCase()
    const lane = LANES[KEYS.roads.indexOf(k)]
    const formation = FORMATIONS[KEYS.forms.indexOf(k)]
    if (step) all[(i + step + all.length) % all.length].focus()
    else if (e.key === 'Escape') this.end(null)
    else if (lane) this.choose({ lane })
    else if (formation) this.choose({ formation })
    else return
    e.preventDefault()
  }

  private end(plan: Staging | null): void {
    if (this.over) return
    this.dispose()
    this.p.done(plan)
  }

  dispose(): void {
    if (this.over) return
    this.over = true
    this.root.remove()
    this.style.remove()
    if (this.was instanceof HTMLElement && this.was.isConnected) this.was.focus({ preventScroll: true })
  }
}
