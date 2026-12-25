// One walkable city's ice, molten rock and water, and the shadows its lamps throw. It keeps the city's own clock and goes
// when the city goes.
import type * as THREE from 'three'
import { lampsFrom, nightShare, type Lamp } from '../../bases/city-expansion/night-lighting-plus/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { MOST_SHADOWS, planShadows } from './cast.ts'
import { LampShadows } from './lamp-shadows.ts'
import { Substances } from './substances.ts'

type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'floor' | 'settlement' | 'colliders' | 'update' | 'dispose'>
/** The hour's light, which no method hands out. */
interface Inside { air: { look: Parameters<typeof nightShare>[0] & { lamps: number; fire: number; fogDensity: number } } }

export class CityDepth {
  readonly shadows: LampShadows
  readonly substances: Substances
  over = false
  private readonly world: World
  private readonly lamps: Lamp[]
  private readonly pace: number
  private readonly undo: (() => void)[] = []
  private view = ''
  /** the player's buildings as the shadows were last laid round them */
  private built: unknown[] = []

  constructor(world: World, o: { calm: boolean; shadows: boolean }) {
    this.world = world
    this.pace = o.calm ? 0.35 : 1
    const { scene, plan, quality, floor } = world
    this.lamps = lampsFrom(plan.places, floor.drawn)
    this.substances = new Substances(plan.faction, quality === 'low')
    this.substances.dress(scene)
    this.shadows = new LampShadows(MOST_SHADOWS[quality], o.calm)
    this.shadows.on = o.shadows
    scene.add(this.shadows.mesh)
    this.follow()
    this.step(0)
  }

  private follow(): void {
    const { world, undo, substances } = this
    // (the monument comes with the hero, before anything is drawn)
    const added = ({ child }: { child: THREE.Object3D }): void => substances.dress(child)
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

  /** Another district, or something built in the yard: other things stand by the lamps. */
  private moved(): boolean {
    const { view, settlement: { buildings } } = this.world
    let same = view === this.view && buildings.length === this.built.length
    for (let i = 0; same && i < buildings.length; i++) same = buildings[i] === this.built[i]
    if (same) return false
    this.view = view
    this.built = [...buildings]
    return true
  }

  private step(dt: number): void {
    if (this.over) return
    const { world, substances, shadows } = this
    // (noise wears thin at large numbers: once an hour it begins anew)
    substances.time.value = (substances.time.value + dt * this.pace) % 3600
    const { look } = (world as unknown as Inside).air
    const night = nightShare(look)
    if (night > 0 && shadows.on && this.moved()) {
      shadows.set(planShadows(this.lamps, world.colliders(), world.floor.drawn, MOST_SHADOWS[world.quality]))
    }
    shadows.update(dt, night * look.lamps, night * look.fire, look.fogDensity)
  }

  /** For checks. */
  info() {
    return { shadows: this.shadows.mesh.geometry.instanceCount, drawn: this.shadows.mesh.visible, substances: [...this.substances.dressed.values()] }
  }

  dispose(): void {
    if (this.over) return
    this.over = true
    for (const off of this.undo.reverse()) off()
    this.substances.dispose()
    this.shadows.dispose()
  }
}
