// Where lamps and drains stand along the roads. Pure.
import { boundsOf, type Rect } from '../../layout/index.ts'
import { inRectBy, overlaps } from './ortho.ts'
import { plazaFootprint, plazaOutline, roadRects } from './plan.ts'
import { gapRect, runRect } from './route.ts'
import type { CityRoadPlan } from './types.ts'

export interface Placed {
  x: number
  z: number
  yaw: number
}

const LAMP_GAP = 17
const DRAIN_GAP = 13
/** Clear ground a lamp keeps round it, and its solid foot. */
export const LAMP_RADIUS = 0.3

/** Lamps just off the kerb of every road wide enough for them, on alternate sides, clear of doors, roads and channels. */
export function lampSpots(plan: CityRoadPlan): Placed[] {
  const roads = roadRects(plan)
  const shut: Rect[] = [
    ...plan.blocks.map((b): Rect => b), ...plan.gaps.map(gapRect), ...plazaFootprint(plan),
    ...plan.bridges.map((b) => runRect({ axis: b.axis, at: b.axis === 'x' ? b.z : b.x, half: b.half + 0.9, from: (b.axis === 'x' ? b.x : b.z) - b.halfLength, to: (b.axis === 'x' ? b.x : b.z) + b.halfLength })),
  ]
  const out: Placed[] = []
  for (const r of plan.runs) {
    if (r.half < 1.9) continue
    const long = r.to - r.from
    const n = Math.max(1, Math.round(long / LAMP_GAP))
    if (long < 6) continue
    for (let i = 0; i < n; i++) {
      const side = (i + (r.axis === 'x' ? 0 : 1)) % 2 ? 1 : -1
      const off = r.at + side * (r.half + 0.5)
      // Slide along until there is room.
      for (const slide of [0, 1.8, -1.8, 3.4, -3.4]) {
        const t = r.from + ((i + 0.5) / n) * long + slide
        const [x, z] = r.axis === 'x' ? [t, off] : [off, t]
        if (roads.some((q) => inRectBy(q, x, z, LAMP_RADIUS + 0.1)) || shut.some((q) => inRectBy(q, x, z, 0.8))) continue
        if (plan.sites.some((s) => Math.hypot(s.x - x, s.z - z) < 1.8) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue
        // Its arm (local +x) reaches over the road.
        const yaw = r.axis === 'x' ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? Math.PI : 0
        out.push({ x, z, yaw })
        break
      }
    }
  }
  return out
}

/** Iron grates in the gutters, long side along the road. */
export function drainSpots(plan: CityRoadPlan): Placed[] {
  const shut = [...plazaFootprint(plan), ...plan.gaps.map(gapRect), ...plan.plazas.map((p) => boundsOf(plazaOutline(p)))]
  const out: Placed[] = []
  for (const r of plan.runs) {
    if (r.half < 1.9) continue
    const n = Math.floor((r.to - r.from) / DRAIN_GAP)
    for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
      const t = r.from + ((i + 0.5) / n) * (r.to - r.from)
      const off = r.at + side * (r.half - 0.52)
      const [x, z] = r.axis === 'x' ? [t, off] : [off, t]
      const here: Rect = { minX: x - 1.6, maxX: x + 1.6, minZ: z - 1.6, maxZ: z + 1.6 }
      // Not where another road opens into this one, nor near a bridge's foot.
      if (plan.runs.some((q) => q !== r && overlaps(runRect(q), here)) || shut.some((q) => inRectBy(q, x, z, 3.4))) continue
      out.push({ x, z, yaw: r.axis === 'x' ? 0 : Math.PI / 2 })
    }
  }
  return out
}
