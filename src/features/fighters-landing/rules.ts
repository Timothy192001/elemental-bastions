// How a fighter comes down from a jump, as plain numbers: when it is this landing, how deep the hips go, and what the chest,
// the arms and the head do meanwhile. Pure.
import { BODY, landingDepth, landingTime } from '../../game/body-physics.ts'

export const LAND = {
  /** m/s of the fall: up to the first a landing is all this one, from the second it is the game's own deep crouch */
  fall: [11.5, 16],
  /** the fall whose landing is the whole of `down`; a lighter one is as much less deep as the game's own (m/s) */
  full: 10,
  /** how far the hips sink into the stance (m), and how far they go ahead over the front knee */
  down: 0.09,
  ahead: 0.035,
  /** seconds from the touch to the deepest, and the share of it the knees have already given at the touch */
  sink: 0.09,
  soft: 0.3,
  /** at the deepest (radians): the chest over the knee, and how much of it neck and head take back, so the eyes stay on the foe */
  chest: 0.34,
  head: 0.85,
  /** the guard sinks with the shock and is up again: the upper arm's drop (radians), and how much later than the hips (s) */
  arms: 0.1,
  late: 0.035,
  /** the share of the game's own time for it: a crouch half as deep is over sooner */
  time: 0.85,
} as const

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** What the motion graph keeps of a fall is how deep its own landing goes. */
const [FROM, TO] = [landingDepth(LAND.fall[0]), landingDepth(LAND.fall[1])]
const FULL = landingDepth(LAND.full)

/** The fall (m/s) that left the motion graph with this `depth`. */
export function fallOf(depth: number): number {
  const L = BODY.land
  const u = Math.max(0, Math.min(1, (depth - L.least) / (1 - L.least)))
  return L.from + (L.to - L.from) * Math.pow(u, 1 / 1.4)
}

/** How much of a landing is this one (0..1). `depth` and `time` are the graph's own: how hard the fall was, and how long it
 *  is about it. It hurries where the body came down on the run, and that landing stays as it is. */
export function landShare(depth: number, time: number): number {
  if (time < landingTime(fallOf(depth)) * 0.95) return 0
  return 1 - smooth((depth - FROM) / (TO - FROM))
}

/** How strong it is (0..1), by the same measure. `going`: 0 stands, 1 runs on, and a stride has the legs to itself. */
export function landForce(depth: number, going: number): number {
  return Math.min(1, depth / FULL) * (1 - smooth(going))
}

/** How deep the body is `t` seconds after the touch, in a landing that takes `time` (0..1): down at once, up without haste. */
export function sinkAt(t: number, time: number): number {
  if (t >= time) return 0
  if (t <= 0) return LAND.soft
  // (the second half of a smooth step: quickest at the touch)
  if (t < LAND.sink) return LAND.soft + (1 - LAND.soft) * (2 * smooth(0.5 + (0.5 * t) / LAND.sink) - 1)
  return 1 - smooth((t - LAND.sink) / (time - LAND.sink))
}
