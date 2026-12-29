// Grounded contact shadows: every number and every rule, pure (no Three.js), tested in
// tests/astra-fighter-ground-contact-shadow.vitest.ts.
//
// The game already draws a crisp sole under each boot of a full captain (src/game/contact-shadow.ts) and, on the field,
// a disc under each fighter (src/game/blob-shadows.ts) that is gone 1.2 m up once a shadow map is drawn. What was missing
// is the light the body itself keeps off the ground: a soft penumbra round each sole that follows heel and toe apart, and
// an occlusion under the body that stays with a jump or a flight, widening and fading the higher it goes, laid on the slope
// under the fighter. In the walkable Base the townsfolk had no contact at all; they get the crisp sole too.
import { GROUNDING, pressure } from '../../game/grounding.ts'
import { SUN_SHADOW } from '../../game/sun-shadow.ts'

export const SHADE = {
  /** the most bodies drawn at once, at any quality */
  cap: 8,
  /** bodies drawn by quality ('low' also when no shadow map is drawn: the game's blob is full there) */
  budget: { low: 2, medium: 4, high: 8 } as Readonly<Record<string, number>>,
  /** drawn out to `reach` m from the eye, fading over the last `band` m */
  reach: 16,
  band: 5,
  /** pulled off the ground along its normal (m), beside a polygon offset */
  lift: 0.012,
  /** the penumbra round a sole (m for size 1): half width, how much longer than the sole, how far out it reaches,
   *  darkness; it opens by `open` times as the sole lifts */
  sole: { half: 0.062, long: 0.012, soft: 0.13, dark: 0.3, open: 0.8 },
  /** a sole of its own for those who have none from the game (townsfolk): crisp, tight; as long as the sole */
  core: { half: 0.05, soft: 0.035, dark: 0.72 },
  /** what stands on the Base's ground (street props, crates, trunks, anvils): the nearest `cap` within `reach` m, fading
   *  over the last `band`; how dark at its foot, how far out (m, more for a bigger one); footprints only up to `most` m
   *  across (houses and walls have their own) and props at least `low` m tall */
  prop: { cap: 16, reach: 14, band: 4, dark: 0.36, soft: 0.1, softPer: 0.22, most: 2.6, low: 0.15 },
  /** the occlusion under the body */
  body: {
    /** darkness standing: on the field (with the blob beneath it), in the Base, under townsfolk */
    field: 0.56,
    yard: 0.26,
    folk: 0.34,
    /** half length along the facing and the least half width (m for size 1); the width grows with the stance */
    long: 0.2,
    half: 0.17,
    /** across the feet: half their spread plus this much */
    beside: 0.08,
    /** how far out it fades (m for size 1) */
    soft: 0.22,
    /** gone at this height over the ground (m): a flight shades the ground under it a long way down */
    gone: 4.5,
    /** at `gone` it would be this many times as wide */
    grow: 1.25,
    /** round by this height (m): in the air the stance no longer shapes it */
    round: 0.7,
    /** the radius it rounds to (m for size 1) */
    radius: 0.28,
  },
} as const

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Bodies drawn at this quality; `drawn`: whether the sun's shadow map is drawn now. */
export function budgetFor(quality: string, drawn: boolean): number {
  if (!drawn) return SHADE.budget.low
  const n = SHADE.budget[quality]
  return n === undefined ? SHADE.budget.medium : n
}

/** 1 near the eye .. 0 at `reach` (`d2`: squared distance on the ground, m²). */
export function reachFade(d2: number): number {
  const r = SHADE.reach
  if (d2 >= r * r) return 0
  return clamp01((r - Math.sqrt(d2)) / SHADE.band)
}

/** How far the lowest point of a sole is over the ground (m, never under 0), from how far its heel and its toes are
 *  lifted off a flat stance (m). */
export function soleLift(heel: number, toe: number): number {
  const low = heel < toe ? heel : toe
  return low > 0 ? low : 0
}

/** The lift of the heel and the toes off a flat stance (m) from the ankle's and the ball joint's heights over the ground,
 *  for a fighter of `size` (the joints' heights on a flat sole are `GROUNDING`'s). */
export function heelLift(ankleGap: number, size: number): number {
  return ankleGap - GROUNDING.ankle * size
}
export function toeLift(ballGap: number, size: number): number {
  return ballGap - GROUNDING.ball * size
}

/** How firmly a part of the sole presses (1 down .. 0 lifted `GROUNDING.boot.gone` m). */
export { pressure }

export interface BodyLook {
  /** darkness in the middle */
  dark: number
  /** half width across the facing, half length along it, how far out it fades (m) */
  half: number
  long: number
  soft: number
}

/**
 * The shade under a body of `size` whose lowest sole is `h` m over the ground. `spread`: how far apart the feet are (m);
 * `standing`: its darkness on the ground. Writes `out`.
 */
export function bodyLook(h: number, size: number, spread: number, standing: number, out: BodyLook): BodyLook {
  const B = SHADE.body
  const up = h > 0 ? h : 0
  const k = clamp01(1 - up / B.gone)
  const grow = 1 + (B.grow - 1) * (1 - k)
  const round = clamp01(up / B.round)
  const across = Math.max(B.half * size, spread * 0.5 + B.beside * size)
  const r = B.radius * size
  out.half = (across + (r - across) * round) * grow
  out.long = (B.long * size + (r - B.long * size) * round) * grow
  out.soft = B.soft * size * (1 + 1.6 * (1 - k))
  // the wider it spreads the less of the sky it takes from any one spot
  out.dark = (standing * k * k) / grow
  return out
}

/** The centre darkness of the game's own disc under a fighter (blob-shadows.ts, sun-shadow.ts `blobLook`), without the
 *  object `blobLook` makes. `contact`: a shadow map is drawn, so it is the small one. */
export function blobDark(h: number, contact: boolean): number {
  const fade = contact ? SUN_SHADOW.contact.fadeHeight : SUN_SHADOW.blob.fadeHeight
  const k = clamp01(1 - (h > 0 ? h : 0) / fade)
  return (contact ? SUN_SHADOW.contact.alpha : SUN_SHADOW.blob.alpha) * k * k
}

/** What to lay over `under` (already dark) so that both together are `target`: blending is dst x (1 - a). */
export function overUnder(target: number, under: number): number {
  if (under >= target) return 0
  return clamp01(1 - (1 - target) / (1 - under))
}
