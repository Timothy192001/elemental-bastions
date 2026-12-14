// Hit sway (Tim 14 Dec: "like I'm watching a movie"), pure.
//
// A hit used to tip the whole captain as one stiff board about the feet (react.ts `flinch` on the root), feet and
// all. A struck body does not do that: the blow pushes the chest, the spine gives way above planted feet, the hips
// shift a little, and the head, carried by the neck, lags the chest and then whips past it before both settle.
// Here that is two springs per axis: the torso, kicked by the blow, and the head, pulled after the torso by a
// looser spring of its own. Axes in the body's frame: pitch (+ forward), roll (+ toward the body's right), twist
// (+ turning left). captain.ts bends the spine, neck and head by these and shifts the pelvis with the torso.

import type { HitSide } from './react.ts'

export const HIT_SWAY = {
  /** the torso's spring: stiffness (rad/s) and damping ratio (under 1: a small rebound past upright) */
  torso: { w: 13, zeta: 0.42 },
  /** the head's spring after the torso: quicker and looser, so it lags and then whips past */
  head: { w: 17, zeta: 0.3, follow: 1.15 },
  /** the torso's peak bend from a normal hit (rad) per axis, by where the hit comes from */
  peak: { pitch: 0.3, roll: 0.22, twist: 0.26 },
  /** a heavy hit (stagger) and a blocked blow's push on the guard (scales on `peak`) */
  heavy: 1.6,
  blocked: 0.45,
  /** how the torso bend is shared down the spine (spine_01, spine_02, spine_03); the rest of the head's */
  spine: [0.22, 0.33, 0.45] as const,
  /** the hips shift with the torso (m per rad of pitch / roll), the planted feet holding */
  hips: 0.07,
  /** below this everything is at rest */
  rest: 0.002,
}

export interface SwayAxis {
  t: number // torso angle
  tv: number
  h: number // head angle
  hv: number
}

export interface Sway {
  pitch: SwayAxis
  roll: SwayAxis
  twist: SwayAxis
}

export function makeSway(): Sway {
  const z = () => ({ t: 0, tv: 0, h: 0, hv: 0 })
  return { pitch: z(), roll: z(), twist: z() }
}

/** The peak of a damped spring kicked at rest with speed w (unit kick per w): used to scale kicks to a peak. */
export function kickPeak(w: number, zeta: number): number {
  let x = 0
  let v = w
  let best = 0
  const dt = 1 / 120 // the same steps as stepSway, so a kick peaks where it is meant to
  for (let i = 0; i < 240; i++) {
    v += (-w * w * x - 2 * zeta * w * v) * dt
    x += v * dt
    best = Math.max(best, x)
    if (v < 0 && x < best) break
  }
  return best
}

const UNIT = kickPeak(HIT_SWAY.torso.w, HIT_SWAY.torso.zeta)

/** The kick a hit from `side` gives the torso: speeds per axis so each peaks near `HIT_SWAY.peak` x `k`. */
export function hitKick(side: HitSide, k = 1): { pitch: number; roll: number; twist: number } {
  const p = HIT_SWAY.peak
  const s = (HIT_SWAY.torso.w / UNIT) * k
  switch (side) {
    case 'front':
      return { pitch: -p.pitch * s, roll: 0, twist: 0 }
    case 'back':
      return { pitch: p.pitch * s * 0.8, roll: 0, twist: 0 }
    case 'left': // from the left: pushed to the right, turned away to the right
      return { pitch: -p.pitch * s * 0.3, roll: p.roll * s, twist: -p.twist * s }
    case 'right':
      return { pitch: -p.pitch * s * 0.3, roll: -p.roll * s, twist: p.twist * s }
  }
}

/** Add a hit's kick to the sway (hits stack, as they do on a body already moving). */
export function kickSway(s: Sway, side: HitSide, k = 1): void {
  const kick = hitKick(side, k)
  s.pitch.tv += kick.pitch
  s.roll.tv += kick.roll
  s.twist.tv += kick.twist
}

function stepAxis(a: SwayAxis, dt: number): void {
  const T = HIT_SWAY.torso
  const H = HIT_SWAY.head
  // small fixed steps keep the springs stable at any frame time
  const n = Math.max(1, Math.ceil(dt / (1 / 120)))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    a.tv += (-T.w * T.w * a.t - 2 * T.zeta * T.w * a.tv) * h
    a.t += a.tv * h
    a.hv += (-H.w * H.w * (a.h - a.t * H.follow) - 2 * H.zeta * H.w * a.hv) * h
    a.h += a.hv * h
  }
  if (Math.abs(a.t) + Math.abs(a.tv) * 0.05 + Math.abs(a.h) + Math.abs(a.hv) * 0.05 < HIT_SWAY.rest) {
    a.t = a.tv = a.h = a.hv = 0
  }
}

export function stepSway(s: Sway, dt: number): void {
  if (dt <= 0) return
  stepAxis(s.pitch, Math.min(dt, 0.1))
  stepAxis(s.roll, Math.min(dt, 0.1))
  stepAxis(s.twist, Math.min(dt, 0.1))
}

export function swayResting(s: Sway): boolean {
  const z = (a: SwayAxis) => a.t === 0 && a.tv === 0 && a.h === 0 && a.hv === 0
  return z(s.pitch) && z(s.roll) && z(s.twist)
}

/** The head's own share on top of the spine's bend (the head angle minus the torso it rides on). */
export function headExtra(a: SwayAxis): number {
  return a.h - a.t
}
