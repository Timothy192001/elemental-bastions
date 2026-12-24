// Directions and the map's scale (pure). Yaw is the game's: 0 looks north (+z) and turning right lowers it.
import type { Point } from '../../layout/index.ts'

const TURN = Math.PI * 2
export const wrap = (a: number): number => a - TURN * Math.floor((a + Math.PI) / TURN)

const NAMES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const

/** The yaw that looks from `a` to `b`. */
export const bearing = (a: Point, b: Point): number => Math.atan2(b.x - a.x, b.z - a.z)

/** 0..359, clockwise from north, as a compass counts. */
export const degrees = (yaw: number): number => ((Math.round((-yaw * 360) / TURN) % 360) + 360) % 360

export const directionName = (yaw: number): string => NAMES[Math.round(degrees(yaw) / 45) % 8]

/** Clockwise from straight up on a dial held in the direction of `lookYaw`. */
export const dialAngle = (lookYaw: number, yaw: number): number => wrap(lookYaw - yaw)

/** An offset over the ground as the dial shows it: right and down, in metres. */
export function toDial(dx: number, dz: number, lookYaw: number): { x: number; y: number } {
  const s = Math.sin(lookYaw)
  const c = Math.cos(lookYaw)
  return { x: dz * s - dx * c, y: -(dx * s + dz * c) }
}

export const VIEW = {
  /** Metres from the dial's middle to its rim in the smallest city, and what each further metre of city adds. */
  near: 27,
  from: 38,
  gain: 0.3,
  far: 80,
  /** How quickly the scale follows when the city grows (1/s). */
  ease: 2.2,
} as const

/** How much of a city `half` metres across the dial shows round the player. */
export function viewRadius(half: number): number {
  return Math.min(VIEW.far, VIEW.near + Math.max(0, half - VIEW.from) * VIEW.gain)
}

export function easeView(now: number, want: number, dt: number): number {
  const next = want + (now - want) * Math.exp(-VIEW.ease * Math.max(0, dt))
  return Math.abs(next - want) < 0.02 ? want : next
}

/** "8 m", "140 m": near in single metres, further off in tens. */
export function distanceText(metres: number): string {
  const m = Math.max(0, metres)
  return `${m < 100 ? Math.round(m) : Math.round(m / 10) * 10} m`
}
