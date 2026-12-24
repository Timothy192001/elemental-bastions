// Between the wall and the ground without the stairs (pure): one flat leap, over the battlement or the yard's rail, along
// the same parabola the throws fly. Down on the side the player looks at; up from either side, to the nearest walk.
import { RAMPART, type RampartSpace, flightAt, lobOver } from '../../bases/city-expansion/wall-defense/index.ts'
import type { Point } from './assault.ts'

export const LEAP = {
  gravity: 20,
  speed: 9,
  /** seconds between two */
  rest: 1.5,
  /** from this far off the front wall's walk (m), and along it */
  near: 17,
  wide: 34,
  /** where it comes down: before the wall, and in the yard clear of the stairs */
  road: 3,
  yard: 1.4,
} as const

/** The feet clear the stone by this much (m). */
export const OVER = 0.25

export type Way = 'up' | 'road' | 'yard'

/** Where the leap would go for somebody here who looks along `yaw`; null: the front wall is not near. */
export function wayFrom(space: RampartSpace, at: Point, yaw: number): Way | null {
  const { ring, gate } = space.plan
  if (Math.abs(at.x) > LEAP.wide || Math.abs(at.z - ring.z) > LEAP.near) return null
  if (!space.isUp(at.y)) return Math.abs(at.x) < gate.maxX + 0.6 && at.z > gate.minZ - 1.2 && at.z < gate.maxZ + 0.6 ? null : 'up'
  // (the flanks' walks have no way of their own)
  if (at.z < ring.z - 2) return null
  return Math.cos(yaw) >= 0 ? 'road' : 'yard'
}

export interface Leap {
  way: Way
  from: Point
  to: Point
  v: Point
  time: number
}

export function planLeap(space: RampartSpace, at: Point, way: Way, avoid: readonly number[] = []): Leap | null {
  const { ring, height, bastions, layout: { walls } } = space.plan
  let to: Point
  if (way === 'up') to = { x: at.x, y: height, z: ring.z }
  else {
    // (before a bastion, not at its foot)
    const bastion = bastions.find((b) => b.side === 'front' && at.x > b.area.minX - 0.6 && at.x < b.area.maxX + 0.6)
    const z = way === 'road' ? (bastion?.area.maxZ ?? walls.outer.maxZ) + LEAP.road : walls.inner.maxZ - RAMPART.overhang - RAMPART.stair.width - LEAP.yard
    let { x } = at
    // (not onto somebody's ladder)
    if (way === 'road') for (const l of avoid) if (Math.abs(l - x) < 1.6) x = l + (x < l ? -1.6 : 1.6)
    const g = space.clearGround(x, z, 0.45)
    to = { x: g.x, y: space.ground(g.x, g.z), z: g.z }
  }
  // measured a hand over the feet, and closer than a throw is: a body that grazes a corner is seen to
  const from = { ...at, y: at.y + OVER }
  const down = { ...to, y: to.y + OVER }
  const p = { x: 0, y: 0, z: 0 }
  for (let { speed } = LEAP; speed > 3; speed *= 0.88) {
    const lob = lobOver(space, from, down, speed, LEAP.gravity)
    if (!lob.clear) continue
    let clear = true
    for (let t = 0; t < lob.time && clear; t += 0.006) {
      flightAt(from, lob.v, LEAP.gravity, t, p)
      clear = !space.solidAt(p.x, p.y, p.z)
    }
    if (clear) return { way, from: { x: at.x, y: at.y, z: at.z }, to, v: lob.v, time: lob.time }
  }
  return null
}

/** Where they are `t` seconds into it; exactly on their feet at its end. */
export function leapAt(l: Leap, t: number, out: Point): Point {
  if (t >= l.time) return Object.assign(out, l.to)
  return flightAt(l.from, l.v, LEAP.gravity, Math.max(0, t), out)
}
