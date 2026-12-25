// What the hero of the walkable city treads on: bare earth, paving, or the boards of the timber stairs. Worked out from the
// base's plan, so a step costs a few comparisons and no ray through the scene.
import { planRamparts, type RampartStair } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { pavedAt } from '../../bases/integration/city-details/courtyard.ts'
import { CITY_SEED } from '../../bases/integration/city-details/plan.ts'
import { starterBaseLayout, type BaseLayout } from '../../bases/layout/index.ts'
import type { CitySurface } from './rules.ts'

/** The three yards of `CityWorld`. */
export type CityView = 'outpost' | 'city' | 'defend'
/** 0 bare earth .. 1 paved, at a level of the Citadel (`open-starter-courtyard`). */
export type YardPaving = (layout: BaseLayout, level: number, x: number, z: number) => number

export const CITY_GROUND = {
  /** paved from this much on */
  paved: 0.5,
  /** the Giant City's round plaza */
  plaza: { x: 0, z: 2, r: 14 },
  /** half the gate road's width where a raid comes in */
  road: 3.2,
  /** a floor this high over the earth is one that was laid (m): a street outside the gate, a stair, the wall walk */
  laid: 0.012,
} as const

/** The outpost's yard as `open-starter-courtyard` lays it. That folder is asked for by its path; without it the yard has
 *  the city's own streets. */
const found: Readonly<Record<string, { pavedAt?: YardPaving }>> = import.meta.env
  ? import.meta.glob<{ pavedAt?: YardPaving }>('../open-starter-courtyard/yard-plan.ts', { eager: true })
  : {}
export const yardPaving = (): YardPaving | null => Object.values(found)[0]?.pavedAt ?? null

export class CityGround {
  /** the Citadel's level, 1 to 10 */
  level = 1
  private readonly layout: BaseLayout
  private readonly boards: readonly RampartStair[]
  private readonly yard: YardPaving | null

  constructor(faction: FactionId, yard: YardPaving | null = yardPaving()) {
    this.layout = starterBaseLayout(faction, CITY_SEED)
    this.boards = planRamparts(this.layout).stairs.filter((s) => s.material === 'timber')
    this.yard = yard
  }

  /** `floor`: how high the ground there is (m, `CaptainState.groundAt`). */
  at(view: CityView, x: number, z: number, floor: number): CitySurface {
    if (floor > CITY_GROUND.laid) {
      if (view === 'defend')
        for (const { ramp: a, landing: b } of this.boards)
          if ((x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) || (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ)) return 'wood'
      return 'stone'
    }
    const { inner, gateOpening } = this.layout.walls
    if (z > inner.maxZ) {
      if (z <= gateOpening.maxZ) return 'stone'
      return view === 'defend' && Math.abs(x) < CITY_GROUND.road ? 'stone' : 'dirt'
    }
    const { plaza, paved } = CITY_GROUND
    if (view !== 'city' && this.yard) return this.yard(this.layout, this.level, x, z) >= paved ? 'stone' : 'dirt'
    if (view === 'city' && Math.hypot(x - plaza.x, z - plaza.z) < plaza.r) return 'stone'
    return pavedAt(this.layout, x, z) >= paved ? 'stone' : 'dirt'
  }
}
