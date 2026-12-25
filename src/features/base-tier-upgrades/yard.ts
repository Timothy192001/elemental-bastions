// The upgrades in one walkable city: laid out for its tier, solid to whoever walks, drawn in the outpost alone, and gone
// with the city. Three draw calls, and a fourth into the sun's shadow map where there is one.
import * as THREE from 'three'
import { createTheme } from '../../bases/city-details/street-props/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { Looks } from './looks.ts'
import { arrange, solidOf, walkways, type Stall, type Stand, type Tier } from './rules.ts'
import { cardsGeometry, floorGeometry, paletteOf, worksGeometry, type Palette } from './shapes.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'switchView' | 'dispose' | 'onColliders'>

/** Its own parts that no method hands out. */
interface Inside {
  air: { look: { lamps: number; fogDensity: number } }
  districts: { outpost?: { props: { items?: readonly { m: THREE.Matrix4; near: { mesh: THREE.Object3D } }[] } } }
}

/** The outpost's stalls where they really stand: another feature may have moved the market. */
export function stallsOf(world: unknown): Stall[] {
  const items = (world as Partial<Inside>).districts?.outpost?.props.items ?? []
  const [p, q, s, e] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Euler()]
  return items.filter((i) => i.near.mesh.name.startsWith('street-props-market-stall')).map((i) => {
    i.m.decompose(p, q, s)
    return { x: p.x, z: p.z, yaw: e.setFromQuaternion(q, 'YXZ').y, scale: s.x }
  })
}

export const DRAW_CALLS = 4

export class TierYard {
  readonly world: World
  readonly group = new THREE.Group()
  tier: Tier = 1
  private wanted: Tier = 1
  stands: readonly Stand[] = []
  private solids: readonly BaseCollider[] = []
  private readonly floor: THREE.Mesh
  private readonly works: THREE.Mesh
  private readonly cards: THREE.Mesh
  private readonly looks: Looks
  private readonly palette: Palette
  private readonly calm: boolean
  private readonly undo: () => void
  private readonly ended: () => void
  private muted = false
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, tier: Tier, calm: boolean, ended: () => void = () => undefined) {
    this.world = world
    this.calm = calm
    this.ended = ended
    const { faction, seed } = world.plan
    const { shadows } = CITY_QUALITY[world.quality]
    this.palette = paletteOf(createTheme(faction, seed))
    this.looks = new Looks(this.palette.glow, shadows)
    const mesh = (name: string, material: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), material)
      m.name = `base-tier-${name}`
      m.visible = false
      this.group.add(m)
      return m
    }
    // (all three from the start, whatever the tier: their shaders are compiled behind the city's loading page)
    this.floor = mesh('floor', this.looks.floor)
    this.floor.receiveShadow = shadows
    // after the ground itself, before everything that is seen through
    this.floor.renderOrder = 1
    this.works = mesh('works', this.looks.works)
    this.works.castShadow = this.works.receiveShadow = shadows
    this.cards = mesh('cards', this.looks.cards)
    // (laid out in the shader: its bounds say nothing)
    this.cards.frustumCulled = false
    this.cards.renderOrder = 6
    this.group.name = 'base-tier-upgrades'

    // Only this one city hears of it. Others wrap the same doors after us, and once we are gone ours only pass on.
    const { colliders, switchView, dispose } = world
    const solid: World['colliders'] = () => {
      const all = colliders.call(world)
      return this.gone || this.muted || world.view !== 'outpost' ? all : [...all, ...this.solids]
    }
    const views: World['switchView'] = (next, player) => {
      switchView.call(world, next, player)
      this.setTier(this.wanted)
      this.show()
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
    this.setTier(tier)
  }

  /** The base has grown. */
  setTier(tier: Tier): void {
    this.wanted = tier
    const { world, palette } = this
    // (the ground is looked over in the outpost: in another view it is done on coming back)
    if (this.gone || tier === this.tier || world.view !== 'outpost') return
    this.tier = tier
    const { plan } = world
    this.muted = true
    const shapes = buildShapes(world.colliders())
    this.muted = false
    this.stands = arrange(plan, tier, shapes)
    this.solids = this.stands.map(solidOf)
    const put = (m: THREE.Mesh, g: THREE.BufferGeometry | null): void => {
      m.geometry.dispose()
      m.geometry = g ?? new THREE.BufferGeometry()
    }
    put(this.floor, floorGeometry(plan.faction, walkways(plan.layout, tier, shapes), tier, palette))
    put(this.works, worksGeometry(plan.faction, this.stands, tier === 1 ? [] : stallsOf(world), palette))
    put(this.cards, cardsGeometry(this.stands))
    this.show()
    world.onColliders?.()
  }

  /** The Giant City has paving and lamps of its own; the yard that is defended keeps its stones and is cleared of the rest. */
  private show(): void {
    const { view } = this.world
    const has = (m: THREE.Mesh): boolean => !!m.geometry.attributes.position
    this.floor.visible = view !== 'city' && has(this.floor)
    this.works.visible = view === 'outpost' && has(this.works)
    this.cards.visible = view === 'outpost' && has(this.cards)
  }

  /** Once a frame. Allocates nothing. */
  update(dt: number): void {
    if (this.gone || this.tier === 1) return
    const { uTime, uLamps, uFogK } = this.looks.uniforms
    if (!this.calm) uTime.value = (uTime.value + dt) % 3600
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
    for (const m of [this.floor, this.works, this.cards]) m.geometry.dispose()
    this.looks.dispose()
    this.ended()
    if (tell) this.world.onColliders?.()
  }
}
