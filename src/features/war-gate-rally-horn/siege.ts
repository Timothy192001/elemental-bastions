// The rally in a base siege (pure), told by the siege's own clock (`joinSieges`). A squad's pace is lifted only while the
// army takes its step and put back after, for the siege works it out anew from what it was; a blow is known by where it
// comes from. Inside the walls a squad is one unit with a pace and a strength of its own.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { turned } from '../../bases/integration/stage3/ground.ts'
import { heightAt } from '../../game/terrain.ts'
import { HORN, Horn, type Bearer, type Rally } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Unit = NonNullable<SiegeMatch['inner']>['units'][number]

export class SiegeRally implements Followers, Rally {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly horn = new Horn()
  readonly at = { x: 0, y: 0, z: 0 }
  /** the squads that answered */
  readonly squads = new Set<string>()
  private readonly lifted = new Map<Unit, { speed: number; damage: number }>()
  private readonly undo: () => void
  private readonly side: 'attack' | 'defend'
  private readonly from: Bearer = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly carry = new Map<string, Figure>()
  private readonly seconds = new Set<string>()

  constructor(match: SiegeMatch) {
    this.match = match
    this.side = match.o.player === 'defender' ? 'defend' : 'attack'
    const { army } = match
    const { step, hit } = army
    const mine: Pick<typeof army, 'step' | 'hit'> = {
      step: (dt) => {
        if (!this.horn.on) return step.call(army, dt)
        for (const b of match.bands.values()) if (this.squads.has(b.id)) b.q.speed *= HORN.pace
        step.call(army, dt)
        for (const b of match.bands.values()) if (this.squads.has(b.id)) b.q.speed /= HORN.pace
      },
      hit: (id, blow) => hit.call(army, id, this.horn.on && this.struckBy(id, blow.fromX, blow.fromZ) ? { ...blow, damage: blow.damage * HORN.blow } : blow),
    }
    army.step = mine.step
    army.hit = mine.hit
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (army.step === mine.step) army.step = step
      if (army.hit === mine.hit) army.hit = hit
    }
  }

  /** Did a soldier of a rallied squad strike this foe from there? (a blow is dealt from where its soldier stands) */
  private struckBy(id: number, x: number, z: number): boolean {
    const { army, bands } = this.match
    const struck = army.soldier(id)
    if (!struck || army.squadOf(struck)?.side === this.side) return false
    for (const b of bands.values()) {
      if (this.squads.has(b.id)) for (const s of b.q.members) if (s.x === x && s.z === z) return true
    }
    return false
  }

  call(): string | null {
    const { match: m, horn } = this
    if (m.stage === 'closed') return 'Not now'
    if (horn.wait > 0) return `Ready in ${Math.ceil(horn.wait)} s`
    const { hero } = m
    if (!hero?.up) return 'You are down'
    const near = (x: number, z: number): boolean => Math.hypot(x - hero.x, z - hero.z) <= HORN.reach
    this.squads.clear()
    if (m.stage === 'inner') {
      const side = this.side === 'attack' ? 'attacker' : 'defender'
      for (const u of m.inner!.units) if (u.side === side && u.soldiers > 0 && near(turned(u.x), turned(u.z))) this.squads.add(u.id)
    } else for (const b of m.bands.values()) if (b.q.side === this.side && b.q.members.length && !b.q.broken && near(b.proxy.x, b.proxy.z)) this.squads.add(b.id)
    if (!this.squads.size) return 'No squad near'
    horn.blow()
    this.at.x = hero.x
    this.at.z = hero.z
    for (const b of m.bands.values()) if (this.squads.has(b.id)) this.hurry(b)
    this.lift()
    return null
  }

  /** A squad under its shields goes by the shield's step, not the army's. */
  private hurry({ march }: Band): void {
    const { step } = Object.getPrototypeOf(march) as Band['march']
    march.step = (dt, count, speed, goal) => step.call(march, dt, count, speed * HORN.pace, goal)
  }

  /** Inside the walls: everybody who answered and is not lifted yet (they may have come in with the rally). */
  private lift(): void {
    const { inner } = this.match
    if (inner) for (const u of inner.units) {
      if (!this.squads.has(u.id) || this.lifted.has(u)) continue
      this.lifted.set(u, { speed: u.speed, damage: u.damage })
      u.speed *= HORN.pace
      u.damage *= HORN.blow
    }
  }

  private settle(): void {
    for (const [u, was] of this.lifted) Object.assign(u, was)
    this.lifted.clear()
    for (const b of this.match.bands.values()) if (this.squads.has(b.id)) delete (b.march as Partial<Band['march']>).step
    this.squads.clear()
  }

  step(dt: number): void {
    const { horn } = this
    if (horn.step(dt)) this.settle()
    else if (horn.on && this.match.stage === 'inner') this.lift()
  }

  /** The second of each squad: the first has its pennant. */
  bearers(each: (b: Bearer) => void): void {
    const { match: m, carry, seconds } = this
    if (m.stage === 'outer') {
      // (by the squads themselves: the list of everybody is made anew each time)
      for (const b of m.bands.values()) {
        const s = this.squads.has(b.id) && (b.q.members[1] ?? b.q.members[0])
        if (s) this.raise(s, b.bodies.get(s.id)?.lift ?? 0, each)
      }
      return
    }
    carry.clear()
    seconds.clear()
    const mine = this.side === 'attack' ? 'attacker' : 'defender'
    for (const f of m.figures()) {
      if (!f.alive || f.key < 0 || f.side !== mine || !this.squads.has(f.squad) || seconds.has(f.squad)) continue
      if (carry.has(f.squad)) seconds.add(f.squad)
      carry.set(f.squad, f)
    }
    for (const f of carry.values()) this.raise(f, f.lift, each)
  }

  private raise(s: { x: number; z: number; yaw: number }, lift: number, each: (b: Bearer) => void): void {
    const { from } = this
    from.x = s.x
    from.y = heightAt(s.x, s.z) + lift
    from.z = s.z
    from.yaw = s.yaw
    each(from)
  }

  info(): Record<string, unknown> {
    const { left, wait, calls } = this.horn
    return { id: 'war-gate-rally-horn', left, wait, calls, squads: [...this.squads] }
  }

  dispose(): void {
    this.settle()
    this.horn.left = 0
    this.undo()
  }
}
