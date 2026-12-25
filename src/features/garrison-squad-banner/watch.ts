// Sees victories. It only looks, through the game's hooks and the end screen: a match when its end screen says it was won,
// the raid on the walkable city when it was held. Each counts once; practice, and what is left early, gives nothing.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext } from '../types.ts'

interface Snapshot { setup: { duel?: { dojo?: unknown } } }
type RaidLook = { raid: Pick<CityDefense['raid'], 'over' | 'phase'> }

export class VictoryWatch {
  private readonly won: () => void
  /** this fight's end has been seen */
  private done = false
  private raid: RaidLook | null = null

  constructor(won: () => void) {
    this.won = won
  }

  /** Every frame. */
  update(ctx: FeatureContext): void {
    if (ctx.mode === 'city') {
      const raid = ctx.hook<RaidLook | null>('cityRaid')
      if (raid !== this.raid) {
        this.raid = raid
        this.done = false
      }
      if (!raid || this.done || !raid.raid.over) return
      this.done = true
      if (raid.raid.phase === 'held') this.won()
      return
    }
    this.raid = null
    if (ctx.phase !== 'ended') {
      this.done = false
      return
    }
    if (this.done) return
    this.done = true
    if (document.getElementById('end')?.dataset.result === 'win' && !ctx.hook<Snapshot>('snapshot').setup.duel?.dojo) this.won()
  }
}
