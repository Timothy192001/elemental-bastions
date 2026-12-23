// The second jump: every element throws its bender up its own way, once, from the ground under the feet. And the ribbons
// the third jump's flip draws behind the hands and feet. Pure (no DOM, no three.js): when what is how big. Drawn by
// jump-boost-visuals.ts; Earth's surge of rock is a pillar of its own (pillar-visuals.ts `surge`). How high the jump goes
// is move.ts's business (`doubleJumpSpeed`), the same for all four.
import type { ElementId } from './elements.ts'

export type BoostTier = 'low' | 'medium' | 'high'

export const BOOST = {
  /** seconds from the press until nothing is left of it */
  life: { fire: 0.78, air: 0.95, water: 1.15, earth: 1.2 } as Record<ElementId, number>,
  /** it stands on the ground as long as the feet are no higher than this when it starts; higher, it hangs this far under them (m) */
  hang: 3,
  /** its head bends after the fighter it throws, no further than this (m) */
  bend: 2.6,
  /** how many are shown at the same time (only the player has a second jump with an element in it) */
  most: 2,
  /** particles for the whole of it, by what they are */
  fire: { flames: 26, embers: 46, sparks: 18, smoke: 7 },
  air: { leaves: 16, dust: 20 },
  water: { drops: 54, spray: 44, mist: 16 },
  /** the share of them on each quality */
  tier: { low: 0.4, medium: 0.7, high: 1 } as Record<BoostTier, number>,
  /** Earth's surge: how far over the feet it still pushes, how long it stands and sinks, its girth (m, s, share of a pillar) */
  surge: { push: 1.05, stand: 0.3, sink: 0.42, collarStay: 0.35, collarSink: 0.5, girth: 0.92, lean: 0.16 },
} as const

export const RIBBON = {
  /** hands and feet; on Low only the feet */
  ends: { low: 2, medium: 4, high: 4 } as Record<BoostTier, number>,
  /** how long a point of it stays (s), how many are kept, and how many pieces are drawn between two */
  life: 0.34,
  samples: 30,
  between: 3,
  /** its width at the limb (m) and how strong it shows: a trace of the element, no more */
  width: 0.11,
  alpha: 0.68,
} as const

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x: number): number => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
const out = (x: number): number => 1 - (1 - clamp01(x)) ** 3

export interface BoostLook {
  /** how far up it reaches: 0 the ground .. 1 the feet it carries (over 1: past them) */
  head: number
  /** how much of it, from the ground up, has gone already (0..1) */
  foot: number
  /** its girth against the usual, and how much of it is there */
  wide: number
  alpha: number
}

/** What a boost looks like `t` seconds after the press (Earth's has no such look: it is rock). */
export function boostLook(el: ElementId, t: number, to: BoostLook): BoostLook {
  const L = BOOST.life[el]
  if (t < 0 || t >= L) {
    to.head = to.foot = to.wide = to.alpha = 0
    return to
  }
  if (el === 'fire') {
    // shoots up at once, burns off from the ground
    to.head = 1.12 * out(t / 0.13)
    to.foot = 0.9 * smooth((t - 0.24) / 0.46)
    to.wide = 0.72 + 0.4 * out(t / 0.2) - 0.35 * smooth((t - 0.35) / 0.4)
    to.alpha = out(t / 0.05) * (1 - smooth((t - 0.38) / (L - 0.38)))
  } else if (el === 'air') {
    // winds itself up round the fighter and past them
    to.head = 0.25 + 1.2 * out(t / 0.36)
    to.foot = 0.95 * smooth((t - 0.26) / 0.62)
    to.wide = 0.75 + 0.45 * smooth(t / 0.8)
    to.alpha = out(t / 0.09) * (1 - smooth((t - 0.5) / (L - 0.5)))
  } else {
    // wells up, stands a moment under the feet, and falls back into itself
    const up = out(t / 0.17)
    const back = smooth((t - 0.4) / 0.62) ** 1.3
    to.head = up * (1 - 0.92 * back)
    to.foot = 0
    to.wide = 0.8 + 0.25 * up + 0.4 * back
    to.alpha = out(t / 0.05) * (1 - smooth((t - 0.82) / (L - 0.82)))
  }
  return to
}

/** Where it stands (m over the ground): on the ground, or hanging in the air for feet that are higher than that. */
export function boostFoot(feet: number): number {
  return Math.max(0, feet - BOOST.hang)
}

/** How high Earth's rock comes for feet that leave it at `feet` (m), never over `most`. */
export function surgeHeight(feet: number, most: number): number {
  return Math.min(most, Math.max(1.2, feet + BOOST.surge.push))
}

/** How strong a ribbon is at a point `age` seconds old, `u` of the way along from the limb (0) to its end (1). */
export function ribbonAlpha(age: number, u: number): number {
  return RIBBON.alpha * (1 - smooth(age / RIBBON.life)) * smooth(u / 0.08) * (1 - u) ** 0.6
}

export function ribbonWidth(u: number): number {
  return RIBBON.width * (0.35 + 0.65 * smooth(u / 0.15)) * (1 - 0.8 * u)
}
