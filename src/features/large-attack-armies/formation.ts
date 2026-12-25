// Where a large army stands: twelve groups of five over the whole width of the field, the first four (20 soldiers) already
// from flank to flank. Pure, and every number of it.

/** Metres. `x`: across the field; `ahead`: of the squads that fight; `stand`: how far off the wall the group stops.
 *  `camp`: x and ahead before the march, for those whom the ridges at the camp's exit would hide from the hero. */
interface Post { x: number; ahead: number; stand: number; camp?: readonly [x: number, ahead: number] }

export const ARMY = {
  least: 20,
  most: 60,
  group: 5,
  /**
   * In the order they fill. The squads that fight start at x -14..14; ridges run at |x| 11..27, so nobody is posted
   * there; the middle of the road stays open in front of the hero until the last groups.
   */
  posts: [
    { x: 7.4, ahead: 13, stand: 9, camp: [6.2, 11] }, { x: -7.4, ahead: 13, stand: 9, camp: [-6.2, 11] },
    { x: 33, ahead: 8, stand: 10.5, camp: [14, 24] }, { x: -33, ahead: 8, stand: 10.5, camp: [-14, 24] },
    { x: 45, ahead: 4, stand: 11, camp: [23, 27] }, { x: -45, ahead: 4, stand: 11, camp: [-23, 27] },
    { x: 35, ahead: -5, stand: 19 }, { x: -35, ahead: -5, stand: 19 },
    { x: 0, ahead: 20, stand: 16, camp: [0, 30] }, { x: 0, ahead: -11, stand: 25 },
    { x: 47, ahead: -8, stand: 20 }, { x: -47, ahead: -8, stand: 20 },
  ] as readonly Post[],
  /** In a group: three in front, two in the gaps behind them; `loose`: how far a man stands off his place at most. */
  file: 3.4,
  rank: 3,
  loose: 0.35,
  /** The first metres of the march, over which the camp's order opens to the field's. */
  open: 14,
  /** What makes it grow: each own soldier past the `troops` every siege begins with, each tier of the base, each reserve that comes up. */
  grow: { troops: 30, soldier: 0.4, tier: 5, wave: 4 },
} as const

export interface Spot { x: number; z: number }

/** How many march. `level`: the attacked base's, 1-10 (two to a tier). */
export function armySize(troops: number, level: number, wave: number): number {
  const { grow, least, most } = ARMY
  const tier = Math.ceil(Math.max(1, level) / 2)
  const n = least + Math.max(0, troops - grow.troops) * grow.soldier + (tier - 1) * grow.tier + Math.max(0, wave) * grow.wave
  return Math.max(least, Math.min(most, Math.round(n) || least))
}

/** The place of soldier `i` in the group: right of its middle, and behind its front. */
export const fileOf = (i: number): number => (i % ARMY.group < 3 ? (i % ARMY.group) - 1 : (i % ARMY.group) - 3.5) * ARMY.file
export const rankOf = (i: number): number => (i % ARMY.group < 3 ? 0 : ARMY.rank)
export const groupOf = (i: number): number => Math.floor(i / ARMY.group)

/** How far group `g` has gone from the camp's order (0) to the field's (1) when the squads have marched `gone` metres. */
const opened = (gone: number): number => Math.max(0, Math.min(1, gone / ARMY.open))

/** Where across the field the middle of group `g` is. */
export function acrossOf(g: number, gone: number): number {
  const p = ARMY.posts[g]
  return p.camp ? p.camp[0] + (p.x - p.camp[0]) * opened(gone) : p.x
}

/** How far forward group `g` stands with the fighting squads at `front` and the wall's face at `face`; never past `stop`. */
export function frontOf(g: number, gone: number, front: number, face: number, stop = Infinity): number {
  const p = ARMY.posts[g]
  const ahead = p.camp ? p.camp[1] + (p.ahead - p.camp[1]) * opened(gone) : p.ahead
  return Math.min(front + ahead, face - p.stand, stop)
}
