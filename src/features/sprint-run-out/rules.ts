// How somebody at home comes to rest out of a sprint (pure: no page, no three.js). Nothing in here is made anew in a frame.

export const RUN_OUT = {
  /** From here on the game's own stop takes over (m/s; the walk is 1.60, so a walk stops as it always has). Slower than this
   *  the planted boot is let go of too soon and glides along; the numbers are in README.md. */
  from: 2.8,
  /** a stick nearer to its middle than this is let go of */
  stick: 0.05,
} as const

export interface Hands { moveX: number; moveY: number }

/**
 * Nobody pushes the stick and the body still runs at (vx, vz): writes to `hands` the push, seen from the camera, that takes
 * `less` off its speed in this frame. `pace` is what a full stick asks for (all m/s). False: left alone, for they steer, or
 * do not run.
 */
export function runOut(hands: Hands, vx: number, vz: number, pace: number, camYaw: number, less: number): boolean {
  const { moveX: x, moveY: y } = hands
  if (!(less > 0) || x * x + y * y > RUN_OUT.stick * RUN_OUT.stick) return false
  const speed = Math.sqrt(vx * vx + vz * vz)
  if (!(speed > RUN_OUT.from) || !(pace > 0)) return false
  const push = Math.min(1, Math.max(0, speed - less) / pace) / speed
  const sin = Math.sin(camYaw)
  const cos = Math.cos(camYaw)
  // (`stickToWorld` of the walker, the other way round)
  hands.moveX = (vz * sin - vx * cos) * push
  hands.moveY = (vx * sin + vz * cos) * push
  return true
}
