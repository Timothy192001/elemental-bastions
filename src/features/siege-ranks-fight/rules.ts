// How far the marching ranks of an attack go on each road (pure). They used to run for the wall the moment an order was given,
// straight through the garrison's lines, and stood at its foot while the squads fought for the field behind them.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { acrossAt } from '../siege-field-army/rules.ts'

/** Metres, unless it says otherwise. */
export const LINE = {
  /** On a road of their own the ranks' first row is this much ahead of the foremost squad, on the squads' road this much behind. */
  level: 3,
  beside: -1,
  /** On the hero's road it stays this far behind them, out of the picture: behind the camera as well. */
  view: 14,
  /** (unless the hero is further behind the squads than this: nobody waits for whoever stays in the camp) */
  away: 30,
  /** They halt this far before foes who still stand. */
  stand: 7,
  /** Foes this far behind our foremost squad hold nobody up any more. */
  past: 9,
  /** Once the squads are this near to the wall, everybody goes for it. */
  storm: 9,
  /** Who stands further from a road's middle than this is not on it. */
  road: 14,
  /** Two bodies stand about this far apart. */
  body: 0.95,
  /** Seconds between two looks at the field. */
  look: 0.2,
} as const

export const ROADS = ['center', 'left', 'right'] as const

/** Fills `out` with how far the first row may go on each road, in the ranks' own order of roads. */
export function readLine(m: SiegeMatch, out: Float64Array): void {
  let lead = -Infinity
  let leadX = 0
  for (const b of m.bands.values()) {
    if (b.q.side !== 'attack' || !b.q.members.length || b.proxy.z <= lead) continue
    lead = b.proxy.z
    leadX = b.proxy.x
  }
  // (nobody of the squads is on the field: whoever comes up next leads)
  if (lead === -Infinity) return void out.fill(-Infinity)
  // the hero draws the ranks along as well, but never through a line that still stands
  const front = m.hero?.up ? Math.max(lead, m.hero.z) : lead
  const lanes = m.ground.field.lanes
  const ours = roadOf(m, leadX, lead)
  for (let i = 0; i < 3; i++) out[i] = front + (i === ours ? LINE.beside : LINE.level)
  // (the last run at the wall: there is no standing back any more)
  if (lead > FACE - LINE.storm) return
  for (const b of m.bands.values()) {
    if (b.q.side !== 'defend' || !b.q.members.length) continue
    const { x, z } = b.proxy
    // (behind the wall or on it, or left behind by the battle)
    if (z > FACE - 1 || z < lead - LINE.past) continue
    const i = roadOf(m, x, z)
    if (Math.abs(x - acrossAt(lanes[ROADS[i]].line, z)) > LINE.road) continue
    out[i] = Math.min(out[i], z - LINE.stand)
  }
  const h = m.hero
  if (!h?.up || h.z < lead - LINE.away) return
  const i = roadOf(m, h.x, h.z)
  if (Math.abs(h.x - acrossAt(lanes[ROADS[i]].line, h.z)) < LINE.road) out[i] = Math.min(out[i], h.z - LINE.view)
}

/** The road nearest to a place, as an index into `ROADS`. */
export function roadOf(m: SiegeMatch, x: number, z: number): number {
  const lanes = m.ground.field.lanes
  let best = 0
  let near = Infinity
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(x - acrossAt(lanes[ROADS[i]].line, z))
    if (d >= near) continue
    near = d
    best = i
  }
  return best
}
