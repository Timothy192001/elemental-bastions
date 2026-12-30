// A siege as `Stage3` plays it, without a page: the match, then whoever joins it, the same seconds. Either today's siege (the
// third wave's champion of `siege-champions`, in its size) or this feature's (the elemental fighters and their elite, and no
// champion). For the test and balance.ts. The computer leads both sides, as in the siege's own simulations.
import * as YUKA from 'yuka'
import type { FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { CHAMPION_ID, Encounter } from '../../siege-champions/encounter.ts'
import { bare } from '../../siege-champions/lab/play.ts'
import { Cadre, type CadreOptions } from '../cadre.ts'

export type Kind = 'none' | 'champion' | 'fighters'

export class Play {
  readonly match: SiegeMatch
  readonly encounter: Encounter | null
  readonly cadre: Cadre | null
  t = 0
  /** damage a second a hero deals to whoever of them is in front (the elite first), from the fifth second on; 0: left alone */
  hero = 0

  constructor(attacker: FactionId, defender: FactionId, seed: number, trophies: number, kind: Kind, player: SiegeSide | null = null, o: CadreOptions = {}) {
    const base = generateAiBase(trophies, seed, defender)
    const army = generateAiBase(trophies, seed + 77, attacker)
    this.match = new SiegeMatch({
      seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
      player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    this.encounter = kind === 'champion' ? new Encounter(this.match, 'attacker', bare()) : null
    this.cadre = kind === 'fighters' ? new Cadre(this.match, o) : null
    this.match.begin()
  }

  tick(dt = 1 / 30): void {
    const m = this.match
    m.step(dt)
    this.encounter?.step(dt)
    this.cadre?.step(dt)
    this.t += dt
    if (!this.hero || this.t < 5) return
    if (this.encounter?.stands) m.strikeAt('attacker', CHAMPION_ID, this.hero * dt, 0, 0, 0)
    const c = this.cadre
    if (c) {
      // (the hero goes for the elite while it stands, else for the fighter nearest the front)
      let best = c.elite.present && c.elite.up ? c.elite : null
      if (!best) for (const f of c.fighters) if (f.present && f.up && (!best || f.z < best.z)) best = f
      if (best) m.strikeAt('attacker', best.id, this.hero * dt, 0, best.x, best.z)
    }
  }

  run(until: () => boolean = () => false, most = 600): this {
    while (!this.match.result && this.t < most && !until()) {
      this.tick()
      this.match.events.length = 0
      // (nobody draws: what happened is let go)
      while (this.cadre?.next());
    }
    return this
  }
}
