// When a lookout signals, where the ground is marked and where the towers stand (pure: no page, no Three). Reads a raid on
// the walkable base (`CityDefense`) or a base siege (`SiegeMatch`), and changes nothing in either.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'

export const SIGNAL = {
  /** seconds a flag takes to go up or down, and stays up after the last sighting */
  raise: 0.6,
  flag: 8,
  /** seconds the ground is marked, and of those to come and to go */
  mark: 5.5,
  fadeIn: 0.3,
  fadeOut: 1,
  /** in a siege, where squads come one after another, a road is marked again no sooner than this (s) */
  again: 20,
  /** seconds between two looks at the field */
  look: 0.2,
  /** whoever comes nearer the middle than this (m) is seen from both towers */
  both: 8,
  /** the raid: seen at this z as they come out of the haze; the mark lies at `raidMark`, its middle at most `aside` off the road */
  raidFrom: 99,
  raidMark: 72,
  aside: 20,
  /** a siege: seen this far before the wall, and forgotten once driven back `back` further; the mark's place on their road */
  siegeFrom: 72,
  back: 14,
  siegeMark: 40,
} as const

/** Roads that can be marked at the same time. */
export const ROADS = 3

export interface TowerSpot {
  x: number
  /** the floor its legs stand on */
  y: number
  z: number
  /** 0: its front looks along +z */
  yaw: number
  /** half the distance between two legs (m) */
  half: number
  /** which way along the world's x is this tower's flank */
  side: 1 | -1
}

const pair = (x: number, y: number, z: number, yaw: number, half: number): TowerSpot[] => ([-1, 1] as const).map((side) => ({ x: side * x, y, z, yaw, half, side }))

/** The middle of the corner where two walls meet, and of the front wall. */
const CORNER = LAYOUT.halfWidth + LAYOUT.wallThickness / 2
const FRONT = LAYOUT.halfDepth + LAYOUT.wallThickness / 2

/** The walkable starter base: over the walk, where two lengths of its front wall meet (the flags are set between those). */
export const YARD_TOWERS: readonly TowerSpot[] = pair(22.47, 5, FRONT, 0, 1.32)
/** The raid's ramparts: over the front corners, the legs in the parapet and on the ends of the rail, so nobody walks into one. */
export const RAID_TOWERS: readonly TowerSpot[] = pair(CORNER - 0.5, LAYOUT.wallHeight, FRONT - 0.5, 0, 1.75)
/** A siege's base looks along -z; its corners are round towers with a flat top, 1.8 m over the wall. */
export const SIEGE_TOWERS: readonly TowerSpot[] = pair(CORNER, LAYOUT.wallHeight + 1.8, -FRONT, Math.PI, 1.75)

export interface Mark {
  x: number
  z: number
  /** the way they come */
  yaw: number
  /** seconds since the sighting; below 0: none */
  t: number
  /** counts sightings, so a mark is laid once */
  n: number
}

export interface Lookout {
  readonly spot: TowerSpot
  /** seconds the flag still stays up */
  left: number
  /** 0 down .. 1 up */
  up: number
  /** where they look */
  yaw: number
  want: number
}

const { PI } = Math
/** The short way round from `a` to `b`. */
const turn = (a: number, b: number): number => {
  let d = (b - a) % (2 * PI)
  if (d > PI) d -= 2 * PI
  else if (d < -PI) d += 2 * PI
  return d
}

/** How strongly a mark shows, 0-1. */
export function markLight(t: number): number {
  if (t < 0 || t >= SIGNAL.mark) return 0
  return Math.min(1, t / SIGNAL.fadeIn, (SIGNAL.mark - t) / SIGNAL.fadeOut)
}

/** The two lookouts and what they have marked. Everything is made at the start; a frame makes nothing. */
export class Watch {
  readonly marks: readonly Mark[] = Array.from({ length: ROADS }, () => ({ x: 0, z: 0, yaw: 0, t: -1, n: 0 }))
  readonly lookouts: readonly Lookout[]
  /** sightings so far */
  seen = 0
  private readonly since = new Array<number>(ROADS).fill(Infinity)

  constructor(spots: readonly TowerSpot[]) {
    this.lookouts = spots.map((spot) => ({ spot, left: 0, up: 0, yaw: spot.yaw, want: spot.yaw }))
  }

  /** Somebody comes up a road, at `x`, `z` and going `yaw`. The flag goes up in any case; true: the road is marked too, which
   *  takes `again` seconds since the last time. */
  sight(road: number, x: number, z: number, yaw: number, again: number = SIGNAL.again): boolean {
    for (const l of this.lookouts) {
      if (Math.abs(x) > SIGNAL.both && Math.sign(x) !== l.spot.side) continue
      l.left = SIGNAL.flag
      l.want = Math.atan2(x - l.spot.x, z - l.spot.z)
    }
    if (this.since[road] < again) return false
    this.since[road] = 0
    const m = this.marks[road]
    m.x = x
    m.z = z
    m.yaw = yaw
    m.t = 0
    m.n++
    this.seen++
    return true
  }

  /** The fight for the wall is over: flags down, nothing marked. */
  quiet(): void {
    for (const l of this.lookouts) l.left = 0
    for (const m of this.marks) if (m.t >= 0) m.t = Math.max(m.t, SIGNAL.mark - SIGNAL.fadeOut)
  }

  step(dt: number): void {
    for (let i = 0; i < ROADS; i++) {
      this.since[i] += dt
      const m = this.marks[i]
      if (m.t >= 0 && (m.t += dt) >= SIGNAL.mark) m.t = -1
    }
    for (const l of this.lookouts) {
      l.left = Math.max(0, l.left - dt)
      const go = dt / SIGNAL.raise
      l.up = l.left > 0 ? Math.min(1, l.up + go) : Math.max(0, l.up - go)
      if (l.up === 0) l.want = l.spot.yaw
      l.yaw += turn(l.yaw, l.want) * (1 - Math.exp(-6 * dt))
    }
  }
}

/** One battle as the lookouts see it. */
export interface Eyes {
  look(watch: Watch): void
}

/** The raid: each wave once, on the way it really comes. */
export class RaidEyes implements Eyes {
  private readonly raid: CityDefense['raid']
  private told = 0

  constructor(d: Pick<CityDefense, 'raid'>) {
    this.raid = d.raid
  }

  look(watch: Watch): void {
    const { raid } = this
    if (raid.over) return watch.quiet()
    if (raid.phase !== 'wave' || raid.wave === this.told) return
    let n = 0
    let x = 0
    let near = false
    for (const r of raid.raiders) {
      if (r.hp <= 0) continue
      n++
      x += r.x
      if (r.z < SIGNAL.raidFrom) near = true
    }
    if (!near) return
    this.told = raid.wave
    const at = Math.max(-SIGNAL.aside, Math.min(SIGNAL.aside, x / n))
    // (to the gate, wherever they set out)
    watch.sight(1, at, SIGNAL.raidMark, Math.atan2(-at, FRONT - SIGNAL.raidMark), 0)
  }
}

/** A siege: each of the attackers' squads as it comes near the wall, by its road. The same for both sides: a base's own
 *  lookouts warn of the enemy, an enemy's show the player which road they have been seen on. */
export class SiegeEyes implements Eyes {
  private readonly m: SiegeMatch
  private readonly told = new Set<string>()
  private readonly roads: readonly (readonly { x: number; z: number }[])[]

  constructor(m: SiegeMatch) {
    this.m = m
    const { left, center, right } = m.ground.field.lanes
    this.roads = [left.line, center.line, right.line]
  }

  look(watch: Watch): void {
    const { m } = this
    if (m.stage !== 'outer') return watch.quiet()
    const { faceZ } = m.ground.field.wall
    for (const b of m.bands.values()) {
      const n = b.q.members.length
      if (b.q.side !== 'attack' || !n) continue
      let x = 0
      let z = 0
      for (const s of b.q.members) {
        x += s.x / n
        z += s.z / n
      }
      const far = faceZ - z
      if (far > SIGNAL.siegeFrom) {
        if (far > SIGNAL.siegeFrom + SIGNAL.back) this.told.delete(b.id)
        continue
      }
      if (this.told.has(b.id)) continue
      this.told.add(b.id)
      const road = this.roadAt(x, z)
      const at = faceZ - SIGNAL.siegeMark
      const here = this.along(road, at)
      watch.sight(road, here, at, Math.atan2(this.along(road, at + 6) - here, 6))
    }
  }

  private roadAt(x: number, z: number): number {
    let best = 0
    let least = Infinity
    for (let i = 0; i < ROADS; i++) {
      const d = Math.abs(this.along(i, z) - x)
      if (d < least) {
        least = d
        best = i
      }
    }
    return best
  }

  /** A road's x at this z. */
  private along(road: number, z: number): number {
    const line = this.roads[road]
    for (let i = 1; i < line.length; i++) {
      if (z > line[i].z) continue
      const a = line[i - 1]
      const b = line[i]
      return a.x + (b.x - a.x) * Math.max(0, (z - a.z) / (b.z - a.z))
    }
    return line[line.length - 1].x
  }
}
