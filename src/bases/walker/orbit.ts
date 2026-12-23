// The camera behind a base walker (pure). It turns with the drag, looks at the walker's chest, comes in before a wall
// gets between them and drifts out again after it. Angles are the game's: yaw 0 looks along +Z, turning right lowers it.
import { lookStep } from '../../game/camera.ts'
import { wrapAngle } from '../../game/smooth.ts'
import { castLine, type Shape } from './collide.ts'

export const ORBIT = {
  /** radians a pixel of drag (as in a match) */
  yawRate: 0.0026,
  pitchRate: 0.0022,
  /** how far down it may look (radians, + = from above) */
  pitchMin: 0.08,
  pitchMax: 1.05,
  pitch: 0.32,
  /** metres from the walker, and per notch-pixel of the wheel */
  dist: 5.6,
  distMin: 2.6,
  distMax: 10,
  wheelRate: 0.006,
  /** it looks at this height over the walker's feet (m) */
  aim: 1.45,
  /** the camera's own size, the nearest it comes, and how fast it goes back out (m, m, m/s) */
  pad: 0.3,
  near: 0.5,
  out: 3.5,
} as const

export interface Orbit {
  yaw: number
  pitch: number
  /** the distance asked for, and the one the walls allow now */
  dist: number
  reach: number
  /** what is still to be turned of the drag so far */
  leftYaw: number
  leftPitch: number
}

export interface CameraSpot {
  x: number
  y: number
  z: number
  aimX: number
  aimY: number
  aimZ: number
}

export function makeOrbit(yaw = 0): Orbit {
  return { yaw, pitch: ORBIT.pitch, dist: ORBIT.dist, reach: ORBIT.dist, leftYaw: 0, leftPitch: 0 }
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

/** One frame of looking: `dx, dy` pixels of drag (right, down), `wheel` pixels of wheel. */
export function turnOrbit(o: Orbit, dx: number, dy: number, wheel: number, dt: number): void {
  o.leftYaw -= dx * ORBIT.yawRate
  o.leftPitch += dy * ORBIT.pitchRate
  const yaw = lookStep(o.leftYaw, dt)
  const pitch = lookStep(o.leftPitch, dt)
  o.leftYaw -= yaw
  o.leftPitch -= pitch
  o.yaw = wrapAngle(o.yaw + yaw)
  o.pitch = clamp(o.pitch + pitch, ORBIT.pitchMin, ORBIT.pitchMax)
  o.dist = clamp(o.dist + wheel * ORBIT.wheelRate, ORBIT.distMin, ORBIT.distMax)
}

/** Fits the distance to the walls behind the walker: in at once, out again gently. */
export function fitOrbit(o: Orbit, shapes: readonly Shape[], x: number, z: number, dt: number): void {
  const bx = -Math.sin(o.yaw)
  const bz = -Math.cos(o.yaw)
  const flat = Math.cos(o.pitch)
  const rise = Math.tan(o.pitch)
  const most = o.dist * flat + ORBIT.pad
  let free = most
  // the middle of the picture and both its sides
  for (const side of [0, -ORBIT.pad, ORBIT.pad]) free = Math.min(free, castLine(shapes, x + bz * side, z - bx * side, bx, bz, most, ORBIT.aim, rise))
  const room = Math.max(ORBIT.near, (free - ORBIT.pad) / flat)
  o.reach = Math.min(room, o.dist, o.reach + ORBIT.out * Math.max(0, dt))
}

/** Where the camera stands and what it looks at, for a walker whose feet are at `x, y, z`. */
export function orbitSpot(o: Orbit, x: number, y: number, z: number): CameraSpot {
  const flat = Math.cos(o.pitch) * o.reach
  const aimY = y + ORBIT.aim
  return { x: x - Math.sin(o.yaw) * flat, y: aimY + Math.sin(o.pitch) * o.reach, z: z - Math.cos(o.yaw) * flat, aimX: x, aimY, aimZ: z }
}
