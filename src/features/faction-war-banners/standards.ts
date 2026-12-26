// The war standards of one walkable city: laid out for its view, built for its growth, solid to whoever walks, and gone
// with the city. One draw call, a second for Flame's fires, and one more into the sun's shadow map where there is one.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { Looks } from '../base-tier-upgrades/looks.ts'
import type { Palette } from '../base-tier-upgrades/shapes.ts'
import { arrange, solidOf, type Growth, type Stand, type StandView } from './rules.ts'
import { coloursOf, flamesGeometry, standardsGeometry } from './shapes.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'switchView' | 'dispose' | 'onColliders'>
/** Its own part that no method hands out. */
interface Inside { air: { look: { lamps: number; fogDensity: number } } }

export const DRAW_CALLS = 3

export interface StandardsOptions {
  growth: Growth
  /** stills cloth and flames */
  calm: boolean
  /** the player has come back to a view: the campaign may have been won on meanwhile */
  back?: () => void
  /** told once when it is over, also when the city itself goes */
  ended?: () => void
}

export class WarStandards {
  readonly group = new THREE.Group()
  growth: Growth
  /** what stands now */
  stands: readonly Stand[] = []
  private readonly world: World
  private readonly o: StandardsOptions
  private readonly body: THREE.Mesh
  private readonly fires: THREE.Mesh
  private readonly looks: Looks
  private readonly palette: Palette
  private readonly places: Partial<Record<StandView, readonly Stand[]>> = {}
  private readonly undo: () => void
  private solids: readonly BaseCollider[] = []
  /** what the meshes show: view, tier and honours */
  private built = ''
  private muted = false
  private gone = false

  constructor(world: World, o: StandardsOptions) {
    this.world = world
    this.o = o
    this.growth = o.growth
    const { shadows } = CITY_QUALITY[world.quality]
    this.palette = coloursOf(world.plan.faction, world.plan.seed)
    // (the yard's own materials: the same shaders, so nothing more has to be compiled)
    this.looks = new Looks(this.palette.glow, shadows)
    this.body = new THREE.Mesh(new THREE.BufferGeometry(), this.looks.works)
    this.body.name = 'war-standards'
    this.body.castShadow = this.body.receiveShadow = shadows
    this.fires = new THREE.Mesh(new THREE.BufferGeometry(), this.looks.cards)
    this.fires.name = 'war-standards-fires'
    // (laid out in the shader: its bounds say nothing)
    this.fires.frustumCulled = false
    this.fires.renderOrder = 6
    this.group.name = 'faction-war-banners'
    this.group.add(this.body, this.fires)

    // Only this one city hears of it. Others wrap the same doors after us, and once we are gone ours only pass on.
    const { colliders, switchView, dispose } = world
    const solid: World['colliders'] = () => {
      const all = colliders.call(world)
      return this.gone || this.muted ? all : [...all, ...this.solids]
    }
    const views: World['switchView'] = (next, player) => {
      // (cleared before the ground is looked over for the player, laid out again after it)
      if (!this.gone && next !== world.view) this.solids = []
      switchView.call(world, next, player)
      if (this.gone) return
      this.o.back?.()
      this.lay()
    }
    const ends: World['dispose'] = () => {
      this.end(false)
      dispose.call(world)
    }
    Object.assign(world, { colliders: solid, switchView: views, dispose: ends })
    this.undo = () => {
      if (world.colliders === solid) world.colliders = colliders
      if (world.switchView === views) world.switchView = switchView
      if (world.dispose === ends) world.dispose = dispose
    }
    world.scene.add(this.group)
    this.lay()
  }

  /** The base or the campaign has moved on. */
  setGrowth(growth: Growth): void {
    this.growth = growth
    this.lay()
  }

  /** While the walls are held the yard is cleared for the fight. */
  private lay(): void {
    if (this.gone) return
    const { world, growth, palette } = this
    const { plan, view } = world
    this.group.visible = view !== 'defend'
    const key = `${view} ${growth.tier} ${growth.honours}`
    if (view === 'defend') {
      this.solids = []
      return
    }
    const places = (this.places[view] ??= this.look(view))
    this.stands = places.filter((s) => s.from <= growth.tier)
    this.solids = this.stands.map((s) => solidOf(s, growth.tier))
    if (key !== this.built) {
      this.built = key
      const put = (m: THREE.Mesh, g: THREE.BufferGeometry | null): void => {
        m.geometry.dispose()
        m.geometry = g ?? new THREE.BufferGeometry()
        m.visible = !!g
      }
      put(this.body, standardsGeometry(plan.faction, this.stands, growth, palette))
      put(this.fires, flamesGeometry(plan.faction, this.stands, growth.tier))
    }
    world.onColliders?.()
  }

  private look(view: StandView): Stand[] {
    this.muted = true
    try {
      return arrange(this.world.plan, view, buildShapes(this.world.colliders()))
    } finally {
      this.muted = false
    }
  }

  /** Once a frame. Makes no objects. */
  update(dt: number): void {
    if (this.gone || !this.group.visible) return
    const { uTime, uLamps, uFogK } = this.looks.uniforms
    if (!this.o.calm) uTime.value = (uTime.value + dt) % 3600
    const { look } = (this.world as unknown as Inside).air
    uLamps.value = look.lamps
    uFogK.value = look.fogDensity
  }

  /** Away with it in a city that goes on: its walker is told that the ground is free again. */
  dispose(): void {
    this.end(true)
  }

  private end(tell: boolean): void {
    if (this.gone) return
    this.gone = true
    this.undo()
    this.group.removeFromParent()
    for (const m of [this.body, this.fires]) m.geometry.dispose()
    this.looks.dispose()
    this.o.ended?.()
    if (tell) this.world.onColliders?.()
  }
}
