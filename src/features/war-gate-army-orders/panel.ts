// The army orders on the page: one switch of two halves, and the player's own cannon while there is one to walk to.
// Writes only what changed.
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import type { Army } from './army.ts'
import { ICONS } from './icons.ts'
import { phaseText, type Stance } from './rules.ts'
import { ORDERS_CSS } from './styles.ts'

export const KEYS = { swap: 'KeyH', cannon: 'KeyO' } as const
/** s between two looks at the army */
const EVERY = 0.12
const hex = (v: number): string => `#${v.toString(16).padStart(6, '0')}`

const NAMES: Readonly<Record<Stance, { name: string; does: string }>> = {
  charge: { name: 'Charge', does: 'Send Out: your soldiers sally past the gate and fight in the field' },
  hold: { name: 'Hold & Fire', does: 'Defensive Tactic: your soldiers hold the gate and walls and fire the wall cannons' },
}

export class OrdersPanel {
  readonly root = document.createElement('div')
  private readonly style = document.createElement('style')
  private readonly army: Army
  private readonly theirs: HTMLElement
  private readonly pick: HTMLElement
  private readonly own: HTMLButtonElement
  private readonly sides: { stance: Stance; el: HTMLButtonElement; now: HTMLElement; text: string }[]
  private readonly give: (s: Stance) => void
  private readonly walk: () => void
  private wait = 0

  /** `theirs`: the wall's own page, which says when another screen lies over it. */
  constructor(theirs: HTMLElement, faction: FactionId, army: Army, act: { give(s: Stance): void; cannon(): void }) {
    this.theirs = theirs
    this.army = army
    this.give = act.give
    this.walk = act.cannon
    this.style.textContent = ORDERS_CSS
    document.head.append(this.style)
    const { root } = this
    const c = FACTION_COLORS[faction]
    root.className = 'ebga'
    root.style.setProperty('--c', hex(c.accent))
    root.style.setProperty('--d', `color-mix(in srgb, ${hex(c.dark)} 88%, #000)`)
    const half = (s: Stance): string => `<button type="button" data-army="${s}" aria-pressed="false" aria-label="${NAMES[s].does}" title="${NAMES[s].does}">${s === 'charge' ? ICONS.charge : ICONS.cannon}<span class="ebga-name">${NAMES[s].name.replace('&', '&amp;')}</span><span class="ebga-now" hidden></span></button>`
    root.innerHTML = `<div class="ebga-pick" role="group" aria-label="Army orders">${half('charge')}${half('hold')}</div>
      <button type="button" class="ebga-own" hidden>${ICONS.cannon}<span>Your cannon</span><kbd>O</kbd></button>`
    this.pick = root.querySelector<HTMLElement>('.ebga-pick')!
    this.own = root.querySelector<HTMLButtonElement>('.ebga-own')!
    this.sides = (['charge', 'hold'] as const).map((stance) => {
      const el = root.querySelector<HTMLButtonElement>(`[data-army="${stance}"]`)!
      el.addEventListener('click', () => {
        this.give(stance)
        // (Space and Enter are the hero's again)
        el.blur()
      })
      return { stance, el, now: el.querySelector<HTMLElement>('.ebga-now')!, text: '' }
    })
    this.own.addEventListener('click', () => {
      this.walk()
      this.own.blur()
    })
    // a press here is not a look about
    root.addEventListener('pointerdown', (e) => e.stopPropagation())
    theirs.parentElement!.append(root)
    this.update(1)
  }

  /** False while another screen lies over the raid, or it is over. */
  get live(): boolean {
    return this.theirs.isConnected && !this.theirs.hasAttribute('data-off') && !document.querySelector('.ebst-root:not([hidden])')
  }

  beat(): void {
    this.pick.classList.remove('ebga-beat')
    void this.pick.offsetWidth
    this.pick.classList.add('ebga-beat')
    this.wait = 0
  }

  /** True: the key was for this. */
  key(e: KeyboardEvent): boolean {
    if ((e.code !== KEYS.swap && e.code !== KEYS.cannon) || !this.live || e.ctrlKey || e.metaKey || e.altKey) return false
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return false
    if (e.repeat) return true
    if (e.code === KEYS.swap) this.give(this.army.stance === 'charge' ? 'hold' : 'charge')
    else this.walk()
    return true
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    const { live, army } = this
    if (this.root.hidden === live) this.root.hidden = !live
    if (!live || (this.wait -= dt) > 0) return
    this.wait = EVERY
    for (const s of this.sides) {
      const on = army.stance === s.stance
      if ((s.el.getAttribute('aria-pressed') === 'true') !== on) s.el.setAttribute('aria-pressed', String(on))
      const text = on && army.phase ? phaseText(army.phase, army.facts) : ''
      if (text === s.text) continue
      s.text = s.now.textContent = text
      s.now.hidden = !text
    }
    const away = !army.offered
    if (this.own.hidden !== away) this.own.hidden = away
  }

  dispose(): void {
    this.root.remove()
    this.style.remove()
  }
}
