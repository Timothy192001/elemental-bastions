// The whole ring as three.js objects: every repeated piece is an InstancedMesh, all of one material.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { Make } from './masonry.ts'
import { gatePassable, leafAngle, makeGateState, stepGate, type GateEvent, type GateState } from './gate-motion.ts'
import { gateLeaf, gatehouseShape, portcullisShape, PORTCULLIS_AT, PORTCULLIS_REST } from './gatehouse.ts'
import { makeFortMaterials, type FortMaterials } from './material.ts'
import { planFortification, type FortificationPlan, type FortPlanOptions, type FortSolid, type SideId, type TowerRole } from './plan.ts'
import { Shape } from './shape.ts'
import type { FortificationSpecs } from './specs.ts'
import { SURF } from './textures.ts'
import { towerShape } from './towers.ts'
import { TURRET_CORE, TURRET_MUZZLE, TURRET_PIVOT, turretCore, turretFoot, turretHead } from './turrets.ts'
import { wallBay } from './walls.ts'

export interface FortificationOptions extends FortPlanOptions {
  /** `low` for phones: fewer corners and smaller textures. */
  quality?: 'low' | 'high'
  shadows?: boolean
  gateOpen?: boolean
}

export interface FortificationRing {
  /** Stays the same object through `setTier`. */
  readonly root: THREE.Group
  readonly plan: FortificationPlan
  readonly specs: FortificationSpecs
  readonly gate: Readonly<GateState>
  /** Every frame, in seconds: cloth, coals, turrets, and the gate on its way to where `setGate` sent it. */
  update(dt: number): GateEvent[]
  setGate(open: boolean): void
  /** The same city at another tier, in the same place. */
  setTier(tier: number): void
  /** Turns a hardpoint's turret toward a direction in the ring's own frame (yaw as atan2(x, z)); null lets it scan again. */
  aim(hardpoint: string, yaw: number | null): boolean
  /** Where a hardpoint's shots leave from right now, in the ring's own frame. */
  muzzle(hardpoint: string): { x: number; y: number; z: number; yaw: number } | null
  /** Brightness of coals and crystal: about 0.8 by day, 2 at night. */
  setGlow(k: number): void
  /** What stops a walker at this moment: the gate's opening only while it is shut. */
  solids(): FortSolid[]
  info(): { triangles: number; drawCalls: number }
  dispose(): void
}

/** Something several rings may share, given back when the last of them lets go. */
class Shared<T> {
  private held = new Map<string, { value: T; free: () => void; users: number }>()
  take(key: string, make: () => { value: T; free: () => void }): T {
    let e = this.held.get(key)
    if (!e) {
      e = { ...make(), users: 0 }
      this.held.set(key, e)
    }
    e.users++
    return e.value
  }
  give(key: string): void {
    const e = this.held.get(key)
    if (!e || --e.users > 0) return
    e.free()
    this.held.delete(key)
  }
  get size(): number {
    return this.held.size
  }
}

const materials = new Shared<FortMaterials>()
const shapes = new Shared<THREE.BufferGeometry>()
const live = new Set<FortificationRing>()

/** What is still held on to: all zero once every ring is disposed. */
export function fortificationMemory(): { rings: number; shapes: number; materials: number } {
  return { rings: live.size, shapes: shapes.size, materials: materials.size }
}

function clothSheet(fine: boolean): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, fine ? 8 : 5, fine ? 14 : 8)
  g.translate(0, -0.5, 0)
  const n = g.getAttribute('position').count
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3))
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(new Array(n).fill(SURF.banner), 1))
  return g
}

function bannerRod(): Shape {
  const s = new Shape()
  s.footShade = false
  s.use('log', 0.9)
  s.pole([-0.58, 0, 0], [0.58, 0, 0], 0.06, 0.06, 7)
  s.use('iron', [2, 1.6, 0.9])
  for (const x of [-0.58, 0.58]) s.box(x, -0.09, 0, 0.09, 0.18, 0.18, 0.03)
  s.use('iron')
  for (const x of [-0.42, 0.42]) s.pole([x, 0, 0], [x, 0.1, -0.5], 0.035, 0.035, 5)
  return s
}

const UP = new THREE.Vector3(0, 1, 0)

interface Turret {
  id: string
  x: number
  y: number
  z: number
  home: number
  yaw: number
  goal: number | null
  phase: number
}

interface Built {
  plan: FortificationPlan
  group: THREE.Group
  leaves: THREE.Mesh[]
  portcullis: THREE.Mesh | null
  heads: THREE.InstancedMesh | null
  cores: THREE.InstancedMesh | null
  turrets: Turret[]
  turretScale: number
  meshes: THREE.Mesh[]
  keys: string[]
}

function build(o: FortificationOptions, mats: FortMaterials): Built {
  const plan = planFortification(o)
  const { specs } = plan
  const { wall, gate } = specs
  const fine = o.quality !== 'low'
  const m: Make = { faction: o.faction, tier: specs.tier, fine }
  const shadows = o.shadows ?? true
  const group = new THREE.Group()
  group.name = `fortification-${o.faction}-${specs.tier}`
  const meshes: THREE.Mesh[] = []
  const keys: string[] = []
  const q = new THREE.Quaternion()
  const mat = new THREE.Matrix4()
  const tint = new THREE.Color()

  const shape = (name: string, make: () => Shape | THREE.BufferGeometry): THREE.BufferGeometry => {
    const key = `${o.faction}|${specs.tier}|${fine ? 'fine' : 'plain'}|${name}`
    keys.push(key)
    return shapes.take(key, () => {
      const made = make()
      const value = made instanceof Shape ? made.build() : made
      return { value, free: () => value.dispose() }
    })
  }
  const finish = <T extends THREE.Mesh>(mesh: T, name: string, casts = shadows): T => {
    mesh.name = name
    mesh.castShadow = casts
    mesh.receiveShadow = shadows
    group.add(mesh)
    meshes.push(mesh)
    return mesh
  }
  const many = (name: string, geo: THREE.BufferGeometry, places: readonly { x: number; y?: number; z: number; yaw: number; sx?: number; sy?: number; sz?: number; tone?: number }[], material: THREE.Material = mats.solid, casts = shadows): THREE.InstancedMesh | null => {
    if (!places.length) return null
    const mesh = finish(new THREE.InstancedMesh(geo, material, places.length), name, casts)
    places.forEach((p, i) => {
      mat.compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), q.setFromAxisAngle(UP, p.yaw), new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1))
      mesh.setMatrixAt(i, mat)
      if (p.tone !== undefined) mesh.setColorAt(i, tint.setScalar(p.tone))
    })
    mesh.computeBoundingSphere()
    return mesh
  }

  // A mesh per side, so the sides behind the camera cost nothing.
  for (const side of ['front', 'right', 'back', 'left'] as SideId[]) {
    for (let v = 0; v < 3; v++) {
      const here = plan.bays.filter((b) => b.side === side && b.variant === v)
      if (here.length) many(`wall-${side}-${v}`, shape(`bay-${v}`, () => wallBay(m, v)), here.map((b) => ({ ...b, sx: b.stretch })))
    }
  }
  for (const role of ['watch', 'battery', 'corner'] as TowerRole[]) {
    const here = plan.towers.filter((t) => t.role === role)
    if (here.length) many(`towers-${role}`, shape(`tower-${role}`, () => towerShape(m, role, here[0].half, here[0].platform, wall.walk, wall.lowWalk, 7)), here)
  }

  const house = new THREE.Group()
  house.position.set(plan.gate.x, 0, plan.gate.z)
  house.name = 'war-gate'
  group.add(house)
  const part = (name: string, make: () => Shape): THREE.Mesh => {
    const mesh = new THREE.Mesh(shape(name, make), mats.solid)
    mesh.name = name
    mesh.castShadow = shadows
    mesh.receiveShadow = shadows
    house.add(mesh)
    meshes.push(mesh)
    return mesh
  }
  part('gatehouse', () => gatehouseShape(m))
  const leaves = ([-1, 1] as const).map((side) => {
    const leaf = part(side < 0 ? 'leaf-left' : 'leaf-right', () => gateLeaf(m, side))
    leaf.position.set(side * gate.open, 0, specs.tier === 1 ? gate.depth / 2 : -0.26)
    return leaf
  })
  const portcullis = gate.kind === 'portcullis' ? part('portcullis', () => portcullisShape(m)) : null
  if (portcullis) portcullis.position.z = gate.depth * PORTCULLIS_AT

  if (plan.banners.length) {
    // Its own copy: each cloth sways to its own beat, which lives on the geometry.
    const sheet = clothSheet(fine)
    sheet.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from(plan.banners, (b) => b.phase), 1))
    const cloth = many('banners', sheet, plan.banners.map((b) => ({ ...b, sx: b.width, sy: b.height })), mats.cloth, false)!
    cloth.userData.own = true
    many('banner-rods', shape('rod', bannerRod), plan.banners.map((b) => ({ ...b, sx: b.width })), mats.solid, false)
  }

  const turretScale = specs.tier === 5 ? 1.35 : 1
  const turrets: Turret[] = plan.hardpoints.map((h, i) => ({ id: h.id, x: h.x, y: h.y, z: h.z, home: h.yaw, yaw: h.yaw, goal: null, phase: i * 1.7 + plan.seed }))
  let heads: THREE.InstancedMesh | null = null
  let cores: THREE.InstancedMesh | null = null
  if (turrets.length) {
    const at = plan.hardpoints.map((h) => ({ ...h, sx: turretScale, sy: turretScale, sz: turretScale }))
    many('turret-feet', shape('turret-foot', () => turretFoot(m)), at)
    heads = many('turret-heads', shape('turret-head', () => turretHead(m)), at)!
    cores = many('turret-cores', shape('turret-core', () => turretCore(m)), at)!
    // They move, so their bounds are kept wide instead of worked out each frame.
    for (const mesh of [heads, cores]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(plan.outer.x, plan.outer.z, gate.towerPlatform) + 8)
    }
  }
  return { plan, group, leaves, portcullis, heads, cores, turrets, turretScale, meshes, keys }
}

function drop(b: Built): void {
  b.group.removeFromParent()
  for (const mesh of b.meshes) {
    if (mesh.userData.own) mesh.geometry.dispose()
    if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
  }
  for (const k of b.keys) shapes.give(k)
  b.group.clear()
}

/** What `animateGatePortcullis` needs to reach; kept off the public type. */
const gates = new WeakMap<FortificationRing, (open: boolean, dt: number) => GateEvent[]>()

/**
 * Moves a ring's War Gate one tick toward open or shut: the portcullis lifts on its winch and drops under its own
 * weight (tiers 4 and 5), the leaves swing. For a cutscene or a host with its own clock; `ring.update` does the same
 * on the way to whatever `setGate` asked for.
 */
export function animateGatePortcullis(ring: FortificationRing, open: boolean, dt: number): GateEvent[] {
  return gates.get(ring)?.(open, dt) ?? []
}

export function buildFortificationRing(options: FortificationOptions): FortificationRing {
  let opts = { ...options }
  const faction: FactionId = opts.faction
  const size = opts.quality === 'low' ? 256 : 512
  const matKey = `${faction}|${size}`
  const mats = materials.take(matKey, () => {
    const made = makeFortMaterials(faction, size)
    return { value: made.materials, free: made.dispose }
  })
  const root = new THREE.Group()
  root.name = 'fortification'
  let built = build(opts, mats)
  root.add(built.group)
  let gate = makeGateState(built.plan.specs.gate.kind, opts.gateOpen)
  let want = gate.opening
  let clock = 0
  let gone = false

  const v = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const spin = new THREE.Quaternion()
  const mat = new THREE.Matrix4()
  const AXES = { y: UP, z: new THREE.Vector3(0, 0, 1) }

  const showGate = (): void => {
    const a = leafAngle(gate)
    built.leaves[0].rotation.y = a
    built.leaves[1].rotation.y = -a
    if (!built.portcullis) return
    built.portcullis.position.y = -0.06 + gate.lift * (built.plan.specs.gate.crown - PORTCULLIS_REST)
  }

  const showTurrets = (dt: number): void => {
    if (!built.heads || !built.cores) return
    const core = TURRET_CORE[faction]
    const k = built.turretScale
    built.turrets.forEach((t, i) => {
      const goal = t.goal ?? t.home + 0.5 * Math.sin(clock * 0.22 + t.phase)
      const off = Math.atan2(Math.sin(goal - t.yaw), Math.cos(goal - t.yaw))
      const most = (t.goal === null ? 0.35 : 1.8) * dt
      t.yaw += Math.min(most, Math.max(-most, off))
      q.setFromAxisAngle(UP, t.yaw)
      mat.compose(v.set(t.x, t.y + TURRET_PIVOT * k, t.z), q, scale.setScalar(k))
      built.heads!.setMatrixAt(i, mat)
      const y = core.y + core.bob * Math.sin(clock * 1.6 + t.phase)
      v.set(t.x + Math.sin(t.yaw) * core.z * k, t.y + (TURRET_PIVOT + y) * k, t.z + Math.cos(t.yaw) * core.z * k)
      mat.compose(v, q.multiply(spin.setFromAxisAngle(AXES[core.axis], clock * core.spin + t.phase)), scale)
      built.cores!.setMatrixAt(i, mat)
    })
    built.heads.instanceMatrix.needsUpdate = true
    built.cores.instanceMatrix.needsUpdate = true
  }

  const moveGate = (open: boolean, dt: number): GateEvent[] => {
    if (gone) return []
    want = open
    const events = stepGate(gate, open, dt)
    showGate()
    return events
  }

  const ring: FortificationRing = {
    root,
    get plan() {
      return built.plan
    },
    get specs() {
      return built.plan.specs
    },
    get gate() {
      return gate
    },
    update(dt) {
      if (gone) return []
      const t = Number.isFinite(dt) ? Math.min(0.1, Math.max(0, dt)) : 0
      clock += t
      mats.time.value = clock
      showTurrets(t)
      return moveGate(want, t)
    },
    setGate(open) {
      want = open
    },
    setTier(tier) {
      if (gone) return
      const old = built
      opts = { ...opts, tier }
      built = build(opts, mats)
      drop(old)
      root.add(built.group)
      gate = makeGateState(built.plan.specs.gate.kind, want)
      showGate()
      showTurrets(0)
    },
    aim(id, yaw) {
      const t = built.turrets.find((x) => x.id === id)
      if (!t) return false
      t.goal = yaw
      return true
    },
    muzzle(id) {
      const t = built.turrets.find((x) => x.id === id)
      if (!t) return null
      const p = TURRET_MUZZLE[faction]
      const k = built.turretScale
      return { x: t.x + Math.sin(t.yaw) * p.z * k, y: t.y + (TURRET_PIVOT + p.y) * k, z: t.z + Math.cos(t.yaw) * p.z * k, yaw: t.yaw }
    },
    setGlow(k) {
      mats.glow.value = Math.max(0, k)
    },
    solids() {
      return built.plan.solids.filter((s) => s.kind !== 'gate' || !gatePassable(gate))
    },
    info() {
      let triangles = 0
      for (const mesh of built.meshes) {
        const g = mesh.geometry
        const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3
        triangles += n * (mesh instanceof THREE.InstancedMesh ? mesh.count : 1)
      }
      return { triangles, drawCalls: built.meshes.length }
    },
    dispose() {
      if (gone) return
      gone = true
      drop(built)
      root.removeFromParent()
      materials.give(matKey)
      live.delete(ring)
    },
  }
  gates.set(ring, moveGate)
  live.add(ring)
  showGate()
  showTurrets(0)
  return ring
}

/** Gives back a ring's shapes and textures; without one, every ring's still standing. */
export function dispose(ring?: FortificationRing): void {
  for (const r of ring ? [ring] : [...live]) r.dispose()
}

