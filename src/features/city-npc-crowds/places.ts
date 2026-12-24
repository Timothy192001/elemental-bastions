// Where the crowd stops (pure): rings for a talk among three or four, spots to stand and look, corners for the patrols.
// Found on the grid from a seed, off the streets, the doors, the building plots and the townsfolk's own places.
import { makeRng, type Rng } from '../../bases/core/index.ts'
import { distanceToSegment, type Point } from '../../bases/layout/index.ts'
import type { WalkGrid } from './grid.ts'

export const PLACE = {
  /** a ring's radius with three and with four in it (m) */
  ring: { 3: 0.86, 4: 1 },
  /** room a ring and a single spot want round their middle */
  ringRoom: 1.7,
  spotRoom: 0.8,
  /** middles are at least this far apart */
  ringGap: 5.5,
  spotGap: 2.4,
  tries: 90,
} as const

export interface Seat { x: number; z: number; yaw: number }

export interface Place {
  kind: 'talk' | 'look'
  x: number
  z: number
  seats: Seat[]
  /** who has each seat, or is on the way to it (-1: nobody; below that the place is built over) */
  taken: number[]
}

export interface Hub extends Point {
  /** people gather within this of it (m) */
  reach: number
}

export interface PlaceOptions {
  seed: number
  talks: number
  looks: number
  /** where there is life, the liveliest first */
  hubs: readonly Hub[]
  /** ground that is kept free: doors, plots, other people's places */
  keep: readonly (Point & { r: number })[]
  /** nobody stops in a street */
  streets: readonly { start: Point; end: Point; width: number }[]
}

const pick = (rnd: Rng, h: Hub): Point => {
  const a = rnd() * Math.PI * 2
  const r = h.reach * Math.sqrt(rnd())
  return { x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r }
}

export function findPlaces(grid: WalkGrid, o: PlaceOptions): Place[] {
  const rnd = makeRng(o.seed * 9176 + 263)
  const out: Place[] = []
  const suits = (p: Point, room: number, apart: number, size: number): boolean =>
    grid.roomAt(p.x, p.z) >= room &&
    o.keep.every((k) => Math.hypot(k.x - p.x, k.z - p.z) >= k.r + size) &&
    o.streets.every((s) => distanceToSegment(s.start, s.end, p.x, p.z) >= s.width / 2 + size) &&
    out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= (q.kind === 'talk' ? Math.max(apart, 3.4) : apart))
  const spread = (count: number, make: (h: Hub) => boolean): void => {
    for (let i = 0, made = 0; made < count && i < count * 3 && o.hubs.length; i++) if (make(o.hubs[i % o.hubs.length])) made++
  }
  spread(o.talks, (h) => {
    for (let t = 0; t < PLACE.tries; t++) {
      const p = pick(rnd, h)
      if (!suits(p, PLACE.ringRoom, PLACE.ringGap, 1)) continue
      const n = rnd() < 0.6 ? 3 : 4
      const turn = rnd() * Math.PI * 2
      const seats = Array.from({ length: n }, (_, i): Seat => {
        // (nobody stands in a perfect circle)
        const a = turn + ((i + (rnd() - 0.5) * 0.16) / n) * Math.PI * 2
        const r = PLACE.ring[n as 3 | 4] * (0.96 + rnd() * 0.1)
        return { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)) }
      })
      out.push({ kind: 'talk', ...p, seats, taken: seats.map(() => -1) })
      return true
    }
    return false
  })
  spread(o.looks, (h) => {
    for (let t = 0; t < PLACE.tries; t++) {
      const p = pick(rnd, h)
      if (!suits(p, PLACE.spotRoom, PLACE.spotGap, 0.3)) continue
      const yaw = Math.atan2(h.x - p.x, h.z - p.z) + (rnd() - 0.5) * 1.2
      out.push({ kind: 'look', ...p, seats: [{ ...p, yaw }], taken: [-1] })
      return true
    }
    return false
  })
  return out
}

/** Corners for the patrols: the ends of the streets, as near as one can get, each once. */
export function findBeats(grid: WalkGrid, streets: PlaceOptions['streets'], apart = 7): Point[] {
  const out: Point[] = []
  for (const s of streets) for (const p of [s.start, s.end]) {
    const at = grid.nearestFree(p.x, p.z)
    if (at && Math.hypot(at.x - p.x, at.z - p.z) < 5 && out.every((q) => Math.hypot(q.x - at.x, q.z - at.z) >= apart)) out.push(at)
  }
  return out
}
