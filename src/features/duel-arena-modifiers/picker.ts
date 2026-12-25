// The way in: a button beside Start in the match setup (Duel, Trial and Trial 2 only), and the sheet it opens.
import { icon } from './icons.ts'
import { MODIFIERS, PURSE, multiplier, times, toggled, type ModifierId } from './rules.ts'
import { choose, pursesLeft, read } from './store.ts'

const nameOf = (on: readonly ModifierId[]): string => MODIFIERS.filter((m) => on.includes(m.id)).map((m) => m.short).join(' · ')

export class Picker {
  /** the last match setup on the screen was a duel's: what starts from it plays with what is chosen */
  offered = false
  private panel: HTMLElement | null = null
  private button: HTMLButtonElement | null = null
  private veil: HTMLElement | null = null
  private readonly onKey = (e: KeyboardEvent): void => {
    // the setup underneath listens too: Escape there would leave it, Enter start the match
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.close()
    } else e.stopPropagation()
  }

  get isOpen(): boolean {
    return !!this.veil
  }

  /** Once a frame; it only looks unless something has changed. */
  update(): void {
    const panel = (this.panel ??= document.querySelector<HTMLElement>('.ebq-setup'))
    if (!panel) return
    if (panel.hidden) return this.close()
    this.offered = !!panel.querySelector('[data-key^="foe:"]')
    if (!this.button) this.make(panel)
    const { button } = this
    if (button && button.hidden === this.offered) {
      button.hidden = !this.offered
      this.label()
    }
  }

  private make(panel: HTMLElement): void {
    const start = panel.querySelector('.ebq-start')
    if (!start) return
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ebam-open'
    b.setAttribute('aria-haspopup', 'dialog')
    b.hidden = true
    b.addEventListener('click', () => this.open())
    start.before(b)
    this.button = b
  }

  private label(): void {
    if (!this.button) return
    const { on } = read()
    this.button.classList.toggle('on', on.length > 0)
    this.button.innerHTML = `<span>Arena${on.length ? ` ${times(multiplier(on))}` : ''}</span><small>${on.length > 2 ? `${on.length} modifiers` : nameOf(on) || 'no modifiers'}</small>`
    this.button.setAttribute('aria-label', `Arena modifiers: ${nameOf(on) || 'none'}`)
  }

  open(): void {
    if (this.veil) return
    const veil = document.createElement('div')
    veil.className = 'ebam-veil'
    veil.innerHTML = `
      <section class="ebam-sheet" role="dialog" aria-modal="true" aria-labelledby="ebam-title">
        <h2 id="ebam-title">Arena modifiers</h2>
        <p>They change the duel for both fighters. Each one raises the coins you earn.</p>
        <div class="ebam-list">${MODIFIERS.map((m) => `
          <button type="button" class="ebam-card" role="switch" data-mod="${m.id}" style="--m:${m.color}">${icon(m.id)}<b>${m.name}</b><i>+${m.bonus * 100}%</i><small>${m.note}</small></button>`).join('')}
        </div>
        <div class="ebam-foot"><p aria-live="polite"></p><button type="button" class="ebam-done">Done</button></div>
      </section>`
    this.veil = veil
    for (const ev of ['pointerdown', 'touchstart', 'wheel'] as const) veil.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
    veil.addEventListener('click', (e) => {
      const at = e.target as HTMLElement
      const card = at.closest<HTMLElement>('[data-mod]')
      if (card) {
        choose(toggled(read().on, card.dataset.mod as ModifierId))
        this.paint()
      } else if (at === veil || at.closest('.ebam-done')) this.close()
    })
    this.paint()
    document.body.append(veil)
    document.addEventListener('keydown', this.onKey, true)
    veil.querySelector<HTMLElement>('.ebam-card')?.focus({ preventScroll: true })
  }

  private paint(): void {
    const { on } = read()
    for (const c of this.veil?.querySelectorAll<HTMLElement>('[data-mod]') ?? []) c.setAttribute('aria-checked', String(on.includes(c.dataset.mod as ModifierId)))
    const left = pursesLeft()
    const p = this.veil?.querySelector('.ebam-foot p')
    if (p) p.innerHTML = `Coins <b>${times(multiplier(on))}</b><br>${left ? `${left} of ${PURSE.perDay} arena purses left today` : 'No arena purses left today'}`
    this.label()
  }

  close(): void {
    if (!this.veil) return
    this.veil.remove()
    this.veil = null
    document.removeEventListener('keydown', this.onKey, true)
    if (this.panel && !this.panel.hidden) this.button?.focus({ preventScroll: true })
  }

  dispose(): void {
    this.close()
    this.button?.remove()
    this.button = null
    this.panel = null
    this.offered = false
  }
}
