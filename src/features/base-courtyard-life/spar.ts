// The sparring recruits' round (pure): a bow, circling, a bout one of them leads and the other answers, circling back, a
// bout the other way about, and a breath. Every blow is meant for the guard and stops short: they are practising.

/** Seconds. */
export const SPAR = {
  bow: 2.4, circle: 3.2, beat: 1.1, beats: 6, ready: 1, breath: 4.6,
  /** from the pair's middle, circling and at blows (m); how fast they close, and go round (rad/s) */
  wide: 0.95, near: 0.62, close: 0.8, turn: 0.42,
} as const

const BOUT = SPAR.beat * SPAR.beats
const ENDS = [SPAR.bow, SPAR.circle, BOUT, SPAR.ready, SPAR.circle, BOUT, SPAR.breath].map((s, i, a) => a.slice(0, i).reduce((x, y) => x + y, 0) + s)
export const SPAR_ROUND = ENDS[ENDS.length - 1]

type V3 = readonly [number, number, number]
/** A shape of the body, as numbers one can blend. Feet: across, ahead, turned out, up, toes down. Fists: across, up, ahead. */
export const S = { l: 0, r: 5, low: 10, pz: 11, yaw: 12, twist: 13, lean: 14, nod: 15, fl: 16, fr: 19, kick: 22 } as const
export const SHAPE_SIZE = 23
export type Shape = Float64Array

interface Parts { l: V3; r: V3; low: number; pz?: number; yaw?: number; twist?: number; lean?: number; nod?: number; fl: V3; fr: V3; kick?: V3 }
function shape(p: Parts): Shape {
  const s = new Float64Array(SHAPE_SIZE)
  s.set(p.l, S.l)
  s.set(p.r, S.r)
  s[S.low] = p.low
  s[S.pz] = p.pz ?? 0
  s[S.yaw] = p.yaw ?? 0
  s[S.twist] = p.twist ?? 0
  s[S.lean] = p.lean ?? 0.03
  s[S.nod] = p.nod ?? 0
  s.set(p.fl, S.fl)
  s.set(p.fr, S.fr)
  if (p.kick) {
    // the right foot off the ground: ahead, up, toes back
    s[S.r] = p.kick[0]
    s[S.r + 1] = p.kick[2]
    s[S.r + 3] = p.kick[1]
    s[S.r + 4] = -0.9
    s[S.kick] = 1
  }
  return s
}

const FEET = { l: [0.13, 0.19, 0.1] as V3, r: [0.16, -0.22, 0.65] as V3 }
const EASY = shape({ l: [0.12, 0, 0.22], r: [0.12, 0, 0.22], low: 0.02, fl: [0.21, 0.95, 0.1], fr: [0.21, 0.95, 0.1] })
const BOW = shape({ l: [0.12, 0, 0.22], r: [0.12, 0, 0.22], low: 0.03, pz: -0.06, lean: 0.62, nod: 0.12, fl: [0.14, 0.86, 0.24], fr: [0.14, 0.86, 0.24] })
const GUARD = shape({ ...FEET, low: 0.1, yaw: -0.32, twist: 0.06, fl: [0.07, 1.3, 0.36], fr: [0.05, 1.21, 0.21] })
/** Hands on the hips, chest open. */
const BREATH = shape({ l: [0.17, 0.02, 0.35], r: [0.17, 0, 0.35], low: 0.03, lean: 0.06, nod: 0.05, fl: [0.21, 1.02, 0.06], fr: [0.21, 1.02, 0.06] })

/** What one does and the other answers, a beat each. */
export const BEATS: readonly (readonly [name: string, does: Shape, answers: Shape])[] = [
  ['jab', shape({ ...FEET, low: 0.11, pz: 0.09, yaw: -0.4, twist: -0.3, fl: [0.01, 1.4, 0.56], fr: [0.05, 1.28, 0.2] }),
    shape({ ...FEET, low: 0.11, pz: -0.05, yaw: -0.2, twist: 0.2, fl: [-0.05, 1.38, 0.38], fr: [0.06, 1.2, 0.2] })],
  ['cross', shape({ ...FEET, low: 0.13, pz: 0.11, yaw: 0.02, twist: 0.44, fl: [0.07, 1.33, 0.24], fr: [0.0, 1.38, 0.58] }),
    shape({ ...FEET, low: 0.15, pz: -0.07, yaw: -0.3, twist: 0, nod: 0.12, fl: [0.09, 1.52, 0.31], fr: [0.09, 1.5, 0.27] })],
  ['front kick', shape({ ...FEET, low: 0.05, pz: 0.02, yaw: 0.05, twist: 0.05, lean: -0.16, nod: 0.12, fl: [0.12, 1.26, 0.3], fr: [0.14, 1.16, 0.2], kick: [0.06, 0.68, 0.68] }),
    shape({ ...FEET, low: 0.12, pz: -0.15, yaw: -0.25, lean: 0.16, fl: [0.06, 1.04, 0.36], fr: [0.05, 1.0, 0.28] })],
  ['swing', shape({ ...FEET, low: 0.11, pz: 0.07, yaw: 0.1, twist: 0.62, fl: [0.09, 1.34, 0.22], fr: [-0.1, 1.5, 0.42] }),
    shape({ ...FEET, low: 0.33, pz: -0.03, yaw: -0.2, lean: 0.34, nod: -0.24, fl: [0.1, 1.36, 0.3], fr: [0.1, 1.34, 0.26] })],
  // the answer to this one is a counter, stopped at the ribs
  ['jab and counter', shape({ ...FEET, low: 0.11, pz: 0.05, yaw: -0.38, twist: -0.24, fl: [-0.1, 1.4, 0.52], fr: [0.06, 1.12, 0.26] }),
    shape({ ...FEET, low: 0.17, pz: 0.1, yaw: 0.04, twist: 0.42, lean: 0.08, fl: [0.12, 1.44, 0.32], fr: [0.0, 1.14, 0.5] })],
  ['apart', GUARD, GUARD],
]

const soft = (k: number): number => {
  const t = Math.max(0, Math.min(1, k))
  return t * t * (3 - 2 * t)
}
/** Out quickly, held, back slowly. */
export const blow = (u: number): number => {
  if (u > 0.42) return 1 - soft((u - 0.5) / 0.4)
  const x = Math.max(0, Math.min(1, (u - 0.08) / 0.27))
  return 1 - (1 - x * x) ** 2
}

const BASE = [EASY, GUARD, GUARD, GUARD, GUARD, GUARD, BREATH] as const

export interface Moment {
  phase: number
  /** how far from the middle they want to be, and how fast they go round */
  radius: number
  turn: number
}

/** `t` seconds into the round, for one of the two (0 leads the first bout): the body's shape into `out`. */
export function sparAt(t: number, who: 0 | 1, out: Shape, moment: Moment): void {
  const at = ((t % SPAR_ROUND) + SPAR_ROUND) % SPAR_ROUND
  let phase = 0
  while (at >= ENDS[phase] && phase < 6) phase++
  const from = phase ? ENDS[phase - 1] : 0
  const u = at - from
  const bout = phase === 2 || phase === 5
  moment.phase = phase
  moment.radius = bout ? SPAR.near : SPAR.wide
  // (they begin to close a little before the first blow, and have closed by it)
  if ((phase === 1 || phase === 4) && u > SPAR.circle - 0.45) moment.radius = SPAR.near
  moment.turn = phase === 1 ? SPAR.turn : phase === 4 ? -SPAR.turn : 0
  const was = BASE[(phase + 6) % 7]
  const is = BASE[phase]
  const k = soft(u / 0.55)
  for (let i = 0; i < SHAPE_SIZE; i++) out[i] = was[i] + (is[i] - was[i]) * k
  if (phase === 0) over(out, BOW, soft((u - 0.55) / 0.5) * soft((SPAR.bow - 0.25 - u) / 0.6))
  if (!bout) return
  const n = Math.min(SPAR.beats - 1, Math.floor(u / SPAR.beat))
  const leads = (phase === 2) === (who === 0)
  over(out, BEATS[n][leads ? 1 : 2], blow(u / SPAR.beat - n + (leads ? 0 : 0.03)))
}

function over(out: Shape, to: Shape, k: number): void {
  const kicks = to[S.kick] > 0
  for (let i = 0; i < SHAPE_SIZE; i++) {
    // the knee comes up first, and then the foot goes out
    const w = !kicks ? k : i === S.r + 3 ? Math.min(1, k * 1.6) : i === S.r + 1 ? k * k : k
    out[i] += (to[i] - out[i]) * w
  }
}
