// How far the war standards have grown, and where they stand (pure). The base's tier gives their build, the campaign's wins
// their honours. A spot is a wish: the standard stands on the nearest ground that is clear of everything there.
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints, type CityPlanFull } from '../../bases/integration/city-details/plan.ts'
import { distanceToPolygon, distanceToSegment, type Point } from '../../bases/layout/index.ts'
import type { PolyCollider, Shape } from '../../bases/walker/index.ts'
import { OTHERS, tierOf, type Tier } from '../base-tier-upgrades/rules.ts'

/** Campaign wins at which each honour is added: the first win, then the campaign's own ranks. */
export const HONOURS = [1, 3, 7, 13, 20] as const
/** Honours from which the emblems shine after dark, and from which a sunburst stands behind the crest. */
export const SHINE = 3
export const SUNBURST = HONOURS.length

export interface Growth {
  /** the base's tier: 1 a field standard, 2 on a plinth, 3 monumental */
  tier: Tier
  /** 0 to 5 */
  honours: number
}

/** `level`: the Citadel's. What cannot be read counts as a beginner's. */
export function growthOf(level: unknown, wins: unknown): Growth {
  const n = typeof wins === 'number' && wins > 0 ? wins : 0
  return { tier: tierOf(level), honours: HONOURS.filter((at) => n >= at).length }
}

export type StandView = 'outpost' | 'city'
export interface Stand extends Point {
  /** its front looks this way: 0 is +z */
  yaw: number
  scale: number
  from: Tier
}

/** Half the width of the plinth at each tier, and how high it blocks (m, at scale 1). */
export const FOOT: Readonly<Record<Tier, number>> = { 1: 0.44, 2: 0.56, 3: 0.68 }
export const BLOCKS = 4

const pair = (from: Tier, x: number, z: number, scale: number, to: number | null) =>
  [-1, 1].map((s) => ({ from, x: s * x, z, scale, to }))
/** `to`: the spot on the avenue it looks at; null: straight out along the gate road. */
const WISHES = [
  ...pair(1, 9.2, 50, 1.15, null), // before the War Gate, seen by whoever comes to it
  ...pair(1, 9.4, 3.4, 0.9, 12), // the courtyard's open middle
  ...pair(2, 6.2, 32, 0.95, 20), // inside the War Gate
  ...pair(3, 7.6, -14.4, 0.9, 0), // the way up to the Citadel
]

/** Metres kept free from a plinth's edge. A walker is 0.8 m wide. */
export const KEEP = { solid: 0.9, street: 0.2, door: 1.1, person: 0.75, way: 0.6, plot: 3.6, spawn: 2.5, wall: 0.8 } as const
/** The farthest a standard may stand from its wish (m); without a place by then it is left out. */
export const REACH = 5
/** The gate road's half width, and the open ground on its two sides. */
const ROAD = 3.2
const OUTSIDE = { minX: -15, maxX: 15, minZ: 47.4, maxZ: 55.5 } as const

/** Every place of a view, also of tiers that are still to come, so that nothing moves as the base grows. `shapes`: what the
 *  walker bumps into in that view, without our own. */
export function arrange(plan: CityPlanFull, view: StandView, shapes: readonly Shape[]): Stand[] {
  const { layout } = plan
  const { inner } = layout.walls
  const folk = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
  const byId = new Map(folk.map((w) => [w.id, w]))
  const ways = folk.flatMap((w) => (w.links ?? []).flatMap((id) => (byId.has(id) ? [[w, byId.get(id)!] as const] : [])))
  const solids = shapes.map((s) => s.pts.map(([x, z]) => ({ x, z })))
  const out: Stand[] = []
  const clear = (x: number, z: number, r: number, outside: boolean): boolean => {
    const away = (q: Point, room: number): boolean => Math.hypot(q.x - x, q.z - z) >= r + room
    const ground = outside ? OUTSIDE : inner
    return x > ground.minX + r + KEEP.wall && x < ground.maxX - r - KEEP.wall && z > ground.minZ + r + KEEP.wall && z < ground.maxZ - r - KEEP.wall &&
      Math.abs(x) >= ROAD + r + KEEP.street &&
      layout.paths.every((p) => distanceToSegment(p.start, p.end, x, z) >= p.width / 2 + r + KEEP.street) &&
      [...plan.points, ...layout.interactions].every((q) => away(q, KEEP.door)) && folk.every((q) => away(q, KEEP.person)) &&
      ways.every(([a, b]) => distanceToSegment(a, b, x, z) >= r + KEEP.way) &&
      OTHERS.every((o) => away(o, o.r)) && (view === 'city' || plots.every((o) => away(o, KEEP.plot))) && away(spawn, KEEP.spawn) &&
      out.every((o) => away(o, FOOT[3] * o.scale + KEEP.solid)) && solids.every((a) => distanceToPolygon(a, x, z) >= r + KEEP.solid)
  }
  for (const w of WISHES) {
    const r = FOOT[3] * w.scale
    search: for (let far = 0; far <= REACH; far += 0.5) {
      for (let i = 0, n = far ? 24 : 1; i < n; i++) {
        // (outward first, mirrored left and right, so that pairs stay pairs wherever they can)
        const a = (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 12
        const x = w.x + Math.sign(w.x) * Math.cos(a) * far
        const z = w.z + Math.sin(a) * far
        if (!clear(x, z, r, w.to === null)) continue
        out.push({ x, z, scale: w.scale, from: w.from, yaw: w.to === null ? 0 : Math.atan2(-x, w.to - z) })
        break search
      }
    }
  }
  return out
}

export function solidOf(s: Stand, tier: Tier): PolyCollider {
  const r = FOOT[tier] * s.scale
  const points = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2
    return [s.x + Math.sin(a) * r, s.z + Math.cos(a) * r] as const
  })
  return { kind: 'poly', height: BLOCKS * s.scale, points }
}
