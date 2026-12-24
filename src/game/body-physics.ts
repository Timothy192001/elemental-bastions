// How a running body carries its weight (pure: no DOM, no three.js). Tim, 23 Dec: "characters lean smoothly into sprints,
// bank naturally into sharp turns, and plant/pivot instead of snapping". move.ts says how fast a fighter goes; this says
// which way the body faces while it turns, how far it leans for the push its feet give, and how deep it sinks when it lands.
// Used by game.ts (facing) and motion-graph.ts (lean, landing). Tested in body-physics.test.ts.

export const BODY = {
  /** the body turns ahead of its run: this share of the way to where it wants to go, all of it past a sharp turn
   *  (radians: from .. to) */
  lead: { share: 0.3, from: 1.3, to: 2.2 },
  /** slower than this it simply faces where it wants to go (m/s) */
  slow: 0.5,
  /** radians of lean per m/s2: speeding up, braking, sideways in a turn; how far each goes at most (it comes to that
   *  softly) */
  lean: { push: 0.0105, brake: 0.0062, side: 0.0072, most: 0.17, sideMost: 0.27 },
  /** the trunk by speed: sat up a little at a jog, laid into a sprint (radians, + = forward) */
  posture: { jog: -0.02, sprint: 0.026 },
  /** uphill the body leans into the slope, downhill it sits back (radians per metre risen a metre; at most) */
  slope: { up: 0.3, down: 0.22, most: 0.15 },
  /** a landing: the fall that is hardly felt and the one that takes the body all the way down (m/s), the least it shows,
   *  and how long it takes to come up again after the lightest and the hardest (s) */
  land: { from: 3.5, to: 15, least: 0.22, time: [0.34, 0.62] },
} as const

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const ramp = (x: number, a: number, b: number): number => Math.max(0, Math.min(1, (x - a) / (b - a)))

/**
 * Which way a runner faces (yaw), going `vx, vz` and wanting to go `wx, wz` (world, m/s; no wish: null when it stands).
 * In a bend the body is a little ahead of its run. Asked to turn back it turns at once and brakes with its feet, instead
 * of sliding on until the run itself has turned.
 */
export function runFacing(vx: number, vz: number, wx: number, wz: number): number | null {
  const v = Math.hypot(vx, vz)
  const w = Math.hypot(wx, wz)
  if (w < 0.3) return v > BODY.slow ? Math.atan2(vx, vz) : null
  if (v <= BODY.slow) return Math.atan2(wx, wz)
  const way = Math.atan2(vx, vz)
  const off = wrap(Math.atan2(wx, wz) - way)
  const L = BODY.lead
  return wrap(way + off * (L.share + (1 - L.share) * ramp(Math.abs(off), L.from, L.to)))
}

/** `x` as it is while small, never past `most`, and no corner on the way there. */
export function softCap(x: number, most: number): number {
  return most * Math.tanh(x / most)
}

/** The trunk's own angle at a speed (radians, + = forward): `v` m/s, `sprint` 0..1. */
export function posture(v: number, sprint: number): number {
  const P = BODY.posture
  return (P.jog + (P.sprint - P.jog) * sprint) * ramp(v, 1.5, 4.5)
}

/** Lean for ground that rises `rise` metres a metre the way the body goes (radians, + = forward). */
export function slopeLean(rise: number): number {
  const S = BODY.slope
  return softCap(rise * (rise > 0 ? S.up : S.down), S.most)
}

/** How much of the full landing a fall of `fall` m/s takes (0..1) and how long the body is about it (s). */
export function landingDepth(fall: number): number {
  const L = BODY.land
  const u = ramp(fall, L.from, L.to)
  return L.least + (1 - L.least) * u ** 1.4
}
export function landingTime(fall: number): number {
  const L = BODY.land
  return L.time[0] + (L.time[1] - L.time[0]) * ramp(fall, L.from, L.to)
}
