// The trim of one walkable city: a pool with one instanced mesh a piece, made once and filled again with what belongs to
// the buildings near the eye whenever that changes. Nothing is made or measured in a frame; far houses cost nothing.
import * as THREE from 'three'
import { BuildingDistrict } from '../../bases/city-details/modular-buildings/index.ts'
import { specKey, type BuildingSpec } from '../../bases/city-details/modular-buildings/spec.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { BUDGET, PIECES, type PieceLook } from './looks.ts'
import { place } from './placing.ts'
import { drawPiece } from './shapes.ts'
import { paintPixels, surfaceMaterial, type Pixels, type SurfaceKind } from './surfaces.ts'
import { survey } from './survey.ts'

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'update' | 'dispose'>

interface House {
  district: BuildingDistrict
  x: number
  z: number
  /** for each piece, its copies' matrices in the world, one after the other */
  slots: Float32Array[]
  near: boolean
  /** metres from the eye, as of the last look */
  far: number
}

const breath = (): Promise<void> => new Promise((go) => setTimeout(go, 0))

/** The surfaces a faction's pieces are made of, painted in short slices. */
export async function paintTrim(world: Pick<CityWorld, 'plan' | 'quality'>, rest: () => Promise<void> = breath): Promise<Map<SurfaceKind, Pixels>> {
  const out = new Map<SurfaceKind, Pixels>()
  for (const { surface } of PIECES[world.plan.faction]) {
    if (!out.has(surface)) out.set(surface, await paintPixels(surface, BUDGET[world.quality].pixels, rest))
  }
  return out
}

export class CityTrim {
  readonly group = new THREE.Group()
  private readonly world: World
  private readonly looks: readonly PieceLook[]
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly surfaces = new Map<SurfaceKind, ReturnType<typeof surfaceMaterial>>()
  private readonly known = new Set<BuildingDistrict>()
  private readonly measured = new Map<string, THREE.Matrix4[][]>()
  private readonly houses: House[] = []
  private readonly undo: (() => void)[] = []
  private readonly ended: () => void
  private view: string
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, painted: ReadonlyMap<SurfaceKind, Pixels>, ended: () => void = () => undefined) {
    this.world = world
    this.ended = ended
    this.view = world.view
    this.looks = PIECES[world.plan.faction]
    const { most, pixels } = BUDGET[world.quality]
    this.group.name = 'city-trim'
    for (const [kind, p] of painted) this.surfaces.set(kind, surfaceMaterial(kind, p, pixels))
    this.find()
    this.looks.forEach((look, i) => {
      const all = this.houses.reduce((n, h) => n + h.slots[i].length / 16, 0)
      const mesh = new THREE.InstancedMesh(drawPiece(look.shape), this.surfaces.get(look.surface)!.material, Math.max(1, Math.min(most, all)))
      mesh.name = `city-trim:${look.shape}`
      mesh.receiveShadow = true
      mesh.count = 0
      this.meshes.push(mesh)
      this.group.add(mesh)
    })
    world.scene.add(this.group)
    this.follow()
  }

  /** Measures the buildings of districts not met yet ("Defend" makes its own yard when it is first asked for). */
  private find(): void {
    this.world.scene.traverse((o) => {
      if (!(o instanceof BuildingDistrict) || this.known.has(o)) return
      this.known.add(o)
      o.updateWorldMatrix(true, false)
      const at = new THREE.Matrix4()
      for (const batch of o['batches']) {
        const pieces = this.measure(batch.specs[0])
        for (const m of batch.at) {
          const slots = pieces.map((copies) => {
            const out = new Float32Array(copies.length * 16)
            copies.forEach((c, i) => at.multiplyMatrices(o.matrixWorld, m).multiply(c).toArray(out, i * 16))
            return out
          })
          at.multiplyMatrices(o.matrixWorld, m)
          this.houses.push({ district: o, x: at.elements[12], z: at.elements[14], slots, near: false, far: Infinity })
        }
      }
    })
  }

  private measure(spec: BuildingSpec): THREE.Matrix4[][] {
    const key = specKey(spec)
    let pieces = this.measured.get(key)
    if (!pieces) {
      const found = survey(spec)
      this.measured.set(key, (pieces = this.looks.map((look) => place(found, look, spec.seed))))
    }
    return pieces
  }

  private static shown(o: THREE.Object3D): boolean {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
    return true
  }

  /** Dresses the houses near `eye` (world). Every frame is fine: it only does something when one comes near or is left. */
  look(eye: { x: number; z: number }): void {
    if (this.gone) return
    let changed = false
    if (this.world.view !== this.view) {
      this.view = this.world.view
      this.find()
      changed = true
    }
    const { range } = BUDGET[this.world.quality]
    for (const h of this.houses) {
      h.far = Math.hypot(h.x - eye.x, h.z - eye.z)
      const near = h.far < range + (h.near ? BUDGET.back : 0) && CityTrim.shown(h.district)
      if (near !== h.near) changed = true
      h.near = near
    }
    if (changed) this.fill()
  }

  private fill(): void {
    // the nearest first, should the pool run out
    const near = this.houses.filter((h) => h.near).sort((a, b) => a.far - b.far)
    this.meshes.forEach((mesh, i) => {
      const { array } = mesh.instanceMatrix
      let n = 0
      for (const { slots } of near) {
        const room = Math.min(slots[i].length, array.length - n)
        array.set(slots[i].subarray(0, room), n)
        n += room
      }
      mesh.count = n / 16
      mesh.visible = n > 0
      mesh.instanceMatrix.needsUpdate = true
      if (n) mesh.computeBoundingSphere()
    })
  }

  private follow(): void {
    const { world } = this
    const { update, dispose } = world
    const steps: World['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      this.look(camera.position)
    }
    const ends: World['dispose'] = () => {
      this.dispose()
      dispose.call(world)
    }
    Object.assign(world, { update: steps, dispose: ends })
    this.undo.push(() => {
      // (whoever wrapped them after this keeps them: `look` does nothing any more)
      if (world.update === steps) world.update = update
      if (world.dispose === ends) world.dispose = dispose
    })
  }

  info() {
    const pieces = Object.fromEntries(this.meshes.map((m, i) => [this.looks[i].shape, m.count]))
    const triangles = this.meshes.reduce((n, m) => n + (m.count * (m.geometry.index?.count ?? 0)) / 3, 0)
    return { houses: this.houses.length, near: this.houses.filter((h) => h.near).length, pieces, triangles, calls: this.meshes.filter((m) => m.count > 0).length }
  }

  /** Everything off the city and off the graphics card. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const off of this.undo.reverse()) off()
    this.group.removeFromParent()
    for (const m of this.meshes) {
      m.geometry.dispose()
      m.dispose()
    }
    for (const s of this.surfaces.values()) s.dispose()
    this.group.clear()
    this.houses.length = 0
    this.known.clear()
    this.measured.clear()
    this.ended()
  }
}
