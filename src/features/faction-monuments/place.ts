// Where a monument stands and how one gets to it (pure). The plaza's middle has its centrepiece in the Giant City and the
// market in the Military Outpost, so the monument stands on the plaza's edge, where both views of all four cities leave
// at least 3 m free round it (walls, stalls, trees, signposts, building plots, prompts and the townsfolk's ways).
import type { FactionId } from '../../bases/core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../bases/walker/index.ts'
import { BLESSINGS } from './blessings.ts'

/** `yaw`: it faces the plaza's middle (0, 2). */
export const SPOT = { x: 12.5, z: -4.5, yaw: Math.atan2(-12.5, 6.5) } as const
/** From its middle to the foot of its steps (m). */
export const REACH = 2.2
/** From its foot, how near one has to come (m). */
export const NEAR = 1.9
export const ZONE = 'faction-monument'

export function footing(height: number): PolyCollider {
  return {
    kind: 'poly', height,
    points: Array.from({ length: 8 }, (_, i) => {
      const a = SPOT.yaw + ((i + 0.5) / 8) * Math.PI * 2
      return [SPOT.x + Math.sin(a) * REACH, SPOT.z + Math.cos(a) * REACH] as const
    }),
  }
}

/** The city's own prompt at the monument. */
export function promptAt(faction: FactionId, held: FactionId | null): InteractionPoint {
  const { name, monument } = BLESSINGS[faction]
  return { zoneId: ZONE, x: SPOT.x, z: SPOT.z, range: REACH + NEAR, label: held === faction ? `Blessed: ${name}` : `${monument}: take ${name}` }
}
