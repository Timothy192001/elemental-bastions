// The starter base's War Gate as one meets it from the yard: the arch and what stands under it, put into one city and
// taken out again. Everything lies in the outpost's own group, so it is shown and hidden with it.
import * as THREE from 'three'
import type { GateCrown } from '../../bases/city-expansion/faction-emblem-banners-3d/index.ts'
import type { SlotId } from '../../bases/city-expansion/faction-emblem-banners-3d/carving.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { carveArch, carveMedal } from './arches.ts'
import { WarBanners } from './cloth.ts'
import { FIRES, flameMatrix, flameSheets, glowGeometry, glowMaterial } from './fires.ts'
import { HEARTH, PILASTER, PLANE, welcome, WELCOME } from './looks.ts'

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'colliders' | 'update' | 'dispose' | 'onColliders'>

/** Its own parts that no method hands out. */
interface Inside {
  districts: Partial<Record<string, { root: THREE.Object3D; crown: GateCrown | null; walls: { group: THREE.Object3D } | null }>>
}

const M = new THREE.Matrix4()

export class GateArches {
  readonly group = new THREE.Group()
  private readonly world: World
  private readonly calm: boolean
  private readonly ended: () => void
  private readonly owned: { dispose(): void }[] = []
  private readonly undo: (() => void)[] = []
  private readonly doors: { hinge: THREE.Object3D; sign: THREE.Object3D }[] = []
  private readonly solids: BaseCollider[]
  private flames!: THREE.InstancedMesh
  private glow!: THREE.MeshBasicMaterial
  private banners!: WarBanners
  private time = 0
  private warm: number = WELCOME.least
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, calm: boolean, ended: () => void = () => undefined) {
    this.world = world
    this.calm = calm
    this.ended = ended
    const box = (x: number, half: number, z0: number, z1: number, height: number): BaseCollider => ({ kind: 'box', minX: x - half, maxX: x + half, minZ: PLANE - z1, maxZ: PLANE - z0, height })
    const { x0, x1, back, front } = PILASTER
    this.solids = [-1, 1].flatMap((k) => [
      box(k * HEARTH.x, HEARTH.half, HEARTH.z - HEARTH.half, HEARTH.z + HEARTH.half, 1.6),
      box((k * (x0 + x1)) / 2, (x1 - x0) / 2, back, front + 0.14, 5),
    ])
    try {
      this.raise()
    } catch (e) {
      this.clear()
      throw e
    }
    this.follow()
  }

  private raise(): void {
    const { plan: { faction, seed }, quality } = this.world
    const yard = (this.world as unknown as Inside).districts.outpost
    if (!yard?.walls || !yard.crown) throw new Error('no War Gate in this yard')
    const { root, walls, crown } = yard
    const { shadows } = CITY_QUALITY[quality]
    const { group } = this
    group.name = 'faction-gate-arch'
    group.position.z = PLANE
    group.rotation.y = Math.PI

    // the crown's own stones, the walls' own fire
    const worn = new Map<string, THREE.Material>()
    crown.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !worn.has(o.name)) worn.set(o.name, o.material as THREE.Material)
    })
    walls.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !Array.isArray(o.material)) worn.set(o.material.name, o.material)
    })
    const wear = (name: string): THREE.Material => {
      const m = worn.get(name)
      if (!m) throw new Error(`the War Gate wears no ${name}`)
      return m
    }
    const put = <T extends THREE.Mesh>(name: string, mesh: T, onto: THREE.Object3D, solid: boolean): T => {
      mesh.name = `gate-arch:${name}`
      mesh.castShadow = shadows && solid
      mesh.receiveShadow = solid
      onto.add(mesh)
      return mesh
    }
    const stone = (g: THREE.BufferGeometry, slot: SlotId): THREE.Mesh => {
      this.owned.push(g)
      return new THREE.Mesh(g, wear(`crown-${slot}`))
    }

    for (const [slot, g] of carveArch(faction, seed)) put(slot, stone(g, slot), group, slot !== 'glow')
    for (const side of [1, -1] as const) {
      const hinge = walls.group.getObjectByName(side < 0 ? 'war-gate-leaf-left' : 'war-gate-leaf-right')
      if (!hinge) throw new Error('the War Gate has no doors')
      // Not hung on the hinge itself: `sculpted-faction-gates` hides whatever hangs there and puts up its own.
      const sign = new THREE.Group()
      sign.name = 'faction-gate-arch-door'
      put('door', stone(carveMedal(faction, seed, side), 'metal'), sign, true).rotation.y = Math.PI
      root.add(sign)
      this.doors.push({ hinge, sign })
    }

    const sheets = flameSheets()
    const flames = (this.flames = put('flames', new THREE.InstancedMesh(sheets, wear('fort-flame'), FIRES.length), group, false))
    FIRES.forEach((_, i) => flames.setColorAt(i, new THREE.Color(1, 1, 1)))
    const { material, map } = glowMaterial()
    this.glow = material
    const light = glowGeometry(faction)
    put('glow-light', new THREE.Mesh(light, material), group, false).renderOrder = 1
    const banners = (this.banners = new WarBanners(faction, seed, quality === 'low', this.calm))
    put('banners', banners.mesh, group, true)
    this.owned.push(sheets, flames, material, map, light, banners)

    this.pose()
    flames.computeBoundingSphere()
    if (flames.boundingSphere) flames.boundingSphere.radius += 1
    root.add(group)
  }

  /** Puts everything that moves where it is now. Allocates nothing. */
  private pose(): void {
    const { time, warm, calm, flames } = this
    for (let i = 0; i < FIRES.length; i++) flames.setMatrixAt(i, flameMatrix(M, i, time, warm, calm))
    flames.instanceMatrix.needsUpdate = true
    this.glow.color.setScalar(warm * (calm ? 1 : 0.93 + 0.05 * Math.sin(time * 7.3) + 0.04 * Math.sin(time * 11.9 + 2)))
    this.banners.update(time)
    for (const { hinge, sign } of this.doors) {
      sign.position.copy(hinge.position)
      sign.quaternion.copy(hinge.quaternion)
    }
  }

  private step(dt: number, player: { x: number; z: number }): void {
    if (this.world.view !== 'outpost') return
    this.time += dt
    const want = welcome(Math.hypot(player.x, player.z - PLANE))
    this.warm += (want - this.warm) * (1 - Math.exp((-3 * dt) / WELCOME.seconds))
    this.pose()
  }

  private follow(): void {
    const { world } = this
    const { update, dispose, colliders } = world
    const steps: World['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      if (!this.gone) this.step(dt, player)
    }
    const solid: World['colliders'] = () => (this.gone || world.view !== 'outpost' ? colliders.call(world) : [...colliders.call(world), ...this.solids])
    const ends: World['dispose'] = () => {
      this.end(false)
      dispose.call(world)
    }
    Object.assign(world, { update: steps, dispose: ends, colliders: solid })
    this.undo.push(() => {
      // (whoever wrapped them after this keeps them: ours only pass on from here)
      if (world.update === steps) world.update = update
      if (world.dispose === ends) world.dispose = dispose
      if (world.colliders === solid) world.colliders = colliders
    })
  }

  info() {
    return { warm: this.warm, time: this.time }
  }

  /** The city goes on without it, the ground free again. */
  dispose(): void {
    this.end(true)
  }

  private end(tell: boolean): void {
    if (this.gone) return
    this.clear()
    this.ended()
    if (tell) this.world.onColliders?.()
  }

  private clear(): void {
    this.gone = true
    for (const off of this.undo.splice(0)) off()
    for (const { sign } of this.doors.splice(0)) sign.removeFromParent()
    this.group.removeFromParent()
    for (const o of this.owned.splice(0)) o.dispose()
  }
}
