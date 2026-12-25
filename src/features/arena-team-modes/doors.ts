// The two ways into the arena. The match setup of Duel asks for the size when Start is pressed; the base's Arena doors
// (from the walkable city or the base screen) have a door for each size already, and the two for teams open now.
//
// The base only starts its own 1v1. So a team door goes in through that one, and the fight it has queued is then told its
// real size: it pays, and is played again, as what it is.
import { ARENA_MODE_IDS, arenaConfig, type ArenaConfig } from '../../bases/arena-gate/index.ts'
import type { FeatureContext } from '../types.ts'
import { SizePicker } from './picker.ts'
import { SIZE_TEXT, toSize, type TeamSize } from './rules.ts'

interface BaseInfo { fight: { state: string; kind: string; what: { config?: ArenaConfig } } | null }

export class Doors {
  readonly picker = new SizePicker()
  /** how many a side the next duel has */
  size: TeamSize = 1
  /** a door was gone through and its match has not begun yet */
  pending = false
  private last: TeamSize = 1
  private through = false

  constructor(private readonly ctx: FeatureContext) {
    window.addEventListener('click', this.onClick, true)
    window.addEventListener('keydown', this.onKey, true)
  }

  /** The setup on the screen, when it is a real duel's (Trial and Trial 2 are two people's; the Dojo is practice). */
  private setup(): HTMLElement | null {
    const p = document.querySelector<HTMLElement>('.ebq-setup:not([hidden])')
    if (!p?.querySelector('[data-key="standoff"]') || p.querySelector<HTMLElement>('.ebq-ally')?.hidden) return null
    const dojo = p.querySelector('[data-key="dojo"]')
    return dojo && !dojo.classList.contains('on') ? p : null
  }

  private gate(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.ebag-root:not([hidden])')
  }

  /** Is a way in on the screen? Then nobody is on their way through one. */
  get waiting(): boolean {
    return !!document.querySelector('.ebq-setup:not([hidden])') || !!this.gate()
  }

  private readonly onClick = (e: MouseEvent): void => {
    if (this.through || !(e.target instanceof Element)) return
    const start = e.target.closest<HTMLElement>('.ebq-start')
    if (start && this.setup()) {
      this.hold(e)
      this.ask(start)
    } else if (e.target.closest('.ebag-enter')) this.enter(e)
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.through || this.picker.isOpen || e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return
    const on = document.activeElement
    if (this.gate()) {
      if (!on?.closest('.ebag-back') && !e.repeat) this.enter(e)
      return
    }
    // (on a button of the setup Enter is a click of its own)
    const panel = this.setup()
    const start = panel?.querySelector<HTMLElement>('.ebq-start')
    if (!panel || !start || [...document.querySelectorAll('[aria-modal="true"]')].some((d) => d.getClientRects().length > 0) || (on instanceof HTMLButtonElement && panel.contains(on))) return
    this.hold(e)
    this.ask(start)
  }

  private hold(e: Event): void {
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  private ask(start: HTMLElement): void {
    this.picker.open(this.last, (size) => {
      this.last = size
      this.go(size, () => start.click())
    })
  }

  private go(size: TeamSize, press: () => void): void {
    this.size = size
    this.through = true
    try {
      press()
    } finally {
      this.through = false
    }
    this.pending = true
  }

  /** Through the Arena doors with the size that is picked there. */
  private enter(e: Event): void {
    const doors = [...(this.gate()?.querySelectorAll<HTMLElement>('.ebag-door') ?? [])]
    const enter = this.gate()?.querySelector<HTMLElement>('.ebag-enter')
    const at = doors.findIndex((d) => d.getAttribute('aria-checked') === 'true')
    const size = toSize(at + 1)
    if (size === 1 || !enter) {
      this.size = 1
      return
    }
    this.hold(e)
    const id = ARENA_MODE_IDS[at]
    this.go(size, () => {
      doors[0].click()
      // (`click()` on a button whose `click()` is still under way does nothing)
      enter.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    const { fight } = this.ctx.hook<BaseInfo>('baseInfo')
    const c = fight?.state === 'queued' && fight.kind === 'arena' ? fight.what.config : null
    if (!c || id !== SIZE_TEXT[size].tag) {
      // (it did not open: a match is on)
      this.size = 1
      this.pending = false
    } else Object.assign(c, arenaConfig(id, c.difficulty, c.faction))
    // (the door it was stays the one picked)
    doors[at].click()
  }

  dispose(): void {
    this.picker.close()
    window.removeEventListener('click', this.onClick, true)
    window.removeEventListener('keydown', this.onKey, true)
  }
}
