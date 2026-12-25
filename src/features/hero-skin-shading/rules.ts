// Where a person's skin is warm, thin or in shade (pure: numbers in, numbers out). Everything is measured on the body in the
// pose its skin was made for. The face in millimetres from the point between the eyes: x to either side, y up, z forward.
// The hands from their own joints, so a hand hanging down and one held out are the same to these rules.

export type V3 = readonly [x: number, y: number, z: number]

/** What one point of the skin is, each 0..1. */
export interface Tone {
  /** in the shade of brow, nose, chin, hood, collar or cuff */
  shade: number
  /** blood close under it: cheeks, nose, ears, knuckles, fingertips */
  blush: number
  /** thin enough for light to come through: ears, nostrils, fingers */
  thin: number
}

export const SKIN_RULES = {
  /** how dark each shadow is where it is deepest */
  brow: 0.42,
  nose: 0.55,
  lip: 0.34,
  chin: 0.62,
  /** cloth: it darkens the skin from this near (m), the hood from further off than a cuff or a wrap */
  head: { reach: 0.042, dark: 0.68 },
  hand: { reach: 0.028, dark: 0.72 },
  /** nothing is ever in full shade */
  most: 0.88,
} as const

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}
const bell = (d: number, w: number): number => Math.exp(-((d / w) ** 2))
/** Several of them in one place: never more than 1, and no edge where one takes over from another. */
export const join = (...v: number[]): number => 1 - v.reduce((k, x) => k * (1 - clamp01(x)), 1)

/**
 * The face, ears and neck. `n`: the way the skin faces there. `pupil`: how far each eye is from the middle (mm).
 * (hero-face.ts paints a first, faint version of socket and cheek into the vertex colours: these come on top.)
 */
export function faceTone([sx, y, z]: V3, n: V3, pupil: number): Tone {
  const x = Math.abs(sx)
  const front = ease(20, 64, z)
  const spot = (cx: number, cy: number, w: number, h: number): number => front * bell(x - cx, w) * bell(y - cy, h)
  const down = ease(0.1, 0.8, -n[1])

  const cheek = spot(44, -29, 24, 18)
  const tip = spot(0, -38, 13, 11)
  const wing = spot(13, -43, 7, 7)
  const ear = ease(64, 80, x) * bell(y + 18, 40) * ease(-60, -30, z)
  const chinTip = spot(0, -97, 17, 12)
  const bridge = spot(0, -10, 14, 20)

  // under the brow, but not on the eyelid's own bulge, which catches the light
  const brow = Math.max(spot(pupil, 9, 21, 6), 0.85 * spot(14, 4, 7, 11))
  // what the nose keeps the sky from: the nostrils' side of it, and the lip right below
  const nose = Math.max(down * spot(0, -47, 17, 9), 0.6 * spot(0, -54, 13, 6))
  const lip = Math.max(spot(0, -84, 18, 5), 0.5 * spot(24, -69, 6, 6))
  // the jaw's underside and the throat it hangs over, less and less toward the collar
  const throat = ease(-96, -120, y) * (1 - 0.55 * ease(-125, -175, y)) * (1 - ease(88, 120, x)) * ease(-75, -10, z)
  const chin = throat * (0.55 + 0.45 * down)

  const R = SKIN_RULES
  return {
    shade: join(R.brow * brow, R.nose * nose, R.lip * lip, R.chin * chin),
    blush: join(0.68 * cheek, 0.72 * tip, 0.5 * wing, 0.9 * ear, 0.3 * chinTip, 0.22 * bridge),
    thin: join(ear, 0.45 * wing, 0.3 * tip),
  }
}

/** One hand, in the space its skin was made in (m). */
export interface Hand {
  wrist: V3
  /** out of the back of the hand, length 1 */
  back: V3
  /** the joints that bend, root first */
  knuckles: readonly V3[]
  /** the ends of the fingers */
  tips: readonly V3[]
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
/** Out of the back of a hand: from wrist, middle knuckle, first and last knuckle. */
export function handBack(side: 'l' | 'r', wrist: V3, middle: V3, first: V3, last: V3): V3 {
  const a = sub(middle, wrist)
  const b = sub(first, last)
  const s = side === 'l' ? -1 : 1
  return unit([s * (a[1] * b[2] - a[2] * b[1]), s * (a[2] * b[0] - a[0] * b[2]), s * (a[0] * b[1] - a[1] * b[0])])
}

export function handTone(p: V3, n: V3, hand: Hand): Tone {
  const up = dot(n, hand.back)
  const back = ease(-0.1, 0.6, up)
  const palm = ease(0.2, 0.8, -up)
  let knuckle = 0
  for (const k of hand.knuckles) knuckle = Math.max(knuckle, bell(dist(p, k), 0.0125))
  let tip = 0
  for (const t of hand.tips) tip = Math.max(tip, 1 - ease(0.008, 0.026, dist(p, t)))
  const out = dist(p, hand.wrist)
  // a finger is thin, the hand's middle is not
  const finger = ease(0.075, 0.115, out)
  return {
    // the hollow of the hand, and the sides the fingers turn to each other
    shade: join(0.22 * palm * (1 - finger), 0.26 * finger * (1 - Math.abs(up)) ** 2),
    blush: join(0.85 * knuckle * back, 0.6 * tip, 0.35 * palm),
    thin: join(0.5 * finger, 0.3 * tip),
  }
}

/** The shade of cloth `d` metres away. */
export function clothShade(d: number, on: 'head' | 'hand'): number {
  const { reach, dark } = SKIN_RULES[on]
  const t = clamp01(1 - d / reach)
  return dark * t * t * (3 - 2 * t)
}
