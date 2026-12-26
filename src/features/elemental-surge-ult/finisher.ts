// One finisher under way (pure but for the field it strikes on): the power gathers, the blow lands, whoever draws in draws
// in, and the front runs out. Reach, front and share of the blow are elemental-ultimate-surge's own functions, which its
// looks are drawn from too: what is seen is what hits.
import type { FactionId } from '../../bases/core/index.ts'
import { Release } from '../charged-techniques/release.ts'
import type { Body, FieldWays } from '../charged-techniques/seam.ts'
import { FINISHER, FINISHERS } from './rules.ts'

/** The looks and rules of the four, loaded with the first fight. */
export type Kit = typeof import('../../bases/city-expansion/elemental-ultimate-surge/index.ts')
type Blast = Parameters<Kit['blastDistance']>[0]

/** One of its blows, as the move field takes them. */
class Blow extends Release {
  amount = 0
  shove = 0
  up = 0
  override get fall(): boolean { return true }
  override get damage(): number { return this.amount }
  override get knock(): number { return this.shove }
  override get launch(): number { return this.up }
  override get soak(): boolean { return this.el === 'tide' }
}

export interface Told {
  /** the blow lands; ... and what was drawn in is flung out */
  burst(f: Finisher): void
  flung(f: Finisher): void
}

export class Finisher {
  on = false
  el: FactionId = 'stone'
  /** seconds since the blow, minus before it */
  age = 0
  /** where; `y` is not used by the rules: heights here are above the ground */
  readonly blast: Blast = { faction: 'stone', x: 0, y: 0, z: 0, yaw: 0, drop: 0 }
  struck = 0
  private readonly blow = new Blow()
  private readonly met = new Set<number>()
  private pulls = 0
  private loose = false

  /** 0..1 on the way to the blow. */
  get gathered(): number { return this.on && this.age < 0 ? 1 + this.age / FINISHER.gather : 0 }

  /** `far`: how far off the foe is, or -1. */
  begin(ways: FieldWays, el: FactionId, yaw: number, far: number): void {
    const { me } = ways
    if (!me) return
    const { like, out } = FINISHERS[el]
    const b = this.blast
    this.on = true
    this.el = this.blow.el = el
    this.age = -FINISHER.gather
    this.struck = this.pulls = 0
    this.loose = false
    this.met.clear()
    b.faction = like
    b.yaw = yaw
    let d = out && Math.min(out, far < 0 ? out * 0.7 : far)
    // (not behind a wall: on this side of it)
    if (d) d *= ways.free(this.blow, me.x, me.z, me.x + Math.sin(yaw) * d, me.z + Math.cos(yaw) * d)
    b.x = me.x + Math.sin(yaw) * d
    b.z = me.z + Math.cos(yaw) * d
  }

  step(dt: number, ways: FieldWays, kit: Kit, told: Told): void {
    const { me } = ways
    if (!this.on || !(dt > 0)) return
    if (!me?.alive) return this.stop()
    const { blast } = this
    const u = kit.ULTIMATES[blast.faction]
    const was = this.age
    if (was < 0 && !FINISHERS[this.el].out) {
      blast.x = me.x
      blast.z = me.z
    }
    this.age += dt
    if (this.age < 0) return
    if (was < 0) {
      told.burst(this)
      if (this.el === 'stone') {
        // (the cracks, dust and shake of the ground are the field's own)
        this.blow.k = 1
        this.blow.x = blast.x
        this.blow.z = blast.z
        this.blow.yaw = blast.yaw
        ways.ended(this.blow)
      }
    }
    while (this.pulls * FINISHER.every < Math.min(this.age, u.delay)) this.draw(ways, kit, this.pulls++ * FINISHER.every)
    if (this.age < u.delay) return
    if (u.delay && !this.loose) told.flung(this)
    this.loose = true
    const front = kit.blastFront(blast.faction, this.age, u.reach)
    for (const b of ways.bodies) {
      if (!this.open(b, me) || this.met.has(b.id)) continue
      const d = kit.blastDistance(blast, b)
      if (d === null || d > front) continue
      this.met.add(b.id)
      if (this.covered(b, ways)) continue
      const h = kit.blastHit(blast, b, d)
      this.struck++
      this.strike(ways, b, h.damage * FINISHER.blow, u.push, h.lift, 1, h.pushX, h.pushZ)
    }
    if (this.age >= u.delay + u.run) this.on = false
  }

  stop(): void {
    this.on = false
  }

  /** Everybody about is drawn in a little. */
  private draw(ways: FieldWays, kit: Kit, age: number): void {
    for (const b of ways.bodies) {
      if (!this.open(b, ways.me!)) continue
      const way = kit.vortexPull(this.blast, b, age)
      if (way && !this.covered(b, ways)) this.strike(ways, b, FINISHER.drag, FINISHER.pull, 0, 0.3, way.x, way.z)
    }
  }

  private open(b: Body, me: Body): boolean {
    return b.alive && !b.immune && b.side !== me.side
  }

  /** A wall of theirs stands between: it takes the blow. */
  private covered(b: Body, ways: FieldWays): boolean {
    this.blow.amount = FINISHER.blow
    return ways.free(this.blow, this.blast.x, this.blast.z, b.x, b.z) < 1
  }

  private strike(ways: FieldWays, b: Body, damage: number, knock: number, lift: number, k: number, x: number, z: number): void {
    const { blow } = this
    blow.amount = damage
    blow.shove = knock
    blow.up = lift
    blow.k = k
    const l = Math.hypot(x, z) || 1
    ways.hit(blow, b, x / l, z / l)
  }
}
