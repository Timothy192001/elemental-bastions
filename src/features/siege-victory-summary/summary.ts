// One raid from its muster to its scorecard: keeps the score, pays once when it is over, and puts the card up as soon as
// the raid shows its own.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import { ScoreCard } from './card.ts'
import { settle } from './ledger.ts'
import type { Payout, RaidScore } from './rules.ts'
import { ScoreKeeper } from './tracker.ts'

export class RaidSummary {
  readonly keeper: ScoreKeeper
  /** once it is over: what it was, and what it paid */
  result: { score: RaidScore; pay: Payout & { purse: number } } | null = null
  private card: ScoreCard | null = null
  private failed = false

  constructor(defense: CityDefense) {
    this.keeper = new ScoreKeeper(defense)
  }

  update(): void {
    if (this.card || this.failed) return
    const { keeper } = this
    if (!this.result) {
      keeper.look()
      if (!keeper.defense.raid.over) return
      const score = keeper.score()
      this.result = { score, pay: settle(score) }
      keeper.dispose()
    }
    const end = keeper.defense.walls.hud?.root.closest('.ebct-root')?.querySelector<HTMLElement>('.ebcw-end')
    if (!end || end.hidden) return
    try {
      this.card = new ScoreCard(end, this.result.score, this.result.pay, getSettings().reduceMotion)
    } catch (e) {
      this.failed = true
      console.warn('siege-victory-summary: the raid keeps its own end card.', e)
    }
  }

  dispose(): void {
    this.keeper.dispose()
    this.card?.dispose()
    this.card = null
  }
}
