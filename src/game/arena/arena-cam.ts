// Arena Duel camera (pure): behind and above the player, high, looking down, wide, with the rival kept in frame.
// The look of the reference clip: a third-person camera that tracks the opponent instead of the mouse.
export const ARENA_CAM = {
  /** pitch above the horizon (rad) and distance behind the player (m), before the foe pushes it out */
  pitch: 0.46,
  dist: 7.4,
  /** extra field of view (degrees) on top of the usual 58 */
  fovAdd: 12,
  /** the camera swings behind the player toward the foe at this rate (per second) */
  swing: 5,
  /** share of the way from the player to the foe the aim sits at, and the farthest the aim moves (m) */
  aimShare: 0.4,
  aimMax: 9,
  /** more distance per metre between the two fighters, at most */
  perM: 0.22,
  maxExtra: 6,
  /** look-around by hand (mouse / look pad) pauses the swing for this many seconds */
  handPause: 1.4,
} as const

/** Yaw that puts the foe straight ahead (the game's yaw 0 faces +Z). */
export function yawToward(px: number, pz: number, fx: number, fz: number): number {
  return Math.atan2(fx - px, fz - pz)
}

/** Shortest turn from `a` to `b`, eased by `rate` over `dt`. */
export function swingYaw(a: number, b: number, dt: number, rate: number = ARENA_CAM.swing): number {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * (1 - Math.exp(-rate * dt))
}

/** Extra camera distance and the aim's shift (world x, z from the player) for a foe at (dx, dz). */
export function frameFoe(dx: number, dz: number): { extra: number; shiftX: number; shiftZ: number } {
  const d = Math.hypot(dx, dz)
  const k = d > 0 ? Math.min(ARENA_CAM.aimShare * d, ARENA_CAM.aimMax) / d : 0
  return { extra: Math.min(ARENA_CAM.maxExtra, d * ARENA_CAM.perM), shiftX: dx * k, shiftZ: dz * k }
}
