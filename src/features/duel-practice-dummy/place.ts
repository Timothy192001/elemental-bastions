// Where the practice dummy stands in the Training Yard, where its fighter stands, and the camera over their shoulder
// (pure). Both the Military Outpost and the Giant City leave 3 m free round it in all four factions' cities, clear of the
// yard's own dummies, the drill rows and their prompts (tested).
import type { InteractionPoint, PolyCollider } from '../../bases/walker/index.ts'

/** `yaw`: it faces the plaza, -x. */
export const SPOT = { x: 23.6, z: -15.4, yaw: -Math.PI / 2 } as const
export const ZONE = 'practice-dummy'
/** Its foot's radius, and how far from its middle the fighter stands (m). */
export const FOOT = 0.5
export const GAP = 1.3

export const STAND = { x: SPOT.x - GAP, z: SPOT.z, yaw: Math.PI / 2 } as const

export const SOLID: PolyCollider = {
  kind: 'poly', height: 2,
  points: Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    return [SPOT.x + Math.sin(a) * FOOT, SPOT.z + Math.cos(a) * FOOT] as const
  }),
}

export const PROMPT: InteractionPoint = { zoneId: ZONE, label: 'Practice Dummy', x: SPOT.x, z: SPOT.z, range: 2.3 }

type V3 = [number, number, number]
/** The camera of a bout. The city draws its picture a sixth lower than it is aimed, which leaves the board the top. Upright the picture is narrow: from further back. */
export function boutShot(upright: boolean): { from: V3; to: V3 } {
  return upright
    ? { from: [SPOT.x - 4.4, 2.3, SPOT.z + 3.2], to: [SPOT.x - 0.65, 0.85, SPOT.z] }
    : { from: [SPOT.x - 3, 1.75, SPOT.z + 2.8], to: [SPOT.x - 0.6, 1.02, SPOT.z] }
}
