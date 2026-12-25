// The question at the arena's door: 1v1, 2v2 or 3v3. One tap picks and goes in.
import { SIZES, SIZE_TEXT, type TeamSize } from './rules.ts'

export class SizePicker {
  private veil: HTMLElement | null = null
  private done: ((size: TeamSize) => void) | null = null
  private back: HTMLElement | null = null

  get isOpen(): boolean {
    return !!this.veil
  }

  /** `last`: the one to begin on. `go` is called with the choice; nothing is when it is closed. */
  open(last: TeamSize, go: (size: TeamSize) => void): void {
    if (this.veil) return
    this.done = go
    this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const veil = document.createElement('div')
    veil.className = 'ebtm-veil'
    const people = (n: number): string => '<i></i>'.repeat(n)
    veil.innerHTML = `
      <section class="ebtm-sheet" role="dialog" aria-modal="true" aria-labelledby="ebtm-title">
        <h2 id="ebtm-title">Choose your match</h2>
        <div class="ebtm-cards">${SIZES.map((n) => `
          <button type="button" class="ebtm-card" data-size="${n}"><b>${SIZE_TEXT[n].tag}</b><span class="ebtm-who" aria-hidden="true"><u>${people(n)}</u><s>${people(n)}</s></span><strong>${SIZE_TEXT[n].name}</strong><small>${SIZE_TEXT[n].note}</small></button>`).join('')}
        </div>
        <button type="button" class="ebtm-back">Back</button>
      </section>`
    this.veil = veil
    for (const ev of ['pointerdown', 'touchstart', 'mousedown', 'wheel'] as const) veil.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
    veil.addEventListener('click', (e) => {
      e.stopPropagation()
      const at = e.target as HTMLElement
      const card = at.closest<HTMLElement>('[data-size]')
      if (card) this.pick(Number(card.dataset.size) as TeamSize)
      else if (at === veil || at.closest('.ebtm-back')) this.close()
    })
    document.body.append(veil)
    window.addEventListener('keydown', this.onKey, true)
    this.card(last)?.focus({ preventScroll: true })
  }

  private card(n: number): HTMLElement | null {
    return this.veil?.querySelector<HTMLElement>(`[data-size="${n}"]`) ?? null
  }

  private pick(size: TeamSize): void {
    const go = this.done
    this.close()
    go?.(size)
  }

  /** Everything underneath listens for keys too: none get there. */
  private readonly onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    const on = document.activeElement as HTMLElement | null
    const at = Number(on?.dataset?.size ?? 0)
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (e.key === '1' || e.key === '2' || e.key === '3') {
      e.preventDefault()
      if (!e.repeat) this.pick(Number(e.key) as TeamSize)
    } else if (/^Arrow/.test(e.key)) {
      e.preventDefault()
      const by = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 2 : 1
      this.card(at ? ((at - 1 + by) % 3) + 1 : 1)?.focus()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...(this.veil?.querySelectorAll<HTMLElement>('button') ?? [])]
      stops[(stops.indexOf(on as HTMLElement) + (e.shiftKey ? stops.length - 1 : 1)) % stops.length]?.focus()
    } else if ((e.key === 'Enter' || e.key === ' ') && (e.repeat || !this.veil?.contains(on))) e.preventDefault()
  }

  close(): void {
    if (!this.veil) return
    this.veil.remove()
    this.veil = this.done = null
    window.removeEventListener('keydown', this.onKey, true)
    if (this.back?.isConnected) this.back.focus({ preventScroll: true })
    this.back = null
  }
}
