// A siege as `Stage3` plays it, without a page: the match, then the champion, the same seconds. For the test and balance.ts.
import * as YUKA from 'yuka'
import type { FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { CHAMPION_ID, Encounter, type Actor } from '../encounter.ts'
import { ChampionFight } from '../rules.ts'

/** The champion without a body. */
export const bare = (seen: (type: string) => void = () => undefined) => (setup: ConstructorParameters<typeof ChampionFight>[0]): Actor => {
  const fight = new ChampionFight(setup)
  return {
    fight,
    update(dt, targets) {
      const events = fight.step(dt, targets)
      for (const e of events) seen(e.type)
      return events
    },
    hurt: (damage) => fight.hurt(damage),
  }
}

export class MatchPlay {
  readonly match: SiegeMatch
  readonly encounter: Encounter | null
  t = 0
  /** when it came (-1: never), how long it stood, what it did */
  came = -1
  lived = 0
  strikes = 0
  hits = 0
  /** damage a second by a hero who goes for it from its fifth second on */
  hero = 0

  /** `foes`: whose enemy the champion is; null: a siege as it was. `player`: led by nobody unless the caller does. */
  constructor(attacker: FactionId, defender: FactionId, seed: number, trophies: number, foes: SiegeSide | null, player: SiegeSide | null = null) {
    const base = generateAiBase(trophies, seed, defender)
    const army = generateAiBase(trophies, seed + 77, attacker)
    this.match = new SiegeMatch({
      seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
      player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    this.encounter = foes && new Encounter(this.match, foes, bare((type) => {
      if (type === 'impact') this.strikes++
      else if (type === 'hit') this.hits++
    }))
    this.match.begin()
  }

  tick(dt = 1 / 30): void {
    this.match.step(dt)
    this.encounter?.step(dt)
    this.t += dt
    if (this.encounter?.actor) {
      if (this.came < 0) this.came = this.t
      if (this.encounter.actor.fight.alive) this.lived += dt
      if (this.hero && this.lived > 5) this.match.strikeAt(this.encounter.foes, CHAMPION_ID, this.hero * dt, 0, 0, 0)
    }
  }

  run(until: () => boolean = () => false, most = 600): this {
    while (!this.match.result && this.t < most && !until()) {
      this.tick()
      this.match.events.length = 0
    }
    return this
  }
}
