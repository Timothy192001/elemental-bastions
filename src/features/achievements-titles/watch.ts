// Sees fights end. It only looks, through the game's hooks: a match when its phase becomes 'ending' or 'ended', the raid on
// the walkable city when it is over. A match that is left early, forced to its end or only practice gives nothing.
import { toFaction } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { STAND } from '../../game/stand.ts'
import type { FeatureContext } from '../types.ts'
import type { DefenseEnd, DuelEnd } from './rules.ts'

export interface Ends {
  duel(d: DuelEnd): void
  defense(d: DefenseEnd): void
}

const DUELS: readonly string[] = ['duel', 'trial', 'trial2']

interface Snapshot { setup: { difficulty?: string; duel?: { rounds: number; dojo: string | null } } }
interface DuelReport { active: boolean; status?: string; wins?: readonly [number, number] }
interface Siege { o: { player?: string | null }; result: { winner: string } | null }
type RaidLook = Pick<CityDefense, 'report'> & { raid: Pick<CityDefense['raid'], 'over' | 'phase' | 'felled'> }

export class FightWatch {
  private readonly ends: Ends
  /** this match has been entered */
  private done = false
  private raid: RaidLook | null = null

  constructor(ends: Ends) {
    this.ends = ends
  }

  /** Is a raid on the walls going on? */
  get raiding(): boolean {
    return !!this.raid && !this.raid.raid.over
  }

  /** Every frame. */
  update(ctx: FeatureContext): void {
    const { mode } = ctx
    if (mode === 'city') this.city(ctx)
    else {
      this.raid = null
      const { phase } = ctx
      if (phase === 'intro' || phase === 'play' || phase === 'menu') this.done = false
      else if (!this.done) {
        this.done = true
        this.match(ctx, mode)
      }
    }
  }

  private city(ctx: FeatureContext): void {
    const raid = ctx.hook<RaidLook | null>('cityRaid')
    if (raid !== this.raid) {
      this.raid = raid
      this.done = false
    }
    if (!raid || this.done || !raid.raid.over) return
    this.done = true
    const { faction } = ctx.hook<{ faction: DuelEnd['faction'] }>('cityInfo')
    this.ends.defense({ kind: 'raid', faction, held: raid.raid.phase === 'held', felled: raid.raid.felled, gate: raid.report().gate })
  }

  private match(ctx: FeatureContext, mode: string): void {
    if (DUELS.includes(mode)) {
      const { setup } = ctx.hook<Snapshot>('snapshot')
      const d = ctx.hook<DuelReport>('duelInfo')
      if (setup.duel?.dojo || !d.active || !d.wins || (d.status !== 'won' && d.status !== 'lost')) return
      this.ends.duel({ faction: toFaction(ctx.element), won: d.status === 'won', rounds: setup.duel?.rounds ?? 1, lost: d.wins[1], master: setup.difficulty === 'master' })
      return
    }
    const siege = ctx.hook<Siege | null>('siegeMatch')
    if (siege) {
      if (siege.result && siege.o.player === 'defender') this.ends.defense({ kind: 'siege', held: siege.result.winner === 'defender' })
    } else if (mode === 'stand') this.ends.defense({ kind: 'stand', held: ctx.hook<{ cleared: number }>('standInfo').cleared >= STAND.waves.length })
  }
}
