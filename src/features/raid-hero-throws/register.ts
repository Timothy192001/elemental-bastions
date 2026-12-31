// Defending the walkable base, the hero throws from the wall with their whole body. The throws had a charge, a reticle and a
// flight, but the one who threw stood with both arms hanging: nobody had told the body. Looks only. See README.md.
//
// No hook hands out the raid's hero, so two functions the game calls anyway are wrapped, and each goes on to the original:
// `CityStand.step` says which hero stands on the wall and what their throw is at, `StancePlayer.update` is the place between
// the finished pose and the boots' last touch of the ground.
import type { BaseHero } from '../../bases/hero/index.ts'
import { CityStand } from '../../bases/integration/city-defense/index.ts'
import { StancePlayer } from '../../character/stances/index.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import type { FeaturePlugin } from '../types.ts'
import { Layer } from './lay.ts'
import { THROW, ThrowClock, figureOf } from './rules.ts'

/** The hero of a raid, and their throw. */
export class Thrower {
  readonly clock = new ThrowClock()
  readonly hero: BaseHero
  /** the raid has said what is going on since the last pose */
  told = false
  private readonly layer: Layer
  private free = false
  private level = 0
  private casting: object | null = null

  constructor(hero: BaseHero) {
    this.hero = hero
    this.layer = new Layer(hero.captain.root)
  }

  /** Before the body is posed. */
  tell(stand: CityStand): void {
    const { walls, raid } = stand.defense
    const s = this.hero.state
    this.told = true
    this.free = s.grounded && s.speed < THROW.walking && !walls.manning
    this.level = walls.charging ? chargeNow.wall.level : 0
    const now = raid.over || walls.manning ? null : walls.caster.casting
    if (now && now !== this.casting) this.clock.cast(figureOf(now), now.windup, ((now.count ?? 1) - 1) * (now.every ?? 0))
    else if (!now) {
      // (what is aimed and not thrown yet is held)
      const held = raid.over || walls.manning || this.casting ? null : walls.aim
      if (held) this.clock.hold(figureOf(held.ability))
      else if (!this.casting) this.rest()
    }
    this.casting = now
  }

  /** Nothing in the hands: one that has left them runs out by itself, one that was held is let go of. */
  private rest(): void {
    if (this.clock.holding) this.clock.drop()
  }

  pose(dt: number, body: MotionBody): boolean {
    if (!this.told) {
      this.free = false
      this.casting = null
      this.clock.drop()
    }
    this.told = false
    if (!this.clock.active) return false
    this.clock.step(dt, this.level, this.free)
    this.layer.lay(body, this.clock)
    return true
  }
}

export function createRaidThrows(): FeaturePlugin & { readonly now: Thrower | null } {
  let now: Thrower | null = null
  let on = false
  /** Runs inside the city's own frame: a hero who does not lift their arms is better than no picture. */
  const fail = (e: unknown): void => {
    on = false
    now = null
    console.error('raid-hero-throws is switched off', e)
  }

  return {
    id: 'raid-hero-throws',
    label: 'Throws from the wall',

    mount() {
      on = true
      const stand = CityStand.prototype
      const { step } = stand
      const mine = (stand.step = function (this: CityStand, dt, hands, hero, camera, pinned): void {
        if (on) try {
          if (hero !== (now?.hero ?? null)) now = hero ? new Thrower(hero) : null
          now?.tell(this)
        } catch (e) {
          fail(e)
        }
        step.call(this, dt, hands, hero, camera, pinned)
      })
      const stances = StancePlayer.prototype
      const { update } = stances
      const posed = (stances.update = function (this: StancePlayer, dt, body, busy): boolean {
        const changed = update.call(this, dt, body, busy)
        if (!on || !now || this !== now.hero.stance) return changed
        try {
          return now.pose(dt, body) || changed
        } catch (e) {
          fail(e)
          return changed
        }
      })
      return () => {
        on = false
        now = null
        // (somebody may have wrapped one again after us: theirs stays, and ours only passes on)
        if (stand.step === mine) stand.step = step
        if (stances.update === posed) stances.update = update
      }
    },

    // (a hero whose raid is over and whose city is closed is not held on to)
    onModeChange(_ctx, mode) {
      if (mode !== 'city') now = null
    },

    /** For checks. */
    get now() {
      return now
    },
  }
}

export default createRaidThrows()
