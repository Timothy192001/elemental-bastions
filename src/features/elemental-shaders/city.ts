// The walkable city, also when visited: its three landmarks (the plaza's centrepiece, the War Gate, the Citadel) lie in a
// circle of their faction's element, and in the raid ("Defend") the wall cannons flash and their shells burst.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { basePlacements } from '../../bases/city-details/banners-emblems-water/index.ts'
import { muzzleOf } from '../../bases/city-expansion/wall-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { ShaderQuality } from '../../vfx/astra-shaders/index.ts'
import type { FeatureContext } from '../types.ts'
import { CITY, LOOKS, WAVES } from './looks.ts'
import { giantCity, type CityView } from './scene-watch.ts'
import { ShaderStage, type Bursts, type Glow } from './stage.ts'

export interface Place { faction: FactionId; seed: number }

/** Whose city it is, or null when that cannot be told. */
export function placeOf(ctx: FeatureContext): Place | null {
  if (ctx.mode === 'visit') return ctx.hook<{ tour: { base: Place | null } | null } | null>('visitInfo')?.tour?.base ?? null
  // (the player's own is always laid out from the seed 1: CITY_SEED)
  const c = ctx.hook<{ faction: FactionId } | null>('cityInfo')
  return c && { faction: c.faction, seed: 1 }
}

export class CityShow {
  readonly stage: ShaderStage
  /** shown so far, for checks */
  readonly made = { shells: 0, shots: 0 }
  private readonly ctx: FeatureContext
  private readonly view: CityView
  private readonly faction: FactionId
  private readonly gate: Glow
  private readonly citadel: Glow
  private readonly level: number
  /** what a frame of the raid needs: made with the first raid */
  private bursts: Bursts | null = null
  private muzzles: Bursts | null = null
  private raid: CityDefense | null = null
  /** seconds since each cannon fired, as they last stood */
  private readonly since: number[] = []
  private lastImpact: unknown = null
  private thrown = 0

  constructor(ctx: FeatureContext, view: CityView, place: Place, quality: ShaderQuality, both: boolean, calm: boolean) {
    this.ctx = ctx
    this.view = view
    const f = (this.faction = place.faction)
    const { centre, burst } = LOOKS[f]
    const stage = (this.stage = new ShaderStage(view.scene, quality))
    const still = (look: typeof centre): number => (!calm ? 1 : WAVES[look] ? 0 : CITY.calm)
    const { centerpiece } = basePlacements(starterBaseLayout(f, place.seed))
    if (centerpiece) {
      // (it hangs in the Giant City's own part of the scene, and so comes and goes with it)
      const g = stage.glow(centre, CITY.centre.r, giantCity(view.scene) ?? stage.group)
      stage.lay(g, centerpiece.x, 0, centerpiece.z)
      g.level = CITY.centre.level * still(centre)
    }
    this.level = still(burst)
    this.gate = stage.glow(burst, CITY.gate.r)
    this.citadel = stage.glow(burst, CITY.citadel.r)
    stage.lay(this.gate, CITY.gate.x, 0, CITY.gate.z)
    stage.lay(this.citadel, CITY.citadel.x, 0, CITY.citadel.z)
    stage.warm(view.renderer, view.camera, view.scene, null, both)
  }

  /** False: that city is gone from the page. */
  update(dt: number): boolean {
    const { ctx, view, stage } = this
    if (!view.renderer.domElement.isConnected) return false
    const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
    if (raid !== this.raid) this.begin(raid)
    // (the yard that is defended has ramparts where the gate stood, and a fight on it)
    this.gate.level = raid ? 0 : CITY.gate.level * this.level
    this.citadel.level = raid ? 0 : CITY.citadel.level * this.level
    this.thrown -= dt
    if (raid) this.watch(raid)
    stage.update(dt)
    return true
  }

  private begin(raid: CityDefense | null): void {
    this.raid = raid
    this.lastImpact = null
    this.since.length = 0
    if (!raid) return
    for (const c of raid.walls.cannons.list) this.since.push(c.since)
    const { burst, muzzle } = LOOKS[this.faction]
    this.bursts ??= this.stage.burst(burst, CITY.bursts.high)
    this.muzzles ??= this.stage.burst(muzzle, CITY.muzzles)
  }

  private watch({ walls }: CityDefense): void {
    const { list } = walls.cannons
    for (let i = 0; i < list.length; i++) {
      const c = list[i]
      if (c.since < this.since[i]) {
        const { from, v } = muzzleOf(c)
        const s = Math.hypot(v.x, v.y, v.z)
        // (it faces the wall, where the gunner and the player stand)
        this.muzzles!.at(from.x, from.y, from.z, CITY.muzzle.r, CITY.muzzle.lasts, CITY.muzzle.level, -v.x / s, -v.y / s, -v.z / s)
        this.made.shots++
      }
      this.since[i] = c.since
    }
    // what came down in the raid's last frame; the list stays as it is while the raid stands still
    const { impacts } = walls.shots
    if (!impacts.length || impacts[0] === this.lastImpact) return
    this.lastImpact = impacts[0]
    this.bursts!.most = CITY.bursts[this.stage.quality]
    for (let i = 0; i < impacts.length; i++) {
      const { x, y, z, spec } = impacts[i]
      if (spec.look === 'arrow' || spec.look === 'shard') continue
      const shell = spec.source === 'cannon'
      // (a stream of flame lands many times a second)
      if (!shell && this.thrown > 0) continue
      if (!shell) this.thrown = CITY.throw.every
      const how = shell ? CITY.shell : CITY.throw
      this.bursts!.at(x, walls.space.floorAt(x, z, y), z, spec.radius * how.k, how.lasts, how.level)
      this.made.shells++
    }
  }

  dispose(): void {
    this.stage.dispose()
    this.raid = null
    this.lastImpact = null
  }
}
