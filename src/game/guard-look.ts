// The element guard (Tim 14 Dec: "when you block ... a rock wall comes out or a fire wall or water wall or air
// wall for each element"), pure: how the wall in front of a blocking fighter rises, sits and falls. The block
// itself is guard.ts; this is only what it looks like. Drawn by guard-wall.ts.

export const GUARD_LOOK = {
  /** metres in front of the body, the arc's width (radians), the wall's height */
  reach: 0.95,
  arc: 1.9,
  height: 1.85,
  /** seconds to rise when the guard goes up, and to fall when it comes down */
  rise: 0.12,
  fall: 0.22,
  /** Earth: rock slabs across the arc */
  slabs: 3,
  /** a blow on the wall flashes it this long; a parry flashes it brighter */
  flash: 0.3,
  parry: 1.8,
  /** walls drawn at once (nearest the camera first), and how far away they are still drawn */
  most: 6,
  far: 45,
} as const

/** The wall's height share after `dt` seconds with the guard up or down (rises fast, falls a little slower). */
export function guardLevel(prev: number, up: boolean, dt: number): number {
  const G = GUARD_LOOK
  return up ? Math.min(1, prev + dt / G.rise) : Math.max(0, prev - dt / G.fall)
}

/**
 * Earth slab i of n across the arc in front: its spot in the fighter's frame (x right, z ahead) and its turn.
 * `reach` m out (wider slabs stand further out, so they overlap no more than the usual ones).
 */
export function slabSpot(i: number, n: number = GUARD_LOOK.slabs, reach: number = GUARD_LOOK.reach): { x: number; z: number; yaw: number } {
  const G = GUARD_LOOK
  const a = n > 1 ? (i / (n - 1) - 0.5) * G.arc * 0.8 : 0
  return { x: Math.sin(a) * reach, z: Math.cos(a) * reach, yaw: a }
}

/** How far slab i is out of the ground at a wall level: the middle first, the sides a moment later; eased. */
export function slabRise(level: number, i: number, n: number = GUARD_LOOK.slabs): number {
  const mid = (n - 1) / 2
  const lag = n > 1 ? Math.abs(i - mid) / mid * 0.25 : 0
  const u = Math.max(0, Math.min(1, (level - lag) / (1 - lag)))
  return 1 - (1 - u) * (1 - u) * (1 - u)
}

/** The flash on the wall `since` seconds after a blow (1 at the blow, gone after `flash`); a parry is brighter. */
export function guardFlash(since: number, parried: boolean): number {
  const G = GUARD_LOOK
  if (since < 0 || since >= G.flash) return 0
  return (1 - since / G.flash) * (parried ? G.parry : 1)
}
