// How a fighter belongs to the ground it stands on. Pure maths (no Three.js), tested in grounding.test.ts:
//  - the contact shadow of each boot: dark where the sole touches, heel and toe apart, opening and softening as the
//    boot lifts, with a short bridge from the boot to where the sun's shadow map begins (contact-shadow.ts draws it)
//  - the light the arena's own ground throws back up at the fighters (arena-light.ts puts it in their shaders)
//  - how far the sun's shadow has to stand off the ground on a map of a given sharpness (game.ts followSun)

export type RGB = [number, number, number]

export const GROUNDING = {
  /** the boot joints' heights over the ground while the sole is flat (m, for a fighter of size 1) */
  ankle: 0.098,
  ball: 0.025,
  boot: {
    /** half width, how far the sole goes on behind the ankle and past the ball (m) */
    half: 0.052,
    behind: 0.05,
    past: 0.085,
    /** darkness at the sole's edge; the shadow is gone out at `soft` m from it, further out as the boot lifts */
    dark: 0.86,
    soft: 0.11,
    spread: 0.2,
    /** no contact left at this lift (m) */
    gone: 0.24,
  },
  /** between the boot and the sun's shadow: how dark, half width (m), and the longest it may be (m) */
  bridge: { dark: 0.6, half: 0.05, most: 0.34 },
  /** a body part near the ground (someone knocked down, a hand on the floor): seen up to `reach` m over it */
  part: { dark: 0.74, reach: 0.5 },
} as const

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** How firmly a point of the sole presses: 1 on the ground .. 0 at `gone` m over it. */
export function pressure(lift: number): number {
  const k = clamp01(1 - Math.max(0, lift) / GROUNDING.boot.gone)
  return k * k
}

export interface BootLook {
  /** darkness under the heel and under the toes */
  heel: number
  toe: number
  /** how far out it fades (m) */
  soft: number
}

/** A boot's contact from how high its ankle and ball joints are over the ground (m). `size`: the fighter's. */
export function bootLook(ankle: number, ball: number, size: number, out: BootLook = { heel: 0, toe: 0, soft: 0 }): BootLook {
  const B = GROUNDING.boot
  const h = pressure(ankle - GROUNDING.ankle * size)
  const t = pressure(ball - GROUNDING.ball * size)
  out.heel = B.dark * h
  out.toe = B.dark * t
  out.soft = (B.soft + B.spread * (1 - Math.max(h, t))) * size
  return out
}

/**
 * How long the bridge from a boot to the sun's shadow is (m): the shadow map stands `off` m off the ground, so the
 * lowest `off` m of the boot cast nothing. `sunY`: the height part of the unit vector to the sun. 0 = none needed.
 */
export function bridgeLength(off: number, sunY: number): number {
  if (sunY <= 0.02) return 0
  const flat = Math.sqrt(Math.max(0, 1 - sunY * sunY))
  return Math.min(GROUNDING.bridge.most, (off * flat) / sunY + 0.04)
}

/** Darkness under a body part of radius `r` whose middle is `h` m over the ground. */
export function partDark(h: number, r: number): number {
  const P = GROUNDING.part
  const k = clamp01(1 - Math.max(0, h - r) / P.reach)
  return P.dark * k * k
}

/**
 * How far a surface must be moved along its normal (m) before it is looked up in the sun's shadow map: a texel and a half
 * of the map, as the sun's slant stretches it. Less than that and lit ground stripes itself; more, and shadows
 * start away from the feet that cast them. The map's own fixed slack toward the sun (`slack` m) already does part of it.
 */
export function shadowOffset(texel: number, sunY: number, slack = 0.03): number {
  const graze = Math.sqrt(Math.max(0, 1 - sunY * sunY))
  return Math.max(0.012, Math.min(0.09, 1.5 * texel * graze - slack * sunY))
}

export const BOUNCE_LIGHT = {
  /** share of the light on the ground that comes back up at the fighters, beside the fill they have already */
  share: 0.4,
  /** seconds in which it follows the player onto other ground */
  ease: 0.5,
  /** how far the reflected world under the horizon takes the arena's own colour (0..1) */
  mirror: 0.65,
} as const

const LUM = (c: Readonly<RGB>): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

/** The light the ground throws up: its colour times what falls on it (all linear). */
export function groundBounce(ground: Readonly<RGB>, sun: Readonly<RGB>, sunPower: number, sunY: number, sky: Readonly<RGB>, skyPower: number, out: RGB = [0, 0, 0]): RGB {
  const s = sunPower * Math.max(0, sunY)
  for (let i = 0; i < 3; i++) out[i] = ground[i] * (sun[i] * s + sky[i] * skyPower) * BOUNCE_LIGHT.share
  return out
}

/** `base` turned toward `hue` by `k`, as bright as it was. */
export function hueToward(base: Readonly<RGB>, hue: Readonly<RGB>, k: number): RGB {
  const s = LUM(base) / Math.max(1e-4, LUM(hue))
  return [0, 1, 2].map((i) => clamp01(base[i] + (hue[i] * s - base[i]) * k)) as RGB
}

/**
 * World metres to add to a freshly posed body. Clearances include terrain under
 * each boot. Never ease through the floor. Only filter small downward changes,
 * with at most 3 mm of lag. Airborne bodies only get penetration correction.
 */
export function soleShift(left: number, right: number, planted: boolean, previous: number, dt: number): number {
  const low = Math.min(left, right)
  if (!Number.isFinite(low)) return 0
  // Allow for the curved sole between the sampled vertices.
  const target = 0.0035 - low
  if (!planted) return Math.max(0, target)
  const drop = previous - target
  if (drop <= 0 || drop >= 0.03) return target
  return target + Math.min(0.003, drop * Math.exp(-Math.max(0, dt) / 0.04))
}
