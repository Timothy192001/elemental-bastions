// What a light on a soldier (a blow, fire, frost) does to what they wear: every number, and the sum the shader makes. Pure.
/** red, green, blue (linear) */
export type Vec3 = readonly [number, number, number]

export const LIT = {
  /** The light's strength falls on the cloth: this much of it in the cloth's own colour ... */
  lift: 2.1,
  /** ... of which this share is tinted by the light ... */
  tint: 0.45,
  /** ... on no less than this (linear), or nobody would see a blow land on black cloth. */
  least: 0.04,
  /** Cloth that is pale already takes less of it, or its folds would bleach: divided by 1 + this much of its brightest channel. */
  pale: 2,
  /** An edge of the light itself round the body: how strong, how thin. */
  edge: 1.5,
  edgePow: 2.4,
} as const

/** The Hollow Legion's own glow (`LEGION.glow`: violet, more red than green) is a part of how they look, and stays. */
export const legions = (legion: number, r: number, g: number, b: number): boolean => legion > 0 && b > r && r > g

/** What is added to a spot whose cloth is `own` (linear) and which faces the camera this much (0 its edge, 1 straight on). */
export function lit(own: Vec3, light: Vec3, facing: number): Vec3 {
  const k = Math.max(light[0], light[1], light[2])
  const edge = Math.pow(1 - Math.max(0, Math.min(1, facing)), LIT.edgePow) * LIT.edge
  const less = LIT.lift / (1 + LIT.pale * Math.max(own[0], own[1], own[2]))
  const one = (i: 0 | 1 | 2): number => Math.max(own[i], LIT.least) * (k + (light[i] - k) * LIT.tint) * less + light[i] * edge
  return [one(0), one(1), one(2)]
}
