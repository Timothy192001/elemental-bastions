// Where the board stands and how one gets to it (pure): on the gate road, a few steps from where one arrives. There the
// Military Outpost and the Giant City are both free in all four factions' cities, and it is off the townsfolk's ways, the
// doors, the building plots, the decorations' pads and what other features have put up (tested, and measured in the game).
import type { InteractionPoint, PolyCollider } from '../../bases/walker/index.ts'

/** `yaw`: it faces the road, -x. */
export const SPOT = { x: 7, z: 16.6, yaw: -Math.PI / 2 } as const
export const ZONE = 'chronicle-board'
/** What it covers, in its own metres (+z faces the reader). */
export const FOOT = { wide: 1.5, back: 0.5, front: 0.6 } as const

const [S, C] = [Math.sin(SPOT.yaw), Math.cos(SPOT.yaw)]
/** The board's own metres to the city's. */
export const toCity = (x: number, z: number): readonly [number, number] => [SPOT.x + x * C + z * S, SPOT.z - x * S + z * C]

export const SOLID: PolyCollider = {
  kind: 'poly', height: 2.9,
  points: ([[-FOOT.wide, -FOOT.back], [FOOT.wide, -FOOT.back], [FOOT.wide, FOOT.front], [-FOOT.wide, FOOT.front]] as const).map(([x, z]) => toCity(x, z)),
}

const [px, pz] = toCity(0, 1.4)
export const PROMPT: InteractionPoint = { zoneId: ZONE, label: 'The Chronicle', x: px, z: pz, range: 1.9 }

type V3 = [number, number, number]
/** The camera at the board: it stands left of the sheet, or above it when the page is upright. */
export function readingShot(upright: boolean): { from: V3; to: V3 } {
  const [fx, fz] = toCity(upright ? 0 : 1.8, upright ? 5.4 : 5.9)
  const [tx, tz] = toCity(upright ? 0 : 2.25, 0)
  return upright ? { from: [fx, 1.9, fz], to: [tx, -0.1, tz] } : { from: [fx, 1.75, fz], to: [tx, 1.5, tz] }
}
