// Morale in the raid on the walkable base ("Defend"), pure. The garrison's squads are its spears, bows and staffs. Its pace is
// a fixed number, so what morale adds or takes is walked after each of its steps, by the same floor and walls.
import { GARRISON } from '../../bases/city-expansion/wall-defense/garrison.ts'
import type { Soldier } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { FELT, Heart, MORALE, type Army } from './rules.ts'

export type Raided = { raid: Pick<CityDefense['raid'], 'raiders' | 'phase'>; walls: Pick<CityDefense['walls'], 'garrison' | 'space'> }
type Spot = { x: number; y: number; z: number }

/** a champion's stand-in among the raiders walks by its own feature's rules, and has more health than anybody */
const STAND_IN = 1e5

export class RaidMorale implements Army {
  readonly squads: Heart[] = [new Heart('guard', 'Spears', 0), new Heart('archer', 'Bows', 1), new Heart('caster', 'Staffs', 2)]
  private readonly raid: Raided
  private readonly hero: () => Spot | null
  private readonly undo: () => void
  /** raiders whose fall has been felt */
  private readonly felled = new Set<number>()
  private phase: string
  private heroUp = false
  private live = true

  constructor(raid: Raided, hero: () => Spot | null = () => (raid.walls as { player?: Spot | null }).player ?? null) {
    this.raid = raid
    this.hero = hero
    this.phase = raid.raid.phase
    this.count()
    const { garrison } = raid.walls
    const { step, hurt } = garrison
    const mine: Pick<typeof garrison, 'step' | 'hurt'> = {
      step: (dt, foes) => {
        step.call(garrison, dt, foes)
        if (this.live) this.step(dt)
      },
      hurt: (id, damage) => {
        const fell = hurt.call(garrison, id, damage)
        if (fell && this.live) for (const s of garrison.soldiers) if (s.id === id) this.lost(s)
        return fell
      },
    }
    garrison.step = mine.step
    garrison.hurt = mine.hurt
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (garrison.step === mine.step) garrison.step = step
      if (garrison.hurt === mine.hurt) garrison.hurt = hurt
    }
  }

  private of(s: Soldier): Heart {
    return this.squads[s.role === 'guard' ? 0 : s.role === 'archer' ? 1 : 2]
  }

  private count(): void {
    for (const h of this.squads) h.men = 0
    for (const s of this.raid.walls.garrison.soldiers) if (s.hp > 0) this.of(s).men++
  }

  private near(h: Heart, x: number, z: number, far: number): boolean {
    for (const s of this.raid.walls.garrison.soldiers) if (s.hp > 0 && this.of(s) === h && (s.x - x) ** 2 + (s.z - z) ** 2 <= far * far) return true
    return false
  }

  private around(x: number, z: number, by: number, but: Heart | null = null): void {
    for (const h of this.squads) if (h !== but && h.men && this.near(h, x, z, MORALE.near)) h.feel(by)
  }

  private lost(s: Soldier): void {
    const own = this.of(s)
    this.count()
    own.feel(FELT.man)
    this.around(s.x, s.z, own.men ? FELT.friend : FELT.friendSquad, own)
  }

  /** The War Horn was blown: each squad with somebody near the hero hears it. */
  horn(): void {
    const at = this.hero()
    if (at) for (const h of this.squads) if (h.men && this.near(h, at.x, at.z, MORALE.horn)) h.rally()
  }

  private step(dt: number): void {
    const { raid, walls } = this.raid
    this.count()
    for (const h of this.squads) h.step(dt)
    for (const r of raid.raiders) {
      if (r.hp > 0 || r.most >= STAND_IN || this.felled.has(r.id)) continue
      this.felled.add(r.id)
      this.around(r.x, r.z, r.kind === 'ram' ? FELT.ram : FELT.raider)
    }
    if (raid.phase !== this.phase) {
      this.phase = raid.phase
      if (this.phase === 'rest' || this.phase === 'held') for (const h of this.squads) if (h.men) h.feel(FELT.wave)
    }
    const hero = this.hero()
    if (hero) {
      this.last.x = hero.x
      this.last.z = hero.z
    } else if (this.heroUp) this.around(this.last.x, this.last.z, FELT.hero)
    this.heroUp = !!hero
    for (const s of walls.garrison.soldiers) if (s.hp > 0) this.walk(s, dt)
  }
  private readonly last = { x: 0, z: 0 }

  private walk(s: Soldier, dt: number): void {
    const v = s.vx * s.vx + s.vz * s.vz
    if (v < 0.09) return
    const h = this.of(s)
    let { pace } = h
    // back into the line after a blow or a chase
    if (h.mood === 'high' && s.arrived && s.post && (s.post.x - s.x) * s.vx + (s.post.z - s.z) * s.vz > 0) pace = MORALE.closeUp
    const more = (pace - 1) * dt
    if (more === 0) return
    const { space } = this.raid.walls
    const to = space.move(s.x, s.z, s.y, s.vx * more, s.vz * more, GARRISON.radius)
    // (the legs go by the ground covered)
    const went = Math.sqrt((to.x - s.x) ** 2 + (to.z - s.z) ** 2)
    s.stride += more > 0 ? went : -went
    s.x = to.x
    s.z = to.z
    s.y = space.floorAt(s.x, s.z, s.y)
  }

  dispose(): void {
    this.live = false
    this.undo()
  }
}
