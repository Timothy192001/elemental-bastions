// Pure smoothness rules (Tim, 10 Dec: "the characters are looking slightly clanky ... make it really smooth").
// Bots face their target in one step when they strike or cast (their `yaw` is the aim), so drawing the body at
// that yaw made it snap round. The body is drawn at a facing that eases after it instead (`Fighter.drawYaw`);
// aim and hits still use the real yaw.

/** How fast the drawn facing catches up, per second (exponential; 12 = most of the way in ~0.2 s). */
export const YAW_EASE = { player: 26, bot: 12 }

/** Wrap an angle to -PI..PI. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/** The drawn facing `cur` one step of `dt` seconds closer to `want`, the short way round. */
export function easeYaw(cur: number, want: number, dt: number, rate: number): number {
  if (!(dt > 0)) return cur
  const d = wrapAngle(want - cur)
  if (Math.abs(d) < 1e-4) return want
  return wrapAngle(cur + d * (1 - Math.exp(-rate * dt)))
}

/**
 * How often (s) a full captain's animation is stepped at distance `d` m from the camera: every frame close by,
 * then 30 and 20 times a second (was 12, which read as stepping), 6 out of view.
 */
export function animInterval(d: number, seen: boolean): number {
  if (!seen) return 1 / 6
  return d < 22 ? 0 : d < 40 ? 1 / 30 : 1 / 20
}
