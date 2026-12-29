// The way up a besieged base's front wall: where the stairs lie, where a man stands on the walk, and how he gets from the
// one to the other. Pure: no DOM, no Three. World metres as in the siege: the base's middle at 0, the enemy at -z.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LAYOUT } from '../../bases/layout/index.ts'

/** The wall's inner face and the height of its walk. */
export const BACK = FACE + LAYOUT.wallThickness
export const TOP = LAYOUT.wallHeight

export const STAIR = {
  /** One flight on either side of the gate, along the wall between two of its towers: where it begins and ends (|x|). */
  foot: 12.9,
  head: 20.4,
  /** The landing goes on to here. */
  landing: 21.3,
  width: 1.9,
  steps: 18,
  /** Men go up in two files, so far from the flight's middle. */
  file: 0.42,
  /** Where they gather to go up, before the first step. */
  before: 12.2,
} as const
/** The flight's middle. */
export const STAIR_Z = BACK + STAIR.width / 2
/** Up the flight, along its slope. */
export const SLOPE = Math.hypot(STAIR.head - STAIR.foot, TOP)

/** Places on the walk: six a row, the front row at the battlements. Between the wall's towers, for these fill the walk. */
export const WALK = {
  front: FACE + 1.25,
  back: FACE + 2.5,
  /** Whoever goes along it keeps between the rows. */
  aisle: FACE + 1.9,
  columns: 6,
  /** First column (|x|) and the way to the next: over the gate, beside it, at the wall's ends. */
  stretches: [
    { side: 0, from: -3.9, step: 1.56 },
    { side: 1, from: 12.9, step: 1.5 },
    { side: -1, from: 12.9, step: 1.5 },
    { side: 1, from: 27.6, step: 1.5 },
    { side: -1, from: 27.6, step: 1.5 },
  ],
} as const
export const PLACES = WALK.columns * 2

/** The towers that stand in the walk (|x|); at its height they have a door on either side. */
export const TOWERS = [9, 24] as const

export const PACE = {
  /** m/s on the ground and the walk, and along the flight's slope. */
  run: 5.2,
  climb: 3.4,
  /** Faster than the man he has to catch up with, once he is down. */
  gain: 1.8,
  /** Two men on one file, and two who wait below. */
  apart: 1,
  elbow: 0.8,
  turn: 9,
  /** Who stood on the part that fell comes down with it. */
  fall: 9,
} as const

/** The gate's passage, |x| and z. */
const GATE = { half: 3.4, near: BACK + 1.6, far: FACE - 1.4 } as const

export interface Spot { x: number; z: number }

/** Column and row of a place on a stretch. */
export function placeAt(stretch: number, place: number, out: Spot): Spot {
  const s = WALK.stretches[stretch]
  const u = s.from + (place % WALK.columns) * s.step
  out.x = s.side < 0 ? -u : u
  out.z = place < WALK.columns ? WALK.front : WALK.back
  return out
}

/** The stretch of the walk nearest to where a squad was sent. */
export function stretchOf(x: number): number {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < WALK.stretches.length; i++) {
    const s = WALK.stretches[i]
    const a = s.side < 0 ? -s.from : s.from
    const b = a + (s.side < 0 ? -1 : 1) * s.step * (WALK.columns - 1)
    const lo = a < b ? a : b
    const hi = a < b ? b : a
    const d = x < lo ? lo - x : x > hi ? x - hi : 0
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** Which flight (1 or -1) is the shorter way between a spot in the yard and one on the walk. */
export function flightFor(yardX: number, walkX: number): 1 | -1 {
  const right = Math.abs(yardX - STAIR.before) + Math.abs(walkX - STAIR.head)
  const left = Math.abs(yardX + STAIR.before) + Math.abs(walkX + STAIR.head)
  return right <= left ? 1 : -1
}

/** The next point of the way on the ground from `at` to `to`: straight on, or by the gate if the wall is between them. */
export function onward(at: Spot, to: Spot, out: Spot): Spot {
  const middle = (GATE.near + GATE.far) / 2
  const inside = to.z > middle
  const between = at.z < GATE.near && at.z > GATE.far
  // (in the passage already: out of it first, at the end the way goes)
  if (between && Math.abs(at.x) < LAYOUT.gateHalf) {
    if (Math.abs(to.x) < GATE.half && to.z < GATE.near && to.z > GATE.far) return Object.assign(out, to)
    out.x = Math.min(GATE.half, Math.max(-GATE.half, at.x))
    out.z = inside ? GATE.near + 0.1 : GATE.far - 0.1
    return out
  }
  if (at.z > middle === inside) {
    out.x = to.x
    out.z = to.z
    return out
  }
  const mouth = at.z > middle ? GATE.near : GATE.far
  const lined = Math.abs(at.x) <= GATE.half + 0.05 && Math.abs(at.z - mouth) < 0.4
  out.x = Math.min(GATE.half, Math.max(-GATE.half, at.x))
  out.z = lined ? middle : mouth
  return out
}

/** The flight as the game's movement knows things: a row of circles for the player's fighter. */
export function stairCircles(side: 1 | -1): { x: number; z: number; r: number }[] {
  const r = STAIR.width / 2
  const out: { x: number; z: number; r: number }[] = []
  // (the first steps are low enough to brush past)
  for (let x = STAIR.foot + 1.2; x <= STAIR.landing - r + 0.4; x += 0.95) out.push({ x: x * side, z: STAIR_Z, r })
  return out
}
