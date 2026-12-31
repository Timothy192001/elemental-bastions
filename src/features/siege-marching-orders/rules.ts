// When a squad's order takes its soldiers away from the hero. Pure: no page, no Three, nothing made per call.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never

export const GOING = {
  /** m: an objective this near the hero is where the hero stands: nobody has to leave for it */
  here: 13,
  /** m: a squad this near the place it gathers at has got there */
  there: 4,
  /** m/s: a hero who goes a squad's way at least this fast is no hindrance, so its soldiers may march beside them */
  along: 2.4,
} as const

/**
 * Is `band` under an order that the hero's line would hold it back from? `vx`, `vz`: how the hero moves (m/s).
 * A squad without an order, one told to follow or to hold where it is, and one that has arrived all stay as they were.
 */
export function goesAway(m: SiegeMatch, band: Band, vx: number, vz: number): boolean {
  const command = m['told'].get(band.id)?.command
  if (!command || command === 'follow-hero' || band.q.broken) return false
  const plan = m.commander.plans.get(band.id)
  const hero = m.hero
  if (!plan || plan.arrived || !hero) return false
  // (the next point of their road, which can lie at the hero's feet while the objective is far off)
  const route = band.q.route
  const next = route.length ? route[route.length - 1] : plan.order
  const dx = next.x - band.proxy.x
  const dz = next.z - band.proxy.z
  const d = Math.sqrt(dx * dx + dz * dz)
  if (command === 'regroup') {
    // Hold is a regroup too, but on the spot: the plan's end may be a far camp that nobody walks to.
    if (d < GOING.there) return false
  } else {
    const ex = plan.end.x - hero.x
    const ez = plan.end.z - hero.z
    if (ex * ex + ez * ez < GOING.here * GOING.here) return false
  }
  return d < 0.01 || (vx * dx + vz * dz) / d < GOING.along
}
