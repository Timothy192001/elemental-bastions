// How a citizen or a soldier walks at ease (pure). The legs are the townsfolk's own (`step` in living-citizens' poses.ts),
// on a stride clock of ours; the arms hang from the shoulders and swing like pendulums against the legs, wide enough to
// pass the clothes. Laid over whatever pose they stand in.
import { WALK, step } from '../../bases/city-details/living-citizens/poses.ts'
import { ARM, FOOT, P, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'

const TAU = Math.PI * 2
const DEG = Math.PI / 180
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const soft = (k: number): number => {
  const t = Math.max(0, Math.min(1, k))
  return t * t * (3 - 2 * t)
}

/** An arm's swing: degrees from the plumb line, + forward. The elbow closes from `bend` to `close` as the hand comes up. */
interface Swing { back: number; front: number; bend: number; close: number; out: number }

export const GAIT = {
  /** the pace of a stroll (m/s), and how long its stride is as a share of the townsfolk's `WALK.stride` */
  pace: 1.12, stride: 1.07, least: 0.42, most: 1.16,
  /** they walk from this speed on, wholly from the second (m/s); and the change takes this long at least (s) */
  from: 0.04, whole: 0.32, ease: 0.28,
  /** the arms follow the legs by this much of a stride */
  late: 0.035,
  /** under a cloak the arms swing less far back: they would come out through it */
  cloak: { back: -6, front: 16, bend: 27, close: 34, out: 12.5 } as Swing,
  /** and a guard's bracers are thicker than a sleeve */
  guard: { back: -4, front: 15, bend: 27, close: 34, out: 12.5 } as Swing,
  free: { back: -22, front: 15, bend: 27, close: 35, out: 12.5 } as Swing,
} as const

/** Upper arm and forearm of the townsfolk's skeleton (rig.ts), and the shoulder they hang from. */
const UPPER = 0.28
const FORE = 0.25
const SHOULDER = [0.188, 1.42, -0.01] as const

export interface Walker {
  role: CitizenRole
  /** 0..1, one person's own manner */
  manner: number
  /** a basket hangs on the left hand */
  basket: boolean
  /** seconds of this person's life */
  clock: number
  /** m/s over the ground, for a body of the usual size */
  speed: number
}

/** Where somebody is in their stride; one per person. */
export interface Stride {
  phase: number
  /** 0 standing .. 1 walking */
  weight: number
  /** which way they go, in the body's own space: 1, 0 straight ahead */
  along: number
  across: number
}
/** (half way through a step: both feet are under the body, as in standing) */
const PASSING = (WALK.duty * WALK.ahead) / (WALK.stride * WALK.duty)
export const newStride = (manner = 0): Stride => ({ phase: PASSING + (manner < 0.5 ? 0 : 0.5), weight: 0, along: 1, across: 0 })

/** The stride's length at a speed, as a share of `WALK.stride`: whoever dawdles takes shorter steps, and fewer. */
export const strideAt = (speed: number): number =>
  Math.max(GAIT.least, Math.min(GAIT.most, GAIT.stride * Math.sqrt(Math.max(0, speed) / GAIT.pace)))

/** `dt` further at `speed`, that way. The clock is added up, so a change of pace never spins the legs. */
export function advance(s: Stride, speed: number, dt: number, along = 1, across = 0): void {
  const want = soft((speed - GAIT.from) / (GAIT.whole - GAIT.from))
  const most = dt / GAIT.ease
  if (s.weight === 0 && want > 0) {
    s.phase = Math.round((s.phase - PASSING) * 2) / 2 + PASSING
    s.along = along
    s.across = across
  }
  // (whoever has stopped keeps the way they were going)
  if (want > 0) {
    s.along += Math.max(-most, Math.min(most, along - s.along))
    s.across += Math.max(-most, Math.min(most, across - s.across))
  }
  s.weight += Math.max(-most, Math.min(most, want - s.weight))
  s.phase = (s.phase + (speed * dt) / (WALK.stride * strideAt(speed))) % 1
}

/** Who keeps a hand on what they carry: the guard's weapon, the smith's tools, the basket. */
export const carries = (role: CitizenRole, side: 1 | -1, basket: boolean): boolean =>
  role === 'smith' || (role === 'guard' && side === -1) || (role === 'villager' && basket && side === 1)

export const swingOf = (role: CitizenRole): Swing => (role === 'guard' ? GAIT.guard : role === 'villager' ? GAIT.cloak : GAIT.free)

const own = new Float64Array(P.fR + 5)

function foot(side: 1 | -1, at: readonly [number, number, number], w: Stride): void {
  const o = side === 1 ? P.fL : P.fR
  own[o + FOOT.x] = 0.078 * side + at[0] * w.across
  own[o + FOOT.y] = at[1]
  own[o + FOOT.z] = at[0] * w.along
  own[o + FOOT.pitch] = at[2] * w.along
  own[o + FOOT.yaw] = 0.1 * side
}

/** `s` -1 the hand at its furthest back, 1 in front. `lean`: what the trunk leans forward, taken out again. */
function arm(side: 1 | -1, s: number, size: number, w: Walker, lean: number): void {
  const { back, front, bend, close, out } = swingOf(w.role)
  const o = side === 1 ? P.aL : P.aR
  const middle = (back + front) / 2
  const f = (s + 1) / 2
  const u = (middle + ((front - back) / 2) * s * size) * DEG + lean
  // The forearm is the lighter end: it closes late on the way up, and hangs open again behind.
  const e = u + mix(bend, close, f * f) * DEG
  const down = UPPER * Math.cos(u) + FORE * Math.cos(e)
  // Out past the hip on its way by, a little inwards in front.
  const a = (out + (w.manner - 0.5) * 1.5 - 3 * f * f) * DEG
  own[o + ARM.x] = (SHOULDER[0] + Math.sin(a) * down) * side
  own[o + ARM.y] = SHOULDER[1] - Math.cos(a) * down
  own[o + ARM.z] = SHOULDER[2] + UPPER * Math.sin(u) + FORE * Math.sin(e)
  own[o + ARM.follow] = 1
  own[o + ARM.ex] = 0.22 * side
  own[o + ARM.ey] = 0
  own[o + ARM.ez] = -1
  // (the hand trails the forearm)
  own[o + ARM.wrist] = -0.1 + 0.06 * s
  own[o + ARM.ax] = own[o + ARM.ay] = own[o + ARM.grip] = 0
  own[o + ARM.az] = 1
}

/** Lays the walk over a standing pose, as far as `s.weight`. */
export function walkOver(p: Pose, w: Walker, s: Stride): void {
  if (s.weight <= 0) return
  const k = strideAt(w.speed)
  const { along } = s
  const a = s.phase * TAU
  foot(1, step(s.phase, k), s)
  foot(-1, step(s.phase + 0.5, k), s)
  // The hips sink as the heel lands and carry over the standing leg; the shoulders turn against them.
  own[P.px] = 0.021 * Math.sin(a - 0.35)
  own[P.py] = -0.022 - 0.021 * k - 0.013 * k * Math.cos(a * 2 - 0.4)
  own[P.pz] = 0
  own[P.pPitch] = 0.02
  own[P.pYaw] = -0.08 * k * Math.cos(a) * along
  own[P.pRoll] = -0.03 * k * Math.sin(a - 0.2)
  own[P.sPitch] = 0.03
  own[P.sYaw] = 0.13 * k * Math.cos(a - 0.15) * along
  own[P.sRoll] = 0.026 * k * Math.sin(a - 0.2)
  // The head stays with the way ahead, and looks about a little.
  own[P.hPitch] = -0.03
  own[P.hYaw] = -(own[P.pYaw] + own[P.sYaw]) + Math.sin(w.clock * 0.31 + w.manner * 7) * 0.2
  own[P.hRoll] = 0
  for (let i = 0; i < P.aL; i++) p[i] = mix(p[i], own[i], s.weight)
  for (let i = P.fL; i < own.length; i++) p[i] = mix(p[i], own[i], s.weight)
  const beat = a - GAIT.late * TAU
  const size = Math.min(1, 0.25 + 0.72 * k) * (0.84 + w.manner * 0.16)
  for (const side of [1, -1] as const) {
    const swing = -Math.cos(beat) * side * along
    const o = side === 1 ? P.aL : P.aR
    if (carries(w.role, side, w.basket)) hold(p, o, side, swing, w, s.weight)
    else {
      arm(side, swing, size, w, own[P.pPitch] + own[P.sPitch])
      for (let i = o; i < o + 12; i++) p[i] = mix(p[i], own[i], s.weight)
    }
  }
}

/** What is carried stays in hand: the weapon upright and lifted clear of the ground, the basket hanging, both moving a little. */
function hold(p: Pose, o: number, side: 1 | -1, swing: number, w: Walker, k: number): void {
  const to = (i: number, v: number): void => {
    p[o + i] = mix(p[o + i], v, k)
  }
  if (w.role === 'guard') {
    to(ARM.x, 0.36 * side)
    to(ARM.y, 1.215)
    to(ARM.z, 0.17 + swing * 0.022)
    to(ARM.ax, 0.05)
    to(ARM.ay, 1)
    to(ARM.az, 0.07 + swing * 0.02)
    // (the elbow beside the body, not behind it: there it would stand out through the cloak)
    to(ARM.ex, 0.8 * side)
    to(ARM.ey, -0.7)
    to(ARM.ez, 0.45)
  } else if (w.role === 'villager') {
    to(ARM.x, 0.345 * side)
    to(ARM.y, 0.95)
    to(ARM.z, 0.1 + swing * 0.03)
    to(ARM.ex, 0.9 * side)
    to(ARM.ey, 0)
    to(ARM.ez, 0.05)
  }
}
