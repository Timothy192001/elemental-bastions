// Draws the watch: every soldier of a city in at most three instanced draws (near, middling, far), one more for the ground
// under them and one for the torches' flames. Joints are read from a texture, so a soldier costs twelve numbers a frame.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { BUDGETS, type AnimationBudget, type PatrolQuality } from './drillSchedules.ts'
import type { Soldier, SoldierAction } from './cityWatch.ts'
import type { SoldierKind } from './gatehouseGuards.ts'
import { FRAMES, bakePoses, clipRow } from './poses.ts'
import { GEAR_OF, WATCH_LOOKS, soldierGeometry, type Detail } from './soldier.ts'
import { FIGURE_TOP, flameMaterial, groundMaterial, makeShared, soldierMaterial, soldierShadow, type Shared } from './surfaces.ts'

export interface PatrolVisualsOptions {
  faction: FactionId
  quality: PatrolQuality
  /** Most soldiers there will ever be at once. */
  capacity: number
}

interface Level {
  mesh: THREE.InstancedMesh
  pose: THREE.InstancedBufferAttribute
  was: THREE.InstancedBufferAttribute
  who: THREE.InstancedBufferAttribute
}

interface Flame {
  x: number
  y: number
  z: number
  /** The floor its bearer stands on. */
  ground: number
  d: number
  seed: number
}

const SPARKS = 5
const byDistance = (a: { d: number }, b: { d: number }): number => a.d - b.d

export class PatrolVisuals {
  readonly root = new THREE.Group()
  private readonly levels: Level[]
  private readonly ground: THREE.InstancedMesh
  private readonly marks: THREE.InstancedBufferAttribute
  private readonly flames: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly flameAt: THREE.InstancedBufferAttribute
  private readonly flameWind: THREE.InstancedBufferAttribute
  private readonly lights: THREE.PointLight[] = []
  private readonly shared: Shared
  private readonly own: { dispose(): void }[] = []
  private readonly budget: Readonly<AnimationBudget>
  private readonly capacity: number
  private readonly torchMost: number
  private readonly flameTops = bakePoses().flames
  private readonly seen: { m: Soldier; d: number }[] = []
  private readonly pool: { m: Soldier; d: number }[] = []
  private readonly m4 = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly at = new THREE.Vector3()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private readonly size = new THREE.Vector3()
  private readonly eye = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly frustum = new THREE.Frustum()
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.9)
  private readonly lit: Flame[] = []
  private counts = [0, 0, 0]

  constructor(o: PatrolVisualsOptions) {
    this.budget = BUDGETS[o.quality]
    this.capacity = o.capacity
    this.root.name = 'city-patrols'
    const shared = makeShared(o.faction)
    this.shared = shared
    const lit = soldierMaterial(o.faction, shared, false)
    const plain = soldierMaterial(o.faction, shared, true)
    const depth = soldierShadow(shared)
    this.own.push(shared.poses, shared.emblem, lit, plain, depth)
    this.levels = ([0, 1, 2] as const).map((d: Detail) => {
      const most = d === 0 ? Math.min(this.budget.near, o.capacity) : d === 1 ? Math.min(this.budget.mid, o.capacity) : o.capacity
      const geometry = soldierGeometry(o.faction, d)
      const attribute = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
      const level = { pose: attribute(), was: attribute(), who: attribute() }
      geometry.setAttribute('iPose', level.pose)
      geometry.setAttribute('iWas', level.was)
      geometry.setAttribute('iWho', level.who)
      const mesh = new THREE.InstancedMesh(geometry, d === 2 ? plain : lit, most)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.receiveShadow = this.budget.shadows
      mesh.castShadow = this.budget.shadows
      mesh.customDepthMaterial = depth
      this.root.add(mesh)
      this.own.push(geometry, mesh)
      return { mesh, ...level }
    })

    // Under every soldier a dark patch, and under every torch a pool of light.
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.torchMost = o.capacity
    this.marks = new THREE.InstancedBufferAttribute(new Float32Array((o.capacity + this.torchMost) * 2), 2).setUsage(THREE.DynamicDrawUsage)
    flat.setAttribute('iMark', this.marks)
    const floor = groundMaterial(o.faction)
    this.ground = new THREE.InstancedMesh(flat, floor, o.capacity + this.torchMost)
    this.ground.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.ground.count = 0
    this.ground.frustumCulled = false
    this.ground.renderOrder = 1
    this.root.add(this.ground)
    this.own.push(flat, floor, this.ground)

    const { geometry, at, wind } = flameGeometry(this.torchMost)
    this.flameAt = at
    this.flameWind = wind
    const fire = flameMaterial(o.faction, shared.time)
    this.flames = new THREE.Mesh(geometry, fire)
    this.flames.frustumCulled = false
    this.flames.renderOrder = 5
    this.root.add(this.flames)
    this.own.push(geometry, fire)

    for (let i = 0; i < this.budget.lights; i++) {
      const light = new THREE.PointLight(WATCH_LOOKS[o.faction].flame, 0, 9, 1.8)
      this.lights.push(light)
      this.root.add(light)
    }
  }

  /** Once a frame, after the watch has moved. `torches` 0-1 is how far they are lit. */
  draw(dt: number, soldiers: readonly Soldier[], torches: number, camera: THREE.Camera): void {
    this.shared.time.value += dt
    const time = this.shared.time.value
    const B = this.budget
    camera.updateMatrixWorld()
    // Everything is measured in the root's own metres, wherever the host has put it.
    this.root.updateWorldMatrix(true, false)
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    this.root.worldToLocal(this.eye)
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.root.matrixWorld))
    this.seen.length = 0
    this.lit.length = 0
    let n = 0
    for (const m of soldiers.length > this.capacity ? soldiers.slice(0, this.capacity) : soldiers) {
      const d = Math.hypot(m.x - this.eye.x, m.y + 1 - this.eye.y, m.z - this.eye.z)
      if (d > B.reach || m.shown <= 0) continue
      if (torches > 0.01 && m.kind === 'torch') this.lit.push(this.flame(m, d))
      this.ball.center.set(m.x, m.y + FIGURE_TOP / 2, m.z)
      if (!this.frustum.intersectsSphere(this.ball)) continue
      const e = (this.pool[n] ??= { m, d })
      e.m = m
      e.d = d
      n++
      this.seen.push(e)
    }
    this.seen.sort(byDistance)
    this.counts = [0, 0, 0]
    let marks = 0
    for (const { m, d } of this.seen) {
      const level = d < B.nearReach && this.counts[0] < B.near ? 0 : d < B.midReach && this.counts[1] < B.mid ? 1 : 2
      this.put(level, m)
      if (d < B.midReach) this.mark(marks++, m.x, m.y, m.z, 1.15, m.shown, 0)
    }
    const flicker = (seed: number): number => 0.86 + 0.09 * Math.sin(time * 9.3 + seed * 40) + 0.05 * Math.sin(time * 23.1 + seed * 90)
    this.lit.sort(byDistance)
    this.lit.forEach((f, i) => {
      if (i >= this.torchMost) return
      this.flameAt.setXYZW(i, f.x, f.y, f.z, torches)
      this.flameWind.setXYZW(i, Math.sin(time * 0.7) * 0.22 + 0.1, 0, Math.cos(time * 0.53) * 0.16, f.seed)
      this.mark(marks++, f.x, f.ground, f.z, 6.4, 0, torches * flicker(f.seed))
    })
    this.lights.forEach((light, i) => {
      const f = this.lit[i]
      light.intensity = f ? 8 * torches * flicker(f.seed) : 0
      if (f) light.position.set(f.x, f.y + 0.3, f.z)
    })
    this.flames.geometry.instanceCount = Math.min(this.lit.length, this.torchMost)
    this.flames.visible = this.lit.length > 0
    this.flameAt.needsUpdate = this.flameWind.needsUpdate = true
    this.ground.count = marks
    this.ground.instanceMatrix.needsUpdate = this.marks.needsUpdate = true
    this.levels.forEach((l, i) => {
      l.mesh.count = this.counts[i]
      for (const a of [l.mesh.instanceMatrix, l.pose, l.was, l.who]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, this.counts[i] * a.itemSize)
        a.needsUpdate = true
      }
    })
  }

  /** What the last frame drew. */
  info(): { near: number; mid: number; far: number; triangles: number; torches: number } {
    const [near, mid, far] = this.counts
    const triangles = this.levels.reduce((n, l, i) => n + ((l.mesh.geometry.getIndex()?.count ?? 0) / 3) * this.counts[i], 0)
    return { near, mid, far, triangles, torches: this.lit.length }
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const o of this.own) o.dispose()
    for (const l of this.lights) l.dispose()
  }

  private put(i: number, m: Soldier): void {
    const l = this.levels[i]
    const n = this.counts[i]++
    this.q.setFromAxisAngle(this.up, m.yaw)
    // No two of a file are quite as tall.
    this.size.copy(this.one).multiplyScalar(0.97 + 0.06 * m.seed)
    l.mesh.setMatrixAt(n, this.m4.compose(this.at.set(m.x, m.y, m.z), this.q, this.size))
    const [a, b, k] = frameOf(m.kind, m.action, m.phase)
    const [c, d, j] = frameOf(m.kind, m.before, m.beforePhase)
    l.pose.setXYZW(n, i === 2 && k > 0.5 ? b : a, b, k, m.blend * m.blend * (3 - 2 * m.blend))
    l.was.setXYZW(n, c, d, j, m.look)
    l.who.setXYZW(n, GEAR_OF[m.kind], m.seed, m.shown, 0)
  }

  private mark(i: number, x: number, y: number, z: number, wide: number, dark: number, light: number): void {
    this.ground.setMatrixAt(i, this.m4.makeScale(wide, 1, wide).setPosition(x, y + 0.015, z))
    this.marks.setXY(i, dark, light)
  }

  private flame(m: Soldier, d: number): Flame {
    const at = (kind: SoldierKind, action: SoldierAction, phase: number, axis: number): number => {
      const [a, b, k] = frameOf(kind, action, phase)
      return this.flameTops[a * 3 + axis] * (1 - k) + this.flameTops[b * 3 + axis] * k
    }
    const w = m.blend * m.blend * (3 - 2 * m.blend)
    const s = 0.97 + 0.06 * m.seed
    const [x, y, z] = [0, 1, 2].map((i) => s * (at(m.kind, m.action, m.phase, i) * w + at(m.kind, m.before, m.beforePhase, i) * (1 - w)))
    const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)]
    return { x: m.x + x * cos + z * sin, y: m.y + y, z: m.z + z * cos - x * sin, ground: m.y, d, seed: m.seed }
  }
}

function frameOf(kind: SoldierKind, action: SoldierAction, phase: number): [number, number, number] {
  const row = clipRow(kind, action)
  const f = Math.min(0.99999, Math.max(0, phase)) * FRAMES
  const i = Math.floor(f)
  // A thrust does not run back into its start; it ends where it began anyway.
  return [row + i, row + ((i + 1) % FRAMES), f - i]
}

function flameGeometry(most: number): { geometry: THREE.InstancedBufferGeometry; at: THREE.InstancedBufferAttribute; wind: THREE.InstancedBufferAttribute } {
  const pos: number[] = []
  const spark: number[] = []
  const index: number[] = []
  const card = (rows: number, k: number): void => {
    const from = pos.length / 3
    for (let j = 0; j <= rows; j++) for (const x of [-1, 1]) {
      pos.push(x, j / rows, 0)
      spark.push(k)
    }
    for (let j = 0; j < rows; j++) {
      const a = from + j * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  card(5, 0)
  for (let k = 1; k <= SPARKS; k++) card(1, k)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('aSpark', new THREE.Float32BufferAttribute(spark, 1))
  geometry.setIndex(index)
  const at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const wind = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('iAt', at)
  geometry.setAttribute('iWind', wind)
  geometry.instanceCount = 0
  return { geometry, at, wind }
}
