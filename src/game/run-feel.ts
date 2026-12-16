// Realism pass (Tim, 13 Dec: match a real survival game's running body, toes to neck). Pure rules, no Three.js.
//
// Measured on the captains in the hand-lab (tools/hand-lab, 4.6 m/s jog): the clip bobs the hips 25 cm a
// stride and the head 23 cm, crouches deep at each footfall, twists the shoulders +-38 degrees against the
// hips, and the sprint bends the chest about 25 degrees further forward than the walk. A real runner's hips
// rise and fall 6-10 cm, the shoulders counter-turn about 15-20 degrees and the back stays long. These rules
// say how much of the clip to keep; captain.ts `applyGait` applies them and re-plants the feet with leg IK,
// so the stride and the footfalls do not change.

export const RUN_FEEL = {
  /** speeds (m/s) between which the corrections fade in: none at a walk, full from a jog */
  from: 1.6,
  full: 3.4,
  /** share of the clip's hip rise and fall kept (1 = the clip as made) */
  bounceKeep: 0.42,
  /** how fast the stride's middle height is followed (per second; about a stride) */
  meanRate: 3,
  /** a hip shift is never more than this (m), up or down */
  maxShift: 0.09,
  /** a leg is never stretched past this share of its full length to keep the foot where the clip put it */
  reach: 0.985,
  /** share of the shoulders' turn against the hips kept */
  twistKeep: 0.55,
  /** share of the shoulders' side-to-side roll kept (the run clips rock them +-17-21 degrees; a runner +-5-8) */
  rollKeep: 0.4,
  /** degrees the chest is lifted back at full jog / full sprint weight (the clips hunch over) */
  jogTrim: 2,
  sprintTrim: 16,
  /** how the twist correction is shared down the spine */
  spine: [
    ['spine_01', 0.3],
    ['spine_02', 0.35],
    ['spine_03', 0.35],
  ] as [string, number][],
}

/** 0 at a walk, rising to 1 at a jog (smooth). */
export function gaitWeight(speed: number): number {
  const t = Math.max(0, Math.min(1, (speed - RUN_FEEL.from) / (RUN_FEEL.full - RUN_FEEL.from)))
  return t * t * (3 - 2 * t)
}

/** Follow the hips' middle height: an exponential average over about a stride. */
export function followMean(mean: number, h: number, dt: number): number {
  return mean + (h - mean) * (1 - Math.exp(-RUN_FEEL.meanRate * dt))
}

/**
 * How far to move the hips (m, + = up) so only `bounceKeep` of their rise and fall round the stride's
 * middle is left, at gait weight `w`. Clamped to `maxShift`.
 */
export function hipShift(h: number, mean: number, w: number): number {
  const want = (mean + (h - mean) * RUN_FEEL.bounceKeep - h) * w
  return Math.max(-RUN_FEEL.maxShift, Math.min(RUN_FEEL.maxShift, want))
}

/**
 * The most the hips may rise (m) before a leg from hip (hx, hy, hz) to ankle (fx, fy, fz) of length `len`
 * would have to stretch past `reach`. Infinity when the leg is far from straight either way.
 */
export function maxRise(hx: number, hy: number, hz: number, fx: number, fy: number, fz: number, len: number): number {
  const L = len * RUN_FEEL.reach
  const d2 = (hx - fx) ** 2 + (hz - fz) ** 2
  if (d2 >= L * L) return 0
  return Math.sqrt(L * L - d2) - (hy - fy)
}

/** The turn (radians, about world up) that leaves `twistKeep` of the shoulders' twist, at gait weight `w`. */
export function untwist(twist: number, w: number): number {
  return -twist * (1 - RUN_FEEL.twistKeep) * w
}

/** Wrap an angle to -pi..pi. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/** Radians to lift the chest back, from the run blend's jog and sprint weights. */
export function chestLift(jogW: number, sprintW: number): number {
  return ((jogW * RUN_FEEL.jogTrim + sprintW * RUN_FEEL.sprintTrim) * Math.PI) / 180
}

/** The roll (radians, about the body's forward axis) that leaves `rollKeep` of the shoulders' roll at weight `w`. */
export function unroll(roll: number, w: number): number {
  return -roll * (1 - RUN_FEEL.rollKeep) * w
}

/**
 * Toe roll (realism pass 3: "from the toes"). The clips never bend the ball of the foot, so at push-off the
 * whole rigid boot pitched down and the toes dug into the ground. A real foot hinges at the ball: the heel
 * rises, the toes stay flat. While the toe tip is near the ground, the toes are bent up by the angle they
 * point below level; lifted off the ground the foot hangs as the clip has it. Measured in the hand-lab: at
 * a run the clip's toes point up to 89 degrees down with the tip on the ground and the ball 10 cm up.
 */
export const TOE = {
  /** toe tip height above the ground (m) under which the toes are fully flattened */
  near: 0.035,
  /** ...and over which they are left alone */
  far: 0.09,
  /** the most the toes bend up (degrees) */
  max: 55,
}

/** Radians to bend the toes up: `down` is how far (radians) the toes point below level, `h` the toe tip's height. */
export function toeLift(down: number, h: number): number {
  if (down <= 0) return 0
  const t = Math.max(0, Math.min(1, (h - TOE.near) / (TOE.far - TOE.near)))
  const k = 1 - t * t * (3 - 2 * t)
  return Math.min(down, (TOE.max * Math.PI) / 180) * k
}

// ---- The stride's own sense of speed (Tim 14 Dec: "like watching a movie") ----
// The game brakes a runner to a stand in about 0.13 s and gets one up to a run as fast; the run cycle, weighted
// straight from that speed, scissored its legs shut in a few frames. The body now reads its speed through
// `strideSpeed`, a little behind the real one: speeding up catches up quickly, slowing down winds the stride
// down over a step or two, the way a runner's legs carry the body's momentum to a stop.
export const STRIDE_EASE = {
  /** how fast the stride follows the body up (to the speed) and down (to a stop), 1/s */
  up: 16,
  down: 7.5,
  /** below this the stride is at a stand (m/s): snaps to 0 so the stance settles */
  rest: 0.05,
}

/** One step of the stride's speed toward the body's real speed. */
export function strideSpeed(shown: number, real: number, dt: number): number {
  const k = real > shown ? STRIDE_EASE.up : STRIDE_EASE.down
  const next = real + (shown - real) * Math.exp(-k * dt)
  return next < STRIDE_EASE.rest && real < STRIDE_EASE.rest ? 0 : next
}
