// The garrison as it is seen: plated soldiers in the city's colours, bows, staffs and shields. Six draw calls for all.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import type { Soldier } from './garrison.ts'
import { Heap, type Rgb, block, paint, rgb } from './masonry.ts'
import type { SoldierRole } from './soldierOrders.ts'

const tube = (r0: number, r1: number, h: number, n = 8): THREE.BufferGeometry => new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed()
const ball = (r: number, n = 10): THREE.BufferGeometry => new THREE.SphereGeometry(r, n, Math.round(n * 0.7)).toNonIndexed()

/** What a figure is drawn from: a soldier of the garrison, or anybody else who runs and strikes. */
export type Figure = Pick<Soldier, 'id' | 'role' | 'x' | 'y' | 'z' | 'yaw' | 'vx' | 'vz' | 'hp' | 'stride' | 'since' | 'arrived' | 'post'>

export class GarrisonVisuals {
  readonly group = new THREE.Group()
  private readonly body: THREE.InstancedMesh
  private readonly legs: THREE.InstancedMesh
  private readonly arms: Record<SoldierRole | 'gunner', THREE.InstancedMesh>
  private readonly mat: THREE.MeshStandardMaterial
  private readonly m = new THREE.Matrix4()
  private readonly n = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)
  /** seconds since each one fell */
  private readonly fallen = new Map<number, number>()

  constructor(faction: FactionId, most: number) {
    this.group.name = 'wall-defense-garrison'
    const t = FACTION_COLORS[faction]
    const main = rgb(t.main, 0.55)
    const dark = rgb(t.dark, 0.7)
    const steel: Rgb = [0.2, 0.21, 0.22]
    const leather: Rgb = [0.09, 0.055, 0.035]
    const skin: Rgb = [0.42, 0.25, 0.17]
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.18 })
    const make = (h: Heap, n: number): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(h.build(), this.mat, n)
      o.count = 0
      o.castShadow = o.receiveShadow = true
      o.frustumCulled = false
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(o)
      return o
    }
    // ---- from the hips up, feet at 0, facing +z ----
    const b = new Heap()
    b.add(paint(tube(0.19, 0.155, 0.34, 12).scale(1, 1, 0.72).translate(0, 1.3, 0), main))
    b.add(paint(tube(0.155, 0.19, 0.2, 12).scale(1, 1, 0.76).translate(0, 1.04, 0), leather))
    b.add(paint(ball(0.185, 12).scale(1, 0.75, 0.74).translate(0, 1.44, 0), steel))
    b.add(paint(tube(0.17, 0.25, 0.32, 12).scale(1, 1, 0.8).translate(0, 0.83, 0), (_x, y) => (y < 0.72 ? dark : main)))
    b.add(paint(tube(0.06, 0.07, 0.1).translate(0, 1.56, 0), skin))
    b.add(paint(ball(0.108, 12).scale(0.9, 1.12, 1).translate(0, 1.69, 0.008), skin))
    // helm: a bowl, a brim, a neck guard and a crest in the city's colour
    b.add(paint(new THREE.SphereGeometry(0.132, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.52).toNonIndexed().scale(0.95, 1.1, 1.05).translate(0, 1.715, -0.004), steel))
    b.add(paint(tube(0.142, 0.152, 0.03, 14).translate(0, 1.722, 0.006), steel))
    b.add(paint(block(0.2, 0.1, 0.03).rotateX(0.35).translate(0, 1.66, -0.13), steel))
    b.add(paint(block(0.024, 0.14, 0.24).translate(0, 1.86, -0.03), main))
    for (const s of [-1, 1]) b.add(paint(ball(0.1, 10).scale(1, 0.8, 1.05).translate(s * 0.225, 1.45, 0), steel))
    b.add(paint(new THREE.PlaneGeometry(0.38, 0.8, 3, 4).toNonIndexed().rotateX(-0.1).rotateY(Math.PI).translate(0, 1.07, -0.185), dark))
    b.add(paint(new THREE.PlaneGeometry(0.38, 0.8, 3, 4).toNonIndexed().rotateX(0.1).translate(0, 1.07, -0.18), dark))
    this.body = make(b, most)
    // ---- one leg, hung from the hip at 0 ----
    const l = new Heap()
    l.add(paint(tube(0.088, 0.066, 0.42).translate(0, -0.2, 0), dark))
    l.add(paint(tube(0.066, 0.05, 0.4).translate(0, -0.6, 0), steel))
    l.add(paint(ball(0.062, 8).translate(0, -0.41, 0.02), steel))
    l.add(paint(block(0.1, 0.08, 0.25).translate(0, -0.83, 0.05), leather))
    this.legs = make(l, most * 2)
    // ---- arms and what they hold, turning about the shoulders at 0 ----
    const limb = (h: Heap, from: [number, number, number], to: [number, number, number], r: number, c: Rgb): void => {
      const a = new THREE.Vector3(...from)
      const z = new THREE.Vector3(...to)
      const g = tube(r * 0.85, r, a.distanceTo(z), 7)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), z.clone().sub(a).normalize()))
      h.add(paint(g.translate((a.x + z.x) / 2, (a.y + z.y) / 2, (a.z + z.z) / 2), c))
    }
    const hand = (h: Heap, x: number, y: number, z: number): void => h.add(paint(ball(0.045, 7).translate(x, y, z), skin))
    const arm = (h: Heap, side: number, elbow: [number, number, number], wrist: [number, number, number]): void => {
      limb(h, [side * 0.225, 0, 0], elbow, 0.055, main)
      limb(h, elbow, wrist, 0.045, leather)
      hand(h, ...wrist)
    }
    const bow = new Heap()
    arm(bow, 1, [0.3, -0.07, 0.24], [0.2, 0.02, 0.5])
    arm(bow, -1, [-0.36, -0.02, 0.05], [-0.06, 0.03, 0.26])
    const curve = new THREE.CatmullRomCurve3([[0, -0.68, 0.36], [0, -0.4, 0.52], [0, 0, 0.54], [0, 0.4, 0.52], [0, 0.68, 0.36]].map(([, y, z]) => new THREE.Vector3(0.2, y + 0.02, z)))
    bow.add(paint(new THREE.TubeGeometry(curve, 14, 0.017, 5).toNonIndexed(), [0.16, 0.08, 0.035]))
    limb(bow, [0.2, 0.7, 0.36], [-0.05, 0.03, 0.27], 0.004, [0.5, 0.48, 0.4])
    limb(bow, [0.2, -0.66, 0.36], [-0.05, 0.03, 0.27], 0.004, [0.5, 0.48, 0.4])
    limb(bow, [-0.05, 0.03, 0.27], [0.215, 0.03, 0.72], 0.009, [0.4, 0.3, 0.18])
    bow.add(paint(tube(0.06, 0.05, 0.5).rotateZ(0.4).translate(0.05, -0.12, -0.24), leather))
    const staff = new Heap()
    arm(staff, -1, [-0.33, -0.16, 0.16], [-0.24, 0.02, 0.36])
    arm(staff, 1, [0.33, -0.22, 0.1], [0.22, -0.12, 0.33])
    staff.add(paint(tube(0.02, 0.024, 1.75, 7).translate(-0.24, -0.1, 0.38), [0.14, 0.09, 0.05]))
    staff.add(paint(new THREE.TorusGeometry(0.1, 0.018, 5, 14).toNonIndexed().translate(-0.24, 0.87, 0.38), steel))
    staff.add(paint(new THREE.IcosahedronGeometry(0.06, 0).translate(-0.24, 0.87, 0.38), rgb(t.accent, 1.6)))
    const spear = new Heap()
    arm(spear, -1, [-0.36, -0.24, 0.02], [-0.3, -0.2, 0.28])
    arm(spear, 1, [0.32, -0.2, 0.1], [0.14, -0.2, 0.27])
    spear.add(paint(tube(0.017, 0.02, 2.3, 7).rotateX(Math.PI / 2 - 0.22).translate(-0.3, -0.12, 0.62), [0.16, 0.1, 0.05]))
    spear.add(paint(new THREE.ConeGeometry(0.045, 0.26, 4).toNonIndexed().rotateX(Math.PI / 2 - 0.22).translate(-0.3, 0.155, 1.86), [0.5, 0.52, 0.55]))
    // the shield: a curved board with a rim and a boss
    const board = new THREE.CylinderGeometry(0.42, 0.42, 0.98, 10, 1, true, -0.72, 1.44).toNonIndexed().scale(1, 1, 0.7)
    spear.add(paint(board.clone().translate(0.1, -0.24, 0.06), main))
    const rear = board.scale(0.985, 1, 0.985).translate(0.1, -0.24, 0.055)
    const at = rear.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < at.count; i += 3) {
      const v = [at.getX(i), at.getY(i), at.getZ(i)]
      at.setXYZ(i, at.getX(i + 1), at.getY(i + 1), at.getZ(i + 1))
      at.setXYZ(i + 1, v[0], v[1], v[2])
    }
    rear.computeVertexNormals()
    spear.add(paint(rear, leather))
    for (const y of [0.25, -0.73]) spear.add(paint(new THREE.TorusGeometry(0.42, 0.02, 5, 12, 1.44).toNonIndexed().rotateX(Math.PI / 2).rotateY(-Math.PI / 2 + 0.72).scale(1, 1, 0.7).translate(0.1, y, 0.06), steel))
    spear.add(paint(ball(0.09, 8).scale(1, 1, 0.5).translate(0.1, -0.24, 0.35), steel))
    // at a cannon: both hands on its wheels
    const crew = new Heap()
    for (const s of [-1, 1]) arm(crew, s, [s * 0.34, -0.2, 0.14], [s * 0.3, -0.24, 0.42])
    this.arms = { archer: make(bow, most), caster: make(staff, most), guard: make(spear, most), gunner: make(crew, 12) }
  }

  update(soldiers: readonly Figure[], dt: number, time: number): void {
    let i = 0
    let l = 0
    const count = { archer: 0, caster: 0, guard: 0, gunner: 0 }
    for (const s of soldiers) {
      let down = 0
      if (s.hp <= 0) {
        const t = (this.fallen.get(s.id) ?? 0) + dt
        this.fallen.set(s.id, t)
        if (t > 6) continue
        down = Math.min(1, t / 0.55) ** 2
      }
      const v = Math.hypot(s.vx, s.vz)
      const run = down ? 0 : Math.min(1, v / 3.5)
      const phase = s.stride * 2.7
      const kneel = s.role === 'guard' && s.post?.stance === 'shield' && s.arrived ? 0.14 : 0
      const bob = Math.abs(Math.sin(phase)) * 0.05 * run + Math.sin(time * 1.6 + s.id) * 0.006
      const strike = s.since < 0.35 ? Math.sin((s.since / 0.35) * Math.PI) : 0
      this.e.set(run * 0.16 + kneel * 0.6 + (s.role === 'guard' ? strike * 0.15 : -strike * 0.06) - down * 1.5, s.yaw, Math.sin(phase) * 0.03 * run)
      this.p.set(s.x, s.y + bob - kneel + down * 0.14, s.z)
      this.m.compose(this.p, this.q.setFromEuler(this.e), this.s)
      this.body.setMatrixAt(i++, this.m)
      const hands = s.arrived && s.post?.stance === 'gunner' && count.gunner < 12 ? 'gunner' : s.role
      const lift = hands === 'gunner' ? Math.sin(time * 2 + s.id) * 0.08 : s.role === 'caster' ? -strike * 1.1 : s.role === 'archer' ? (s.arrived ? -0.02 : 0.55) : -strike * 0.1
      this.e.set(lift + run * 0.1 * Math.sin(phase), 0, 0)
      this.n.compose(this.p.set(0, 1.44, s.role === 'guard' ? strike * 0.3 : 0), this.q.setFromEuler(this.e), this.s)
      this.arms[hands].setMatrixAt(count[hands]++, this.n.premultiply(this.m))
      for (const side of [-1, 1]) {
        const swing = Math.sin(phase + (side > 0 ? Math.PI : 0)) * 0.75 * run
        const stand = run < 0.1 && !down ? side * 0.16 * (s.role === 'guard' ? 1.7 : 1) : 0
        this.e.set(-swing + stand - kneel * 0.6, 0, side * 0.05)
        this.n.compose(this.p.set(side * 0.1, 0.88, 0), this.q.setFromEuler(this.e), this.s)
        this.legs.setMatrixAt(l++, this.n.premultiply(this.m))
      }
    }
    this.body.count = i
    this.legs.count = l
    for (const k of ['archer', 'caster', 'guard', 'gunner'] as const) this.arms[k].count = count[k]
    for (const o of [this.body, this.legs, ...Object.values(this.arms)]) o.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.body, this.legs, ...Object.values(this.arms)]) {
      o.geometry.dispose()
      o.dispose()
    }
    this.mat.dispose()
  }
}
