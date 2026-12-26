// The bodies of ours that `living-citizens` has no pose for (pure): sparring, keeping a lookout, waving, and hands on the
// cart's shafts. Hands and feet are places in the figure's own space: left is +x, forward +z.
import { poseOf, step, WALK, type Doing, type Going } from '../../bases/city-details/living-citizens/poses.ts'
import { ARM, FOOT, P, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import { S, type Shape } from './spar.ts'

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const soft = (k: number): number => {
  const t = Math.max(0, Math.min(1, k))
  return t * t * (3 - 2 * t)
}

function arm(p: Pose, side: 1 | -1, k: number, x: number, y: number, z: number, follow: number, ex: number, ey: number, ez: number, wrist = 0): void {
  const o = side === 1 ? P.aL : P.aR
  const put = (i: number, v: number): void => { p[o + i] = mix(p[o + i], v, k) }
  put(ARM.x, x * side)
  put(ARM.y, y)
  put(ARM.z, z)
  put(ARM.follow, follow)
  put(ARM.ex, ex * side)
  put(ARM.ey, ey)
  put(ARM.ez, ez)
  put(ARM.wrist, wrist)
  put(ARM.grip, 0)
}

/** The feet's own going, for somebody who steps while the body is at something else. */
export interface Steps { walked: number; speed: number; along: number; across: number }

export function sparPose(p: Pose, s: Shape, g: Steps, clock: number): void {
  p.fill(0)
  const breath = Math.sin(clock * 2.6)
  const w = soft((g.speed - 0.03) / 0.22)
  const k = Math.max(0.3, Math.min(0.8, 0.22 + g.speed * 0.6))
  const ph = g.walked / (WALK.stride * k)
  const mid = (WALK.ahead - (WALK.stride * WALK.duty) / 2) * k
  for (let side: 1 | -1 | 0 = 1; side; side = side === 1 ? -1 : 0) {
    const from = side === 1 ? S.l : S.r
    const o = side === 1 ? P.fL : P.fR
    const f = step(ph + (side === 1 ? 0 : 0.5), k)
    const go = (f[0] - mid) * w
    p[o + FOOT.x] = s[from] * side + go * g.across
    p[o + FOOT.y] = 0.085 + s[from + 3] + (f[1] - 0.085) * w
    p[o + FOOT.z] = s[from + 1] + go * g.along
    p[o + FOOT.pitch] = s[from + 4] + f[2] * g.along * w
    p[o + FOOT.yaw] = s[from + 2] * side
  }
  p[P.py] = -s[S.low] + breath * 0.004 - 0.012 * w
  p[P.pz] = s[S.pz]
  p[P.pYaw] = s[S.yaw]
  p[P.sYaw] = s[S.twist]
  p[P.sPitch] = s[S.lean] + breath * 0.012
  // the eyes stay on the other one
  p[P.hYaw] = -s[S.yaw] - s[S.twist]
  p[P.hPitch] = s[S.nod] - Math.min(0.3, s[S.lean]) * 0.4
  const drop = p[P.py] * 0.92
  for (let side: 1 | -1 | 0 = 1; side; side = side === 1 ? -1 : 0) {
    const at = side === 1 ? S.fl : S.fr
    const z = s[at + 2]
    // At the hip a fist goes with the trunk; a thrown one stays where it was thrown.
    const follow = soft((0.34 - z) / 0.2)
    arm(p, side, 1, s[at], s[at + 1] + drop * (1 - follow), z + s[S.pz] * (1 - follow), follow, 0.55, -0.75, -0.55)
  }
}

export const LOOKS = ['rail', 'shade', 'wave', 'point', 'up'] as const
export type Look = (typeof LOOKS)[number]

function head(p: Pose, k: number, yaw: number, pitch: number): void {
  p[P.hYaw] = mix(p[P.hYaw], yaw, k)
  p[P.hPitch] = mix(p[P.hPitch], pitch, k)
  p[P.sYaw] = mix(p[P.sYaw], yaw * 0.35, k)
}

/** Standing at `look`, coming in over `d.t` seconds. `calm`: no waving about. */
export function lookPose(p: Pose, look: Look, d: Doing, g: Going): void {
  poseOf(p, d, g)
  const k = soft(d.t / 0.6)
  const c = d.clock
  // the far edge is gone over slowly, from one end to the other
  const sweep = Math.sin(c * 0.42) * 0.6
  if (look === 'rail') {
    for (let side: 1 | -1 | 0 = 1; side; side = side === 1 ? -1 : 0) arm(p, side, k, 0.27, 1.0, 0.37, 0, 0.75, -0.35, -0.6, 0.6)
    p[P.sPitch] = mix(p[P.sPitch], 0.2, k)
    head(p, k, sweep, -0.06)
  } else if (look === 'shade') {
    arm(p, -1, k, 0.1, 1.67, 0.2, 1, 1, -0.35, 0.1, 0.1)
    head(p, k, sweep * 0.75, 0.02)
  } else if (look === 'wave') {
    const s = Math.sin(c * 6.2)
    arm(p, -1, k, 0.34 + s * 0.09, 1.72, 0.12, 0, 1, -0.5, -0.2)
    head(p, k, 0, 0.05)
  } else if (look === 'point') {
    arm(p, -1, k, 0.15, 1.42, 0.49, 0, 0.6, -0.8, -0.2)
    head(p, k, -0.08, 0.02)
  } else head(p, k, sweep * 0.3, -0.38)
}

/** Both hands on something, as far as `k`: `grips` are the two places (left x, y, z, right x, y, z), `ax`, `az` its line. */
export function gripPose(p: Pose, k: number, grips: Float64Array, ax: number, az: number, lean: number): void {
  for (let side: 1 | -1 | 0 = 1; side; side = side === 1 ? -1 : 0) {
    const o = side === 1 ? P.aL : P.aR
    const at = side === 1 ? 0 : 3
    const was = p[o + ARM.grip]
    arm(p, side, k, grips[at] * side, grips[at + 1], grips[at + 2], 0, 0.4, -0.15, -1)
    p[o + ARM.ax] = mix(p[o + ARM.ax], ax, k)
    p[o + ARM.ay] = mix(p[o + ARM.ay], 0.12, k)
    p[o + ARM.az] = mix(p[o + ARM.az], az, k)
    p[o + ARM.grip] = mix(was, 1, k)
  }
  p[P.sPitch] += lean * k
  p[P.hPitch] -= lean * 0.6 * k
}
