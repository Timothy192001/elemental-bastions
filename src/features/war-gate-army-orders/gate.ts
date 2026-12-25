// The War Gate's popup: Attack or Defend, over the walk through the base. It comes when the hero uses the gate's own
// prompt (`stage2.open('war-gate')` is what that prompt calls), in place of the full screen, which stays one tap away.
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { ICONS } from './icons.ts'
import { GATE_CSS } from './styles.ts'

export interface GateWays {
  /** why there can be no attack now, or null */
  blocked: string | null
  /** a word on each side's readiness */
  attack: string
  defend: string
}

/** 'train': there is nobody to attack with yet */
export type GateChoice = 'attack' | 'defend' | 'train' | 'all' | null

export class GatePopup {
  private readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly was = document.activeElement
  private readonly done: (c: GateChoice) => void
  private over = false

  constructor(city: HTMLElement, faction: FactionId, ways: GateWays, done: (c: GateChoice) => void) {
    this.done = done
    this.style.textContent = GATE_CSS
    document.head.append(this.style)
    const { root } = this
    root.className = 'ebga-gate'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-labelledby', 'ebga-title')
    root.style.setProperty('--c', `#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`)
    const way = (id: 'attack' | 'defend', name: string, does: string, colour: string, go: GateChoice = id): string =>
      `<button type="button" class="ebga-way" data-way="${id}" data-go="${go}" style="--w:${colour}">${ICONS[id]}<span><b>${name}</b><small>${does}</small><em></em></span></button>`
    root.innerHTML = `<div class="ebga-card"><div class="ebga-head"><h2 id="ebga-title">War Gate</h2><button type="button" class="ebga-x" data-go="">Not now</button></div>
      <div class="ebga-pair">${way('attack', 'Attack', 'March on an enemy base', '#ff8a5c', ways.blocked ? 'train' : 'attack')}${way('defend', 'Defend', 'Hold your walls against a raid', '#8cc8f2')}</div>
      <button type="button" class="ebga-all" data-go="all">All siege options</button></div>`
    const notes = root.querySelectorAll('em')
    notes[0].textContent = ways.blocked ? `${ways.blocked} ›` : ways.attack
    notes[1].textContent = ways.defend
    root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-go]')
      if (b) this.end((b.dataset.go || null) as GateChoice)
      else if (e.target === root) this.end(null)
    })
    for (const t of ['pointerdown', 'wheel', 'touchstart'] as const) root.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
    city.append(root)
    root.querySelector<HTMLElement>(`[data-way="${ways.blocked ? 'defend' : 'attack'}"]`)!.focus({ preventScroll: true })
  }

  /** All keys are the popup's: the hero stands still behind it. (They come from register.ts, whose listener is older than
   *  the city's own: that one would leave the base at Escape.) */
  key(e: KeyboardEvent): void {
    e.stopImmediatePropagation()
    // (Enter and Space press the button in focus)
    if (e.key === 'Enter' || e.key === ' ') return
    const all = [...this.root.querySelectorAll<HTMLElement>('button')]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : /^Arrow(Right|Down)$/.test(e.key) ? 1 : /^Arrow(Left|Up)$/.test(e.key) ? -1 : 0
    if (e.key === 'Escape') this.end(null)
    else if (step) all[(i + step + all.length) % all.length].focus()
    else return
    e.preventDefault()
  }

  private end(c: GateChoice): void {
    if (this.over) return
    this.dispose()
    this.done(c)
  }

  dispose(): void {
    this.over = true
    this.root.remove()
    this.style.remove()
    if (this.was instanceof HTMLElement && this.was.isConnected) this.was.focus({ preventScroll: true })
  }
}
