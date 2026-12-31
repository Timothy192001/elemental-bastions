// Which of the fire bowls round the duel ring are left out of the picture. Pure: no Three.js, no page.
//
// They stand a step outside the ring, so with the hero's back to it the camera stands among them: a bowl is then as large as a
// third of the picture, and its fire so near to the eye that the glow bleaches everything else.

export const ASIDE = {
  /** a bowl goes only while it is nearer to the eye than the hero: gone up to the first share of that way, whole from the second */
  along: [0.82, 1],
  /** gone this near (m) to the line from the eye to the hero, whole from the second on */
  side: [1.6, 2.8],
  /** and wherever it stands, this near (m) to the eye itself */
  near: [4.4, 5.8],
} as const

const ramp = (a: number, b: number, v: number): number => {
  const u = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** How much of the bowl at (x, z) is left out for the eye at (ex, ez) and the hero at (hx, hz): 0..1. Seen from above: how high
 *  the eye is makes no difference. `cut.ts` says the same to the graphics card. */
export function aside(ex: number, ez: number, hx: number, hz: number, x: number, z: number): number {
  const dx = hx - ex
  const dz = hz - ez
  const len = Math.max(1e-3, Math.sqrt(dx * dx + dz * dz))
  const bx = x - ex
  const bz = z - ez
  const past = Math.abs(bx * dz - bz * dx) / len
  const off = Math.sqrt(bx * bx + bz * bz)
  const by = Math.max(1 - ramp(ASIDE.side[0], ASIDE.side[1], past), 1 - ramp(ASIDE.near[0], ASIDE.near[1], off))
  return by * (1 - ramp(ASIDE.along[0], ASIDE.along[1], (bx * dx + bz * dz) / (len * len)))
}
