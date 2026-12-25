// What stands where in the open courtyard, and how much of its earth is paved at each level of the base. Pure: plain
// numbers out of the city's own plan, so the four factions' mirrored yards all come from the same few lines.
import { zoneOf, distanceToSegment, type BaseLayout, type Point } from '../../bases/layout/index.ts'
import type { CitizenWaypoint } from '../../bases/city-details/living-citizens/index.ts'
import type { PropPlacement } from '../../bases/city-details/street-props/index.ts'
import type { Building } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints, sideOf, type CityPlanFull, type CityQuality } from '../../bases/integration/city-details/plan.ts'

/** The middle of the yard: none of our things, and nobody's place, lies in here. */
export const OPEN = { minX: -13, maxX: 13, minZ: -20, maxZ: 27 } as const

export const inOpen = (x: number, z: number): boolean => x > OPEN.minX && x < OPEN.maxX && z > OPEN.minZ && z < OPEN.maxZ

/** The market that stood in the middle of the yard (`architecture.ts` `market`), and its two tents and their racks. */
export function oldMarket(layout: BaseLayout, x: number, z: number): boolean {
  if (Math.abs(x) < 7.5 && Math.abs(z) < 3.6) return true
  const out = x * sideOf(layout, 'marketplace')
  return out > 22.5 && out < 33.5 && z > -0.5 && z < 16.5
}

/** Townsfolk, smith, soldiers and guards on the ground. The watch on the walls and the stall keepers come on top. */
export const PEOPLE: Readonly<Record<CityQuality, number>> = { low: 11, medium: 15, high: 17 }

export interface YardPlan {
  /** goods of the market corner and arms before the barracks */
  props: PropPlacement[]
  waypoints: CitizenWaypoint[]
  /** the watch corner: a small barracks and a tower, which grow with the base */
  watch: { at: Point; building: Building }[]
}

/** The watch corner's buildings at a level of the base (1..10). */
export const watchTier = (level: number): 1 | 2 | 3 => (level >= 8 ? 3 : level >= 4 ? 2 : 1)

export function planYard(plan: CityPlanFull, level = 1): YardPlan {
  const { layout } = plan
  const m = sideOf(layout, 'marketplace')
  const t = sideOf(layout, 'training-ground')
  // The market corner: the plan's own three stalls along the wall with their goods. (Its two stalls at the street's end
  // belong to the Giant City.)
  const market = plan.props.filter((p) => p.x * m > 27 && p.z > -4 && p.z < 16.5)
  const w = -t
  const watch: YardPlan['watch'] = [
    { at: { x: w * 30, z: -36.6 }, building: { kind: 'lodge', level: watchTier(level) } },
    { at: { x: w * 34.6, z: -29 }, building: { kind: 'tower', level: watchTier(level) } },
  ]
  const arms: PropPlacement[] = [
    { kind: 'weapon-rack', x: w * 25.1, z: -38.7, yaw: 0, variant: 1 },
    { kind: 'armor-rack', x: w * 23.2, z: -38.7, yaw: 0 },
    { kind: 'crates', x: w * 35.2, z: -37.9, yaw: (-w * Math.PI) / 2, variant: 1 },
    { kind: 'barrel', x: w * 35.4, z: -36.1, variant: 1 },
  ]
  return { props: [...market, ...arms], waypoints: waypointsOf(plan, t), watch }
}

function waypointsOf(plan: CityPlanFull, t: number): CitizenWaypoint[] {
  // the plan's own places, where the merchants stand behind the stalls by the wall
  const places = new Map(plan.waypoints.map((w) => [w.id, w]))
  const kept = outpostWaypoints(plan).flatMap((w): CitizenWaypoint[] => {
    // nobody loiters in the middle, and the way round the old market is not needed
    if (w.id.startsWith('plaza-') || w.id === 'market-west' || w.id === 'market-east') return []
    if (w.id === 'cross-back') return [{ ...w, links: ['cross-front-1', 'cross-front1'] }]
    if (w.role === 'merchant' || /^merchant-\d-front$/.test(w.id)) return [places.get(w.id) ?? w]
    return [w]
  })
  // a third file beside the drilling ranks
  const ranks = kept.filter((w) => w.role === 'recruit')
  const wide = Math.max(...ranks.map((w) => Math.abs(w.x)))
  const file = ranks.filter((w) => Math.abs(w.x) === wide).map((w, i): CitizenWaypoint => ({ ...w, id: `drill-file-${i}`, x: w.x + t * 2.6 }))
  const w = -t
  const beat = { activity: 'idle', role: 'guard', patrol: 'watch', stay: [4, 9] } as const
  return [
    ...kept, ...file,
    { id: 'watch-a', x: w * 25, z: -29.5, yaw: (t * Math.PI) / 4, links: ['watch-b'], ...beat },
    { id: 'watch-b', x: w * 30, z: -31.6, yaw: 0, ...beat },
  ]
}

// --- the ground

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
/** 1 inside, 0 from `edge` metres outside on. */
const fade = (d: number, edge = 1.5): number => clamp01(1 - d / edge)
const box = (x: number, z: number, x0: number, x1: number, z0: number, z1: number): number =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))

type Patch = readonly [from: number, cover: (l: BaseLayout, x: number, z: number) => number]

const along = (l: BaseLayout, id: string, x: number, z: number): number => {
  const p = l.paths.find((q) => q.id === id)
  return p ? fade(distanceToSegment(p.start, p.end, x, z) - p.width / 2) : 0
}

/** What each level of the base (the Citadel's) adds. A starter base is all trodden earth. */
const PAVED: readonly Patch[] = [
  // the avenue in from the War Gate
  [2, (l, x, z) => Math.max(along(l, 'avenue-gate', x, z), fade(box(x, z, -4.6, 4.6, 27, 41)))],
  // the shops' forecourt
  [3, (l, x, z) => {
    const { bounds } = zoneOf(l, 'marketplace')
    const m = sideOf(l, 'marketplace')
    return fade(box(x * m, z, 20, 37, bounds.minZ + 0.6, bounds.maxZ - 0.4))
  }],
  [4, (l, x, z) => Math.max(along(l, 'avenue-citadel', x, z), fade(box(x, z, -4, 4, -30, -22)))],
  [5, (l, x, z) => Math.max(along(l, 'street-marketplace', x, z), along(l, 'street-workshop', x, z))],
  [6, (l, x, z) => {
    const { bounds } = zoneOf(l, 'workshop')
    return fade(box(x * sideOf(l, 'workshop'), z, 16, 37, bounds.minZ + 0.6, bounds.maxZ))
  }],
  [7, (l, x, z) => Math.max(along(l, 'street-training-ground', x, z), along(l, 'street-arena', x, z))],
  // the foot of the walls, and the watch corner
  [8, (l, x, z) => Math.max(
    fade(Math.min(37 - Math.abs(x), 40 - Math.abs(z)) - 2.4),
    fade(box(-x * sideOf(l, 'training-ground'), z, 23, 37, -40, -27)),
  )],
  [9, (_l, x, z) => fade(Math.hypot(x, z - 2) - 9.5)],
  [10, (_l, x, z) => fade(Math.hypot(x, z - 2) - 14)],
]

/** How much of this spot is paved at a level of the base: 0 bare earth .. 1 stone. Never less at a higher level. */
export function pavedAt(layout: BaseLayout, level: number, x: number, z: number): number {
  let k = 0
  for (const [from, cover] of PAVED) if (level >= from && k < 1) k = Math.max(k, cover(layout, x, z))
  return k
}

/** Where boots and wheels go: the streets, whether there is stone on them or not. 0..1 */
export function troddenAt(layout: BaseLayout, x: number, z: number): number {
  let k = 0
  for (const p of layout.paths) k = Math.max(k, fade(distanceToSegment(p.start, p.end, x, z) - p.width * 0.3, p.width * 0.6))
  return Math.max(k, fade(Math.hypot(x, (z - 3) * 0.8) - 5, 6))
}

/** Two wheel tracks up the avenue and out of the gate, swinging a little. 0..1 */
export function rutAt(x: number, z: number): number {
  const track = Math.abs(Math.abs(x + 0.45 * Math.sin(z * 0.21) + 0.2 * Math.sin(z * 0.53)) - 0.98)
  return clamp01(1 - track / 0.3) * clamp01((z + 24) / 5)
}
