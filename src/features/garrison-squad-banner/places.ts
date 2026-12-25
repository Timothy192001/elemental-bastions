// Where the squads' standards stand in the city and where the camera looks from (pure). The same spots serve the outpost,
// the Giant City and the yard that is held in "Defend": clear of streets, doors, people and plots for every faction (tested).
import { SQUADS, type SquadId } from './rules.ts'

export interface Stand { squad: SquadId; x: number; z: number; yaw: number }

/** Half the side of a standard's foot, solid to whoever walks there (m). */
export const FOOT = 0.3

const pair = (squad: SquadId, x: number, z: number, to: number): Stand[] =>
  [-1, 1].map((side) => ({ squad, x: side * x, z, yaw: Math.atan2(-side * x, to - z) }))

export const STANDS: readonly Stand[] = [
  ...pair('gate', 6.5, 25, 17),
  ...pair('wall', 12.5, 25, 15),
  // on the avenue, before the streets to the yard and the arena
  ...pair('yard', 9, -11, -17),
]

export const columnOf = (squad: SquadId): number => SQUADS.findIndex((s) => s.id === squad)

type Point = [x: number, y: number, z: number]

/** Where the camera stands to show a squad's standard, and what it looks at: past it on the side the panel lies, which is
 *  the right, or the bottom when the picture is upright. */
export function shotOf(squad: SquadId, upright: boolean): { from: Point; to: Point } {
  const s = STANDS.find((o) => o.squad === squad && o.x < 0)!
  const [fx, fz] = [Math.sin(s.yaw), Math.cos(s.yaw)]
  const far = upright ? 6.6 : 5.6
  const from: Point = [s.x + fx * far, 2.7, s.z + fz * far]
  if (upright) return { from, to: [s.x, 0.7, s.z] }
  // (looking along (-fx, -fz), right is (fz, -fx))
  return { from, to: [s.x + fz * 1.5, 2.3, s.z - fx * 1.5] }
}
