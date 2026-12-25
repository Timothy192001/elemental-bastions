// When the arena's floor answers and where (pure: no page, no three.js). Two sides' elements that land near each other within
// a second are a clash; a clash wakes some of the floor's sleeping spots, the nearest first, half of them in each side's
// element. Nothing is made after the start. Tests: duel-arena-hazards.test.ts.
import type { FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** The number the shaders know a floor by: an ember vent, ripples, cracked slabs, a gust. */
export const KIND: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }

const unit = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const smooth = (a: number, b: number, v: number): number => {
  const k = unit((v - a) / (b - a))
  return k * k * (3 - 2 * k)
}

export const CLASH = {
  /** seconds between the two sides' elements landing, and metres between the places */
  window: 1.1,
  near: 5.5,
  /** seconds the floor keeps still after it has answered: it is an accent, not a carpet */
  rest: 2.4,
  /** elements remembered at once (three fights side by side in a 3v3) */
  voices: 12,
  /** less of somebody's whole health than this at once is a burn, not a blow; so much is as hard as it gets */
  least: 0.012,
  hard: 0.14,
  /** a burst smaller than this, or higher over the ground (m), is not heard */
  burst: 0.3,
  high: 2.4,
} as const

/** 0-1: how hard a blow was that took this share of the whole health; 0: it was none. */
export const blowPower = (share: number): number => (share < CLASH.least ? 0 : unit(share / CLASH.hard))
/** ... and an element's burst (`fist`: the small one of a punch or kick). */
export const burstPower = (size: number, fist: boolean): number => (size < CLASH.burst ? 0 : unit((size - CLASH.burst) / 1.7) * (fist ? 0.5 : 1))

export type Side = 0 | 1
interface Voice { side: Side; faction: FactionId; x: number; z: number; power: number; at: number }
export interface Meeting { a: Voice; b: Voice; x: number; z: number; power: number }

/** Listens to where both sides' elements land, and tells when two of them meet. */
export class ClashEar {
  private readonly voices: Voice[] = Array.from({ length: CLASH.voices }, () => ({ side: 0, faction: 'stone', x: 0, z: 0, power: 0, at: -Infinity }))
  private next = 0
  private last = -Infinity
  private readonly met: Meeting = { a: this.voices[0], b: this.voices[0], x: 0, z: 0, power: 0 }

  /** An element lands at `now` s. The clash it makes (the same object each time), or null. */
  hear(now: number, side: Side, faction: FactionId, x: number, z: number, power: number): Meeting | null {
    if (power <= 0) return null
    const v = this.voices[this.next]
    this.next = (this.next + 1) % this.voices.length
    v.side = side
    v.faction = faction
    v.x = x
    v.z = z
    v.power = power
    v.at = now
    if (now - this.last < CLASH.rest) return null
    let other: Voice | null = null
    let near: number = CLASH.near
    for (const o of this.voices) {
      if (o.side === side || o.faction === faction || now - o.at > CLASH.window) continue
      const d = Math.hypot(o.x - x, o.z - z)
      if (d > near) continue
      near = d
      other = o
    }
    if (!other) return null
    this.last = now
    const { met } = this
    met.a = v
    met.b = other
    met.x = (v.x + other.x) / 2
    met.z = (v.z + other.z) / 2
    // (two hard ones are hard; a hard one against a light one is between)
    met.power = (v.power + other.power) / 2
    return met
  }

  /** The clock begins again at 0. */
  clear(): void {
    for (const v of this.voices) v.at = -Infinity
    this.last = -Infinity
  }
}

export const FLOOR = {
  /** a sleeping spot in every square so wide (m), this far off its middle at most (share of the square) */
  cell: 2.1,
  off: 0.3,
  /** how far from a clash spots wake (m): the lightest, the hardest */
  reach: [3, 6.2],
  /** how many wake, by the same */
  wake: [2, 8],
  /** half a spot's width (m) */
  radius: [0.75, 1.3],
  /** m/s the waking runs outward */
  pace: 8,
  /** seconds each kind is awake (by KIND) */
  life: [3.4, 2.8, 3.8, 2.2],
} as const

/** The most spots awake at once, the most one clash wakes, and the motes over each, by quality. */
export const POOL: Readonly<Record<Tier, number>> = { low: 10, medium: 16, high: 24 }
export const MOST: Readonly<Record<Tier, number>> = { low: 4, medium: 6, high: 8 }
export const MOTES: Readonly<Record<Tier, number>> = { low: 5, medium: 9, high: 14 }

export const reachOf = (power: number): number => mix(FLOOR.reach[0], FLOOR.reach[1], unit(power))
/** Always even: each side's element gets as many as the other's. */
export const wakesOf = (power: number, tier: Tier): number => Math.min(MOST[tier], 2 * Math.round(mix(FLOOR.wake[0], FLOOR.wake[1], unit(power)) / 2))

/** How strongly a spot is seen, 0-1, at this share of its life. The shaders have the same line. */
export const SEEN = { in: 0.09, out: 0.45 } as const
export const seenAt = (share: number): number => (share <= 0 || share >= 1 ? 0 : smooth(0, SEEN.in, share) * (1 - smooth(SEEN.out, 1, share)))

/** 0-1 for a square of the floor: the same in every match (`n`: which of its numbers). */
export function floorHash(ix: number, iz: number, n: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(n + 1, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export const spotX = (ix: number, iz: number): number => (ix + 0.5 + (floorHash(ix, iz, 0) * 2 - 1) * FLOOR.off) * FLOOR.cell
export const spotZ = (ix: number, iz: number): number => (iz + 0.5 + (floorHash(ix, iz, 1) * 2 - 1) * FLOOR.off) * FLOOR.cell

/** Puts a spot to work. False: the ground there has no room for it. */
export type Wake = (ix: number, iz: number, x: number, z: number, faction: FactionId, delay: number, power: number) => boolean

/** squares a clash can reach to either side, and one to spare */
const SPAN = Math.ceil(FLOOR.reach[1] / FLOOR.cell) + 1
const SIDE = SPAN * 2 + 1

/** Picks the spots a clash wakes. */
export class FloorPicker {
  private readonly x = new Float32Array(SIDE * SIDE)
  private readonly z = new Float32Array(SIDE * SIDE)
  private readonly free = new Uint8Array(SIDE * SIDE)

  /** Wakes them, the two sides in turn, each the spot nearest to where its own element landed. How many woke. */
  pick(m: Meeting, tier: Tier, wake: Wake): number {
    const cx = Math.floor(m.x / FLOOR.cell) - SPAN
    const cz = Math.floor(m.z / FLOOR.cell) - SPAN
    const reach = reachOf(m.power)
    for (let i = 0; i < this.free.length; i++) {
      const ix = cx + (i % SIDE)
      const iz = cz + Math.floor(i / SIDE)
      this.x[i] = spotX(ix, iz)
      this.z[i] = spotZ(ix, iz)
      this.free[i] = Math.hypot(this.x[i] - m.x, this.z[i] - m.z) <= reach ? 1 : 0
    }
    const want = wakesOf(m.power, tier)
    let woke = 0
    for (let turn = 0; turn < want; turn++) {
      const v = turn % 2 ? m.b : m.a
      // (a spot without room is passed over for the next nearest)
      for (;;) {
        let best = -1
        let near = Infinity
        for (let i = 0; i < this.free.length; i++) {
          if (!this.free[i]) continue
          const d = Math.hypot(this.x[i] - v.x, this.z[i] - v.z)
          if (d >= near) continue
          near = d
          best = i
        }
        if (best < 0) return woke
        this.free[best] = 0
        const x = this.x[best]
        const z = this.z[best]
        if (!wake(cx + (best % SIDE), cz + Math.floor(best / SIDE), x, z, v.faction, Math.hypot(x - m.x, z - m.z) / FLOOR.pace, m.power)) continue
        woke++
        break
      }
    }
    return woke
  }
}

/** Which spots are awake, and until when. */
export class SpotPool {
  readonly size: number
  private readonly ix: Int32Array
  private readonly iz: Int32Array
  private readonly until: Float64Array

  constructor(size: number) {
    this.size = size
    this.ix = new Int32Array(size)
    this.iz = new Int32Array(size)
    this.until = new Float64Array(size).fill(-Infinity)
  }

  /** A place for this spot; -1: it is awake already, or all places are taken (nothing awake is ever cut short). */
  take(ix: number, iz: number, now: number, until: number): number {
    let place = -1
    for (let i = 0; i < this.size; i++) {
      if (this.until[i] <= now) {
        if (place < 0) place = i
      } else if (this.ix[i] === ix && this.iz[i] === iz) return -1
    }
    if (place < 0) return -1
    this.ix[place] = ix
    this.iz[place] = iz
    this.until[place] = until
    return place
  }

  awake(now: number): number {
    let n = 0
    for (let i = 0; i < this.size; i++) if (this.until[i] > now) n++
    return n
  }

  clear(): void {
    this.until.fill(-Infinity)
  }
}
