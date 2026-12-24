// Coming down off the upper walls with an ultimate: a short leap over the battlements, then a dive to a spot at the wall's
// foot. Pure. One curve is what is checked, flown and landed on; nothing is stepped along by frame time.
import { clamp } from '../../core/index.ts'

export const DESCENT = {
  /** less of a drop than this is a cast on the spot (m) */
  least: 2.2,
  /** spots looked at, nearest wish first: from `near` to `far` metres ahead */
  near: 3.5,
  far: 13,
  wish: 6,
  step: 0.75,
  /** the leap's first speed up (m/s), a higher one when battlements stand close in front; and the pull of the dive (m/s²) */
  leaps: [7, 9, 11],
  pull: 24,
  /** up first, then out: 1 would be the same pace ahead all the way */
  out: 1.6,
  /** how far over whatever is under them the feet must stay (m) */
  clear: 0.25,
} as const

export interface Spot {
  x: number
  y: number
  z: number
}

export interface DescentWorld {
  /** the height of whatever can be stood on or run into at a place: walls, roofs and merlons included */
  top(x: number, z: number): number
  /** whether a fighter may land there (inside the field, not in a wall, not on a roof); left out, anywhere low enough */
  free?(x: number, z: number): boolean
}

export interface Descent {
  from: Spot
  to: Spot
  yaw: number
  drop: number
  /** first speed up (m/s) */
  leap: number
  time: number
}

/** Where they are, `t` seconds into it. */
export function descentAt(d: Descent, t: number, out: Spot = { x: 0, y: 0, z: 0 }): Spot {
  const s = clamp(t, 0, d.time), k = (s / d.time) ** DESCENT.out
  out.x = d.from.x + (d.to.x - d.from.x) * k
  out.z = d.from.z + (d.to.z - d.from.z) * k
  out.y = s >= d.time ? d.to.y : d.from.y + d.leap * s - (DESCENT.pull / 2) * s * s
  return out
}

/** How fast they go up (m/s, minus = down), `t` seconds into it. */
export const descentSpeed = (d: Descent, t: number): number => d.leap - DESCENT.pull * clamp(t, 0, d.time)

const P: Spot = { x: 0, y: 0, z: 0 }

/**
 * The way down from `from`, facing `yaw`, landing as near `wish` metres ahead as the world lets it. Null when there is no
 * drop ahead or nowhere to come down.
 */
export function planDescent(from: Spot, yaw: number, world: DescentWorld, wish: number = DESCENT.wish): Descent | null {
  const { near, far, step, leaps, pull, least } = DESCENT
  const s = Math.sin(yaw), c = Math.cos(yaw)
  const want = clamp(wish, near, far)
  const spots: number[] = []
  for (let a = near; a <= far + 1e-6; a += step) spots.push(a)
  spots.push(want)
  spots.sort((a, b) => Math.abs(a - want) - Math.abs(b - want))
  for (const a of spots) {
    const x = from.x + s * a, z = from.z + c * a, y = world.top(x, z)
    const drop = from.y - y
    if (!(drop >= least) || !(world.free?.(x, z) ?? true)) continue
    for (const leap of leaps) {
      const d: Descent = { from: { ...from }, to: { x, y, z }, yaw, drop, leap, time: (leap + Math.sqrt(leap * leap + 2 * pull * drop)) / pull }
      if (clears(d, world)) return d
    }
  }
  return null
}

function clears(d: Descent, world: DescentWorld): boolean {
  // (they are quickest at the end: fine enough steps for that)
  const n = Math.ceil((Math.hypot(d.to.x - d.from.x, d.to.z - d.from.z) * DESCENT.out) / 0.2)
  // (the first half metre is the edge they stand on, the last the ground they come to)
  for (let i = 1; i < n; i++) {
    descentAt(d, (d.time * i) / n, P)
    const end = Math.hypot(d.to.x - P.x, d.to.z - P.z) < 0.5 || Math.hypot(d.from.x - P.x, d.from.z - P.z) < 0.5
    if (P.y < world.top(P.x, P.z) + (end ? 0 : DESCENT.clear)) return false
  }
  return true
}
