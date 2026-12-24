// The waves on screen (prefix ebwv-): the warning of what comes next with its countdown and the "Start now" button, the
// banner as a wave breaks loose, and a small line during the fight. It decides nothing; it reads a WaveDirector.
// Presses are read from pointer events: a phone sends no click for a second finger while the first holds the stick.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { LaneId } from '../../siege/field/index.ts'
import type { DirectorPhase, WaveDirectorEvent } from './waveDirector.ts'
import { WAVE_UNITS, type WaveGroup, type WavePlan, type WaveUnit } from './waveTemplates.ts'

/** What it reads; a `WaveDirector` fits as it is. */
export interface WaveBannerView {
  readonly phase: DirectorPhase
  readonly plan: WavePlan
  readonly of: number
  readonly held: number
  readonly breakLeft: number
  readonly breakLength: number
  readonly canCall: boolean
  readonly remaining: number
  readonly championShare: number
  readonly champion: { readonly name: string }
  readonly o: { readonly attacker: FactionId }
}

export interface WaveBannerProps {
  /** Where it goes; the page's body by default. */
  parent?: HTMLElement
  /** The button: `() => director.callNow()`. */
  callNow(): void
  /** A short word on the repairs for the break, such as "Walls 72%, crews at work"; null for none. */
  repairs?(): string | null
  /** False while something else has the keys (a menu, a pause). */
  keysFree?(): boolean
  /** The game's own Reduce Motion setting; the device's is always kept to. */
  reduceMotion?(): boolean
}

export interface WaveBanner {
  /** Every tick, with that tick's events. */
  tell(events: readonly WaveDirectorEvent[]): void
  /** Every frame; it writes only what changed. `dt` in seconds. */
  update(view: WaveBannerView, dt: number): void
  /** Off for scenes, pauses and results. */
  show(on: boolean): void
  readonly shown: boolean
  destroy(): void
}

export const WAVE_KEY = 'Enter'

/** Seconds the big banner stays, and how far a finger may slide in a tap (px). */
/** The box is this narrow (px) on the smallest phones; the same number is in the style. */
const TINY = 150
const BANNER = { stay: 2.6, champion: 3.4, held: 3, slip: 14 } as const

/** The names on the siege HUD's road buttons, in the order a defender sees them there. */
const ROADS: readonly (readonly [LaneId, string])[] = [['right', 'right'], ['center', 'center'], ['left', 'left']]

/** "Center and left road", by the names and in the order of the siege HUD's road buttons. Pure. */
export function roadsLine(lanes: readonly LaneId[]): string {
  if (lanes.length >= ROADS.length) return 'All three roads'
  const s = `${ROADS.filter(([l]) => lanes.includes(l)).map(([, name]) => name).join(' and ')} road`
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** "2 Battering rams, 9 Vanguard", for a screen reader. Pure. */
export function groupsLine(groups: readonly WaveGroup[]): string {
  return groups.map((g) => (g.unit === 'champion' ? WAVE_UNITS.champion.name : `${g.count} ${g.count === 1 ? WAVE_UNITS[g.unit].name : WAVE_UNITS[g.unit].plural}`)).join(', ')
}

const svg = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const ICONS: Readonly<Record<WaveUnit, string>> = {
  vanguard: svg('<path d="M5 19 18 6m0 0V3m0 3h3M4 15l5 5"/>'),
  shieldbearer: svg('<path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z"/>'),
  elementalist: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>'),
  breacher: svg('<path d="m4 20 9-9M10 5l9 9 2-4-7-7z"/>'),
  ram: svg('<path d="M2 11h16l4 2-4 2H2zM5 11 9 4l4 7"/><circle cx="6" cy="19" r="2"/><circle cx="14" cy="19" r="2"/>'),
  catapult: svg('<path d="M3 17h18M7 17l10-10M13 17l-2-5"/><circle cx="18.5" cy="5.5" r="2.5"/><circle cx="6" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>'),
  champion: svg('<path d="M4 18 3 7l5 4 4-7 4 7 5-4-1 11z"/>'),
}

const CSS = `
.ebwv-root{--safe-l:max(10px,env(safe-area-inset-left));--safe-r:max(8px,env(safe-area-inset-right));--safe-t:max(8px,env(safe-area-inset-top));--map:132px;position:fixed;inset:0;z-index:6;pointer-events:none;color:#f3e6c8;
  font:600 12px/1.2 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebwv-root[hidden],.ebwv-root [hidden]{display:none!important}
.ebwv-root *{box-sizing:border-box}
.ebwv-root svg{display:block;width:16px;height:16px;flex:none}
/* the free space between the siege HUD's road buttons (left) and its status box and map (right) */
.ebwv-place{position:absolute;left:calc(var(--safe-l) + 248px);right:calc(var(--safe-r) + var(--map) + 143px);top:calc(var(--safe-t) + 40px);container-type:inline-size}
.ebwv-next,.ebwv-now{margin:0 auto;border:1px solid rgba(226,184,74,.5);border-top:3px solid var(--c,#e2b84a);border-radius:9px;background:rgba(20,17,14,.84)}
.ebwv-next{max-width:340px;padding:5px 10px 8px;animation:ebwv-in .22s ease-out}
.ebwv-head{display:flex;justify-content:space-between;gap:8px;color:#dccfb0;font-size:12px}
.ebwv-next h2{margin:1px 0 4px;font:700 18px/1.15 "Avenir Next","Segoe UI",sans-serif;color:#fff3d6}
.ebwv-units{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:14px;font-variant-numeric:tabular-nums}
.ebwv-units span{display:flex;align-items:center;gap:3px}
.ebwv-units .ebwv-big{color:#ffb488}
.ebwv-next p{margin:5px 0 0;font-size:12px;font-weight:500;color:#e2d6ba}
.ebwv-foot{display:flex;align-items:center;gap:10px;margin-top:7px}
.ebwv-left{min-width:38px;font-size:26px;line-height:1;font-variant-numeric:tabular-nums;text-align:center}
.ebwv-late .ebwv-left{color:#ff9a7c}
.ebwv-bar{position:relative;flex:1;height:5px;border-radius:3px;overflow:hidden;background:rgba(255,255,255,.16)}
.ebwv-bar::after{content:"";position:absolute;inset:0;background:var(--b,#e2b84a);transform:scaleX(var(--k,1));transform-origin:left}
.ebwv-root button{position:relative;min-width:104px;height:44px;margin:0;padding:0 12px;border:1px solid #e2b84a;border-radius:9px;background:#6b4f17;
  color:#fff3d6;font:600 14px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;pointer-events:auto;touch-action:none}
.ebwv-root button.ebwv-hit{filter:brightness(1.4)}
.ebwv-root button:disabled{opacity:.55}
.ebwv-root button:focus-visible{outline:2px solid #ffd76a;outline-offset:2px}
.ebwv-root kbd{margin-left:7px;font:600 11px/1 "Avenir Next","Segoe UI",sans-serif;color:#e8d6a4}
body.eb-phone .ebwv-root{--map:92px}
body.eb-phone .ebwv-root kbd{display:none}
.ebwv-now{display:flex;flex-direction:column;gap:4px;width:fit-content;padding:4px 10px 6px;text-align:center;font-variant-numeric:tabular-nums}
.ebwv-now .ebwv-bar{flex:none;width:100%;--b:#ff8a70}
/* less room, fewer words: first the hint gives way to the repairs, then only the countdown and the button are left */
@container (max-width:299px){
  .ebwv-mends .ebwv-hint,.ebwv-foot .ebwv-bar{display:none}
  .ebwv-foot{justify-content:space-between}
}
@container (max-width:219px){
  .ebwv-next p,.ebwv-roads{display:none}
  .ebwv-next h2{font-size:16px}
}
@container (max-width:150px){
  .ebwv-next{padding:3px 5px 5px}
  .ebwv-next h2,.ebwv-next .ebwv-units{display:none}
  .ebwv-head{justify-content:center;font-size:11px;white-space:nowrap}
  .ebwv-foot{gap:3px;margin-top:3px}
  .ebwv-left{min-width:24px;font-size:18px}
  .ebwv-foot button{flex:1;min-width:0;padding:0 2px;font-size:13px}
  .ebwv-now{padding:3px 6px 4px}
}
/* on a phone the big words stand in the free space over the stick, left of the round buttons */
@media (max-height:500px){
  body.eb-phone .ebwv-flash{left:var(--safe-l);right:calc(var(--safe-r) + 326px);top:calc(var(--safe-t) + 242px);padding:3px 6px 5px;background:linear-gradient(90deg,transparent,rgba(20,17,14,.8) 15%,rgba(20,17,14,.8) 85%,transparent)}
  body.eb-phone .ebwv-flash small{font-size:13px}
  body.eb-phone .ebwv-flash strong{font-size:clamp(20px,3.6vw,30px)}
}
@media (max-height:350px){
  body.eb-phone .ebwv-root{--map:66px}
  .ebwv-place{top:calc(var(--safe-t) + 85px);max-width:150px}
  body.eb-phone .ebwv-flash{top:calc(var(--safe-t) + 192px)}
}
.ebwv-flash{position:absolute;left:calc(var(--safe-l) + 256px);right:calc(var(--safe-r) + 256px);top:30%;padding:10px 16px 12px;text-align:center;
  background:linear-gradient(90deg,transparent,rgba(20,17,14,.86) 22%,rgba(20,17,14,.86) 78%,transparent);animation:ebwv-flash .26s ease-out}
.ebwv-flash small{display:block;font-size:14px;color:var(--c2,#ffd76a)}
.ebwv-flash strong{display:block;font:700 clamp(24px,5vw,44px)/1.1 "Avenir Next","Segoe UI",sans-serif;color:#fff3d6;text-wrap:balance}
.ebwv-flash .ebwv-units{justify-content:center;gap:2px 7px;margin-top:4px}
.ebwv-flash::after{content:"";position:absolute;left:22%;right:22%;bottom:0;height:3px;background:var(--c,#e2b84a)}
.ebwv-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@keyframes ebwv-in{from{opacity:0;margin-top:-10px}}
@keyframes ebwv-flash{from{opacity:0;transform:scaleX(1.12)}}
.ebwv-still .ebwv-next,.ebwv-still .ebwv-flash{animation:none}
@media (prefers-reduced-motion:reduce){.ebwv-next,.ebwv-flash{animation:none}}
`

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}
function text(e: HTMLElement, s: string): void {
  if (e.textContent !== s) e.textContent = s
}
/** An icon and a number for each kind that comes. */
function counts(groups: readonly WaveGroup[], champion: string): HTMLElement[] {
  return groups.map((g) => {
    const s = make('span', WAVE_UNITS[g.unit].role ? '' : 'ebwv-big', ICONS[g.unit])
    s.append(g.unit === 'champion' ? champion : String(g.count))
    s.title = groupsLine([g])
    return s
  })
}
function css(e: HTMLElement, name: string, s: string): void {
  if (e.style.getPropertyValue(name) !== s) e.style.setProperty(name, s)
}

export function createWaveBanner(props: WaveBannerProps): WaveBanner {
  if (!document.getElementById('ebwv-css')) {
    const s = make('style')
    s.id = 'ebwv-css'
    s.textContent = CSS
    document.head.append(s)
  }
  const root = make('div', 'ebwv-root')
  root.hidden = true
  const get = (box: HTMLElement, q: string): HTMLElement => box.querySelector(q) as HTMLElement

  const place = make('div', 'ebwv-place')
  const next = make('section', 'ebwv-next', `<div class="ebwv-head"><span class="ebwv-no"></span><span class="ebwv-roads"></span></div><h2></h2>
    <div class="ebwv-units"></div><p class="ebwv-hint"></p><p class="ebwv-repairs"></p>
    <div class="ebwv-foot"><b class="ebwv-left"></b><i class="ebwv-bar"></i><button type="button">Start now<kbd>${WAVE_KEY}</kbd></button></div>`)
  next.setAttribute('aria-label', 'Next wave')
  const no = get(next, '.ebwv-no')
  const roads = get(next, '.ebwv-roads')
  const title = get(next, 'h2')
  const units = get(next, '.ebwv-units')
  const hint = get(next, '.ebwv-hint')
  const repairs = get(next, '.ebwv-repairs')
  const left = get(next, '.ebwv-left')
  const bar = get(next, '.ebwv-bar')
  const button = next.querySelector('button') as HTMLButtonElement

  const now = make('div', 'ebwv-now', '<div></div><i class="ebwv-bar"></i>')
  const nowText = get(now, 'div')
  const nowBar = get(now, '.ebwv-bar')
  const flash = make('div', 'ebwv-flash', '<small></small><strong></strong><div class="ebwv-units"></div>')
  const say = make('div', 'ebwv-say')
  say.setAttribute('role', 'status')
  next.hidden = now.hidden = flash.hidden = true
  place.append(next, now)
  root.append(place, flash, say)
  ;(props.parent ?? document.body).append(root)

  let flashT = 0
  let heldT = 0
  let heldNo = 0
  let drawn: WavePlan | null = null

  function announce(small: string, big: string, seconds: number, groups: readonly WaveGroup[] = [], champion = ''): void {
    text(get(flash, 'small'), small)
    text(get(flash, 'strong'), big)
    get(flash, '.ebwv-units').replaceChildren(...counts(groups, champion))
    if (!groups.length) text(say, `${small}. ${big}`)
    flashT = seconds
    // (hidden and shown again, so that it comes in anew)
    flash.hidden = true
    void flash.offsetWidth
    flash.hidden = false
  }

  function press(): void {
    if (!root.hidden && !next.hidden && !button.disabled) props.callNow()
  }

  let finger = -1
  let fx = 0
  let fy = 0
  const off = (): void => {
    finger = -1
    button.classList.remove('ebwv-hit')
  }
  button.addEventListener('pointerdown', (e) => {
    if (finger >= 0 || e.button > 0) return
    finger = e.pointerId
    fx = e.clientX
    fy = e.clientY
    button.classList.add('ebwv-hit')
  })
  button.addEventListener('pointerup', (e) => {
    if (e.pointerId !== finger) return
    off()
    if (Math.hypot(e.clientX - fx, e.clientY - fy) <= BANNER.slip) press()
  })
  button.addEventListener('pointercancel', off)
  button.addEventListener('pointerleave', off)
  // a keyboard on the button and screen readers click without a pointer
  button.addEventListener('click', (e) => { if (e.detail === 0) press() })

  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== WAVE_KEY || e.repeat || e.defaultPrevented || root.hidden || next.hidden) return
    // whatever has the focus answers to Enter itself, this button too
    const at = document.activeElement
    if (at && at !== document.body && at.matches('button,a,input,select,textarea,[contenteditable]')) return
    if (props.keysFree && !props.keysFree()) return
    e.preventDefault()
    press()
  }
  document.addEventListener('keydown', onKey)

  function drawPlan(v: WaveBannerView): void {
    const p = v.plan
    drawn = p
    css(root, '--c', `#${FACTION_COLORS[v.o.attacker].main.toString(16).padStart(6, '0')}`)
    text(title, p.title)
    text(hint, p.hint)
    text(roads, roadsLine(p.lanes))
    units.replaceChildren(...counts(p.groups, v.champion.name))
    units.setAttribute('role', 'img')
    units.setAttribute('aria-label', groupsLine(p.groups))
    // no room to say it in the box: say it once in large
    if (place.clientWidth <= TINY) announce(`Wave ${p.number} of ${p.of} next, ${roadsLine(p.lanes).toLowerCase()}`, p.title, BANNER.champion, p.groups, v.champion.name)
  }

  return {
    tell(events) {
      for (const e of events) {
        if (e.type === 'wave') announce(e.plan.champion ? 'Final wave' : `Wave ${e.plan.number} of ${e.plan.of}`, e.plan.title, BANNER.stay)
        else if (e.type === 'champion') announce('Siege Champion', e.name, BANNER.champion)
        else if (e.type === 'champion-calls') announce(e.name, 'calls for help', BANNER.stay)
        else if (e.type === 'wave-cleared') { heldT = BANNER.held; heldNo = e.report.wave }
        else if (e.type === 'over') announce(`${e.waves} of ${e.of} waves held`, e.won ? 'The base stands' : 'The defence is broken', BANNER.champion)
        else if (e.type === 'breather') text(say, `Next wave: ${e.next.title}. ${groupsLine(e.next.groups)}. ${roadsLine(e.next.lanes)}.`)
      }
    },
    update(v, dt) {
      if (root.hidden) return
      root.classList.toggle('ebwv-still', props.reduceMotion?.() ?? false)
      flashT = Math.max(0, flashT - dt)
      flash.hidden = flashT === 0
      if (v.phase === 'breather') {
        if (drawn !== v.plan) drawPlan(v)
        heldT = Math.max(0, heldT - dt)
        text(no, heldT > 0 ? `Wave ${heldNo} held` : place.clientWidth <= TINY ? `Wave ${v.plan.number} of ${v.of}` : v.plan.number === v.of ? 'Final wave next' : `Wave ${v.plan.number} of ${v.of} next`)
        const sec = Math.ceil(v.breakLeft)
        text(left, String(sec))
        next.classList.toggle('ebwv-late', sec <= 5)
        css(bar, '--k', (v.breakLength > 0 ? v.breakLeft / v.breakLength : 0).toFixed(3))
        const word = props.repairs?.() ?? ''
        text(repairs, word)
        repairs.hidden = !word
        next.classList.toggle('ebwv-mends', !!word)
        if (button.disabled === v.canCall) button.disabled = !v.canCall
      } else if (v.phase === 'assault') {
        const boss = v.plan.champion !== null
        const tiny = place.clientWidth <= TINY
        text(nowText, `${tiny ? `${v.plan.number}/${v.of}` : boss ? 'Final wave' : `Wave ${v.plan.number} of ${v.of}`}: ${v.remaining} left`)
        nowBar.hidden = !boss
        if (boss) css(nowBar, '--k', v.championShare.toFixed(3))
      }
      next.hidden = v.phase !== 'breather'
      now.hidden = v.phase !== 'assault'
      if (next.hidden) off()
    },
    show(on) {
      root.hidden = !on
      if (!on) off()
    },
    get shown() {
      return !root.hidden
    },
    destroy() {
      document.removeEventListener('keydown', onKey)
      root.remove()
    },
  }
}
