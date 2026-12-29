// Where a hero who fell while attacking a base comes back to: behind their own squad, on the last ground that is safe. Pure,
// and every number of it. World metres: the wall is towards +z, the attackers' camp towards -z.
import { acrossAt, roadAt, type RoadId, type Roads, type Spot } from '../siege-field-army/rules.ts'

export const RETURN = {
  /** So far behind the middle of the squad (m): its last row stands about three metres back. */
  behind: 7,
  /** No enemy soldier or champion nearer than this (m): time to look round before the first blow. */
  foes: 15,
  /** And so far out of the reach of every turret that still stands, and of every trap (m): what they throw up lands wide. */
  reach: 6,
  /** Room round the hero (m). */
  room: 0.9,
  /** How finely the road is looked over, and how far off its middle (m). */
  step: 1.5,
  aside: [0, 2.4, -2.4, 4.8, -4.8],
  /** Less than this nearer to the front (m) is not worth another place than the camp's. */
  worth: 8,
} as const

/** A turret or a trap, and how far it reaches. */
export interface Danger extends Spot { range: number }
export interface Solid extends Spot { r: number }
export interface Place extends Spot { yaw: number; road: RoadId }

/** The squad they fought beside: the nearest to where they fell. */
export function nearestSquad(fell: Spot, squads: Iterable<Spot>): Spot | null {
  let best: Spot | null = null
  let near = Infinity
  for (const s of squads) {
    const d = (s.x - fell.x) ** 2 + (s.z - fell.z) ** 2
    if (d < near) {
      near = d
      best = s
    }
  }
  return best
}

const clear = (x: number, z: number, room: number, of: readonly (Spot & { r?: number; range?: number })[]): boolean =>
  of.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 >= (room + (o.r ?? o.range ?? 0)) ** 2)

/**
 * Down the squad's road from just behind it towards the camp, the first place that is safe and free. Never further on than
 * where the hero fell: going down gains nobody any ground. Null: the camp, as the siege has it.
 */
export function wayBack(fell: Spot, squad: Spot | null, roads: Roads, foes: readonly Spot[], dangers: readonly Danger[], solids: readonly Solid[], camp: Spot): Place | null {
  if (!squad) return null
  const road = roadAt(squad.x, squad.z, roads)
  const { line } = roads[road]
  for (let z = Math.min(squad.z - RETURN.behind, fell.z); z >= camp.z + RETURN.worth; z -= RETURN.step) {
    const mid = acrossAt(line, z)
    for (const side of RETURN.aside) {
      const x = mid + side
      if (!clear(x, z, RETURN.foes, foes) || !clear(x, z, RETURN.reach, dangers) || !clear(x, z, RETURN.room, solids)) continue
      return { x, z, yaw: Math.atan2(squad.x - x, squad.z - z), road }
    }
  }
  return null
}

export const WORDS = {
  fell: 'You fell. Your squads fight on.',
  squad: (road: string): string => `Back behind your squad on the ${road}.`,
  camp: 'Back at the camp.',
  gate: 'Back behind your gate.',
  breach: 'Back at the breach.',
} as const
