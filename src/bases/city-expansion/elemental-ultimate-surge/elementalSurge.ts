// The player's Elemental Surge: the gauge, and the technique it pays for, from the press to standing free again. Pure: the
// host tells it what happened and where everybody is, and deals out what it gives back.
import type { FactionId } from '../../core/index.ts'
import { SurgeMeter, type SurgeDeed, type SurgeSource } from './surgeMeterState.ts'
import { ULTIMATES, blastDistance, blastFront, blastHit, blastReach, vortexPull, type Blast, type BlastHit, type Foe } from './ultimates.ts'
import { descentAt, descentSpeed, planDescent, type Descent, type DescentWorld, type Spot } from './wallDescent.ts'

export type SurgeEvent =
  /** the blow lands: draw it (`late`: how long ago, in a long tick) */
  | { kind: 'blast'; blast: Blast; reach: number; late: number }
  | ({ kind: 'hit' } & BlastHit)
  /** the Tempest Vortex draws a foe: move them by this (m), through the host's own walls */
  | { kind: 'draw'; id: number; dx: number; dz: number }
  /** the fighter is free again */
  | { kind: 'free' }

export type SurgePhase = 'windup' | 'dive' | 'after'

/** The fighter's feet and the way they face. */
export interface Stand extends Spot {
  yaw: number
}

export class ElementalSurge {
  faction: FactionId
  readonly meter = new SurgeMeter()
  /** goes up with each technique begun */
  serial = 0
  phase: SurgePhase | null = null
  /** seconds since the press, and since the blow (minus before it) */
  time = 0
  age = -1
  descent: Descent | null = null

  private at: Stand = { x: 0, y: 0, z: 0, yaw: 0 }
  private blast: Blast | null = null
  private readonly met = new Set<number>()
  private readonly events: SurgeEvent[] = []

  constructor(faction: FactionId) {
    this.faction = faction
  }

  /** The technique has the body: no other move, no walking. */
  get busy(): boolean {
    return this.phase !== null
  }

  /** On the way down, and until the blow has landed, nothing touches them. */
  get untouchable(): boolean {
    return this.phase === 'dive'
  }

  /** 0..1 on the way to the blow: how far the power is gathered. */
  get gathered(): number {
    if (this.phase === 'windup') return Math.min(1, this.time / this.blowAt)
    return this.phase === 'dive' ? Math.min(1, this.time / this.blowAt) : 0
  }

  /** Seconds from the press to the blow. */
  get blowAt(): number {
    return this.descent ? this.descent.time : ULTIMATES[this.faction].windup
  }

  /** The player did something that fills the gauge; what it paid. Nothing while the technique itself is under way. */
  did(source: SurgeSource, deed?: SurgeDeed): number {
    return this.busy || this.blast ? 0 : this.meter.add(source, deed)
  }

  /**
   * The button. From the ground the blow comes where they stand; with a drop ahead (`world` given) they come down on it. False,
   * and nothing spent, when the gauge is not full or one is still under way.
   */
  unleash(at: Stand, world?: DescentWorld, wish?: number): boolean {
    if (this.busy || this.blast || !this.meter.spend()) return false
    this.serial++
    this.at = { ...at }
    this.time = 0
    this.age = -1
    this.met.clear()
    this.descent = world ? planDescent(at, at.yaw, world, wish) : null
    this.phase = this.descent ? 'dive' : 'windup'
    return true
  }

  /**
   * One tick. `foes`: whoever it may hurt, where they are now. `me`: where the fighter stands, for a push during the wind-up.
   * The answer is reused by the next tick.
   */
  step(dt: number, foes: readonly Foe[] = [], me?: Stand): readonly SurgeEvent[] {
    const out = this.events
    out.length = 0
    this.meter.step(dt)
    if (!(dt > 0) || (!this.phase && !this.blast)) return out
    const u = ULTIMATES[this.faction]
    this.time += dt
    if (this.phase === 'windup' && me) this.at = { ...me }
    if (this.phase === 'windup' || this.phase === 'dive') {
      if (this.time < this.blowAt) return out
      const d = this.descent
      this.age = this.time - this.blowAt
      const to = d ? d.to : this.at
      this.blast = { faction: this.faction, x: to.x, y: to.y, z: to.z, yaw: this.at.yaw, drop: d?.drop ?? 0 }
      this.phase = 'after'
      out.push({ kind: 'blast', blast: this.blast, reach: blastReach(this.faction, this.blast.drop), late: this.age })
    } else this.age += dt

    const b = this.blast
    if (b) {
      const front = blastFront(b.faction, this.age, blastReach(b.faction, b.drop))
      for (const foe of foes) {
        if (this.met.has(foe.id)) continue
        const pull = vortexPull(b, foe, this.age)
        if (pull) out.push({ kind: 'draw', id: foe.id, dx: pull.x * dt, dz: pull.z * dt })
        const d = this.age >= u.delay ? blastDistance(b, foe) : null
        if (d === null || d > front) continue
        this.met.add(foe.id)
        out.push({ kind: 'hit', ...blastHit(b, foe, d) })
      }
      if (this.age >= u.delay + u.run) this.blast = null
    }
    if (this.phase === 'after' && this.age >= u.recover) {
      this.phase = null
      this.descent = null
      out.push({ kind: 'free' })
    }
    return out
  }

  /** Where a dive has them now, and how fast they go up (m/s); null when they stand on their own feet. */
  diving(out?: Spot): { at: Spot; vy: number } | null {
    if (this.phase !== 'dive' || !this.descent) return null
    return { at: descentAt(this.descent, this.time, out), vy: descentSpeed(this.descent, this.time) }
  }

  /** Knocked out of the wind-up: some of the gauge comes back. False once it is too late (a dive cannot be stopped). */
  interrupt(): boolean {
    if (this.phase !== 'windup') return false
    this.phase = null
    this.meter.refund()
    return true
  }

  /** A new match, or the fighter is down: whatever is under way is over. */
  reset(faction: FactionId = this.faction): void {
    this.faction = faction
    this.phase = this.blast = this.descent = null
    this.time = 0
    this.age = -1
    this.met.clear()
    this.meter.reset()
  }
}
