// The night watch in one walkable base: it turns out at dusk, walks its beats along the yard's walls, and goes home at
// dawn, always where the player is not looking. While it is dark the yard's own lanterns and fires shine warmer too.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { CityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import type { Point } from '../../bases/layout/index.ts'
import { buildShapes } from '../../bases/walker/index.ts'
import { Guards } from './guards.ts'
import { Lanterns } from './lantern.ts'
import { Sentry, WARM, beatOf, duskOf, onDuty, swing, waver, wayOf, type Keep, type Way } from './rules.ts'

export type WatchWorld = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'floor' | 'people' | 'rim' | 'colliders' | 'place' | 'dispose' | 'update'>
/** Its own part that no method hands out. */
interface Inside { air: Pick<CityAtmosphere, 'root' | 'look'> }

/** Whoever comes or goes in sight of the player would pop up: they wait so long for them to look away (s). */
const PATIENCE = 6
/** Room kept round people who stand somewhere, and round doors (m). */
const ROOM = { people: 1, door: 1.3 } as const
const SIDES = [1, -1] as const
const BELOW = new THREE.Vector3(0, -50, 0)
const NOWHERE = wayOf([{ x: 0, z: 0 }, { x: 0, z: 1 }])

interface Post {
  sentry: Sentry
  way: Way | null
  out: boolean
  waited: number
}

export class NightWatch {
  readonly world: WatchWorld
  readonly group = new THREE.Group()
  readonly posts: Post[]
  private readonly guards: Guards
  private readonly lanterns: Lanterns
  private readonly lights: THREE.PointLight[] = []
  private readonly calm: boolean
  private readonly undo: () => void
  private readonly warm = new THREE.Color(WARM.r, WARM.g, WARM.b)
  private readonly at = new THREE.Vector3()
  private readonly frustum = new THREE.Frustum()
  private readonly m = new THREE.Matrix4()
  private readonly ball = new THREE.Sphere()
  private readonly shown: Guards['rings'] = []
  private duty = false
  private stale = true
  /** the first frame of a visit: whoever is on duty is simply there */
  private fresh = true
  private time = 0
  private gone = false

  constructor(world: WatchWorld, o: { calm: boolean }) {
    this.world = world
    this.calm = o.calm
    const { plan, quality } = world
    const { shadows } = CITY_QUALITY[quality]
    this.posts = SIDES.map(() => ({ sentry: new Sentry(NOWHERE), way: null, out: false, waited: 0 }))
    this.guards = new Guards({ faction: plan.faction, seed: plan.seed, sentries: this.posts.map((p) => p.sentry), fine: quality !== 'low', shadows })
    this.lanterns = new Lanterns(plan.faction, this.posts.length, shadows)
    this.group.name = 'base-night-watch'
    this.group.add(this.guards.group, this.lanterns.group)
    world.rim(this.guards.group)
    world.scene.add(this.group)
    this.group.visible = false
    ;(world as unknown as Inside).air.root.traverse((l) => { if (l instanceof THREE.PointLight) this.lights.push(l) })

    // Only this one city hears of it. Others wrap the same doors after us, and once we are gone ours only pass on.
    const { people, place, update, dispose } = world
    const about: WatchWorld['people'] = () => {
      const list = people.call(world)
      return this.gone || !this.group.visible ? list : [...list, ...this.shown]
    }
    // (something is built in the yard, perhaps in their way)
    const built: WatchWorld['place'] = (index, b, player) => {
      this.stale = true
      return place.call(world, index, b, player)
    }
    const turns: WatchWorld['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      if (this.gone) return
      // (this runs inside the city's own frame: it must never stop it)
      try {
        this.step(dt, player, camera)
      } catch (e) {
        console.error('night watch', e)
        this.dispose()
      }
    }
    const ends: WatchWorld['dispose'] = () => {
      this.dispose()
      dispose.call(world)
    }
    const ours = { people: about, place: built, update: turns, dispose: ends }
    const were = { people, place, update, dispose }
    type Door = keyof typeof ours
    const doors = Object.keys(ours) as Door[]
    const own = new Set(doors.filter((k) => Object.hasOwn(world, k)))
    Object.assign(world, ours)
    this.undo = () => {
      for (const k of doors) {
        if (world[k] !== ours[k]) continue
        if (own.has(k)) Object.assign(world, { [k]: were[k] })
        else delete (world as Partial<WatchWorld>)[k]
      }
    }
  }

  /** Looks for the beats on the ground as it is now. Whoever is out goes on from the nearest place on theirs. */
  private lay(): void {
    this.stale = false
    const { layout, waypoints, points } = this.world.plan
    const shapes = buildShapes(this.world.colliders())
    const keep: Keep[] = [
      ...points.map((p) => ({ x: p.x, z: p.z, r: ROOM.door })),
      ...waypoints.filter((w) => w.activity !== 'pass').map((w) => ({ x: w.x, z: w.z, r: ROOM.people })),
    ]
    this.posts.forEach((p, i) => {
      p.way = beatOf(layout.walls.inner, SIDES[i], shapes, keep)
      p.sentry.take(p.way ?? NOWHERE)
      if (!p.way) this.put(i, false)
    })
  }

  private step(dt: number, player: Point, camera: THREE.Camera): void {
    if (!(dt > 0)) return
    this.guards.record()
    const { look } = (this.world as unknown as Inside).air
    const here = this.world.view === 'outpost'
    if (here) this.warmth(duskOf(look.lamps))
    this.duty = onDuty(look.lamps, this.duty)
    let any = false
    for (let i = 0; i < this.posts.length; i++) any ||= this.posts[i].out
    if (!here || (!this.duty && !any)) {
      this.group.visible = false
      this.fresh = here && this.fresh
      return
    }
    if (this.stale) this.lay()
    this.time = (this.time + dt) % 3600
    const level = duskOf(look.lamps)
    this.shown.length = 0
    any = false
    for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i]
      if (p.out !== this.duty) this.change(i, dt, camera)
      if (!p.out) continue
      p.sentry.step(dt, player)
      any = true
    }
    this.fresh = false
    this.group.visible = any
    if (!any) return
    this.guards.update(dt, player)
    for (let i = 0; i < this.posts.length; i++) {
      const { out, sentry: s } = this.posts[i]
      // (both lanterns share their draw calls: one that is not out waits under the yard)
      if (!out) {
        this.lanterns.put(i, BELOW, 0, 0, 0)
        continue
      }
      this.shown.push(this.guards.rings[i])
      this.guards.hand(i, this.at)
      this.lanterns.put(i, this.at, s.yaw, swing(s.walked, s.speed, this.time, i, this.calm), level * waver(this.time, i, this.calm))
    }
    this.lanterns.sent(look.fogDensity)
  }

  /** Comes on duty, or goes off it, once nobody sees it. */
  private change(i: number, dt: number, camera: THREE.Camera): void {
    camera.updateMatrixWorld()
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const p = this.posts[i]
    const { way, sentry } = p
    if (p.out) {
      if (!this.seen(sentry.x, sentry.z)) this.put(i, false)
      return
    }
    if (!way) return
    p.waited += dt
    for (let k = 0; k < 8; k++) {
      sentry.stand(way.length * ((k * 0.618034 + 0.25) % 1))
      if (!this.fresh && p.waited < PATIENCE && this.seen(sentry.x, sentry.z)) continue
      this.put(i, true)
      return
    }
  }

  private put(i: number, out: boolean): void {
    const p = this.posts[i]
    p.out = out
    p.waited = 0
    this.guards.show(i, out)
  }

  private seen(x: number, z: number): boolean {
    this.ball.center.set(x, 1, z)
    this.ball.radius = 2.4
    return this.frustum.intersectsSphere(this.ball)
  }

  /** The city sets its lights' colours anew each frame: this leans them toward a warmer flame, and nothing adds up. */
  private warmth(dusk: number): void {
    if (dusk <= 0) return
    const { lights } = this
    for (let i = 0; i < lights.length; i++) if (lights[i].intensity > 0) lights[i].color.lerp(this.warm, WARM.share * dusk)
  }

  info() {
    return {
      duty: this.duty, visible: this.group.visible, lights: this.lights.length, ...this.guards.info(),
      out: this.posts.filter((p) => p.out).map(({ sentry: s }) => ({ x: s.x, z: s.z, yaw: s.yaw, speed: s.speed })),
      lanterns: this.posts.map((p, i) => (p.out ? this.lanterns.level(i) : 0)),
      beats: this.posts.map((p) => Math.round(p.way?.length ?? 0)),
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.undo()
    this.guards.dispose()
    this.lanterns.dispose()
    this.group.clear()
    this.group.removeFromParent()
  }
}
