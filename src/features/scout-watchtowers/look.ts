// Two towers with their lookouts, flags and marks as they are seen: four draw calls, a fifth while a road is marked. No light
// and no texture; everything, the marks' program too, is there from the start, so nothing is compiled when a wave comes.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { woodLook } from '../../game/city-look.ts'
import { Marks } from './marks.ts'
import type { TowerSpot, Watch } from './rules.ts'
import { TOWER, arm, flag, lookout, towers } from './shapes.ts'

const { PI } = Math
const ease = (k: number): number => k * k * (3 - 2 * k)

export class TowerLook {
  readonly group = new THREE.Group()
  readonly marks: Marks
  private readonly watch: Watch
  private readonly solid: THREE.MeshStandardMaterial
  private readonly cloth: THREE.MeshStandardMaterial
  private readonly post: THREE.Mesh
  private readonly body: THREE.InstancedMesh
  private readonly arms: THREE.InstancedMesh
  private readonly flags: THREE.InstancedMesh
  private readonly wind = { value: 0 }
  private time = 0
  private readonly m = new THREE.Matrix4()
  private readonly n = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly q = new THREE.Quaternion()
  private readonly one = new THREE.Vector3(1, 1, 1)

  constructor(faction: FactionId, spots: readonly TowerSpot[], watch: Watch, ground: (x: number, z: number) => number, shadows = true) {
    this.watch = watch
    this.solid = woodLook(new THREE.MeshStandardMaterial({ name: 'scout-tower', vertexColors: true, roughness: 0.82 }))
    this.cloth = new THREE.MeshStandardMaterial({ name: 'scout-flag', vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })
    this.cloth.onBeforeCompile = (s) => {
      s.uniforms.uWind = this.wind
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLoose;\nuniform float uWind;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal.x -= aLoose * 0.6 * cos(aLoose * 7.0 - uWind * 7.0);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.z += aLoose * 0.16 * sin(aLoose * 7.0 - uWind * 7.0);\n  transformed.y -= aLoose * aLoose * 0.1;')
    }
    this.cloth.customProgramCacheKey = () => 'scout-flag'
    this.post = new THREE.Mesh(towers(faction, spots), this.solid)
    this.post.name = 'scout-towers'
    this.post.castShadow = shadows
    this.post.receiveShadow = true
    const some = (g: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, mat, spots.length)
      o.name = name
      o.receiveShadow = true
      // (a flag's own sphere does not know where it is held)
      o.frustumCulled = false
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      return o
    }
    this.body = some(lookout(faction), this.solid, 'scout-lookouts')
    this.arms = some(arm(faction), this.solid, 'scout-arms')
    this.flags = some(flag(), this.cloth, 'scout-flags')
    this.marks = new Marks(ground)
    this.group.name = 'scout-watchtowers'
    this.group.add(this.post, this.body, this.arms, this.flags, this.marks.mesh)
    this.draw(0, true)
  }

  /** Is this still part of a scene? A city that closes empties its own. */
  get inScene(): boolean {
    let o: THREE.Object3D | null = this.group
    while (o.parent) o = o.parent
    return o !== this.group && (o as THREE.Scene).isScene === true
  }

  /** Once a frame. `still`: nothing sways or runs (Reduce motion); the flag goes up all the same. */
  draw(dt: number, still: boolean): void {
    if (!still) this.time += dt
    const { time, watch, m, n, p, q, e, one } = this
    this.wind.value = time
    const [sx, sy, sz] = TOWER.shoulder
    for (let i = 0; i < watch.lookouts.length; i++) {
      const l = watch.lookouts[i]
      const { spot } = l
      const k = ease(l.up)
      // at ease they look about, a little each way
      const yaw = l.yaw + (1 - k) * 0.7 * Math.sin(time * 0.35 + i * 2.4)
      p.set(spot.x + Math.sin(spot.yaw) * TOWER.stand, spot.y + TOWER.floor, spot.z + Math.cos(spot.yaw) * TOWER.stand)
      m.compose(p, q.setFromEuler(e.set(0, yaw, 0)), one)
      this.body.setMatrixAt(i, m)
      // the arm hangs, and swings up in front of them; then the flag goes from side to side
      const wave = k * 0.22 * Math.sin(time * 3.4 + i)
      const lift = PI - 0.12 - k * (PI - 0.35)
      n.compose(p.set(sx, sy, sz), q.setFromEuler(e.set(lift, 0, k * 0.16 + wave)), one).premultiply(m)
      this.arms.setMatrixAt(i, n)
      // the staff lies low behind the boards until then
      const y = sy + Math.cos(lift) * TOWER.arm
      const z = sz + Math.sin(lift) * TOWER.arm
      n.compose(p.set(sx - k * 0.1, y, z), q.setFromEuler(e.set((1 - k) * -1.72, (1 - k) * 0.5, k * 0.1 + wave * 1.6)), one).premultiply(m)
      this.flags.setMatrixAt(i, n)
    }
    this.body.instanceMatrix.needsUpdate = this.arms.instanceMatrix.needsUpdate = this.flags.instanceMatrix.needsUpdate = true
    this.marks.draw(watch.marks, time)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.marks.dispose()
    this.post.geometry.dispose()
    for (const o of [this.body, this.arms, this.flags]) {
      o.geometry.dispose()
      o.dispose()
    }
    this.solid.dispose()
    this.cloth.dispose()
  }
}
