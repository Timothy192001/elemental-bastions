// The War Gate's side of it, Attack and Defend: the enemy hero gets a mind of its own against the player's (`HeroMind`), and
// the ground its next blow will strike is shown.
import type { FactionId } from '../../bases/core/index.ts'
import type { Champion } from '../../bases/integration/stage3/champion.ts'
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { HeroMind } from './champion-mind.ts'
import { SIGN_CUE } from './rhythm.ts'
import type { Signs } from './signs.ts'

/** Their numbers in the match (`AT.champion` in match.ts): the attackers' hero, the defenders'. */
const HERO_ID = 320_000
const KEY = { blow: 1, guard: 2 } as const
const LANDS: Readonly<Record<FactionId, Cue>> = { tide: 'splash', stone: 'quake', flame: 'fireHit', gale: 'thump' }

export type Heard = (cue: Cue, size: number, x: number, z: number) => void

export class SiegeRhythm implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  readonly faction: FactionId
  readonly foe: Champion | null
  readonly mind: HeroMind | null = null
  private readonly signs: Signs
  private readonly heard: Heard
  private guard = false

  constructor(m: SiegeMatch, signs: Signs, heard: Heard) {
    this.match = m
    this.signs = signs
    this.heard = heard
    const side = m.o.player === 'attacker' ? 'defender' : 'attacker'
    this.faction = m.o[side]
    this.foe = m.champions.find((c) => c.side === side) ?? null
    signs.clear()
    if (!this.foe) return
    const { faction } = this
    this.mind = new HeroMind(faction, side === 'attacker' ? m.o.trophies.attack : m.o.trophies.defend, m.o.seed, {
      sign: (c, seconds, reach, half, way) => {
        signs.show(KEY.blow, faction, faction, seconds, reach, half * (way < 0 ? -1 : 1), false)
        signs.aim(KEY.blow, c.x, c.z, c.yaw)
        heard(SIGN_CUE[faction], 0.7, c.x, c.z)
      },
      aim: (x, z, yaw) => signs.aim(KEY.blow, x, z, yaw),
      struck: (c) => {
        signs.end(KEY.blow, false)
        heard(LANDS[faction], faction === 'stone' ? 1 : 0.6, c.x, c.z)
      },
      broken: () => signs.end(KEY.blow, true),
    })
    this.foe.mind = this.mind
  }

  /** What is left of a blow on `id` from (x, z): its guard takes some of it from the front. */
  takes(id: number, x: number, z: number): number {
    const { foe, mind } = this
    if (!foe?.up || !mind || foe.mind !== mind || (id !== HERO_ID && id !== HERO_ID + 1)) return 1
    return mind.takes(foe, x, z)
  }

  step(dt: number): void {
    const { foe, mind, signs } = this
    signs.step(dt)
    if (!foe || !mind) return
    if (!foe.up) mind.leave(foe, dt)
    const hero = this.match.hero
    const near = !!hero?.up && (hero.x - foe.x) ** 2 + (hero.z - foe.z) ** 2 < 100
    const guard = foe.up && near && mind.guards && foe.stun <= 0 && !this.match.result
    if (guard !== this.guard) {
      this.guard = guard
      if (guard) signs.show(KEY.guard, 'guard', this.faction, Infinity, 1.5, 1.2, false, 0.8)
      else signs.end(KEY.guard, true)
    }
    if (guard) signs.aim(KEY.guard, foe.x, foe.z, foe.yaw)
  }

  /** (sounds as a blow glances off the guard) */
  glanced(): void {
    const { foe } = this
    if (foe) this.heard('crack', 0.5, foe.x, foe.z)
  }

  info(): Record<string, unknown> {
    const m = this.mind
    return { id: 'foe-fight-rhythm', faction: this.faction, phase: m?.phase, attacks: m?.attacks, blows: m?.blows, hits: m?.hits, breaks: m?.breaks }
  }

  dispose(): void {
    if (this.foe && this.mind) this.mind.release(this.foe)
    this.signs.clear()
  }
}
