// The siege's turrets, their crews and all they shoot, drawn from the turret simulation's own state.
//
// Everything is made once, in the constructor: each part of a machine or a crew is one instanced mesh for the whole
// field, shots and marks live in fixed pools, and a tick only writes numbers into them. A shot or an impact makes no
// objects at all. Fire, smoke, spray and wind come from the game's own pool of soft cards (`plumes()`), when there is one.
import * as THREE from 'three'
import { rockGeometry, rockMaterial } from '../../../game/earth-visuals.ts'
import { plumes } from '../../../game/plumes.ts'
import { waterMaterial } from '../../../game/water-visuals.ts'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import {
  STRING_Y, STRING_Z, boltShape, cinderShape, crewShapes, iceShape, machineShapes, shardShape, turretMaterial,
} from './models.ts'
import {
  BODY, CARRIES, CREW, FLOOR_DROP, IMPACTS, LIMITS, MACHINES, SHOTS, bendLimb, crewPose, crowding, impactShare,
  machinePose, makeCrewPose, makePose, markRadius, pullOn, seatAt,
  type LookTier, type MachinePose, type ShotView, type TurretFxEvent, type TurretView,
} from './rules.ts'
import { KINDS, Marks, Pieces, Trails, cinderMaterial } from './shots.ts'

/** Tells what a shot struck: writes the way that surface faces into `out`, and true for a wall (false: the ground). */
export type SurfaceAt = (x: number, y: number, z: number, out: THREE.Vector3) => boolean

export interface SiegeTurretOptions {
  /** Height of the ground: marks lie on it and pieces come to rest on it. */
  ground: (x: number, z: number) => number
  /** Leave out where shots only ever meet the ground. */
  surface?: SurfaceAt
  /** Height of the platform a turret stands on; `FLOOR_DROP` under its muzzle when left out. */
  floor?: (t: TurretView) => number
}

const PER_CREW = 2
const HEAT_COLD = -1

/** One part of a machine or a crew: a copy per turret (or per limb). */
class Part {
  readonly mesh: THREE.InstancedMesh
  private readonly heat: THREE.InstancedBufferAttribute
  private n = 0

  constructor(scene: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, max: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)
    this.heat = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aHeat', this.heat)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
    scene.add(this.mesh)
  }

  put(m: THREE.Matrix4, color: THREE.Color, heat: number): void {
    const i = this.n
    if (i >= this.mesh.instanceMatrix.count) return
    this.n++
    m.toArray(this.mesh.instanceMatrix.array, i * 16)
    color.toArray(this.mesh.instanceColor!.array, i * 3)
    this.heat.array[i] = heat
  }

  end(): void {
    if (this.n || this.mesh.count) this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = this.heat.needsUpdate = true
    this.mesh.count = this.n
    this.n = 0
  }
}

interface Machine {
  used: boolean
  id: string
  kind: FactionId
  x: number
  floor: number
  z: number
  yaw: number
  phase: TurretView['phase']
  /** How long the phase it is in lasts: the most its timer has read. */
  whole: number
  timer: number
  since: number
  /** Where a shot leaves the model, over the field. */
  mx: number
  my: number
  mz: number
  seen: number
  smoke: number
}

interface Shot {
  used: boolean
  id: number
  kind: FactionId
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  flown: number
  /** Seconds since it landed; -1 in flight. */
  since: number
  seed: number
  ox: number
  oy: number
  oz: number
  seen: number
  puff: number
}

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

export class SiegeTurretVisuals {
  private readonly machines: Machine[] = []
  private readonly shots: Shot[] = []
  private readonly parts = {} as Record<FactionId, { base: Part; mount: Part; arm: Part }>
  private readonly crew: Record<'body' | 'upperArm' | 'foreArm' | 'thigh' | 'shin', Part>
  private readonly ammo: Record<FactionId, THREE.InstancedMesh>
  private readonly boltHeat: THREE.InstancedBufferAttribute
  private readonly trails: Trails
  private readonly marks: Marks
  private readonly rocks: Pieces
  private readonly ice: Pieces
  private readonly own: { dispose(): void }[] = []
  private readonly root = new THREE.Group()
  private readonly dye = {} as Record<FactionId, THREE.Color>
  private readonly iceMat: THREE.ShaderMaterial
  private readonly shardMat: THREE.ShaderMaterial
  private readonly clock = { value: 0 }
  private stamp = 0
  private crowd = 0
  private puffs = 0
  private tier: LookTier = 'high'
  /** Shots, impacts and turrets there was no room for. */
  private dropped = 0
  private fired = 0

  // work space, so a tick makes nothing
  private readonly pose: MachinePose = makePose()
  private readonly seat = { y: 0, z: 0 }
  private readonly who = makeCrewPose()
  /** A limb's root, its goal and the way it bends; then its middle joint and its end. */
  private readonly at = new Float64Array(9)
  private readonly limb = new Float64Array(6)
  private readonly hand = new Float64Array(6)
  private readonly count: Record<FactionId, number> = { flame: 0, stone: 0, tide: 0, gale: 0 }
  private readonly mTurret = new THREE.Matrix4()
  private readonly mWho = new THREE.Matrix4()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private readonly v2 = new THREE.Vector3()
  private readonly v3 = new THREE.Vector3()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private readonly n = new THREE.Vector3()
  private readonly X = new THREE.Vector3(1, 0, 0)
  private readonly Y = new THREE.Vector3(0, 1, 0)
  private readonly Z = new THREE.Vector3(0, 0, 1)

  constructor(scene: THREE.Object3D, private readonly opts: SiegeTurretOptions) {
    this.root.name = 'siege-turrets'
    scene.add(this.root)
    const mat = turretMaterial()
    this.own.push(mat)
    for (const kind of KINDS) {
      const g = machineShapes(kind)
      this.parts[kind] = {
        base: new Part(this.root, g.base, mat, LIMITS.turrets),
        mount: new Part(this.root, g.mount, mat, LIMITS.turrets),
        arm: new Part(this.root, g.arm, mat, LIMITS.turrets),
      }
      this.own.push(g.base, g.mount, g.arm)
      // (dyed cloth and old paint, not the pure colour)
      this.dye[kind] = new THREE.Color(FACTION_COLORS[kind].main).lerp(new THREE.Color(FACTION_COLORS[kind].dark), 0.35)
      const grey = this.dye[kind].r * 0.3 + this.dye[kind].g * 0.6 + this.dye[kind].b * 0.1
      this.dye[kind].lerp(new THREE.Color(grey, grey, grey), 0.3)
    }
    const c = crewShapes()
    const people = LIMITS.turrets * PER_CREW
    this.crew = {
      body: new Part(this.root, c.body, mat, people),
      upperArm: new Part(this.root, c.upperArm, mat, people * 2),
      foreArm: new Part(this.root, c.foreArm, mat, people * 2),
      thigh: new Part(this.root, c.thigh, mat, people * 2),
      shin: new Part(this.root, c.shin, mat, people * 2),
    }
    this.own.push(c.body, c.upperArm, c.foreArm, c.thigh, c.shin)

    // what is thrown: those in flight and those waiting on their machines are one mesh a faction
    const room = LIMITS.shots + LIMITS.turrets
    const thrown = (geo: THREE.BufferGeometry, m: THREE.Material): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geo, m, room)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.count = 0
      this.root.add(mesh)
      this.own.push(geo)
      return mesh
    }
    const cinder = cinderMaterial(this.clock)
    this.iceMat = waterMaterial('ice', false, false, 0.85)
    this.shardMat = waterMaterial('ice', false, false, 0.75)
    this.own.push(cinder, this.iceMat, this.shardMat)
    const bolt = boltShape()
    this.boltHeat = new THREE.InstancedBufferAttribute(new Float32Array(room).fill(1), 1)
    bolt.setAttribute('aHeat', this.boltHeat)
    this.ammo = {
      flame: thrown(cinderShape(), cinder),
      stone: thrown(rockGeometry(1, 11, 2), rockMaterial()),
      tide: thrown(iceShape(), this.iceMat),
      gale: thrown(bolt, mat),
    }
    this.ammo.gale.setColorAt(0, this.dye.gale)
    for (let i = 1; i < room; i++) this.ammo.gale.setColorAt(i, this.dye.gale)

    this.trails = new Trails(this.root)
    this.marks = new Marks(this.root)
    const rock = rockGeometry(0.25, 5), shard = shardShape()
    // (a unit rock, whatever radius its detail was made for)
    rock.computeBoundingSphere()
    const r = rock.boundingSphere!.radius
    rock.scale(1 / r, 1 / r, 1 / r)
    this.own.push(rock, shard)
    this.rocks = new Pieces(this.root, rock, rockMaterial(), true)
    this.ice = new Pieces(this.root, shard, this.shardMat, false)

    for (let i = 0; i < LIMITS.turrets; i++)
      this.machines.push({ used: false, id: '', kind: 'flame', x: 0, floor: 0, z: 0, yaw: 0, phase: 'ready', whole: 0, timer: 0, since: 9, mx: 0, my: 0, mz: 0, seen: 0, smoke: 0 })
    for (let i = 0; i < LIMITS.shots; i++)
      this.shots.push({ used: false, id: -1, kind: 'flame', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, flown: 0, since: -1, seed: 0, ox: 0, oy: 0, oz: 0, seen: 0, puff: 0 })
  }

  setTier(tier: LookTier): void {
    this.tier = tier
  }

  /**
   * One tick, straight after the simulation's: its turrets, its shots in the air and what it says has happened.
   * `dt` 0 draws the same moment again.
   */
  update(turrets: readonly TurretView[], shots: readonly ShotView[], events: readonly TurretFxEvent[], dt: number): void {
    this.clock.value = (this.clock.value + dt) % 3600
    this.stamp++
    this.crowd = crowding(this.crowd, dt)
    this.puffs = Math.min(6, this.puffs + LIMITS.puffs[this.tier] * dt)
    for (const k of KINDS) this.count[k] = 0
    this.iceMat.uniforms.uTime.value = this.shardMat.uniforms.uTime.value = this.clock.value

    for (let i = 0; i < turrets.length; i++) this.follow(turrets[i], dt)
    this.marks.update(this.clock.value)
    for (let i = 0; i < events.length; i++) this.happen(events[i], events)
    for (let i = 0; i < shots.length; i++) this.fly(shots[i], dt)
    this.trails.begin(this.clock.value)
    for (let i = 0; i < this.machines.length; i++) if (this.machines[i].used) this.drawMachine(this.machines[i], dt)
    for (let i = 0; i < this.shots.length; i++) if (this.shots[i].used) this.drawShot(this.shots[i], dt)
    this.marks.update(this.clock.value)
    this.rocks.update(dt)
    this.ice.update(dt)
    this.trails.end()
    for (const k of KINDS) {
      const p = this.parts[k], a = this.ammo[k]
      p.base.end()
      p.mount.end()
      p.arm.end()
      if (a.count || this.count[k]) a.instanceMatrix.needsUpdate = true
      a.count = this.count[k]
    }
    this.crew.body.end()
    this.crew.upperArm.end()
    this.crew.foreArm.end()
    this.crew.thigh.end()
    this.crew.shin.end()
  }

  // ---- the simulation's state, taken over ----

  private machineOf(id: string): Machine | null {
    for (let i = 0; i < this.machines.length; i++) if (this.machines[i].used && this.machines[i].id === id) return this.machines[i]
    return null
  }

  private follow(t: TurretView, dt: number): void {
    let s = this.machineOf(t.id)
    if (!s) {
      for (let i = 0; i < this.machines.length && !s; i++) if (!this.machines[i].used) s = this.machines[i]
      if (!s) {
        this.dropped++
        return
      }
      s.used = true
      s.id = t.id
      s.yaw = t.yaw
      s.phase = t.phase
      s.whole = s.timer = t.timer
      s.since = 9
      s.smoke = 0
      // (until it is drawn, its shots start where the simulation starts them)
      s.mx = t.x
      s.my = t.y
      s.mz = t.z
    }
    s.kind = t.kind
    s.x = t.x
    s.z = t.z
    s.floor = this.opts.floor ? this.opts.floor(t) : t.y - FLOOR_DROP
    s.since += dt
    if (t.phase !== s.phase) {
      if (t.phase === 'destroyed') this.wreck(s)
      s.phase = t.phase
      s.whole = t.timer
    }
    s.whole = Math.max(s.whole, t.timer)
    s.timer = t.timer
    // it turns to its target, the short way round
    const turn = Math.atan2(Math.sin(t.yaw - s.yaw), Math.cos(t.yaw - s.yaw))
    if (t.phase !== 'destroyed') s.yaw += turn * (1 - Math.exp(-dt * 9))
    s.seen = this.stamp
  }

  private slotFor(id: number): Shot | null {
    let free: Shot | null = null
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i]
      if (s.used && s.id === id) return s
      // a free one, else the one whose trail has hung longest
      if (!s.used) {
        if (!free || free.used) free = s
      } else if (s.since >= 0 && (!free || (free.used && s.since > free.since))) free = s
    }
    if (!free) return null
    free.used = false
    return free
  }

  private start(s: Shot, id: number, kind: FactionId, turret: string, x: number, y: number, z: number): void {
    s.used = true
    s.id = id
    s.kind = kind
    s.flown = 0
    s.since = -1
    s.seed = Math.random()
    s.puff = Math.random()
    const t = this.machineOf(turret)
    s.ox = t ? t.mx - x : 0
    s.oy = t ? t.my - y : 0
    s.oz = t ? t.mz - z : 0
  }

  private fly(v: ShotView, dt: number): void {
    const s = this.slotFor(v.id)
    if (!s) {
      this.dropped++
      return
    }
    if (!s.used) {
      this.start(s, v.id, v.kind, v.turret, v.x, v.y, v.z)
      // (it may be part of a tick on its way already: how far says how long)
      const t = this.machineOf(v.turret)
      const flat = Math.hypot(v.vx, v.vz)
      if (t && flat > 1) {
        s.flown = Math.min(dt, Math.hypot(v.x - t.x, v.z - t.z) / flat)
        const y0 = v.y - v.vy * s.flown - (pullOn(v.kind) * s.flown * s.flown) / 2
        s.ox = t.mx - (v.x - v.vx * s.flown)
        s.oy = t.my - y0
        s.oz = t.mz - (v.z - v.vz * s.flown)
      }
    } else s.flown += dt
    s.x = v.x
    s.y = v.y
    s.z = v.z
    s.vx = v.vx
    s.vy = v.vy
    s.vz = v.vz
    s.seen = this.stamp
  }

  private happen(e: TurretFxEvent, all: readonly TurretFxEvent[]): void {
    if (e.type === 'fired') {
      const t = e.turret === undefined ? null : this.machineOf(e.turret)
      if (t) this.muzzle(t)
      return
    }
    if (e.type !== 'impact' || !e.kind || e.x === undefined || e.y === undefined || e.z === undefined) return
    if (e.shot !== undefined) this.land(e.shot, e.kind, e.x, e.y, e.z, all)
    this.impact(e.kind, e.x, e.y, e.z, e.radius ?? 0)
  }

  /** The shot's own end: its trail runs up to where it struck, even for a bolt that was never seen in flight. */
  private land(id: number, kind: FactionId, x: number, y: number, z: number, all: readonly TurretFxEvent[]): void {
    const s = this.slotFor(id)
    if (!s) return
    if (!s.used) {
      let from: Machine | null = null
      for (let i = 0; i < all.length && !from; i++) {
        const t = all[i].type === 'fired' && all[i].shot === id ? all[i].turret : undefined
        if (t !== undefined) from = this.machineOf(t)
      }
      if (!from) return
      this.start(s, id, kind, from.id, x, y, z)
      const look = SHOTS[kind]
      s.ox = s.oy = s.oz = 0
      s.flown = look.trail
      s.vx = (x - from.mx) / look.trail
      s.vy = (y - from.my) / look.trail
      s.vz = (z - from.mz) / look.trail
    } else {
      // the last stretch, at the speed it had
      const speed = Math.hypot(s.vx, s.vy, s.vz)
      if (speed > 1) s.flown += Math.hypot(x - s.x, y - s.y, z - s.z) / speed
    }
    s.x = x
    s.y = y
    s.z = z
    s.since = 0
    s.seen = this.stamp
  }

  // ---- drawing ----

  private drawMachine(t: Machine, dt: number): void {
    if (t.seen !== this.stamp) {
      t.used = false
      return
    }
    const spec = MACHINES[t.kind], part = this.parts[t.kind], dye = this.dye[t.kind], pose = this.pose
    const dead = t.phase === 'destroyed'
    const done = t.whole > 0 ? 1 - t.timer / t.whole : 1
    const u = t.phase === 'reload' ? done : 1
    const w = t.phase === 'windup' ? Math.max(1e-4, done) : 0
    machinePose(t.kind, u, w, t.since, pose)
    const heat = dead ? HEAT_COLD : pose.glow

    // the platform does not turn; the machine on it does
    this.m.makeTranslation(t.x, t.floor, t.z)
    part.base.put(this.m, dye, heat)
    this.q.setFromAxisAngle(this.Y, t.yaw)
    if (dead) this.q.multiply(this.q2.setFromAxisAngle(this.Z, 0.24)) // sunk on one side
    this.mTurret.compose(this.v.set(t.x, t.floor - (dead ? 0.12 : 0), t.z), this.q, this.one)
    part.mount.put(this.mTurret, dye, heat)

    if (t.kind === 'gale') {
      // the string: drawn by stretching it back
      this.m.compose(this.v.set(0, STRING_Y, STRING_Z), this.q.identity(), this.v2.set(1, 1, 0.25 + 0.75 * pose.draw))
    } else {
      this.q.setFromAxisAngle(this.X, (dead ? -0.5 : pose.pitch) * spec.swing)
      this.v.set(0, 0, pose.slide).applyQuaternion(this.q)
      this.v.y += spec.pivotY
      this.v.z += spec.pivotZ
      this.m.compose(this.v, this.q, this.one)
    }
    part.arm.put(this.m.premultiply(this.mTurret), dye, heat)

    seatAt(t.kind, pose, this.seat)
    this.v.set(0, this.seat.y, this.seat.z).applyMatrix4(this.mTurret)
    t.mx = this.v.x
    t.my = this.v.y
    t.mz = this.v.z
    if (dead) {
      this.smoulder(t, dt)
      return
    }

    const crew = CREW[t.kind]
    for (let i = 0; i < crew.length; i++) {
      crewPose(crew[i], u, this.clock.value + t.x + i * 2, this.who)
      this.drawCrew(dye, i === 0)
    }
    if (pose.ammo > 0.02) {
      // from the loader's hands to its seat
      this.v.set(0, this.seat.y, this.seat.z)
      if (CARRIES[t.kind] && pose.seated < 1) {
        const h = this.hand
        this.v2.set((h[0] + h[3]) / 2, (h[1] + h[4]) / 2, (h[2] + h[5]) / 2)
        this.v.lerp(this.v2, 1 - pose.seated)
      }
      // (a fire pot is small until it has burst alight in the barrel)
      const size = SHOTS[t.kind].size * pose.ammo * (t.kind === 'flame' ? 0.5 : 0.8 + 0.2 * pose.seated)
      this.q.setFromAxisAngle(this.X, t.kind === 'stone' ? pose.pitch : pose.pitch * spec.swing)
      this.m.compose(this.v, this.q, this.v2.setScalar(size)).premultiply(this.mTurret)
      this.putAmmo(t.kind, this.m)
    }
  }

  private putAmmo(kind: FactionId, m: THREE.Matrix4): void {
    const i = this.count[kind]
    if (i >= this.ammo[kind].instanceMatrix.count) return
    this.count[kind]++
    m.toArray(this.ammo[kind].instanceMatrix.array, i * 16)
  }

  /** A crew member as `who` says, in the frame of `mTurret`. Where the first one's hands are goes to `hand`. */
  private drawCrew(dye: THREE.Color, first: boolean): void {
    const p = this.who, L = this.limb
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
    this.mWho.compose(this.v.set(p.x, 0, p.z), this.q.setFromAxisAngle(this.Y, p.yaw), this.one).premultiply(this.mTurret)
    const hip = BODY.hip - p.crouch
    const sl = Math.sin(p.lean), cl = Math.cos(p.lean)
    const back = -sl * 0.16 // (the hips go back as the chest goes forward)
    this.m.compose(this.v.set(0, hip, back), this.q.setFromAxisAngle(this.X, p.lean), this.one).premultiply(this.mWho)
    this.crew.body.put(this.m, dye, 0)
    const at = this.at
    for (let side = 0; side < 2; side++) {
      const k = side ? -1 : 1, h = side * 3
      at[0] = k * BODY.shoulderX
      at[1] = hip + BODY.shoulder * cl
      at[2] = back + BODY.shoulder * sl
      for (let i = 0; i < 3; i++) at[3 + i] = p.hands[h + i]
      at[6] = k * 0.6
      at[7] = -0.8
      at[8] = -0.45
      bendLimb(at, BODY.upperArm, BODY.foreArm, L)
      this.putLimb(this.crew.upperArm, this.crew.foreArm, dye)
      if (first) {
        this.hand[h] = p.x + L[3] * c + L[5] * s
        this.hand[h + 1] = L[4]
        this.hand[h + 2] = p.z - L[3] * s + L[5] * c
      }
      // feet: apart, one a little ahead; a step is given in the turret's frame
      at[0] = k * BODY.hipX
      at[1] = hip
      at[2] = back
      at[3] = k * 0.16 + p.feet[h] * c - p.feet[h + 2] * s
      at[4] = p.feet[h + 1]
      at[5] = k * 0.1 + p.feet[h] * s + p.feet[h + 2] * c
      at[6] = k * 0.15
      at[7] = 0
      at[8] = 1
      bendLimb(at, BODY.thigh, BODY.shin, L)
      this.putLimb(this.crew.thigh, this.crew.shin, dye)
    }
  }

  /** The two parts of the limb just bent (`at`, `limb`). Each hangs down its own -y; its front stays to the front. */
  private putLimb(upper: Part, lower: Part, dye: THREE.Color): void {
    const at = this.at, L = this.limb, e = this.m.elements
    for (let i = 0; i < 2; i++) {
      const from = i ? L : at, o = i ? 3 : 0
      let yx = from[0] - L[o], yy = from[1] - L[o + 1], yz = from[2] - L[o + 2]
      let n = Math.sqrt(yx * yx + yy * yy + yz * yz) || 1
      yx /= n
      yy /= n
      yz /= n
      // across it: y x ahead; straight ahead itself has none, then it is the left
      let xx = yy, xy = -yx
      n = Math.sqrt(xx * xx + xy * xy)
      if (n < 0.01) {
        xx = 1
        xy = 0
      } else {
        xx /= n
        xy /= n
      }
      e[0] = xx; e[1] = xy; e[2] = 0; e[3] = 0
      e[4] = yx; e[5] = yy; e[6] = yz; e[7] = 0
      e[8] = xy * yz; e[9] = -xx * yz; e[10] = xx * yy - xy * yx; e[11] = 0
      e[12] = from[0]; e[13] = from[1]; e[14] = from[2]; e[15] = 1
      this.m.premultiply(this.mWho)
      ;(i ? lower : upper).put(this.m, dye, 0)
    }
  }

  private drawShot(s: Shot, dt: number): void {
    const look = SHOTS[s.kind], pull = pullOn(s.kind), join = MACHINES[s.kind].join
    if (s.seen !== this.stamp) {
      if (s.since < 0) s.since = 0 // (spent in the air)
      s.since += dt
      if (s.since >= look.linger) {
        s.used = false
        return
      }
    }
    this.trails.put(s.kind, s.x, s.y, s.z, s.flown, s.vx, s.vy, s.vz, pull, s.since, s.seed, s.ox, s.oy, s.oz, join)
    if (s.since >= 0) return
    const off = 1 - smooth(s.flown / join)
    const x = s.x + s.ox * off, y = s.y + s.oy * off, z = s.z + s.oz * off
    this.v2.set(s.vx, s.vy, s.vz).normalize()
    if (s.kind === 'flame' || s.kind === 'stone') {
      // end over end, the way it goes
      this.v3.set(s.vz, 0, -s.vx).normalize()
      this.q.setFromAxisAngle(this.v3, s.flown * look.spin * Math.PI * 2)
    } else {
      this.q.setFromUnitVectors(this.Z, this.v2)
      if (look.spin) this.q.multiply(this.q2.setFromAxisAngle(this.Z, s.flown * look.spin * Math.PI * 2))
    }
    this.m.compose(this.v.set(x, y, z), this.q, this.v3.setScalar(look.size))
    this.putAmmo(s.kind, this.m)

    s.puff += look.puffs * dt
    if (s.puff < 1) return
    s.puff = 0
    const cards = plumes()
    if (!cards || this.puffs < 1) return
    this.puffs--
    const floor = y - 40 // (high in the air: nothing to fade against)
    if (s.kind === 'flame') cards.smoke(x, y, z, s.vx * 0.1, 0.5, s.vz * 0.1, 0.9, 0.9, floor, 0x4a423c, 0.34, 0.8)
    else if (s.kind === 'stone') cards.smoke(x, y, z, s.vx * 0.1, 0, s.vz * 0.1, 0.7, 0.8, floor, 0xa8967a, 0.26, -0.3)
    else cards.smoke(x, y, z, s.vx * 0.1, -0.2, s.vz * 0.1, 0.8, 0.8, floor, 0xdaf2fb, 0.3, -0.5)
  }

  // ---- what bursts ----

  /** The machine lets go. */
  private muzzle(t: Machine): void {
    t.since = 0
    this.fired++
    const cards = plumes()
    if (!cards) return
    const { mx: x, my: y, mz: z, floor } = t
    const dx = Math.sin(t.yaw), dz = Math.cos(t.yaw)
    if (t.kind === 'flame') {
      cards.glow(x, y, z, 0.18, 2.6, 0xffa050, 0.8)
      for (let i = cards.count(4); i > 0; i--) cards.flame(x, y, z, dx * (2 + i), 3 + Math.random() * 2, dz * (2 + i), 0.3, 0.8, floor, 1.6, 2)
      for (let i = cards.count(3); i > 0; i--) cards.smoke(x, y + 0.2, z, dx * 2 + Math.random() - 0.5, 1.4, dz * 2 + Math.random() - 0.5, 1.4, 1.3, floor, 0x6a6058, 0.42, 0.8)
    } else if (t.kind === 'stone') {
      for (let i = cards.count(3); i > 0; i--) cards.smoke(t.x + (Math.random() - 0.5) * 2, floor + 0.2, t.z + (Math.random() - 0.5) * 2, 0, 0.4, 0, 0.9, 1.1, floor, 0xb7a68a, 0.3, 0.2)
    } else if (t.kind === 'tide') {
      for (let i = cards.count(5); i > 0; i--) cards.smoke(x, y, z, dx * (1 + i) + Math.random() - 0.5, 1 + Math.random(), dz * (1 + i) + Math.random() - 0.5, 0.8, 0.9, floor, 0xe2f6fd, 0.42, -1)
    } else cards.wisp(x, y, z, dx * 9, 0, dz * 9, 0.22, 0.45, floor, 4, 0xe8f4f2, 0.6)
  }

  /**
   * An impact at a place, with its mark, its pieces and its element's burst. `update` calls it for the simulation's own
   * events; call it yourself for anything else that strikes (a hero's blow on a wall). (nx, ny, nz) is the way the
   * surface faces; left out, `surface` is asked, and else it is the ground.
   */
  impact(kind: FactionId, x: number, y: number, z: number, blast = 0, nx = 0, ny = 0, nz = 0): void {
    const n = this.n.set(nx, ny, nz)
    let wall = Math.abs(ny) < 0.6
    if (n.lengthSq() < 0.01) wall = this.opts.surface ? this.opts.surface(x, y, z, n) : false
    const ground = this.opts.ground
    const g = ground(x, z)
    const radius = markRadius(kind, blast)
    if (!wall) {
      const e = Math.max(0.5, radius * 0.6)
      n.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e))
    }
    n.normalize()
    // a bolt in somebody's chest marks nothing; the burst is where it struck
    const low = wall || y - g < 0.7 + radius * 0.3
    if (low) this.marks.add(kind, x, wall ? y : g, z, n.x, n.y, n.z, radius)
    this.crowd++
    const share = impactShare(this.crowd), many = share * LIMITS.share[this.tier]
    const look = IMPACTS[kind]
    const rocks = Math.round(look.rocks * many), ice = Math.round(look.ice * many)
    for (let i = 0; i < rocks + ice; i++) {
      // out from the surface and to all sides
      const a = Math.random() * Math.PI * 2, out = (0.35 + 0.65 * Math.random()) * look.fling
      let vx = Math.sin(a) * out * 0.7, vy = 0, vz = Math.cos(a) * out * 0.7
      if (wall) {
        vy = Math.random() * out * 0.8
        const into = vx * n.x + vz * n.z
        vx += n.x * (out * 0.8 - into)
        vz += n.z * (out * 0.8 - into)
      } else vy = look.fling * (0.4 + 0.75 * Math.random())
      const big = Math.random() ** 2
      const p = i < rocks ? this.rocks : this.ice
      p.add(x + n.x * 0.15, Math.max(g, y) + n.y * 0.15, z + n.z * 0.15, vx, vy, vz, 1.4 + Math.random() * 1.2, (kind === 'gale' || kind === 'flame' ? 0.07 : 0.11) + big * (kind === 'stone' ? 0.24 : 0.12), wall ? ground(x + n.x * 2, z + n.z * 2) : g)
    }
    this.burst(kind, x, wall ? y : Math.max(g + 0.2, y), z, wall ? Math.min(g, y - 1.2) : g, blast, share)
  }

  private burst(kind: FactionId, x: number, y: number, z: number, floor: number, blast: number, share: number): void {
    const cards = plumes()
    if (!cards) return
    const n = this.n, k = blast > 0 ? blast : 1.2
    const ox = x + n.x * 0.3, oz = z + n.z * 0.3
    if (kind === 'flame') {
      // `small` has no smoke of its own
      cards.fireball(ox, y + 0.5, oz, floor, Math.max(0.4, (k / 3) * share), share < 0.7)
      return
    }
    if (kind === 'tide') {
      cards.burst(ox, y + 0.2, oz, floor, Math.max(0.35, (k / 3.2) * share), share < 0.7)
      cards.glow(ox, y + 0.5, oz, 0.22, 3, 0x8fdcff, 0.55 * share)
      // the cold that is left lies low
      for (let i = cards.count(7 * share); i > 0; i--) {
        const a = Math.random() * Math.PI * 2
        cards.smoke(x + Math.sin(a) * k * 0.4, floor + 0.25, z + Math.cos(a) * k * 0.4, Math.sin(a) * 1.4, 0.1, Math.cos(a) * 1.4, 1.8 + Math.random(), 1.6, floor, 0xcdeffb, 0.3, 0.05)
      }
      return
    }
    if (kind === 'stone') {
      // earth thrown straight up, and dust that rolls out
      for (let i = cards.count(7 * share); i > 0; i--)
        cards.smoke(ox, y + 0.2, oz, n.x * 3 + (Math.random() - 0.5) * 2.4, 2.5 + Math.random() * 5, n.z * 3 + (Math.random() - 0.5) * 2.4, 0.9 + Math.random() * 0.5, 1 + Math.random() * 0.7, floor, 0x7d6a4e, 0.6, -2.5)
      for (let i = cards.count(12 * share); i > 0; i--) {
        const a = Math.random() * Math.PI * 2, v = 2.5 + Math.random() * 3.5
        cards.smoke(ox + Math.sin(a) * 0.4, floor + 0.3, oz + Math.cos(a) * 0.4, Math.sin(a) * v, 0.6 + Math.random() * 0.8, Math.cos(a) * v, 1.3 + Math.random() * 0.8, 1.5 + Math.random() * 0.8, floor, 0xb9a684, 0.46, 0.3)
      }
      return
    }
    for (let i = cards.count(5 * share); i > 0; i--) {
      const a = Math.random() * Math.PI * 2, v = 5 + Math.random() * 5
      cards.wisp(ox, y, oz, Math.sin(a) * v, 1 + Math.random() * 2, Math.cos(a) * v, 0.24 + Math.random() * 0.12, 0.4, floor, 4, 0xe9f3f1, 0.62)
    }
    cards.coil(ox, y - 0.3, oz, 0.35, 13, 1.6, 0.4, 0.4, floor, 2.6, 0xe8f2f0, 0.6, 1.4)
    if (y - floor < 1.2) for (let i = cards.count(2 * share); i > 0; i--) cards.smoke(ox, floor + 0.2, oz, (Math.random() - 0.5) * 4, 0.6, (Math.random() - 0.5) * 4, 0.8, 0.9, floor, 0xc9b899, 0.34, 0.3)
  }

  private wreck(t: Machine): void {
    for (let i = Math.round(12 * LIMITS.share[this.tier]); i > 0; i--) {
      const a = Math.random() * Math.PI * 2
      this.rocks.add(t.x, t.floor + 0.8, t.z, Math.sin(a) * 4, 3 + Math.random() * 4, Math.cos(a) * 4, 2, 0.08 + Math.random() * 0.14, t.floor)
    }
    plumes()?.fireball(t.x, t.floor + 0.8, t.z, t.floor, 1)
  }

  private smoulder(t: Machine, dt: number): void {
    t.smoke += dt * 2.2 * LIMITS.share[this.tier]
    if (t.smoke < 1) return
    t.smoke = 0
    plumes()?.smoke(t.x + (Math.random() - 0.5) * 0.6, t.floor + 0.9, t.z + (Math.random() - 0.5) * 0.6, 0, 1.3, 0, 3, 1.6, t.floor, 0x3a3430, 0.42, 0.6)
  }

  // ---- housekeeping ----

  /** The field swept: a new siege. */
  clear(): void {
    for (const t of this.machines) t.used = false
    for (const s of this.shots) s.used = false
    this.marks.clear()
    this.rocks.clear()
    this.ice.clear()
    this.crowd = 0
    this.update([], [], [], 0)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
    this.trails.dispose()
    this.marks.dispose()
    for (const d of this.own) d.dispose()
  }

  /** Counts for tests and the lab. */
  info(): { turrets: number; flying: number; trails: number; fired: number; marks: number; pieces: number; dropped: number } {
    let turrets = 0, flying = 0, trails = 0
    for (const t of this.machines) if (t.used) turrets++
    for (const s of this.shots)
      if (s.used) {
        trails++
        if (s.since < 0) flying++
      }
    return { turrets, flying, trails, fired: this.fired, marks: this.marks.made, pieces: this.rocks.live + this.ice.live, dropped: this.dropped }
  }
}
