// What the three blows, a parry and a counter throw, per element (pure). Everything is a stroke: a spark that flies the way
// of the blow, a piece of the limb's trail, a crescent, a ring on the ground. The pool (strokes.ts) takes them as numbers.
import type { ElementId } from '../../game/elements.ts'

export const KIND = { spark: 0, trail: 1, crescent: 2, ring: 3 } as const
export const EL_ID: Readonly<Record<ElementId, number>> = { fire: 0, water: 1, earth: 2, air: 3 }

export interface Look {
  /** linear light, over 1 blooms: the heart and the edge */
  hot: readonly [number, number, number]
  cool: readonly [number, number, number]
  /** a spark's: speed (m/s), width and life (m, s), pull down (m/s²; below 0 it rises) and spread (radians) */
  speed: number
  width: number
  life: number
  fall: number
  spread: number
  /** the finisher's crescents, how wide they reach (m) and how they lean (radians from level) */
  arcs: number
  reach: number
  lean: number
}

export const LOOKS: Readonly<Record<ElementId, Look>> = {
  // white-hot threads that rise as they go out
  fire: { hot: [2.1, 1.35, 0.5], cool: [1.4, 0.26, 0.03], speed: 8.5, width: 0.03, life: 0.34, fall: -3, spread: 0.5, arcs: 2, reach: 1.45, lean: 0.35 },
  // drops flung off a sheet of water
  water: { hot: [1.0, 1.55, 1.75], cool: [0.06, 0.42, 0.95], speed: 7, width: 0.036, life: 0.4, fall: 9, spread: 0.6, arcs: 1, reach: 1.7, lean: 0.15 },
  // short heavy chips
  earth: { hot: [1.35, 1.02, 0.62], cool: [0.42, 0.29, 0.17], speed: 6, width: 0.055, life: 0.42, fall: 14, spread: 0.7, arcs: 1, reach: 1.35, lean: 1.15 },
  // long thin lines of wind
  air: { hot: [1.3, 1.55, 1.5], cool: [0.42, 0.72, 0.74], speed: 11, width: 0.02, life: 0.3, fall: 0, spread: 0.36, arcs: 3, reach: 1.6, lean: 0.5 },
}

/** What a beat gets: sparks, how much bigger and brighter, crescents (share of the element's), ring (m), and the least
 *  hold of the world (s; the game's own blows hold it as long or longer, and holds never add up). */
export const BEATS = {
  1: { sparks: 4, size: 0.85, arcs: 0, ring: 0, hold: 0 },
  2: { sparks: 8, size: 1, arcs: 0, ring: 0, hold: 0.045 },
  3: { sparks: 18, size: 1.3, arcs: 1, ring: 1.9, hold: 0.11 },
} as const
/** On top of the beat's. */
export const COUNTERED = { sparks: 6, size: 1.15, hold: 0.07 } as const
export const DEFLECT = { sparks: 12, spread: 1.15, speed: 1.1, ring: 0.9 } as const

/** Where a stroke goes. */
export interface Strokes {
  /** `a`..`c`: speed (spark) or the way to the other end (trail); `w`: width; `r`: reach; `yaw`, `roll`: how a crescent lies */
  put(kind: number, el: ElementId, x: number, y: number, z: number, a: number, b: number, c: number, life: number, w: number, r: number, yaw: number, roll: number, delay: number): void
  /** 0..1, seeded */
  roll(): number
}

/** Sparks in a cone along `yaw` (0 = +Z), `up` radians above level. */
export function sparks(to: Strokes, el: ElementId, n: number, x: number, y: number, z: number, yaw: number, up: number, spread: number, size: number, pace: number): void {
  const k = LOOKS[el]
  for (let i = 0; i < n; i++) {
    // (more of them near the middle, and the middle ones quickest: the fan points the way of the blow)
    const off = Math.sqrt(to.roll())
    const round = to.roll() * Math.PI * 2
    const a = yaw + Math.cos(round) * off * spread
    const e = up + Math.sin(round) * off * spread * 0.7
    const v = k.speed * pace * (1.15 - 0.6 * off) * (0.75 + 0.5 * to.roll())
    const flat = Math.cos(e) * v
    to.put(KIND.spark, el, x, y, z, Math.sin(a) * flat, Math.sin(e) * v, Math.cos(a) * flat, k.life * (0.65 + 0.7 * to.roll()), k.width * size, k.fall, 0, 0, 0)
  }
}

/** A blow that landed, or a finisher that did not (`landed` false: its crescent, no sparks). `share`: of the sparks, 0..1. */
export function showBlow(to: Strokes, el: ElementId, beat: 1 | 2 | 3, counter: boolean, landed: boolean, x: number, y: number, z: number, ground: number, yaw: number, share: number, calm: boolean): void {
  const b = BEATS[beat]
  const k = LOOKS[el]
  const size = b.size * (counter ? COUNTERED.size : 1)
  if (landed) sparks(to, el, Math.max(1, Math.round((b.sparks + (counter ? COUNTERED.sparks : 0)) * share)), x, y, z, yaw, 0.18, k.spread, size, 1)
  if (!b.arcs) return
  const arcs = calm ? 1 : k.arcs
  for (let i = 0; i < arcs; i++) {
    const side = i % 2 ? -1 : 1
    to.put(KIND.crescent, el, x, y - 0.1 + i * 0.12, z, side, 0, 0, 0.3, 0.42 - i * 0.08, k.reach * (1 + i * 0.16), yaw, k.lean * side, i * 0.05)
  }
  if (!calm && landed) to.put(KIND.ring, el, x, ground + 0.07, z, 0, 0, 0, 0.36, 0.3, b.ring, yaw, 0, 0.03)
}

/** What was caught on the guard goes back the way it came. */
export function showDeflect(to: Strokes, el: ElementId, x: number, y: number, z: number, yaw: number, share: number, calm: boolean): void {
  sparks(to, el, Math.max(3, Math.round(DEFLECT.sparks * share)), x, y, z, yaw, 0.35, DEFLECT.spread, 1.1, DEFLECT.speed)
  if (!calm) to.put(KIND.crescent, el, x, y, z, 1, 0, 0, 0.2, 0.2, DEFLECT.ring, yaw, Math.PI / 2, 0)
}
