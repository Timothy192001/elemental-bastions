// The whole city's ground in one piece: open ground, roads, plaza, canals and bridges, merged by material.
import type { FactionId } from '../../core/index.ts'
import { buildBridge, buildCanal } from './canal.ts'
import { GroundKit, type GroundPiece, type PieceOptions } from './kit.ts'
import { cityGroundPlan, cityHeight, citySolids, canalSpan, type CityGroundPlan, type CityPlanOptions } from './plan.ts'
import { noise2 } from './noise.ts'
import { buildPlaza } from './plaza.ts'
import { flagPattern } from './patterns.ts'
import { buildRoad } from './road.ts'

export interface CityGroundOptions extends PieceOptions, CityPlanOptions {
  /** the open ground between the roads; leave it out where the host draws its own (with holes for the canals) */
  field?: boolean
}

export interface CityGround extends GroundPiece {
  plan: CityGroundPlan
}

export function createCityGroundLayout(faction: FactionId, seed: number, o: CityGroundOptions = {}): CityGround {
  const kit = new GroundKit(faction, seed, o)
  const plan = cityGroundPlan(faction, seed, kit.theme.channel, o)
  if (o.field !== false) buildField(kit, plan)
  for (const r of plan.roads) kit.at(r.x, 0, r.z, r.yaw, () => buildRoad(kit, r.length, r.width, r.gaps))
  kit.at(plan.plaza.x, 0, plan.plaza.z, 0, () => buildPlaza(kit, plan.plaza))
  for (const c of plan.canals) kit.at(c.x, 0, c.z, c.yaw, () => buildCanal(kit, c, c.clear))
  for (const b of plan.bridges) kit.at(b.x, 0, b.z, b.yaw, () => buildBridge(kit, b))
  return { ...kit.finish('city-ground', citySolids(plan), (x, z) => cityHeight(plan, x, z)), plan }
}

/** Open ground from wall to wall, in strips that leave the canals open. */
function buildField(kit: GroundKit, plan: CityGroundPlan): void {
  const tile = flagPattern(0).tile
  const { x: hx, z: hz } = plan.half
  const seed = kit.seed & 1023
  const patch = (x0: number, x1: number, z0: number, z1: number): void => {
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return
    const nx = Math.max(1, Math.round((x1 - x0) / 2.6))
    const nz = Math.max(1, Math.round((z1 - z0) / 2.6))
    let last: number[] = []
    for (let j = 0; j <= nz; j++) {
      const z = z0 + ((z1 - z0) * j) / nz
      const now: number[] = []
      for (let i = 0; i <= nx; i++) {
        const x = x0 + ((x1 - x0) * i) / nx
        const k = 0.72 + 0.42 * noise2(x * 0.11 + 90, z * 0.11 + 90, seed + 5) + 0.14 * noise2(x * 0.4 + 90, z * 0.4 + 90, seed + 6)
        now.push(kit.corner('field', [x, -0.012, z], [0, 1, 0], [x / tile, z / tile], [k, k, k], 0.6))
      }
      if (j > 0) {
        for (let i = 0; i < nx; i++) {
          kit.tri('field', last[i], now[i], now[i + 1])
          kit.tri('field', last[i], now[i + 1], last[i + 1])
        }
      }
      last = now
    }
  }
  let from = -hx
  for (const c of [...plan.canals].sort((a, b) => a.x - b.x)) {
    const half = canalSpan(c.width) / 2 - 0.06
    patch(from, c.x - half, -hz, hz)
    // before and behind the channel's ends
    patch(c.x - half, c.x + half, -hz, c.z - c.length / 2)
    patch(c.x - half, c.x + half, c.z + c.length / 2, hz)
    from = c.x + half
  }
  patch(from, hx, -hz, hz)
}
