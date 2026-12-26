// The new player's guide and its marker lie over everything in the walkable base, also over a sheet that was opened there
// (Daily Quests, the stall, the tavern). While one is open they stand aside, and after it they are where they were.
import { HINT } from './rules.ts'

export class GuideAside {
  private guide: HTMLElement | null = null
  private beat = 0

  /** Every frame in the base. `covered` is only asked while there is a guide. */
  update(dt: number, city: ParentNode, covered: () => boolean): void {
    if ((this.beat += dt) < HINT.look) return
    this.beat = 0
    const guide = city.querySelector<HTMLElement>('.ebgd-root:not([hidden])')
    const away = guide && covered() ? guide : null
    if (away === this.guide) return
    this.back()
    this.guide = away
    if (away) away.style.visibility = 'hidden'
  }

  back(): void {
    if (this.guide) this.guide.style.visibility = ''
    this.guide = null
  }
}
