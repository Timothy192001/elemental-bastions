// What the map, the strip and the markers decide (pure: no DOM, no three.js).
import { wrapAngle } from '../../../game/smooth.ts'
import { clamp } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'

/** One group of attackers on its way. */
export interface Wave extends Point {
  /** Soldiers in it (left out: 1). */
  count?: number
}

export interface SiegeSight {
  waves: readonly Wave[]
  /** Walls or gates that are down, or being broken right now. */
  breaches: readonly Point[]
}

/** Where a plan stands in the world: its own (0, 0) there, turned by `yaw`. */
export interface Origin extends Point {
  y: number
  yaw: number
}

/** A world point in the plan's own frame. */
export function toPlan(o: Origin, x: number, z: number): Point {
  const s = Math.sin(o.yaw)
  const c = Math.cos(o.yaw)
  const dx = x - o.x
  const dz = z - o.z
  return { x: c * dx - s * dz, z: s * dx + c * dz }
}

// ---------- the map ----------

export const MAP = {
  /** Metres from the middle to the rim: all of a small city from its plaza, a district or two of a giant one. In a siege
   *  it shows this much more, for the field before the walls. */
  share: 1.14, near: 42, far: 72, siege: 1.4,
  size: 136, phone: 96, tiny: 84,
  /** The most pings at once, the nearest first, and seconds from ring to ring. */
  pings: 12, every: 1.5,
  /** Attackers this near one another are one ping (m). */
  group: 9,
  hz: 30,
  /** The rate at which it zooms out for a siege (1/s). */
  zoom: 4,
} as const

export const mapRange = (half: number): number => clamp(half * MAP.share, MAP.near, MAP.far)

/** The map's width in CSS px for the page it lies on. */
export function mapSize(width: number, height: number, touch: boolean): number {
  const least = Math.min(width, height)
  return least < 360 ? MAP.tiny : touch || least <= 500 ? MAP.phone : MAP.size
}

/** Single soldiers as a few waves; a new array each time, so ask a few times a second. */
export function groupWaves(foes: Iterable<Point>, radius: number = MAP.group): Wave[] {
  const out: { x: number; z: number; count: number }[] = []
  for (const f of foes) {
    let best: (typeof out)[number] | null = null
    let bestD = radius
    for (const g of out) {
      const d = Math.hypot(g.x - f.x, g.z - f.z)
      if (d <= bestD) [best, bestD] = [g, d]
    }
    if (!best) out.push({ x: f.x, z: f.z, count: 1 })
    else {
      best.count++
      best.x += (f.x - best.x) / best.count
      best.z += (f.z - best.z) / best.count
    }
  }
  return out
}

/** The nearest first, no more than the map can show. */
export function nearestWaves(waves: readonly Wave[], x: number, z: number): readonly Wave[] {
  if (waves.length <= MAP.pings) return waves
  const d = (w: Wave): number => Math.hypot(w.x - x, w.z - z)
  return [...waves].sort((a, b) => d(a) - d(b)).slice(0, MAP.pings)
}

// ---------- the compass ----------

export const COMPASS = {
  /** Half of what the strip shows (radians), and between two ticks. */
  half: Math.PI / 3,
  tick: Math.PI / 12,
} as const

/** The yaw from one point to another. */
export const bearing = (from: Point, to: Point): number => Math.atan2(to.x - from.x, to.z - from.z)

/** How far to turn right to face `yaw` (negative: left). */
export const turnTo = (camYaw: number, yaw: number): number => wrapAngle(camYaw - yaw)

/** Where a bearing lies on the strip, -1 (left end) to 1; `off` when it is past the end. */
export function onStrip(camYaw: number, yaw: number): { at: number; off: boolean } {
  const t = turnTo(camYaw, yaw) / COMPASS.half
  return { at: clamp(t, -1, 1), off: Math.abs(t) > 1 }
}

export interface Heading extends Point {
  breach: boolean
  distance: number
}

/** What the strip points at: the nearest open breach of a siege, else the War Gate. */
export function headingFor(at: Point, warGate: Point, siege: SiegeSight | null): Heading {
  let to = warGate
  let distance = Infinity
  for (const b of siege?.breaches ?? []) {
    const d = Math.hypot(b.x - at.x, b.z - at.z)
    if (d < distance) [to, distance] = [b, d]
  }
  const breach = distance < Infinity
  return { x: to.x, z: to.z, breach, distance: breach ? distance : Math.hypot(to.x - at.x, to.z - at.z) }
}

// ---------- the markers over the stations ----------

export const WAYPOINT = {
  /** Over the floor (m). */
  height: 3.5,
  bob: 0.1,
  /** Gone at `gone` metres (a station's own prompt shows from 4.5), whole from `whole` on. */
  gone: 5, whole: 11,
  /** Fainter with distance, down to `faint`. */
  dimFrom: 40, dimTo: 100, faint: 0.6,
  /** How much still shows through a building. */
  behind: 0.22,
  /** Across (m): real near by, held to a share of the distance further off. */
  size: 0.9, perMetre: 0.046, most: 3,
  /** The rate at which a marker comes and goes (1/s). */
  ease: 7,
} as const

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export function waypointAlpha(distance: number): number {
  const W = WAYPOINT
  return smooth(W.gone, W.whole, distance) * (1 - (1 - W.faint) * smooth(W.dimFrom, W.dimTo, distance))
}

export const waypointSize = (distance: number): number => clamp(distance * WAYPOINT.perMetre, WAYPOINT.size, WAYPOINT.most)

/** In a siege only the ways to the fight are marked. */
export const inSiege = (kind: string): boolean => kind === 'war-gate' || kind === 'ramparts'
