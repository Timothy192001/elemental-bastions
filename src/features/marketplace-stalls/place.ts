// Where the stall stands and how one gets to it (pure). East of the plaza (the map's east is -x) both the Military Outpost
// and the Giant City leave 3 m free round this spot in all four factions' cities, off the townsfolk's ways, the building
// plots, the doors and what other features have put up (tested).
import type { InteractionPoint, PolyCollider } from '../../bases/walker/index.ts'

/** `yaw`: it faces the plaza, +x. */
export const SPOT = { x: -14, z: 0, yaw: Math.PI / 2 } as const
export const ZONE = 'daily-stall'
/** What it covers, in its own metres (+z faces the buyer). */
export const FOOT = { wide: 2.75, back: 1.45, front: 1.2 } as const

const [S, C] = [Math.sin(SPOT.yaw), Math.cos(SPOT.yaw)]
/** The stall's own metres to the city's. */
export const toCity = (x: number, z: number): readonly [number, number] => [SPOT.x + x * C + z * S, SPOT.z - x * S + z * C]

export const SOLID: PolyCollider = {
  kind: 'poly', height: 3.4,
  points: ([[-FOOT.wide, -FOOT.back], [FOOT.wide, -FOOT.back], [FOOT.wide, FOOT.front], [-FOOT.wide, FOOT.front]] as const).map(([x, z]) => toCity(x, z)),
}

const [px, pz] = toCity(0, 2)
export const PROMPT: InteractionPoint = { zoneId: ZONE, label: 'Daily Stall', x: px, z: pz, range: 2.2 }

type V3 = [number, number, number]
/** The camera at the counter: the wares left of the sheet, or above it when the page is upright. */
export function counterShot(upright: boolean): { from: V3; to: V3 } {
  const [fx, fz] = toCity(0, upright ? 7.7 : 6.1)
  const [tx, tz] = toCity(upright ? 0 : 2.35, 0)
  return upright ? { from: [fx, 2.5, fz], to: [tx, -1.7, tz] } : { from: [fx, 2.15, fz], to: [tx, 1.55, tz] }
}
