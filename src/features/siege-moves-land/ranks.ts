// The enemy's ranks near the hero (`Living` in resolve-conflicts-681-685), as somebody a move can meet: where each one stands,
// and what becomes of whom it met. They are asked for by what they are, not imported: without them there is nobody to fell.
import { isOpen, type SiegeField } from '../../bases/siege/field/index.ts'
import { REACH, TALL, WIDE, farOf, highAt, timeOf, upOf, wayAt } from './rules.ts'
import type { Body } from './seam.ts'

/** What is read of the ranks, and written: who has fallen (`down`, -1 on their feet), where their place is, how high they are. */
export interface Ranks {
  readonly posts: readonly { x: number; z: number }[]
  readonly figures: readonly { side: string; x: number; z: number; yaw: number; scale: number; lift: number }[]
  /** 1: a real soldier in the last picture */
  readonly state: ArrayLike<number>
  readonly down: Float64Array
}

/** Is this what it was when this was written? */
export function isRanks(o: unknown): o is Ranks {
  const r = o as Partial<Ranks> | null
  return !!r && Array.isArray(r.posts) && Array.isArray(r.figures) && r.down instanceof Float64Array && !!r.state && r.state.length === r.posts.length
}

/** Above every number the game gives a fighter, a soldier or a thing. */
export const FIRST = 90_000_000
/** At most so many are in the air at once; whoever is one too many goes down where they stand. */
const FLIGHTS = 32

interface Flight { i: number; t: number; time: number; up: number; x: number; z: number; dx: number; dz: number }

export class Extras {
  /** those near the hero who still stand: the first `count` of `bodies` */
  count = 0
  readonly bodies: Body[] = []
  private readonly own: Body[] = []
  felled = 0
  private readonly flights: Flight[] = Array.from({ length: FLIGHTS }, () => ({ i: -1, t: 0, time: 0, up: 0, x: 0, z: 0, dx: 0, dz: 0 }))

  constructor(readonly ranks: Ranks, private readonly field: SiegeField) {}

  /** Who can be met now, from where the hero stands. */
  look(x: number, z: number): number {
    const { figures, state, down } = this.ranks
    let n = 0
    for (let i = 0; i < figures.length; i++) {
      if (state[i] !== 1 || down[i] >= 0) continue
      const f = figures[i]
      if (f.side !== 'defender') continue
      const dx = f.x - x
      const dz = f.z - z
      if (dx * dx + dz * dz > REACH * REACH) continue
      // (each keeps a body of their own: only what has changed is written, and a number written anew can cost a new box)
      const b = (this.own[i] ??= { id: FIRST + i, side: 1, x: f.x, z: f.z, y: 0, r: WIDE, tall: TALL * f.scale, yaw: f.yaw, alive: true, immune: false, frozen: false })
      if (b.x !== f.x) b.x = f.x
      if (b.z !== f.z) b.z = f.z
      if (b.yaw !== f.yaw) b.yaw = f.yaw
      this.bodies[n++] = b
    }
    return (this.count = n)
  }

  /** A move met one of them. False: they were down already. */
  fell(id: number, dirX: number, dirZ: number, knock: number, launch: number): boolean {
    const { posts, down } = this.ranks
    const i = id - FIRST
    if (!(down[i] < 0)) return false
    down[i] = 0
    this.felled++
    const s = this.flights.find((q) => q.i < 0)
    if (!s) return true
    const p = posts[i]
    // (not into a rock, a ditch or the wall: as far that way as there is open ground)
    const want = farOf(knock)
    let far = 0
    for (let k = 1; k <= 4; k++) {
      const d = (want * k) / 4
      if (!isOpen(this.field, p.x + dirX * d, p.z + dirZ * d, 0.5)) break
      far = d
    }
    s.i = i
    s.t = 0
    s.up = upOf(knock, launch)
    s.time = timeOf(s.up)
    s.x = p.x
    s.z = p.z
    s.dx = dirX * far
    s.dz = dirZ * far
    return true
  }

  /** Those who are thrown go on their way. */
  step(dt: number): void {
    const { posts, figures } = this.ranks
    for (let n = 0; n < FLIGHTS; n++) {
      const s = this.flights[n]
      if (s.i < 0) continue
      s.t += dt
      const k = wayAt(s.t, s.time)
      const p = posts[s.i]
      p.x = s.x + s.dx * k
      p.z = s.z + s.dz * k
      const done = s.t >= s.time
      figures[s.i].lift = done ? 0 : highAt(s.t, s.up)
      if (done) s.i = -1
    }
  }

  /** Nobody hangs in the air when this feature goes. */
  land(): void {
    for (const s of this.flights) {
      if (s.i >= 0) this.ranks.figures[s.i].lift = 0
      s.i = -1
    }
  }
}
