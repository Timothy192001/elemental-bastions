// Sieges won, and the relics' perks at work in them. A base siege (Attack or Defend at the War Gate, the campaign's
// marches among them) reads what its hero brings from `stage2.edge`; the raid on the walkable base has no such door, so
// that one raid's own methods are weighed. Both ways are the mastery tree's, used as they are.
import type { FactionId } from '../../bases/core/index.ts'
import type { MatchResult } from '../../bases/integration/stage3/types.ts'
import { layRaid, type RaidParts } from '../hero-skill-tree/fights.ts'
import type { Bonus } from '../hero-skill-tree/rules.ts'
import type { FeatureContext } from '../types.ts'
import type { Deed } from './rules.ts'

/** The parts of a base siege that are read. */
export interface SiegeParts {
  readonly o: { readonly attacker: FactionId; readonly defender: FactionId; readonly player: 'attacker' | 'defender' | null }
  readonly result: Pick<MatchResult, 'winner'> | null
}

export interface FightHost {
  /** A siege was won. Told once for each. */
  won(deed: Deed, beaten: FactionId): void
  bonus(): Bonus
  /** Who comes to whose gate in a raid. */
  raiders: Readonly<Record<FactionId, FactionId>>
}

/** The base siege that is on the field, or null in any other match. (not by `ctx.mode`: that still says 'menu' as the match is
 *  set up, which is when it asks what the hero brings) */
export const siegeNow = (ctx: FeatureContext): SiegeParts | null => ctx.hook<SiegeParts | null>('siegeMatch')

export class Fights {
  private readonly host: FightHost
  private siege: SiegeParts | null = null
  private raid: RaidParts | null = null
  private paid = false

  constructor(host: FightHost) {
    this.host = host
  }

  /** Every frame. */
  update(ctx: FeatureContext): void {
    const { mode } = ctx
    // (a screen of the base may lie over the raid for a while: it is still the same one)
    if (mode === 'city') this.watchRaid(ctx)
    else if (mode !== 'base') this.raid = null
    const m = siegeNow(ctx)
    if (!m?.result || m === this.siege) return
    this.siege = m
    const { player, attacker, defender } = m.o
    if (!player || m.result.winner !== player) return
    if (player === 'attacker') this.host.won('attack', defender)
    else this.host.won('defend', attacker)
  }

  private watchRaid(ctx: FeatureContext): void {
    const raid = ctx.hook<RaidParts | null>('cityRaid')
    if (raid !== this.raid) {
      this.raid = raid
      // (one that is over already was not seen)
      this.paid = !raid || raid.raid.over
      if (raid) layRaid(raid, this.host.bonus())
    }
    if (!raid || this.paid || !raid.raid.over) return
    this.paid = true
    if (raid.raid.phase === 'held') this.host.won('defend', this.host.raiders[ctx.hook<{ faction: FactionId }>('cityInfo').faction])
  }
}
