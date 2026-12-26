// The banner in one Attack siege (pure), told by the siege's own clock (`joinSieges`). A squad's pace and blows are lifted
// only while the match takes its step and put back right after, so whatever else changes them (the War Horn) finds them as
// they were.
import { turned } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { BANNER, BannerClock, MORALE } from './rules.ts'

type Unit = NonNullable<SiegeMatch['inner']>['units'][number]
interface Lift { u: Unit; speed: number; damage: number }

export class BannerSiege implements Followers {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly clock = new BannerClock()
  /** where it stands in the world */
  readonly at = { x: turned(BANNER.x), z: turned(BANNER.z) }
  /** the squads that have the morale, and what they are without it */
  private readonly lifts: Lift[] = []
  private readonly undo: () => void
  private gone = false

  constructor(match: SiegeMatch) {
    this.match = match
    const { step } = match
    const mine = (dt: number): void => {
      const on = !this.gone && this.clock.left > 0
      if (on) this.lift()
      step.call(match, dt)
      if (on) this.lower()
    }
    match.step = mine
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (match.step === mine) match.step = step
    }
  }

  /** Squads that have the morale and still stand. */
  get squads(): number {
    let n = 0
    if (this.clock.left > 0) for (const l of this.lifts) if (l.u.soldiers > 0) n++
    return n
  }

  private near(x: number, z: number, reach: number): boolean {
    const dx = x - this.at.x
    const dz = z - this.at.z
    return dx * dx + dz * dz <= reach * reach
  }

  /** A guard, or the enemy's champion, close enough to stop the hold. */
  private fought(units: readonly Unit[]): boolean {
    for (const u of units) if (u.side === 'defender' && u.soldiers > 0 && this.near(turned(u.x), turned(u.z), BANNER.reach + u.radius)) return true
    for (const c of this.match.champions) if (c.side === 'defender' && c.up && this.near(c.x, c.z, BANNER.reach)) return true
    return false
  }

  /** After the match's own step. */
  step(dt: number): void {
    const { match: m, clock } = this
    const { inner, hero } = m
    const open = m.stage === 'inner' && !!inner && !m.result
    const here = open && !!hero?.up && this.near(hero.x, hero.z, BANNER.reach)
    clock.step(dt, open, here, here && !clock.taken && this.fought(inner.units))
    if (clock.left > 0 && open) this.gather(inner.units)
    else if (this.lifts.length) this.lifts.length = 0
  }

  private gather(units: readonly Unit[]): void {
    for (const u of units) {
      if (u.side !== 'attacker' || u.soldiers <= 0 || !this.near(turned(u.x), turned(u.z), MORALE.reach) || this.has(u)) continue
      this.lifts.push({ u, speed: 0, damage: 0 })
    }
  }

  private has(u: Unit): boolean {
    for (const l of this.lifts) if (l.u === u) return true
    return false
  }

  private lift(): void {
    for (const l of this.lifts) {
      l.speed = l.u.speed
      l.damage = l.u.damage
      l.u.speed *= MORALE.pace
      l.u.damage *= MORALE.blow
    }
  }

  private lower(): void {
    for (const l of this.lifts) {
      l.u.speed = l.speed
      l.u.damage = l.damage
    }
  }

  info(): Record<string, unknown> {
    const { state, progress, taken, left, height } = this.clock
    return { id: 'faction-banner-capture', state, progress, taken, left, height, squads: this.squads, at: this.at }
  }

  dispose(): void {
    this.gone = true
    this.lifts.length = 0
    this.undo()
  }
}
