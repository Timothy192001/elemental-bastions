// The rally in the raid on the base ("Defend"), pure. The garrison's pace and blows are fixed numbers, so whoever answered
// goes the rest of the way after each of its steps, by the same floor and walls, and what they strike or let fly is made
// stronger on its way out.
import type { Soldier, WallBlow } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { GARRISON } from '../../bases/city-expansion/wall-defense/garrison.ts'
import { HORN, Horn, type Bearer, type Rally } from './rules.ts'

export type Raided = { raid: Pick<CityDefense['raid'], 'over'>; walls: Pick<CityDefense['walls'], 'garrison' | 'space' | 'shots'> }
type Spot = { x: number; y: number; z: number }

/** an arrow or a throw starts this far before its soldier (garrison.ts `fight`) */
const HAND = 0.4

export class RaidRally implements Rally {
  readonly horn = new Horn()
  readonly at = { x: 0, y: 0, z: 0 }
  /** who answered */
  readonly men = new Set<number>()
  private readonly raid: Raided
  private readonly hero: () => Spot | null
  private readonly undo: () => void
  private stepping = false

  constructor(raid: Raided, hero: () => Spot | null = () => (raid.walls as { player?: Spot | null }).player ?? null) {
    this.raid = raid
    this.hero = hero
    const { shots } = raid.walls
    const garrison = raid.walls.garrison as unknown as { step: CityDefense['walls']['garrison']['step']; hit: (b: WallBlow) => void }
    const { step, hit } = garrison
    const { fire } = shots
    const mine = {
      step: ((dt, foes) => {
        this.stepping = true
        step.call(garrison, dt, foes)
        this.stepping = false
        if (this.horn.on) this.hurry(dt)
        if (this.horn.step(dt)) this.men.clear()
      }) as typeof step,
      hit: (b: WallBlow): void => hit.call(garrison, this.horn.on && this.by(b.x, b.z, 0) ? { ...b, damage: b.damage * HORN.blow } : b),
      fire: ((spec, from, v) => fire.call(shots, this.stepping && this.horn.on && this.by(from.x, from.z, HAND) ? { ...spec, damage: spec.damage * HORN.blow } : spec, from, v)) as typeof fire,
    }
    garrison.step = mine.step
    garrison.hit = mine.hit
    shots.fire = mine.fire
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (garrison.step === mine.step) garrison.step = step
      if (garrison.hit === mine.hit) garrison.hit = hit
      if (shots.fire === mine.fire) shots.fire = fire
    }
  }

  /** Does somebody who answered stand exactly this far from here? */
  private by(x: number, z: number, far: number): boolean {
    for (const s of this.raid.walls.garrison.soldiers) {
      if (s.hp > 0 && this.men.has(s.id) && Math.abs(Math.hypot(s.x - x, s.z - z) - far) < 1e-6) return true
    }
    return false
  }

  private hurry(dt: number): void {
    const { garrison, space } = this.raid.walls
    for (const s of garrison.soldiers) {
      if (s.hp <= 0 || !this.men.has(s.id) || Math.hypot(s.vx, s.vz) < 0.3) continue
      const more = dt * (HORN.pace - 1)
      const to = space.move(s.x, s.z, s.y, s.vx * more, s.vz * more, GARRISON.radius)
      s.stride += Math.hypot(to.x - s.x, to.z - s.z)
      s.x = to.x
      s.z = to.z
      s.y = space.floorAt(s.x, s.z, s.y)
    }
  }

  call(): string | null {
    const { horn, raid: { raid, walls } } = this
    if (raid.over) return 'The raid is over'
    if (horn.wait > 0) return `Ready in ${Math.ceil(horn.wait)} s`
    const hero = this.hero()
    if (!hero) return 'You are down'
    this.men.clear()
    for (const s of walls.garrison.soldiers) if (s.hp > 0 && Math.hypot(s.x - hero.x, s.z - hero.z) <= HORN.reach) this.men.add(s.id)
    if (!this.men.size) return 'No squad near'
    horn.blow()
    this.at.x = hero.x
    this.at.y = hero.y
    this.at.z = hero.z
    return null
  }

  /** One of the spears, the bows and the staffs each: the last of them, for the first carry pennants and standards. */
  bearers(each: (b: Bearer) => void): void {
    let guard: Soldier | null = null
    let archer: Soldier | null = null
    let caster: Soldier | null = null
    for (const s of this.raid.walls.garrison.soldiers) {
      if (s.hp <= 0 || !this.men.has(s.id)) continue
      if (s.role === 'guard') guard = s
      else if (s.role === 'archer') archer = s
      else caster = s
    }
    if (guard) each(guard)
    if (archer) each(archer)
    if (caster) each(caster)
  }

  info(): Record<string, unknown> {
    const { left, wait, calls } = this.horn
    return { id: 'war-gate-rally-horn', left, wait, calls, men: this.men.size }
  }

  dispose(): void {
    this.horn.left = 0
    this.men.clear()
    this.undo()
  }
}
