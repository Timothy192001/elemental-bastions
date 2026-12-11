/** Pure wall impacts (look plan Step 45): a fighter knocked back into a wall, rock or tree hits it.
 *  The knockback's part that goes into the obstacle is what hits; it stops there instead of pushing on. */

export const IMPACT = {
  /** knockback speed into the obstacle (m/s) before it counts as a hit; full look and shake at `full` */
  minSpeed: 4.5,
  full: 13,
  /** seconds before the same fighter can hit a wall again (a body pressed to a wall only hits once) */
  cool: 0.6,
  /** the slam: stunned this long at full strength (scaled down to `stunMin` at the threshold) */
  stun: 0.45,
  stunMin: 0.2,
  /** colliders at least this wide are stone (walls, towers, big rocks): they crack; smaller ones are trunks */
  stoneFrom: 0.9,
  /** crack decal size at full strength (m) */
  crack: 1.6,
  /** dust and debris puff: particles at full strength */
  dust: 10,
  grit: 6,
  /** camera shake at full strength, only within `shakeRange` m of the camera's player */
  shake: 0.32,
  shakeRange: 14,
}

export interface WallHit {
  /** speed lost into the obstacle (m/s) */
  speed: number
  /** unit normal pointing away from the obstacle */
  nx: number
  nz: number
}

/** The hit, from the knockback before (kx, kz) and after (ox, oz) sliding along what is in the way. */
export function wallImpact(kx: number, kz: number, ox: number, oz: number): WallHit | null {
  const lx = kx - ox
  const lz = kz - oz
  const speed = Math.hypot(lx, lz)
  if (speed < IMPACT.minSpeed) return null
  return { speed, nx: -lx / speed, nz: -lz / speed }
}

/** 0 at the threshold, 1 at `IMPACT.full` and above. */
export function impactLevel(speed: number): number {
  return Math.max(0, Math.min(1, (speed - IMPACT.minSpeed) / (IMPACT.full - IMPACT.minSpeed)))
}

/** Knockback with the part going into the obstacle taken out (it stopped at the wall). */
export function stripInto(kx: number, kz: number, nx: number, nz: number): [number, number] {
  const into = kx * nx + kz * nz
  return into < 0 ? [kx - nx * into, kz - nz * into] : [kx, kz]
}

export function slamStun(level: number): number {
  return IMPACT.stunMin + (IMPACT.stun - IMPACT.stunMin) * level
}

export function shakeFor(level: number, distToCamera: number): number {
  if (distToCamera > IMPACT.shakeRange) return 0
  return IMPACT.shake * (0.4 + 0.6 * level) * (1 - distToCamera / IMPACT.shakeRange)
}
