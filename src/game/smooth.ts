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
/** Look plan Step 34.2: the body turns more slowly the faster it moves (sharp at a walk, wide arcs at a sprint):
 *  the ease rate falls from 1x at `slowBelow` m/s to `fastK` x at `fastAbove`. */
export const TURN_BY_SPEED = { slowBelow: 2, fastAbove: 9, fastK: 0.55 }

/** The yaw ease rate for a body moving at `speed` m/s. */
export function yawRate(base: number, speed: number): number {
  const T = TURN_BY_SPEED
  const u = Math.min(1, Math.max(0, (speed - T.slowBelow) / (T.fastAbove - T.slowBelow)))
  return base * (1 - u * (1 - T.fastK))
}

export function easeYaw(cur: number, want: number, dt: number, rate: number): number {
  if (!(dt > 0)) return cur
  const d = wrapAngle(want - cur)
  if (Math.abs(d) < 1e-4) return want
  // Limit the initial angular speed on reversals, then ease the remaining
  // angle exponentially. Integrate both parts even on a long phone frame.
  const limit = 14
  const distance = Math.abs(d)
  const arc = Math.min(distance, limit / rate)
  const cruise = (distance - arc) / limit
  const step = dt <= cruise ? limit * dt : distance - arc * Math.exp(-rate * (dt - cruise))
  return wrapAngle(cur + Math.sign(d) * step)
}

/**
 * How often (s) a full captain's animation is stepped at distance `d` m from the camera: every frame close by,
 * then 30 and 20 times a second (was 12, which read as stepping), 6 out of view.
 */
export function animInterval(d: number, seen: boolean): number {
  if (!seen) return 1 / 6
  return d < 22 ? 0 : (d < 40 ? 1 / 30 : 1 / 20) * FAR_BODIES.ease
}

/** How much slower captains past 22 m are animated: 1, or more on a phone short of time (`mobile-fps-smoothness`). */
export const FAR_BODIES = { ease: 1 }
