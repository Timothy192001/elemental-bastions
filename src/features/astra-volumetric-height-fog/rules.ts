// Rolling ground fog: the numbers of the layer and the same sums the shader does, in plain TypeScript for tests and tools.
// Nothing here touches three.js; layer.ts writes these numbers into its GLSL so the two can never drift apart.

export const LOW_AIR = {
  /** No low air at all this close to the camera: both fighters and their contact shadows stay crisp. */
  clearM: 12,
  /** Past the clear zone the layer fades in over this much more path. */
  rampM: 16,
  /** At most this much path is counted, so the horizon keeps a little shape instead of a flat wall. */
  reachM: 115,
  /** The thinnest bank tops out this far above the floor; a thick billow adds up to `billowM` more. */
  ceilingM: 2.3,
  billowM: 2.5,
  /** Optical depth per metre of path through air of density 1. */
  thickness: 0.024,
  /** Density from the billow pattern: thin air between the banks, thick inside them. */
  thin: 0.4,
  thick: 1.2,
  /** Pattern size along x and z (cells per metre) and the drift (metres per second along x and z). */
  scaleX: 0.093,
  scaleZ: 0.145,
  windX: 0.64,
  windZ: 0.21,
  /** Strength in the arena (linear scene fog) and in the walkable city (exponential scene fog). */
  field: 0.78,
  city: 0.52,
  /** Looking toward the sun the banks glow in its colour: lobe sharpness, how far the colour leans, how much brighter. */
  sunLobe: 6,
  sunTint: 0.55,
  sunGlow: 0.3,
} as const

/** Density at `h` metres above the floor under a bank whose top is `top` metres up: 1 at and below the floor, 0 at the top. */
export function profile(h: number, top: number): number {
  if (h <= 0) return 1
  if (h >= top) return 0
  const u = 1 - h / top
  return u * u
}

/** The integral of `profile` from 0 to `h` (negative below the floor). */
function rising(h: number, top: number): number {
  if (h <= 0) return h
  if (h >= top) return top / 3
  const u = 1 - h / top
  return (top / 3) * (1 - u * u * u)
}

/**
 * The mean density along a straight ray from height `y0` to `y1` (metres above the floor): exact for this profile, so a
 * tower's foot sinks into the bank while its top stays clear, and a camera high above sees through a thin skin.
 */
export function share(y0: number, y1: number, top: number): number {
  const dy = y1 - y0
  if (dy > 0.01 || dy < -0.01) return (rising(y1, top) - rising(y0, top)) / dy
  return profile(y0, top)
}

/**
 * How much of the surface at `range` metres is swallowed (0..1) for a ray from the camera at height `camY` to a point at
 * `pointY` (both above the floor), under a billow `billow` (0..1) and with layer strength `power`. The shader's own sum.
 */
export function veil(camY: number, pointY: number, range: number, billow: number, power: number): number {
  const A = LOW_AIR
  if (power <= 0 || range <= A.clearM) return 0
  const path = range - A.clearM
  // the clear zone ends this far up the ray
  const startY = camY + (pointY - camY) * (A.clearM / range)
  const top = A.ceilingM + A.billowM * billow
  const along = share(startY, pointY, top) * (A.thin + (A.thick - A.thin) * billow)
  const t = Math.min(1, path / A.rampM)
  const depth = Math.min(A.reachM, path) * t * t * (3 - 2 * t)
  return power * (1 - Math.exp(-A.thickness * depth * along))
}
