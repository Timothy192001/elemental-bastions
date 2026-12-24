// The champion's bar across the top of the screen: its name and element, its health with the last blows still draining,
// the mark where it is enraged, how near its stance is to breaking, and the name of the attack it is winding up with the time
// left to get off the marked ground. `ebsb-` CSS. It takes no touches and decides nothing: `update` it every frame.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { BOSS, SIEGE_BOSSES, type BossReward } from './bossConfig.ts'
import type { SiegeBossFight } from './bossAttackPatterns.ts'

/** Where the bar stands unless the page sets `--ebsb-top`: under the game's clock and the calls of the match. */
const CSS = `
.ebsb-root{position:fixed;left:50%;top:var(--ebsb-top,146px);transform:translateX(-50%);width:min(540px,calc(100vw - 32px));z-index:6;pointer-events:none;
  color:#f3e6c8;font:600 12px/1.2 "Avenir Next","Segoe UI",sans-serif;text-align:center;opacity:0;transition:opacity .45s;zoom:var(--eb-hud,1)}
.ebsb-root.ebsb-on{opacity:1}
.ebsb-root[hidden],.ebsb-root [hidden]{display:none}
.ebsb-name{display:flex;align-items:center;justify-content:center;gap:9px;text-shadow:0 1px 3px #000,0 0 12px rgba(0,0,0,.55)}
.ebsb-name svg{width:20px;height:20px;flex:none;color:var(--ebsb-c);filter:drop-shadow(0 1px 2px #000)}
.ebsb-name b{font-size:17px;letter-spacing:.13em;text-transform:uppercase;font-weight:700;white-space:nowrap}
.ebsb-name i{font-size:12px;color:#dccfb0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ebsb-track{position:relative;height:13px;margin-top:5px;background:rgba(13,11,10,.84);border:1px solid rgba(226,184,74,.62);border-radius:3px;box-shadow:0 2px 10px rgba(0,0,0,.5);overflow:hidden}
.ebsb-track span{position:absolute;inset:0;transform-origin:left}
.ebsb-late{background:#f6e2b0}
.ebsb-hp{background:linear-gradient(180deg,rgba(255,255,255,.3),rgba(255,255,255,0) 45%,rgba(0,0,0,.25)),var(--ebsb-c2)}
.ebsb-half{position:absolute;top:0;bottom:0;left:${BOSS.enrage.at * 100}%;width:2px;margin-left:-1px;background:rgba(255,240,205,.85)}
.ebsb-rage .ebsb-track{border-color:var(--ebsb-c);box-shadow:0 0 14px var(--ebsb-c)}
.ebsb-rage .ebsb-half{opacity:.25}
.ebsb-strain{position:relative;height:4px;margin:3px 12% 0;border-radius:2px;background:rgba(13,11,10,.72);overflow:hidden}
.ebsb-strain span{position:absolute;inset:0;background:#ffd76a;transform-origin:center}
.ebsb-broken .ebsb-strain span{background:#fff}
.ebsb-call{display:inline-flex;align-items:center;gap:8px;height:24px;margin-top:6px;padding:0 12px 0 6px;border-radius:12px;background:rgba(13,11,10,.8);font-size:13px;opacity:0;transition:opacity .12s}
.ebsb-call.ebsb-on{opacity:1}
.ebsb-call svg{width:16px;height:16px;transform:rotate(-90deg)}
.ebsb-call circle{fill:none;stroke-width:3.4;stroke:rgba(255,255,255,.2)}
.ebsb-call circle+circle{stroke:var(--ebsb-c);stroke-dasharray:44;stroke-dashoffset:44}
.ebsb-call.ebsb-now{background:#8e2416}
.ebsb-call.ebsb-now circle+circle{stroke:#fff}
.ebsb-call.ebsb-open{background:#5d4714}
.ebsb-end{margin-top:7px;font-size:14px;color:#ffe3a0;text-shadow:0 1px 3px #000}
@media (max-height:500px){
  .ebsb-root{top:var(--ebsb-top,max(64px,calc(env(safe-area-inset-top) + 60px)));width:min(310px,calc(100vw - 24px))}
  .ebsb-name b{font-size:13px;letter-spacing:.09em}.ebsb-name i{display:none}.ebsb-name svg{width:16px;height:16px}
  .ebsb-track{height:9px;margin-top:3px}.ebsb-strain{height:3px;margin-top:2px}
  .ebsb-call{height:21px;margin-top:4px;font-size:12px}
}
@media (max-width:520px){.ebsb-name i{display:none}.ebsb-name b{font-size:14px}}
@media (prefers-reduced-motion:reduce){.ebsb-root,.ebsb-call{transition:none}}
`

const ICON: Readonly<Record<FactionId, string>> = {
  tide: '<path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 3.5 12 6l3-2.5M9 20.5l3-2.5 3 2.5M3.4 11 7 9.8 6.2 6M20.6 13 17 14.200l.8 3.800M3.4 13 7 14.2 6.2 18M20.6 11 17 9.800l.8-3.8"/>',
  stone: '<path d="M3 20 9 7l4 7 2.5-4L21 20zM9 7l1 6-2 7M15.5 10l-1 10"/>',
  flame: '<path d="M12 2c1 4 6 6.5 6 12a6 6 0 0 1-12 0c0-3 1.5-4.5 2.5-6.5.8 1.5 1.5 2 2 2.500C11 7.5 10.5 5 12 2zM12 21c-2 0-3-1.5-3-3s1.5-2.5 3-5c1.5 2.5 3 3.5 3 5s-1 3-3 3z"/>',
  gale: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2.3 2.3 0 1 1-2.3 2.3"/>',
}
/** The filled part of the bar: deep enough for the cream text's surroundings, and unlike the "just lost" cream. */
const FILL: Readonly<Record<FactionId, string>> = { tide: '#2f8fc4', stone: '#6f9a35', flame: '#cf3f16', gale: '#6d8fb5' }

function add<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, to: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  to.append(e)
  return e
}

export class BossHealthHud {
  readonly root: HTMLDivElement
  private readonly hp: HTMLElement
  private readonly late: HTMLElement
  private readonly strain: HTMLElement
  private readonly call: HTMLElement
  private readonly callText: HTMLElement
  private readonly dial: SVGCircleElement
  private readonly end: HTMLElement
  private shown = 1
  private wait = 0
  private lastHp = 1
  private text = ''

  constructor(parent: HTMLElement, faction: FactionId) {
    if (!document.getElementById('ebsb-css')) {
      const s = document.createElement('style')
      s.id = 'ebsb-css'
      s.textContent = CSS
      document.head.append(s)
    }
    const me = SIEGE_BOSSES[faction]
    this.root = add('div', 'ebsb-root', parent)
    this.root.style.setProperty('--ebsb-c', `#${me.glow.toString(16).padStart(6, '0')}`)
    this.root.style.setProperty('--ebsb-c2', FILL[faction])
    const name = add('div', 'ebsb-name', this.root)
    name.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[faction]}</svg>`
    add('b', '', name).textContent = me.name
    add('i', '', name).textContent = me.title
    const track = add('div', 'ebsb-track', this.root)
    track.setAttribute('role', 'progressbar')
    track.setAttribute('aria-label', `${FACTION_NAMES[faction]} siege champion's health`)
    track.setAttribute('aria-valuemin', '0')
    track.setAttribute('aria-valuemax', '100')
    this.late = add('span', 'ebsb-late', track)
    this.hp = add('span', 'ebsb-hp', track)
    add('em', 'ebsb-half', track)
    this.strain = add('span', '', add('div', 'ebsb-strain', this.root))
    this.call = add('div', 'ebsb-call', this.root)
    this.call.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="7"/></svg>'
    this.dial = this.call.querySelectorAll('circle')[1]
    this.callText = add('span', '', this.call)
    this.end = add('div', 'ebsb-end', this.root)
    this.end.setAttribute('role', 'status')
    this.end.hidden = true
  }

  update(f: SiegeBossFight, dt: number): void {
    const hp = f.hp / f.maxHp
    if (hp < this.lastHp - 1e-6) this.wait = 0.45
    this.lastHp = hp
    this.wait -= dt
    // what was just lost stays a moment, then drains
    if (this.wait <= 0) this.shown = Math.max(hp, this.shown - dt * Math.max(0.12, (this.shown - hp) * 2.5))
    this.hp.style.transform = `scaleX(${hp.toFixed(4)})`
    this.late.style.transform = `scaleX(${this.shown.toFixed(4)})`
    this.hp.parentElement!.setAttribute('aria-valuenow', String(Math.ceil(hp * 100)))
    const broken = f.state === 'broken'
    const strain = broken ? 1 - f.t / BOSS.poise.broken : f.strain
    this.strain.style.transform = `scaleX(${Math.max(0, strain).toFixed(3)})`
    this.root.classList.toggle('ebsb-on', f.state !== 'gone')
    this.root.classList.toggle('ebsb-rage', f.enraged && f.alive)
    this.root.classList.toggle('ebsb-broken', broken)
    const winding = f.state === 'windup' && f.attack !== null
    const text = winding ? f.attack!.name : broken ? 'Stance broken: strike now' : f.state === 'roar' ? 'Enraged' : ''
    if (text && text !== this.text) this.callText.textContent = text
    this.text = text
    this.call.classList.toggle('ebsb-on', text !== '')
    this.call.classList.toggle('ebsb-open', broken)
    this.call.classList.toggle('ebsb-now', winding && f.charge > 0.7)
    this.dial.style.strokeDashoffset = String(44 * (1 - (winding ? f.charge : broken ? strain : 1)))
  }

  /** What beating it paid, under the empty bar. */
  defeated(r: BossReward): void {
    const { gold, essence, skillPoints, soldiers } = r.loot
    const parts = [`${gold.toLocaleString('en')} gold`, `${essence.toLocaleString('en')} essence`]
    if (skillPoints) parts.push(`${skillPoints} Skill Point${skillPoints > 1 ? 's' : ''}`)
    if (soldiers) parts.push(`${soldiers} soldier${soldiers > 1 ? 's' : ''}`)
    this.end.textContent = `${r.flawless ? 'Flawless victory' : 'Champion defeated'}: ${parts.join(', ')}`
    this.end.hidden = false
    this.call.hidden = true
  }

  dispose(): void {
    this.root.remove()
  }
}
