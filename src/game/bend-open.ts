// The bending of Trial 2 in every other mode (23 Dec): the same moves, stances, Block, walls, Ground Pound and riding,
// on a field with many foes, gates and towers instead of one opponent. Pure rules, tested in bend-open.test.ts:
//   - whom a move goes for (`pickMark`): the foe you are locked on to, else whoever is nearest the middle of the view;
//     nobody there, and it goes the way the camera looks
//   - how fast you run (`openPace`): Trial 2's own pace in a fight, longer strides when there is nobody about
//   - what flies stops at walls and houses (`stopsAt`)
//   - which button turns to what (`turnStance`: the Harmonist steps on through all four elements)
// The runner (`bending-run.ts`, `beginOpen`) and `game.ts` ask it.

import { FIGHT } from './bending-fight.ts'
import { BEND_KITS, stancesOf, type BendKitId, type BendStance } from './bending-moves.ts'
import type { ThingKind } from './bending-world.ts'

export const OPEN = {
  /** a move looks for its foe this far off (m), so far to either side of the view's middle (radians) */
  range: 20,
  cone: 0.62,
  /** ... and this close by, much further round */
  near: 4.5,
  nearCone: 1.7,
  /** how much distance counts against the angle, and how much the foe it went for last is preferred */
  distW: 0.55,
  keep: 0.18,
  /** a gate, a tower or a core is only the mark when no fighter is: how much worse it counts */
  thing: 0.9,
  /** everybody this near is on the field for the moves (m), at most so many */
  field: 34,
  bodies: 72,
  /** the open road: with no foe within this far (m), a sprint grows to so many metres a second over `ease` seconds */
  alone: 14,
  road: 12.88,
  ease: 1.1,
  /** frozen by a move: a captain, a warlord or a rival shakes it off sooner (share of the time) */
  tough: 0.6,
  /** things this wide (half, m) go round a thin tree or post; only obstacles at least this round stop them */
  wide: 0.85,
  thick: 1.1,
} as const

export interface Mark {
  id: number
  x: number
  z: number
  /** how far its edge stands out from its middle (m) */
  r: number
  /** a gate, a tower, a core: not a fighter */
  thing?: boolean
}

/** Whom a move goes for: a `Mark`'s id, or -1. `last` = whom it went for before. */
export function pickMark(marks: readonly Mark[], x: number, z: number, camYaw: number, last = -1): number {
  let best = -1
  let score = Infinity
  for (const m of marks) {
    const d = Math.max(0, Math.hypot(m.x - x, m.z - z) - m.r)
    if (d > OPEN.range) continue
    const a = Math.atan2(m.x - x, m.z - z) - camYaw
    // (a gate is hit wherever one looks at it, not only in its middle)
    const off = Math.max(0, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - Math.atan2(m.r * 0.8, Math.max(0.5, d + m.r)))
    if (off > (d < OPEN.near ? OPEN.nearCone : OPEN.cone)) continue
    const s = off + (d / OPEN.range) * OPEN.distW + (m.thing ? OPEN.thing : 0) - (m.id === last ? OPEN.keep : 0)
    if (s < score) {
      score = s
      best = m.id
    }
  }
  return best
}

/**
 * How fast the player goes (m/s): Trial 2's walk and sprint times what the body is good for (`k`: its class and
 * element), and on the open road (nobody near for a while: `clear` 0..1) a sprint opens up.
 */
export function openPace(sprint: boolean, clear: number, k = 1): number {
  const base = sprint ? FIGHT.sprint + (OPEN.road - FIGHT.sprint) * Math.min(1, Math.max(0, clear)) : FIGHT.walk
  return base * k
}

/** The body's own pace against the usual captain's (`speed` = the fighter's own number): felt, but never far off. */
export const bodyPace = (speed: number): number => Math.min(1.16, Math.max(0.88, speed / 7.3))

/** The road opens (nobody within `OPEN.alone`) or closes at once. */
export function stepClear(clear: number, nearest: number, sprint: boolean, dt: number): number {
  return nearest < OPEN.alone ? Math.max(0, clear - dt * 3) : Math.min(1, Math.max(0, clear + (sprint ? dt / OPEN.ease : -dt)))
}

/** Whether something of this kind and half width, `y` m above the ground, stops at an obstacle of radius `r`. */
export function stopsAt(kind: ThingKind, half: number, r: number): boolean {
  if (kind === 'spikes' || kind === 'spout' || kind === 'prison' || kind === 'orb' || kind === 'gauntlets' || kind === 'pull' || kind === 'ride' || kind === 'whip' || kind === 'jet') return false
  if (kind === 'sign') return r >= OPEN.thick || half >= 0.4
  return half < OPEN.wide || r >= OPEN.thick
}

/** The next side: the other one of this element; the Harmonist (`all`) goes on to the next element after the second. */
export function turnStance(kit: BendKitId, stance: BendStance, all: boolean, back = false): { kit: BendKitId; stance: BendStance } {
  const order: BendKitId[] = all ? ['earth', 'water', 'fire', 'air'] : [kit]
  const steps = order.flatMap((k) => stancesOf(BEND_KITS[k]).map((s) => ({ kit: k, stance: s })))
  const i = steps.findIndex((s) => s.kit === kit && s.stance === stance)
  return steps[(i + (back ? steps.length - 1 : 1)) % steps.length]
}

/** The same side number of the element `step` further on (the Harmonist's quick change). */
export function nextElement(kit: BendKitId, stance: BendStance, step: 1 | -1): { kit: BendKitId; stance: BendStance } {
  const order: BendKitId[] = ['earth', 'water', 'fire', 'air']
  const to = order[(order.indexOf(kit) + step + 4) % 4]
  const at = Math.max(0, stancesOf(BEND_KITS[kit]).indexOf(stance))
  return { kit: to, stance: stancesOf(BEND_KITS[to])[at] }
}
