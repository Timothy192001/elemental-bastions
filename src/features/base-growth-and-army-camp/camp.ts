// One walkable base's army camp: built once for all it may ever hold, then shown as far as the base has come. Growing
// copies a few triangle numbers into a buffer that is there already; nothing is made. What is new since the player last
// saw the yard comes up out of the ground before their eyes.
import * as THREE from 'three'
import type { CitizenWaypoint } from '../../bases/city-details/living-citizens/index.ts'
import type { StreetPropLibrary } from '../../bases/city-details/street-props/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { Patrol } from './patrol.ts'
import { ARMY, LOOP_LENGTH, loopOf, marchAt, patrolOf, placesOf, solidOf, standing, type Growth, type Item, type Quality, type Spot } from './rules.ts'
import { stamp, type Stamped } from './shapes.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'people' | 'rim' | 'colliders' | 'switchView' | 'dispose' | 'update' | 'onColliders'>

/** Seconds before what is new comes up, seconds it takes, and how deep it starts (m). */
export const RISE = { wait: 1.2, time: 1.6, deep: 4.7 } as const
const MINE = 'army-camp-'

export interface CampOptions {
  growth: Growth
  /** what the player saw here last; null: they have not been here, and nothing comes up */
  seen: Growth | null
  quality: Quality
  /** Reduce Motion: what is new simply stands there */
  calm: boolean
  /** the base may have grown: asked when the yard comes back into view */
  read?: () => Growth
  /** told once when it is over, also when the city itself goes */
  ended?: () => void
}

/** One draw call: some of the places, out of the buffers all of them share. */
class Lot {
  readonly mesh: THREE.InstancedMesh
  private readonly index: THREE.BufferAttribute
  private readonly all: Stamped

  constructor(all: Stamped, library: StreetPropLibrary, name: string, shadows: boolean) {
    this.all = all
    const g = new THREE.BufferGeometry()
    for (const [k, a] of Object.entries(all.attributes)) g.setAttribute(k, a)
    this.index = new THREE.BufferAttribute(new Uint32Array(all.index.length), 1).setUsage(THREE.DynamicDrawUsage)
    g.setIndex(this.index)
    g.boundingSphere = all.sphere.clone()
    // (instanced like the other props, one of it: the shader is the one they have)
    const m = (this.mesh = new THREE.InstancedMesh(g, library.material, 1))
    m.setMatrixAt(0, new THREE.Matrix4())
    m.name = name
    m.customDepthMaterial = library.depthMaterial
    m.castShadow = shadows
    m.receiveShadow = true
    m.boundingSphere = all.sphere.clone()
    m.visible = false
  }

  show(places: readonly number[]): void {
    let n = 0
    for (const i of places) {
      const { start, count } = this.all.ranges[i]
      ;(this.index.array as Uint32Array).set(this.all.index.subarray(start, start + count), n)
      n += count
    }
    this.mesh.geometry.setDrawRange(0, n)
    this.mesh.visible = n > 0
    this.index.clearUpdateRanges()
    this.index.addUpdateRange(0, n)
    this.index.needsUpdate = true
  }

  get triangles(): number {
    return this.mesh.visible ? this.mesh.geometry.drawRange.count / 3 : 0
  }
}

export class ArmyCamp {
  readonly world: World
  readonly group = new THREE.Group()
  readonly places: readonly Item[]
  readonly patrol: Patrol | null
  growth: Growth
  /** which places are filled */
  now: readonly number[] = []
  private readonly quality: Quality
  private readonly calm: boolean
  private readonly read: (() => Growth) | undefined
  private readonly ended: (() => void) | undefined
  private readonly stood: Lot
  private readonly fresh: Lot
  private solids: readonly BaseCollider[] = []
  private readonly undo: () => void
  /** seconds since something new was laid out; below 0: nothing is on its way up */
  private rising = -1
  private muted = false
  private gone = false

  constructor(world: World, o: CampOptions) {
    this.world = world
    this.quality = o.quality
    this.calm = o.calm
    this.read = o.read
    this.ended = o.ended
    this.growth = o.growth
    const { plan } = world
    const { library } = world as unknown as { library: StreetPropLibrary }
    const { shadows } = CITY_QUALITY[o.quality]
    const shapes = buildShapes(world.colliders())
    this.places = placesOf(plan.layout)
    const all = stamp(this.places, library, o.quality === 'low' ? 'far' : 'near')
    this.stood = new Lot(all, library, 'army-camp', shadows)
    this.fresh = new Lot(all, library, 'army-camp-new', shadows)
    const loop = loopOf(plan.layout, shapes)
    this.patrol = loop && new Patrol({
      faction: plan.faction, seed: plan.seed, at: loop, most: patrolOf(ARMY.most, o.quality), fine: o.quality !== 'low', shadows,
    })
    this.group.name = 'base-growth-and-army-camp'
    this.group.add(this.stood.mesh, this.fresh.mesh)
    if (this.patrol) {
      this.group.add(this.patrol.group)
      world.rim(this.patrol.group)
    }
    if (loop) this.reserve(loop)
    world.scene.add(this.group)

    // Only this one city hears of it. Others wrap the same doors after us, and once we are gone ours only pass on.
    const { colliders, switchView, dispose, people, update } = world
    const solid: World['colliders'] = () => {
      const list = colliders.call(world)
      return this.gone || this.muted || world.view !== 'outpost' ? list : [...list, ...this.solids]
    }
    const about: World['people'] = () => {
      const list = people.call(world)
      return this.gone || !this.patrol || world.view !== 'outpost' ? list : [...list, ...this.patrol.rings]
    }
    const views: World['switchView'] = (next, player) => {
      switchView.call(world, next, player)
      if (this.gone) return
      this.group.visible = world.view === 'outpost'
      // back from a raid, perhaps with a victory more
      if (this.group.visible) this.grow(this.read?.() ?? this.growth)
    }
    const turns: World['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      this.step(dt, player)
    }
    const ends: World['dispose'] = () => {
      this.end(false)
      dispose.call(world)
    }
    const ours = { colliders: solid, people: about, switchView: views, update: turns, dispose: ends }
    const own = new Set((Object.keys(ours) as (keyof typeof ours)[]).filter((k) => Object.hasOwn(world, k)))
    const were = { colliders, people, switchView, update, dispose }
    Object.assign(world, ours)
    this.undo = () => {
      for (const k of Object.keys(ours) as (keyof typeof ours)[]) {
        if (world[k] !== ours[k]) continue
        if (own.has(k)) Object.assign(world, { [k]: were[k] })
        else delete (world as Partial<World>)[k]
      }
    }
    this.group.visible = world.view === 'outpost'
    this.lay(o.growth, o.seen ? standing(this.places, o.seen, shapes) : null, shapes)
  }

  /** The crowd and other features look for their places clear of these. */
  private reserve(loop: Spot): void {
    const p = { x: 0, z: 0, yaw: 0 }
    const n = Math.ceil(LOOP_LENGTH / 2.4)
    for (let i = 0; i < n; i++) {
      marchAt(loop, (LOOP_LENGTH * i) / n, p)
      this.world.plan.waypoints.push({ id: `${MINE}${i}`, x: p.x, z: p.z, activity: 'idle' } satisfies CitizenWaypoint)
    }
  }

  /** The base has come further, or an army has come home smaller. */
  grow(g: Growth): void {
    const was = this.growth
    // (the ground is looked over in the outpost: in another view it is done on coming back)
    if (this.gone || this.world.view !== 'outpost' || (g.tier === was.tier && g.victories === was.victories && g.army === was.army)) return
    this.muted = true
    const shapes = buildShapes(this.world.colliders())
    this.muted = false
    this.lay(g, this.now, shapes)
    this.world.onColliders?.()
  }

  private lay(g: Growth, before: readonly number[] | null, shapes: ReturnType<typeof buildShapes>): void {
    this.growth = g
    this.now = standing(this.places, g, shapes)
    this.solids = this.now.map((i) => solidOf(this.places[i]))
    const added = before && !this.calm ? this.now.filter((i) => !before.includes(i)) : []
    this.stood.show(this.now.filter((i) => !added.includes(i)))
    this.fresh.show(added)
    this.fresh.mesh.position.y = -RISE.deep
    this.fresh.mesh.updateMatrixWorld()
    this.rising = added.length ? 0 : -1
    this.patrol?.muster(patrolOf(g.army, this.quality))
  }

  /** Every frame of the walk, after the city's own. */
  private step(dt: number, player: Spot): void {
    if (this.gone || !this.group.visible || !(dt > 0)) return
    this.patrol?.update(dt, player)
    if (this.rising < 0) return
    this.rising += dt
    const k = Math.min(1, Math.max(0, (this.rising - RISE.wait) / RISE.time))
    this.fresh.mesh.position.y = -RISE.deep * (1 - k) ** 3
    if (k < 1) return
    // it all stands: one draw call again
    this.rising = -1
    this.stood.show(this.now)
    this.fresh.show([])
  }

  /** What stands now, for checks. */
  info() {
    const kinds: Partial<Record<Item['kind'], number>> = {}
    for (const i of this.now) kinds[this.places[i].kind] = (kinds[this.places[i].kind] ?? 0) + 1
    const p = this.patrol?.info()
    return {
      growth: this.growth, visible: this.group.visible, kinds, marching: this.patrol?.size ?? 0, rising: this.rising >= 0,
      draws: +this.stood.mesh.visible + +this.fresh.mesh.visible + (p?.draws ?? 0),
      triangles: this.stood.triangles + this.fresh.triangles + (p?.triangles ?? 0),
    }
  }

  /** Away with it in a city that goes on: its walker is told that the ground is free again. */
  dispose(): void {
    this.end(true)
  }

  private end(tell: boolean): void {
    if (this.gone) return
    this.gone = true
    this.undo()
    const { waypoints } = this.world.plan
    for (let i = waypoints.length - 1; i >= 0; i--) if (waypoints[i].id.startsWith(MINE)) waypoints.splice(i, 1)
    this.patrol?.dispose()
    // (the props' material and its shadow belong to the city)
    for (const { mesh } of [this.stood, this.fresh]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.group.clear()
    this.group.removeFromParent()
    this.ended?.()
    if (tell) this.world.onColliders?.()
  }
}
