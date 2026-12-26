// What of it is on the page (`ebsr-`): one row in the War Gate's Attack, the four lands with a badge for each bastion taken,
// "Rival" for the search, and a line on where the march goes. It lives and goes with the gate.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { TIERS, TIER_NAMES, type Stars } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { FACTION_NAMES } from '../../bases/core/index.ts'
import { PICKS, badges, words, type Pick } from './rules.ts'

const CSS = `
.ebsr{display:grid;flex:none;gap:6px;min-width:0}
.ebsr *{box-sizing:border-box}
.ebsr-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
.ebsr .ebsr-pick{display:grid;place-content:center;justify-items:center;gap:3px;min-width:0;height:48px;min-height:48px;margin:0;padding:0 2px;border:1px solid color-mix(in srgb,var(--l) 45%,transparent);border-radius:10px;background:#1b1713;color:#f3e6c8;font:600 13px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebsr .ebsr-pick[aria-pressed=true]{border-color:var(--l);box-shadow:inset 0 0 0 1px var(--l);background:color-mix(in srgb,var(--l) 30%,#1b1713)}
.ebsr .ebsr-pick:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebsr-badges{display:flex;gap:3px}
.ebsr-badges svg{width:13px;height:15px;fill:none;stroke:#8d8373;stroke-width:1.5}
.ebsr-badges .won{fill:var(--m);stroke:var(--m)}
.ebsr-line{margin:0;min-height:2.6em;color:#d3c7ac;font:400 13px/1.3 "Avenir Next","Segoe UI",sans-serif;text-align:left;text-wrap:pretty}
.ebsr-line b{color:#f3e6c8;font-weight:600}
.ebga-card .ebsr{margin-top:12px}
/* (a march on a bastion waits for nobody and moves no trophies) */
.ebwg-attack.ebsr-march .ebwg-facts div:nth-child(n+2),.ebwg-attack.ebsr-march .ebwg-scene p{display:none}
@media (max-height:560px){.ebwg-attack.ebsr-on .ebwg-scene{display:none}.ebwg-attack.ebsr-on .ebwg-go{margin-top:auto}}
`

const METAL = ['#cd8b52', '#d5dbe2', '#ffd166'] as const
const SHIELD = '<path d="M6.5 1 12 3v4.6c0 3-2.2 5.2-5.5 6.6C3.2 12.8 1 10.6 1 7.6V3z"/>'

export class Strip {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly line = document.createElement('p')
  private readonly buttons: HTMLButtonElement[]
  private side: Element | null = null

  constructor(choose: (p: Pick) => void) {
    this.style.textContent = CSS
    document.head.append(this.style)
    this.root.className = 'ebsr'
    this.root.setAttribute('role', 'group')
    this.root.setAttribute('aria-label', 'Whom to attack')
    const row = document.createElement('div')
    row.className = 'ebsr-row'
    this.buttons = PICKS.map((p) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ebsr-pick'
      b.dataset.pick = p
      b.style.setProperty('--l', p === 'rival' ? '#f3e6c8' : FACTION_TOKENS[p].hud.accent)
      b.innerHTML = p === 'rival' ? 'Rival' : `${FACTION_NAMES[p]}<span class="ebsr-badges" aria-hidden="true">${METAL.map((m) => `<svg viewBox="0 0 13 15" style="--m:${m}">${SHIELD}</svg>`).join('')}</span>`
      b.addEventListener('click', () => choose(p))
      return b
    })
    row.append(...this.buttons)
    this.line.className = 'ebsr-line'
    this.line.setAttribute('role', 'status')
    this.root.append(row, this.line)
  }

  /** Into the full gate's Attack or the popup's card; null: off the page. */
  put(host: Element | null): void {
    this.side?.classList.remove('ebsr-on', 'ebsr-march')
    this.side = host?.querySelector('.ebwg-attack') ?? null
    this.side?.classList.add('ebsr-on')
    const after = host?.querySelector('.ebwg-attack .ebwg-top, .ebga-pair')
    if (after) after.after(this.root)
    else this.root.remove()
  }

  draw(s: Stars, pick: Pick): void {
    PICKS.forEach((p, i) => {
      const b = this.buttons[i]
      b.setAttribute('aria-pressed', String(p === pick))
      if (p === 'rival') return b.setAttribute('aria-label', 'Any rival')
      const won = badges(s, p)
      won.forEach((on, k) => b.querySelectorAll('svg')[k].classList.toggle('won', on))
      b.setAttribute('aria-label', `${FACTION_NAMES[p]}, taken: ${TIERS.filter((_, k) => won[k]).map((t) => TIER_NAMES[t]).join(', ') || 'none'}`)
    })
    const { name, text } = words(s, pick)
    const b = document.createElement('b')
    b.textContent = `${name}. `
    this.line.replaceChildren(b, text)
    this.side?.classList.toggle('ebsr-march', pick !== 'rival')
  }

  dispose(): void {
    this.put(null)
    this.style.remove()
  }
}
