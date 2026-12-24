// Where the drills happen in a base (pure): the middle training dummy is the door, its neighbours are the ability
// targets, and the open ground of the yard is where the flips land.
import { zoneOf, type BaseLayout } from '../../layout/index.ts'
import type { InteractionPoint } from '../../walker/index.ts'

export const DRILL_ZONE = 'training-drills'
export const DRILL_LABEL = 'Practice drills'

export interface Place {
  x: number
  z: number
  /** the way it faces (0 = +Z) */
  yaw: number
}

export interface YardSpots {
  door: Place
  /** the dummies, from the hero's left to their right */
  dummies: readonly { x: number; z: number }[]
  /** where the hero stands for the combo, the abilities and the flips */
  combo: Place
  abilities: Place
  flips: Place
}

/** Arm's reach from the middle of a dummy, and the way back from it for the abilities and the flips (m). */
const STAND = { combo: 1.35, abilities: 7, flips: 6.5 } as const

/** Null for a base without a training ground's dummies. */
export function yardSpots(layout: BaseLayout): YardSpots | null {
  const dummies = layout.solids.filter((s) => s.id.startsWith('dummy-')).map((s) => ({
    x: s.area.reduce((n, p) => n + p.x, 0) / s.area.length, z: s.area.reduce((n, p) => n + p.z, 0) / s.area.length,
  }))
  if (!dummies.length) return null
  dummies.sort((a, b) => a.z - b.z)
  const mid = dummies[Math.floor(dummies.length / 2)]
  const door = layout.interactions.filter((p) => p.zone === 'training-ground').sort((a, b) => Math.hypot(a.x - mid.x, a.z - mid.z) - Math.hypot(b.x - mid.x, b.z - mid.z))[0]
  if (!door) return null
  const yaw = Math.atan2(mid.x - door.x, mid.z - door.z)
  const back = (m: number): Place => ({ x: mid.x - Math.sin(yaw) * m, z: mid.z - Math.cos(yaw) * m, yaw })
  // (facing them, a hero's left is +X turned by the yaw)
  const left = (p: { x: number; z: number }): number => (p.x - mid.x) * Math.cos(yaw) - (p.z - mid.z) * Math.sin(yaw)
  dummies.sort((a, b) => left(b) - left(a))
  const { bounds } = zoneOf(layout, 'training-ground')
  const inside = (p: Place): Place => ({ ...p, x: Math.min(bounds.maxX - 2, Math.max(bounds.minX + 2, p.x)), z: Math.min(bounds.maxZ - 2, Math.max(bounds.minZ + 2, p.z)) })
  return { door: { x: door.x, z: door.z, yaw }, dummies, combo: back(STAND.combo), abilities: inside(back(STAND.abilities)), flips: inside(back(STAND.flips)) }
}

/** A base's prompts with the drills at the middle dummy; the others keep what they had (Train Army). */
export function withDrillPoint(points: readonly InteractionPoint[], layout: BaseLayout): InteractionPoint[] {
  const at = yardSpots(layout)?.door
  if (!at) return [...points]
  return [
    { zoneId: DRILL_ZONE, label: DRILL_LABEL, x: at.x, z: at.z },
    ...points.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) > 0.1),
  ]
}
