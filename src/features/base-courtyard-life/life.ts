// The life in one starter base: who does what now, the cart on its way, and what of it is solid. Made as the city takes
// its first step, still behind the loading screen, so its shaders are ready with the rest.
import * as THREE from 'three'
import type { StreetPropLibrary } from '../../bases/city-details/street-props/index.ts'
import type { CitizenWaypoint } from '../../bases/city-details/living-citizens/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { buildShapes, type Shape } from '../../bases/walker/index.ts'
import { Cast, type Mind, type Person } from './cast.ts'
import { CART, cartGeometry, heapsGeometry, wheelGeometry } from './goods.ts'
import type { Look } from './poses.ts'
import { along, arrange, CAST, reserved, sameAs, type Plan, type Post, type Quality, type Spot } from './rules.ts'
import { SPAR, SPAR_ROUND, sparAt, type Moment } from './spar.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'people' | 'rim' | 'colliders'>
type Ring = ReturnType<CityWorld['people']>[number]

export const LIFE = {
  /** m/s */
  walk: 0.95, pull: 0.82, gain: 0.8,
  /** rad/s */
  turn: 3.2,
  /** the player is greeted within `notice` (m), until past `leave` or for `patience` seconds, and not again before `again` */
  notice: 1.9, leave: 3.2, patience: 5, again: 14,
  /** whoever is this near before the cart is let by (m) */
  way: 1.35,
  /** seconds at a heap, at a scout's place, and at an errand's end */
  load: 11, watch: 9, errand: 8,
} as const

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const toward = (now: number, want: number, most: number): number => now + Math.max(-most, Math.min(most, want - now))

interface Meeting { met: number; since: number }

interface Pair { a: Person; b: Person; at: Spot; t: number; spin: number; r: number; on: boolean; meet: Meeting }
interface Errand { p: Person; posts: Post[]; to: number; stay: number; looks: readonly (Look | 'work' | null)[]; turn: number; meet: Meeting; on: boolean }
interface Tower { p: Person; at: Spot; turn: number; stay: number; on: boolean; to: Post }

const LOOKOUT: readonly { x: number; z: number; look: Look }[] = [
  // (x is mirrored with the corner. Mostly at the two rails towards the yard: further in, the parapet hides them from below)
  { x: 1.22, z: 0.45, look: 'rail' }, { x: 1.22, z: 0.45, look: 'wave' }, { x: 0.4, z: 1.22, look: 'shade' },
  { x: 0.4, z: 1.22, look: 'point' }, { x: 1.22, z: 0.45, look: 'shade' }, { x: -0.95, z: -1.15, look: 'shade' },
]

const placed = (list: readonly Person[], i: number): Person | null => list[i] ?? null

/** Keeps our places in the plan the other features read, so nobody else is sent to stand there. */
export function reserve(world: World): Plan {
  const plan = arrange(world.plan.layout, buildShapes(world.colliders()), world.quality)
  keepFree(world, plan)
  return plan
}

const MINE = 'courtyard-life-'
function keepFree(world: World, plan: Plan): void {
  const { waypoints } = world.plan
  for (let i = waypoints.length - 1; i >= 0; i--) if (waypoints[i].id.startsWith(MINE)) waypoints.splice(i, 1)
  waypoints.push(...reserved(plan).map((s, i): CitizenWaypoint => ({ id: `${MINE}${i}`, x: s.x, z: s.z, activity: 'idle' })))
}

export class CourtyardLife {
  readonly world: World
  readonly cast: Cast
  plan: Plan
  private readonly group = new THREE.Group()
  private readonly quality: Quality
  private readonly recruits: Person[]
  private readonly merchants: Person[]
  private readonly pairs: Pair[] = []
  private readonly errands: Errand[] = []
  private readonly tower: Tower
  private readonly scout: Errand
  private readonly carter: Person
  private readonly cartMeet: Meeting = { met: 0, since: LIFE.again }
  private readonly moment: Moment = { phase: 0, radius: 0, turn: 0 }
  private readonly at: Spot = { x: 0, z: 0 }
  /** the cart: how far along its round, how fast, its axle, its heading, seconds left at a stop (0: on its way) */
  private s = 0
  private v = 0
  private readonly axle: Spot = { x: 0, z: 0 }
  private heading = 0
  private rolled = 0
  private left = 0
  /** which of the round's stops comes next */
  private next = 1
  private readonly body: THREE.InstancedMesh | null = null
  private readonly wheels: THREE.InstancedMesh | null = null
  private heaps: THREE.InstancedMesh | null = null
  private readonly library: StreetPropLibrary | null
  private readonly shadows: boolean
  private readonly m4 = new THREE.Matrix4()
  private readonly turnY = new THREE.Matrix4()
  private readonly turnX = new THREE.Matrix4()
  private readonly rings: Ring[] = []
  private readonly everybody: Ring[] = []
  /** the city's own people, for the cart to wait for */
  private readonly others: Ring[] = []
  private shapes: readonly Shape[] | null = null
  private since = 1
  private print = ''
  private player: { x: number; z: number } | null = null
  private readonly calm: boolean
  private readonly unhook: () => void
  private gone = false

  constructor(world: World, quality: Quality, shapes: readonly Shape[], calm = false) {
    this.world = world
    this.quality = quality
    this.calm = calm
    const n = CAST[quality]
    this.shadows = quality !== 'low'
    this.plan = arrange(world.plan.layout, shapes, quality)
    this.cast = new Cast({
      faction: world.plan.faction, seed: world.plan.seed, recruits: n.pairs * 2 + n.tower + n.scout, merchants: n.carter + n.tender + n.supplier,
      fine: quality !== 'low', shadows: this.shadows,
      groundAt: (x, z) => {
        const { tower } = this.plan
        return tower && Math.abs(x - tower.x) < 1.8 && Math.abs(z - tower.z) < 1.8 ? tower.deck : 0
      },
      think: (dt) => this.think(dt),
    })
    this.recruits = this.cast.people.filter((p) => p.mind.role === 'recruit')
    this.merchants = this.cast.people.filter((p) => p.mind.role === 'merchant')
    const meet = (): Meeting => ({ met: 0, since: LIFE.again })
    for (let i = 0; i < n.pairs; i++) {
      this.pairs.push({ a: this.recruits[i * 2], b: this.recruits[i * 2 + 1], at: { x: 0, z: 0 }, t: i * SPAR_ROUND * 0.45 + SPAR.bow + 1, spin: i * 2 + 0.6, r: SPAR.wide, on: false, meet: meet() })
    }
    const errand = (p: Person | null, looks: Errand['looks'], stay: number): Errand | null => {
      if (!p) return null
      const e: Errand = { p, posts: [], to: 0, stay, looks, turn: 0, meet: meet(), on: false }
      this.errands.push(e)
      return e
    }
    this.tower = { p: this.recruits[n.pairs * 2], at: { x: 0, z: 0 }, turn: 0, stay: 3, on: false, to: { x: 0, z: 0, yaw: 0 } }
    this.scout = errand(placed(this.recruits, n.pairs * 2 + 1), [null, 'up', 'shade', 'up'], LIFE.watch) ?? { p: this.recruits[0], posts: [], to: 0, stay: 0, looks: [], turn: 0, meet: meet(), on: false }
    this.carter = this.merchants[0]
    if (n.tender) errand(this.merchants[1], ['work', null], LIFE.errand)
    errand(this.merchants[n.carter + n.tender], ['work'], LIFE.errand)

    // (the props' own material and shadow: nothing new to compile, and the moon's edge is on it already)
    this.library = (world as unknown as { library?: StreetPropLibrary }).library ?? null
    if (this.library && this.plan.round) {
      this.body = this.mesh('cart', cartGeometry(this.library.theme), 1)
      this.wheels = this.mesh('wheels', wheelGeometry(this.library.theme), 2)
    }
    this.group.name = 'base-courtyard-life'
    this.group.add(this.cast.group)
    world.rim(this.cast.group)
    world.scene.add(this.group)
    this.settle(this.plan)
    this.shapes = shapes

    // the player steps round ours as round everybody else, and the crowd keeps off them
    const { people } = world
    const own = Object.hasOwn(world, 'people')
    const all: World['people'] = () => {
      const list = people.call(world)
      if (this.gone || !this.group.visible) return list
      // (asked for several times a frame: always the same list, read at once by whoever asks)
      const { everybody } = this
      everybody.length = 0
      for (const p of list) everybody.push(p)
      for (const p of this.rings) everybody.push(p)
      return everybody
    }
    world.people = all
    this.unhook = () => {
      if (world.people !== all) return
      if (own) world.people = people
      else delete (world as Partial<World>).people
    }
  }

  private mesh(name: string, geometry: THREE.BufferGeometry, n: number): THREE.InstancedMesh {
    const { material, depthMaterial } = this.library!
    const mesh = new THREE.InstancedMesh(geometry, material, n)
    mesh.name = `courtyard-${name}`
    mesh.customDepthMaterial = depthMaterial
    mesh.castShadow = this.shadows
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.2)
    this.group.add(mesh)
    return mesh
  }

  /** Everybody to their place: at the start, and when something has been built on one. */
  private settle(plan: Plan): void {
    const print = sameAs(plan)
    if (print === this.print) return
    this.print = print
    this.plan = plan
    const show = (p: Person, on: boolean): void => this.cast.show(this.cast.people.indexOf(p), on)
    const stand = (p: Person, at: Spot, yaw: number): void => {
      Object.assign(p.mind, { x: at.x, z: at.z, yaw, speed: 0, vx: 0, vz: 0, state: 'idle', attending: false })
    }
    this.pairs.forEach((q, i) => {
      const at = plan.pairs[i]
      q.on = !!at
      show(q.a, q.on)
      show(q.b, q.on)
      if (!at) return
      q.at = at
      this.placePair(q)
    })
    const post = (e: Errand, posts: Post[]): void => {
      e.posts = posts
      e.on = posts.length > 0
      show(e.p, e.on)
      if (e.on) stand(e.p, posts[e.to %= posts.length], posts[e.to].yaw)
    }
    const { scout } = plan
    for (const e of this.errands) post(e, e === this.scout ? scout : e.p === this.merchants[1] && CAST[this.quality].tender ? plan.tender : plan.supplier)
    const { tower } = plan
    this.tower.on = !!tower
    show(this.tower.p, !!tower)
    if (tower) {
      this.tower.at = tower
      this.aim()
      stand(this.tower.p, this.tower.to, this.tower.to.yaw)
    }
    const { round } = plan
    const cart = !!(round && this.body && this.wheels)
    show(this.carter, cart)
    if (this.body) this.body.visible = cart
    if (this.wheels) this.wheels.visible = cart
    if (round && cart) {
      this.s = round.stops[0] + 2
      this.next = 1
      this.left = 0
      along(round, this.s - CART.shaft, this.axle)
      along(round, this.s, this.at)
      this.heading = Math.atan2(this.at.x - this.axle.x, this.at.z - this.axle.z)
      stand(this.carter, this.at, this.heading)
      this.pull(1e-3)
      this.drawCart()
    }
    this.heaps?.geometry.dispose()
    this.heaps?.removeFromParent()
    this.heaps?.dispose()
    this.heaps = null
    const g = this.library && heapsGeometry(this.library.theme, plan.heaps)
    if (g) {
      this.heaps = this.mesh('heaps', g, 1)
      this.heaps.setMatrixAt(0, this.m4.identity())
      this.heaps.boundingSphere!.copy(g.boundingSphere!)
    }
    this.solid()
    keepFree(this.world, plan)
  }

  /** The circles the player steps round: ours on the ground, the cart, and the heaps. */
  private solid(): void {
    this.rings.length = 0
    const ring = (x: number, z: number, radius: number): number => this.rings.push({ kind: 'citizen', x, z, radius })
    for (const p of this.cast.people) if (this.onGround(p)) ring(p.mind.x, p.mind.z, 0.32)
    if (this.body?.visible) {
      ring(0, 0, 0.62)
      ring(0, 0, 0.42)
    }
    const { market, store, forge } = this.plan.heaps
    for (const h of [market, store, forge]) if (h) ring(h.x, h.z, 0.66)
    this.follow()
  }

  private onGround(p: Person): boolean {
    return p !== this.tower.p && this.cast.shown(this.cast.people.indexOf(p))
  }

  private follow(): void {
    let i = 0
    for (let n = 0; n < this.cast.people.length; n++) {
      const p = this.cast.people[n]
      if (p === this.tower.p || !this.cast.shown(n)) continue
      this.rings[i].x = p.mind.x
      this.rings[i++].z = p.mind.z
    }
    if (!this.body?.visible) return
    const s = Math.sin(this.heading)
    const c = Math.cos(this.heading)
    this.rings[i].x = this.axle.x
    this.rings[i++].z = this.axle.z
    this.rings[i].x = this.axle.x + s * 0.72
    this.rings[i].z = this.axle.z + c * 0.72
  }

  /** Every frame of the walk. `shapes`: what the player bumps into. */
  update(dt: number, player: { x: number; z: number }, shapes: readonly Shape[]): void {
    const here = this.world.view === 'outpost'
    if (this.group.visible !== here) this.group.visible = here
    if (!here || !(dt > 0)) return
    this.since += dt
    if (this.since >= 0.5) {
      this.since = 0
      this.others.length = 0
      for (const p of this.world.people()) if (!this.rings.includes(p)) this.others.push(p)
      if (shapes !== this.shapes) {
        this.shapes = shapes
        this.settle(arrange(this.world.plan.layout, shapes, this.quality))
      }
    }
    this.player = player
    this.cast.update(dt, player)
  }

  // --- what they do

  private think(whole: number): void {
    const n = Math.max(1, Math.ceil(Math.min(whole, 0.5) / 0.05 - 1e-9))
    const dt = Math.min(whole, 0.5) / n
    for (let i = 0; i < n; i++) {
      for (const p of this.cast.people) {
        p.mind.clock += dt
        p.mind.stateT += dt
      }
      for (const q of this.pairs) if (q.on) this.spar(q, dt)
      for (const e of this.errands) if (e.on) this.errand(e, dt)
      if (this.tower.on) this.lookout(dt)
      if (this.body?.visible) this.pull(dt)
    }
    this.follow()
    if (this.body?.visible) this.drawCart()
  }

  private become(m: Mind, state: Mind['state']): void {
    if (m.state === state) return
    m.state = state
    m.stateT = 0
  }

  /** Moves somebody, and keeps what the walk is drawn from true. */
  private step(m: Mind, x: number, z: number, dt: number): void {
    m.vx = (x - m.x) / dt
    m.vz = (z - m.z) / dt
    m.speed = Math.sqrt(m.vx * m.vx + m.vz * m.vz)
    m.walked += m.speed * dt
    m.x = x
    m.z = z
  }

  private face(m: Mind, yaw: number, dt: number, rate: number = LIFE.turn): boolean {
    const off = wrap(yaw - m.yaw)
    m.yaw = wrap(m.yaw + Math.max(-rate * dt, Math.min(rate * dt, off * Math.min(1, dt * 9))))
    return Math.abs(off) < 0.12
  }

  /** Whether the player, `d` metres off, is being greeted. */
  private meets(q: Meeting, d: number, dt: number): boolean {
    q.since += dt
    if (q.met > 0) {
      q.met += dt
      if (d > LIFE.leave || q.met > LIFE.patience) {
        q.met = 0
        q.since = 0
      }
    } else if (d < LIFE.notice && q.since >= LIFE.again) q.met = dt
    return q.met > 0
  }

  private toPlayer(x: number, z: number): number {
    if (!this.player) return Infinity
    const dx = this.player.x - x
    const dz = this.player.z - z
    return Math.sqrt(dx * dx + dz * dz)
  }

  private greet(p: Person, dt: number): void {
    const m = p.mind
    m.attending = true
    this.become(m, 'idle')
    this.step(m, m.x, m.z, dt)
    this.face(m, Math.atan2(this.player!.x - m.x, this.player!.z - m.z), dt)
  }

  private placePair(q: Pair): void {
    const s = Math.sin(q.spin)
    const c = Math.cos(q.spin)
    q.a.mind.x = q.at.x + s * q.r
    q.a.mind.z = q.at.z + c * q.r
    q.a.mind.yaw = wrap(q.spin + Math.PI)
    q.b.mind.x = q.at.x - s * q.r
    q.b.mind.z = q.at.z - c * q.r
    q.b.mind.yaw = wrap(q.spin)
  }

  private spar(q: Pair, dt: number): void {
    // (the pair is greeted as one: near either of them)
    if (this.meets(q.meet, Math.min(this.toPlayer(q.a.mind.x, q.a.mind.z), this.toPlayer(q.b.mind.x, q.b.mind.z)), dt)) {
      this.greet(q.a, dt)
      this.greet(q.b, dt)
      // and they begin again with a bow
      q.t = 0
      return
    }
    q.t += dt
    sparAt(q.t, 0, q.a.shape, this.moment)
    sparAt(q.t, 1, q.b.shape, this.moment)
    q.spin += this.moment.turn * dt
    q.r = toward(q.r, this.moment.radius, SPAR.close * dt)
    const s = Math.sin(q.spin)
    const c = Math.cos(q.spin)
    for (let side = 1; side >= -1; side -= 2) {
      const p = side === 1 ? q.a : q.b
      const m = p.mind
      m.attending = false
      p.look = 'spar'
      this.become(m, 'idle')
      this.step(m, q.at.x + s * q.r * side, q.at.z + c * q.r * side, dt)
      this.face(m, side === 1 ? q.spin + Math.PI : q.spin, dt)
    }
  }

  /** Between two places: something to do at each, and an easy walk. */
  private errand(e: Errand, dt: number): void {
    const { p, posts } = e
    const m = p.mind
    if (this.meets(e.meet, this.toPlayer(m.x, m.z), dt)) return this.greet(p, dt)
    m.attending = false
    const to = posts[e.to]
    const dx = to.x - m.x
    const dz = to.z - m.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d > 0.04) {
      p.look = null
      this.become(m, 'walk')
      const way = Math.atan2(dx, dz)
      this.face(m, way, dt)
      // (they turn first, wait for whoever stands in the way, and slow into the last step)
      const shut = this.toPlayer(m.x + (dx / d) * 0.6, m.z + (dz / d) * 0.6) < 0.75
      const want = shut ? 0 : Math.max(0, Math.cos(wrap(way - m.yaw))) ** 2 * Math.min(LIFE.walk, 0.22 + d * 1.3)
      const go = Math.min(d, toward(m.speed, want, 2.4 * dt) * dt)
      this.step(m, m.x + (dx / d) * go, m.z + (dz / d) * go, dt)
      e.stay = 0
      return
    }
    this.step(m, m.x, m.z, dt)
    const look = e.looks[e.turn % e.looks.length]
    this.become(m, look === 'work' ? 'work' : 'idle')
    p.look = look === 'work' ? null : look
    // the one below waves back up
    const { tower } = this
    if (e === this.scout && tower.on && tower.p.look === 'wave') {
      if (this.face(m, Math.atan2(tower.at.x - m.x, tower.at.z - m.z), dt)) p.look = 'wave'
    } else this.face(m, to.yaw, dt)
    e.stay += dt
    if (e.stay < (e === this.scout ? LIFE.watch : LIFE.errand) + (m.id % 3)) return
    e.stay = 0
    e.turn++
    // (two things here, or on to the other place)
    if (e.looks.length < 2 || e.turn % 2 === 0) e.to = (e.to + 1) % posts.length
  }

  /** Where the lookout goes next, and which way they look there. */
  private aim(): void {
    const { tower } = this
    const next = LOOKOUT[tower.turn % LOOKOUT.length]
    const side = tower.at.x < 0 ? 1 : -1
    tower.to.x = tower.at.x + side * next.x
    tower.to.z = tower.at.z + next.z
    tower.to.yaw = Math.abs(next.x) > Math.abs(next.z) ? (Math.sign(next.x) * side * Math.PI) / 2 : next.z > 0 ? 0 : Math.PI
    // the wave goes to the one below, who stands before the tower
    if (next.look === 'wave' && this.plan.scout.length) {
      const s = this.plan.scout[1]
      tower.to.yaw = Math.atan2(s.x - tower.to.x, s.z - tower.to.z)
    }
  }

  private lookout(dt: number): void {
    const { tower } = this
    const { p, to } = tower
    const m = p.mind
    const dx = to.x - m.x
    const dz = to.z - m.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (d > 0.04) {
      p.look = null
      this.become(m, 'walk')
      const way = Math.atan2(dx, dz)
      this.face(m, way, dt)
      const want = Math.max(0, Math.cos(wrap(way - m.yaw))) ** 2 * Math.min(0.75, 0.2 + d * 1.2)
      const go = Math.min(d, toward(m.speed, want, 2 * dt) * dt)
      this.step(m, m.x + (dx / d) * go, m.z + (dz / d) * go, dt)
      return
    }
    this.step(m, m.x, m.z, dt)
    this.become(m, 'idle')
    const there = this.face(m, to.yaw, dt)
    const { look } = LOOKOUT[tower.turn % LOOKOUT.length]
    p.look = !there && !p.look ? null : this.calm && look === 'wave' ? 'rail' : look
    tower.stay += dt
    if (tower.stay < (look === 'wave' || look === 'point' ? 4 : LIFE.watch)) return
    tower.stay = 0
    tower.turn++
    this.aim()
  }

  /** The carter and the cart behind: the axle is drawn after them, so the wheels roll and never slide. */
  private pull(dt: number): void {
    const round = this.plan.round!
    const p = this.carter
    const m = p.mind
    const s = Math.sin(this.heading)
    const c = Math.cos(this.heading)
    const meets = this.v < 0.05 && this.meets(this.cartMeet, this.toPlayer(m.x, m.z), dt)
    m.attending = false
    if (this.left > 0) {
      // at a heap: the shafts let go, round to the load, and back to them
      this.left -= dt
      const back = this.left < 1.6
      p.grip = toward(p.grip, back && Math.abs(wrap(this.heading - m.yaw)) < 0.2 ? 1 : 0, dt * 2.2)
      if (meets && !back) this.greet(p, dt)
      else {
        this.step(m, m.x, m.z, dt)
        const letting = p.grip > 0.02 && !back
        if (!letting) this.face(m, back ? this.heading : this.heading + Math.PI, dt)
        this.become(m, back || letting ? 'idle' : 'work')
      }
      if (this.left <= 0) {
        // (never off without both hands on it)
        if (p.grip < 0.98) this.left = 0.05
        else this.next = 1 - this.next
      }
    } else {
      this.become(m, 'walk')
      p.grip = toward(p.grip, 1, dt * 2.2)
      const gap = (((round.stops[this.next] - this.s) % round.length) + round.length) % round.length
      const want = this.shut(s, c) ? 0 : Math.min(LIFE.pull, 0.1 + gap * 0.9)
      this.v = toward(this.v, want, LIFE.gain * dt * (want < this.v ? 2 : 1))
      const go = Math.min(gap, this.v * dt)
      this.s = (this.s + go) % round.length
      along(round, this.s, this.at)
      this.step(m, this.at.x, this.at.z, dt)
      const ax = this.at.x - this.axle.x
      const az = this.at.z - this.axle.z
      const l = Math.sqrt(ax * ax + az * az) || 1
      const roll = l - CART.shaft
      this.axle.x += (ax / l) * roll
      this.axle.z += (az / l) * roll
      this.heading = Math.atan2(ax, az)
      this.rolled += roll / CART.wheel
      // between the shafts one goes nearly the way they point
      const dir = this.v > 0.05 ? Math.atan2(m.vx, m.vz) : this.heading
      this.face(m, this.heading + wrap(dir - this.heading) * 0.35, dt)
      if (gap - go < 0.015) {
        this.v = 0
        this.left = LIFE.load
      }
    }
    // where the shafts are, as the carter's own hands know it
    const off = wrap(this.heading - m.yaw)
    const os = Math.sin(off)
    const oc = Math.cos(off)
    for (let i = 0; i < 6; i += 3) {
      const side = i ? -1 : 1
      const x = CART.grip[0] * side
      const z = 0.03
      p.grips[i] = x * oc + z * os
      p.grips[i + 1] = CART.grip[1]
      p.grips[i + 2] = -x * os + z * oc
    }
    p.gripX = os
    p.gripZ = oc
  }

  /** Is anybody in the cart's way? */
  private shut(s: number, c: number): boolean {
    const x = this.at.x + s * 0.9
    const z = this.at.z + c * 0.9
    if (this.toPlayer(x, z) < LIFE.way) return true
    for (const o of this.others) {
      const dx = o.x - x
      const dz = o.z - z
      if (dx * dx + dz * dz < 0.75 * 0.75) return true
    }
    return false
  }

  private drawCart(): void {
    const { body, wheels, m4, turnX, turnY } = this
    const { x, z } = this.axle
    turnY.makeRotationY(this.heading)
    body!.setMatrixAt(0, m4.copy(turnY).setPosition(x, 0, z))
    turnX.makeRotationX(this.rolled % (Math.PI * 2))
    const s = Math.sin(this.heading)
    const c = Math.cos(this.heading)
    for (let i = 0; i < 2; i++) {
      const side = i ? -CART.track : CART.track
      wheels!.setMatrixAt(i, m4.multiplyMatrices(turnY, turnX).setPosition(x + c * side, CART.wheel, z - s * side))
    }
    body!.instanceMatrix.needsUpdate = wheels!.instanceMatrix.needsUpdate = true
    body!.boundingSphere!.center.set(x, 0.7, z)
    wheels!.boundingSphere!.center.set(x, 0.5, z)
  }

  get inScene(): boolean {
    return !!this.group.parent
  }

  /** What goes on now, for checks. */
  info() {
    const { people } = this.cast
    let draws = 0
    this.group.traverse((o) => { if (o instanceof THREE.InstancedMesh && o.visible) draws++ })
    return {
      visible: this.group.visible, draws, people: people.filter((_, i) => this.cast.shown(i)).length,
      sparring: this.pairs.filter((q) => q.on && q.a.look === 'spar' && !q.a.mind.attending).length,
      phase: this.moment.phase, tower: this.tower.on, scout: this.scout.on,
      cart: { on: !!this.body?.visible, s: +this.s.toFixed(2), v: +this.v.toFixed(2), left: +this.left.toFixed(1) },
      heaps: Object.values(this.plan.heaps).filter(Boolean).length, triangles: this.cast.info().triangles,
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.unhook()
    this.cast.dispose()
    // (the props' material and its shadow belong to the city)
    for (const mesh of [this.body, this.wheels, this.heaps]) {
      mesh?.geometry.dispose()
      mesh?.dispose()
    }
    this.group.clear()
    this.group.removeFromParent()
  }
}
