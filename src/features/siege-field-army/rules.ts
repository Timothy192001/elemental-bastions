// The army a base keeps outside its walls when the player attacks it: how many, where they stand, whom they go for and when
// they give ground. Pure, and every number of it. World metres: the wall's face at `face`, the attackers come from -z.
import { clamp } from '../../bases/core/index.ts'

export type RoadId = 'left' | 'center' | 'right'
export interface Spot { x: number; z: number }
/** The three roads, camp to wall, as the siege's field has them. */
export type Roads = Readonly<Record<RoadId, { readonly line: readonly Spot[] }>>

export const FIELD_ARMY = {
  /** Soldiers in a squad; squads by the base's level (1-10): the first is what every base has. */
  size: 6,
  squads: { least: 4, most: 6, every: 3 },
  /** The first line meets the attackers past the reach of the wall's turrets, the second stands under them. */
  first: 2,
  second: 3,
  /** They are the base's levies: health and blows against a tier 1 soldier's. */
  health: 0.42,
  /** Squads of levies the player's army brings along for it, by the squads out there: they come up as others fall. */
  relief: 0.34,
  /** Nobody of theirs stands nearer to the wall than this: the gate and its crews need the room (m). */
  foot: 15,
  /** Squads side by side on one road, middle to middle (m). */
  beside: 8,
  /** They go for whoever comes this near, and no further than `leash` from their place (m). */
  notice: 17,
  leash: 15,
  /** The second line closes on the road the attackers use once they are this near to it (m). */
  shown: 38,
  /** The first line gives ground with this share of a squad left, or when the attackers are this far past it (m). */
  yields: 0.5,
  past: 9,
  /** Seconds between two looks at the field; a place that moved less than this (m) is no new order. */
  look: 0.25,
  same: 1.6,
} as const

export interface Post { road: RoadId; line: 'first' | 'second' }

/** In the order they fill: a squad on each road ahead, then the second line from the gate road outward. */
const POSTS: readonly Post[] = [
  { road: 'center', line: 'first' }, { road: 'left', line: 'first' }, { road: 'right', line: 'first' },
  { road: 'center', line: 'second' }, { road: 'left', line: 'second' }, { road: 'right', line: 'second' },
]

/** The posts that are manned for a base of this level. */
export function postsFor(level: number): readonly Post[] {
  const { least, most, every } = FIELD_ARMY.squads
  const n = least + Math.floor((clamp(Math.round(level) || 1, 1, 10) - 1) / every)
  return POSTS.slice(0, Math.min(most, n))
}

/** Where a post is on the field. */
export function placeOf(post: Post, roads: Roads, face: number): Spot {
  const p = roads[post.road].line[FIELD_ARMY[post.line]]
  return { x: p.x, z: Math.min(p.z, face - FIELD_ARMY.foot) }
}

/** The road whose way at this depth is nearest. */
export function roadAt(x: number, z: number, roads: Roads): RoadId {
  let best: RoadId = 'center'
  let near = Infinity
  for (const id of ['center', 'left', 'right'] as const) {
    const d = Math.abs(x - acrossAt(roads[id].line, z))
    if (d < near) {
      near = d
      best = id
    }
  }
  return best
}

/** How far across the field a road runs at this depth. */
export function acrossAt(line: readonly Spot[], z: number): number {
  for (let i = 1; i < line.length; i++) if (z <= line[i].z || i === line.length - 1) {
    const a = line[i - 1]
    const b = line[i]
    return a.x + (b.x - a.x) * clamp((z - a.z) / (b.z - a.z), 0, 1)
  }
  return line[0].x
}

/** The first line's squad has done its part: thinned out, or the attackers are by. `front`: the foremost attackers' z. */
export const givesGround = (left: number, size: number, front: number, z: number): boolean =>
  left <= size * FIELD_ARMY.yields || front > z + FIELD_ARMY.past
