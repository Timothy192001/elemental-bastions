// One walkable city: its floors, basins and inlaid rings, and what drifts over them. It keeps the city's own clock and
// goes when the city goes.
import type * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { ShimmerAir } from './air.ts'
import { BUDGET, CALM, cityKind, type ShimmerQuality } from './looks.ts'
import { citySpots } from './places.ts'
import { Surfaces, shimmerUniforms } from './surfaces.ts'

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'update' | 'dispose'>

export class CityShimmer {
  readonly surfaces: Surfaces
  readonly air: ShimmerAir
  over = false
  private readonly pace: number
  private readonly calm: number
  private readonly world: World
  private readonly undo: (() => void)[] = []
  private readonly share: () => number

  /** `share`: how much of the drift is wanted now, 0..1. */
  constructor(world: World, o: { quality: ShimmerQuality; calm: boolean; share: () => number }) {
    this.world = world
    this.share = o.share
    this.pace = o.calm ? CALM.pace : 1
    this.calm = o.calm ? CALM.share : 1
    const { scene, plan } = world
    const { faction, seed } = plan
    const shared = shimmerUniforms(o.calm ? CALM.swell : 1)
    this.surfaces = new Surfaces((m) => cityKind(m, faction), shared, o.quality === 'low')
    this.surfaces.dress(scene)
    this.air = new ShimmerAir(scene, shared, BUDGET[o.quality])
    this.air.fill(citySpots(faction, seed, BUDGET[o.quality]))
    this.follow()
    this.step(0)
  }

  private follow(): void {
    const { world, undo, surfaces } = this
    // (the open field of "Defend" comes when it is first asked for)
    const added = ({ child }: { child: THREE.Object3D }): void => surfaces.dress(child)
    world.scene.addEventListener('childadded', added)
    undo.push(() => world.scene.removeEventListener('childadded', added))
    const { update, dispose } = world
    const steps: World['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      this.step(dt)
    }
    const ends: World['dispose'] = () => {
      this.dispose()
      dispose.call(world)
    }
    Object.assign(world, { update: steps, dispose: ends })
    undo.push(() => {
      if (world.update === steps) world.update = update
      if (world.dispose === ends) world.dispose = dispose
    })
  }

  private step(dt: number): void {
    if (this.over) return
    const { air, surfaces, world } = this
    const { fsTime } = surfaces.uniforms
    // (hashed noise wears thin at large numbers: once an hour it begins anew)
    fsTime.value = (fsTime.value + dt * this.pace) % 3600
    air.giant = world.view === 'city'
    // while the walls are held nothing drifts before what comes
    air.share(world.view === 'defend' ? 0 : this.share() * this.calm)
    // (nothing drawn, nothing read: the mirrored sky would stand still)
    if (!air.count) air.read()
  }

  dispose(): void {
    if (this.over) return
    this.over = true
    for (const off of this.undo.reverse()) off()
    this.surfaces.dispose()
    this.air.dispose()
  }
}
