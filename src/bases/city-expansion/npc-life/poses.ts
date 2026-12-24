// How a citizen stands and works (pure). The fighters' clips know only a fighter's stance, so everything but the walk is
// posed here: weight on one leg, a breathing back, and hands that are PLACED, never angled; posing.ts bends the elbows
// to get them there. Lengths are metres on a 1.75 m body with its feet at the origin, facing +z.
import type { ActId } from './types.ts'

type V3 = readonly [number, number, number]
export type HandHold = 'relaxed' | 'loose' | 'grip' | 'fist' | 'palm' | 'point'

/** A hand. The first number of each is OUT to its own side, so left and right read the same. */
export interface HandAt {
  at: V3
  fingers: V3
  palm: V3
  /** Where the elbow leans to. */
  elbow: V3
  hold: HandHold
}

export interface BodyPose {
  /** The hips' shift: left, up, ahead. */
  hips: V3
  /** Forward, to the left, over to the left (radians). */
  waist: V3
  chest: V3
  neck: V3
  head: V3
  l: HandAt
  r: HandAt
}

export interface Act {
  seconds: number
  loop: boolean
  pose(t: number): BodyPose
}

const DOWN: V3 = [0.42, -0.75, -0.5]
const hand = (at: V3, fingers: V3, palm: V3, hold: HandHold = 'relaxed', elbow: V3 = DOWN): HandAt => ({ at, fingers, palm, hold, elbow })
const move = (h: HandAt, x: number, y: number, z: number): HandAt => ({ ...h, at: [h.at[0] + x, h.at[1] + y, h.at[2] + z] })
/** A right hand that goes round with the turning body. */
const about = (h: HandAt, yaw: number): HandAt => {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const turn = ([x, y, z]: V3): V3 => [x * c - z * s, y, x * s + z * c]
  return { ...h, at: turn(h.at), fingers: turn(h.fingers), palm: turn(h.palm), elbow: turn(h.elbow) }
}
const mix3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
export const mixHand = (a: HandAt, b: HandAt, k: number): HandAt =>
  ({ at: mix3(a.at, b.at, k), fingers: mix3(a.fingers, b.fingers, k), palm: mix3(a.palm, b.palm, k), elbow: mix3(a.elbow, b.elbow, k), hold: k > 0.5 ? b.hold : a.hold })
const ease = (a: number, b: number, t: number): number => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return k * k * (3 - 2 * k)
}
const TAU = Math.PI * 2

/** Hanging at the side, a little ahead, as an arm does. */
const HANG = hand([0.27, 0.845, 0.075], [-0.05, -1, 0.16], [-1, 0, -0.25])
const CLASP_UNDER = hand([0.075, 0.985, 0.255], [-0.94, -0.12, 0.2], [0, -0.25, -1])
const CLASP_OVER = hand([0.095, 1.02, 0.29], [-0.95, -0.2, 0.12], [0, -0.3, -1])
const HIP = hand([0.235, 0.985, 0.02], [-0.45, -0.35, 0.82], [-0.85, -0.2, -0.45], 'loose', [0.95, 0.05, -0.35])
const BACK_UNDER = hand([0.055, 0.93, -0.215], [-0.92, -0.2, -0.05], [0, 0.1, -1], 'relaxed', [0.75, -0.3, -0.55])
const BACK_OVER = hand([0.07, 0.96, -0.255], [-0.92, -0.25, -0.02], [0, 0.1, -1], 'grip', [0.75, -0.3, -0.55])
const OFFER = hand([0.23, 1.06, 0.32], [0.18, 0.12, 1], [-0.35, 0.94, 0])
const WAVE = hand([0.35, 1.4, 0.26], [0.12, 1, 0.12], [-0.12, -0.05, 1], 'palm', [0.55, -0.8, -0.1])

/** Weight on the left leg (`k` 1) or the right (-1), and a breath: `t` over a loop of `long` seconds. */
function stand(t: number, long: number, k: number, l: HandAt, r: HandAt): BodyPose {
  const breath = Math.sin((t / long) * TAU * Math.max(1, Math.round(long / 3.6)))
  const drift = Math.sin((t / long) * TAU + 1)
  const s = k * (0.8 + 0.2 * drift)
  return {
    hips: [0.03 * s, -0.012, 0],
    waist: [0.02, 0.01 * drift, 0.035 * s],
    chest: [0.012 + 0.012 * breath, 0.02 * drift, -0.045 * s],
    neck: [0.03, 0.02 * drift, 0.012 * s],
    head: [0.02 + 0.01 * Math.sin((t / long) * TAU * 2), 0.05 * Math.sin((t / long) * TAU), 0.015 * s],
    l: move(l, 0, 0.005 * breath, 0),
    r: move(r, 0, 0.005 * breath, 0),
  }
}

export const HAMMER = { seconds: 1.5, strike: 0.9 } as const

export const ACTS: Readonly<Record<Exclude<ActId, 'walk'>, Act>> = {
  idle: { seconds: 7.2, loop: true, pose: (t) => stand(t, 7.2, 1, CLASP_UNDER, CLASP_OVER) },
  ease: { seconds: 7.2, loop: true, pose: (t) => {
    const p = stand(t, 7.2, 0, BACK_UNDER, BACK_OVER)
    // chest out, chin level
    return { ...p, waist: [-0.03, 0, 0], chest: [p.chest[0] - 0.05, 0, 0], head: [0.04, 0.16 * Math.sin((t / 7.2) * TAU), 0] }
  } },
  hips: { seconds: 7.2, loop: true, pose: (t) => stand(t, 7.2, -1, HIP, move(HANG, 0, 0, 0.02)) },
  greet: { seconds: 2.2, loop: false, pose: (t) => {
    const up = ease(0.1, 0.5, t) * (1 - ease(1.55, 2.15, t))
    const p = stand(t, 7.2, 1, CLASP_UNDER, CLASP_OVER)
    const wave = Math.sin((t - 0.45) * 9) * ease(0.4, 0.6, t) * (1 - ease(1.35, 1.6, t))
    const bow = Math.sin(Math.PI * ease(0.25, 1.3, t)) * 0.09
    const w: HandAt = { ...move(WAVE, 0.035 * wave, 0, 0), fingers: [0.12 + 0.3 * wave, 1, 0.12] }
    // (out past the chest before it goes up)
    const r = mixHand(CLASP_OVER, w, up)
    return { ...p, waist: [0.02 + bow * 0.5, 0, 0.03], chest: [bow * 0.4, 0, -0.03], head: [bow, 0, 0.05 * up], l: mixHand(CLASP_UNDER, HANG, up), r: move(r, 0, 0, 0.1 * Math.sin(Math.PI * up)) }
  } },
  talk: { seconds: 6, loop: true, pose: (t) => {
    const a = (n: number, o = 0): number => Math.sin((t / 6) * TAU * n + o)
    const p = stand(t, 6, 1, OFFER, OFFER)
    const beat = Math.max(0, a(3)) * Math.max(0, a(1, 0.4))
    return {
      ...p,
      chest: [0.03 + 0.02 * a(2), 0.07 * a(1), p.chest[2]],
      head: [0.03 + 0.05 * a(3, 1) * Math.max(0, a(1)), 0.06 * a(1, 2), 0.05 * a(1, 1)],
      r: { ...move(OFFER, 0.05 * a(1, 1), 0.05 * a(2, 0.5) + 0.05 * beat, 0.04 * a(1)), palm: [-0.5 - 0.3 * a(2), 0.8, 0] },
      l: mixHand(CLASP_UNDER, { ...move(OFFER, 0.02 * a(1, 3), 0.03 * a(2, 2), 0.02), palm: [-0.6, 0.75, 0] }, 0.35 + 0.35 * a(1, 2.6)),
    }
  } },
  hammer: { seconds: HAMMER.seconds, loop: true, pose: (t) => {
    // up slowly, a moment over the shoulder, down hard, a small bounce
    const lift = ease(0.05, 0.62, t) * (1 - ease(0.72, HAMMER.strike, t) ** 1.6)
    const bounce = 0.05 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - HAMMER.strike) / 0.22)))
    const low = hand([0.13, 0.96 + bounce, 0.42], [-0.12, -0.96, 0.24], [-1, -0.1, 0], 'grip', [0.75, -0.6, -0.3])
    const high = hand([0.31, 1.5, 0.12], [-0.15, 0.72, 0.68], [-1, 0.1, 0.1], 'grip', [0.8, -0.35, 0.1])
    return {
      hips: [0.02, -0.03 - 0.01 * (1 - lift), 0.02],
      waist: [0.13 - 0.07 * lift, -0.1 * lift, 0.02],
      chest: [0.12 - 0.12 * lift, -0.16 * lift + 0.05, -0.03],
      neck: [0.12, 0.08 * lift, 0],
      head: [0.2 - 0.04 * lift, 0.1 * lift - 0.04, 0],
      l: hand([0.15, 1.0, 0.3], [-0.2, -0.62, 0.76], [-1, -0.1, -0.1], 'grip'),
      r: mixHand(low, high, lift),
    }
  } },
  ledger: { seconds: 7.2, loop: true, pose: (t) => {
    const p = stand(t, 7.2, 1, HANG, HANG)
    const up = ease(4.6, 5.4, t) * (1 - ease(6.4, 7.1, t))
    const pen = Math.sin((t / 7.2) * TAU * 18) * (1 - up)
    const line = ((t * 0.7) % 1) * 0.05
    return {
      ...p,
      chest: [0.06, 0.04, p.chest[2]],
      neck: [0.16 - 0.12 * up, 0.03, 0],
      head: [0.24 - 0.22 * up, 0.05 + 0.25 * up, 0.02],
      l: hand([0.12, 1.08, 0.27], [-0.62, 0.12, 0.75], [-0.05, 1, -0.25], 'palm'),
      r: hand([0.1 - line * (1 - up), 1.2 + 0.03 * up, 0.31 + 0.004 * pen], [-0.75, -0.42, 0.45], [-0.25, -0.75, -0.55], 'point', [0.8, -0.55, -0.2]),
    }
  } },
  lookout: { seconds: 9.6, loop: true, pose: (t) => {
    const sweep = Math.sin((t / 9.6) * TAU)
    const p = stand(t, 9.6, -1, HIP, HANG)
    return {
      ...p,
      waist: [0, 0.2 * sweep, 0.02],
      chest: [-0.02, 0.2 * sweep, -0.02],
      neck: [0.02, 0, 0],
      head: [0, 0, 0],
      // the glass at the eye, held from below
      r: about(hand([0.118, 1.54, 0.235], [-1, 0.08, 0.05], [0, 1, -0.05], 'grip', [0.75, -0.65, 0.1]), 0.4 * sweep),
    }
  } },
  point: { seconds: 6, loop: true, pose: (t) => {
    const out = ease(0.3, 0.8, t) * (1 - ease(2.6, 3.2, t)) + ease(3.6, 4, t) * (1 - ease(5.2, 5.8, t)) * 0.92
    const jab = Math.max(0, Math.sin((t / 6) * TAU * 6)) * 0.03 * out
    const p = stand(t, 6, 1, HIP, HIP)
    const aim = hand([0.17, 1.27 + jab, 0.45], [-0.1, -0.62, 0.78], [-1, -0.1, 0], 'grip', [0.7, -0.75, 0])
    const low = hand([0.27, 0.9, 0.17], [-0.05, -0.93, 0.36], [-1, 0, -0.2], 'grip')
    return {
      ...p,
      chest: [0.03 * out, 0.16 * out, p.chest[2]],
      head: [-0.02 + 0.04 * jab * 20, -0.08 * out, 0],
      r: mixHand(low, aim, out),
    }
  } },
}

/** The walk's own seconds come from its clip. */
export const POSED = Object.keys(ACTS) as Exclude<ActId, 'walk'>[]
