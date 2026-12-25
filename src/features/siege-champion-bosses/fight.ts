// A champion's fight: the siege bosses' own rules (`SiegeBossFight`: marked ground, poise, rage) for a smaller body with
// fewer blows. Pure.
import { SiegeBossFight, type BossAttack, type BossEvent, type BossSetup, type BossTarget } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { CHAMPIONS, attacksOf, type Rank } from './rules.ts'

export class ChampionFight extends SiegeBossFight {
  readonly rank: Rank
  override readonly attacks: readonly BossAttack[]
  override readonly maxHp: number

  constructor(rank: Rank, setup: BossSetup) {
    super({ ...setup, level: 1 })
    this.rank = rank
    this.attacks = attacksOf(setup.faction, rank)
    this.hp = this.maxHp = CHAMPIONS.ranks[rank].hp
  }

  override get radius(): number {
    // (asked for by the rules above before `rank` is there)
    return SIEGE_BOSSES[this.faction].radius * CHAMPIONS.ranks[this.rank ?? 1].scale
  }

  override step(dt: number, targets: readonly BossTarget[] = []): readonly BossEvent[] {
    const was = this.walked
    const events = super.step(dt, targets)
    // shorter legs take more steps for the same road
    this.walked = was + (this.walked - was) / CHAMPIONS.ranks[this.rank].scale
    return events
  }
}
