// The Elemental Wall Cannons as they are seen: a bronze barrel of the city's own make on an iron swivel carriage, the
// element alight in a cage at its breech. All of a city's cannons are three draw calls.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { Heap, type Rgb, block, paint, rgb } from './masonry.ts'
import { CANNON, type WallCannon, recoilOf } from './wallCannons.ts'

/** radius along the barrel, breech to mouth: [metres from the hinge, radius] */
type Profile = readonly (readonly [number, number])[]
interface CannonLook {
  bronze: number
  iron: number
  sides: number
  profile: Profile
  rings: readonly number[]
}

export const CANNON_LOOKS: Readonly<Record<FactionId, CannonLook>> = {
  // a furnace with a flared mouth
  flame: { bronze: 0x7a4a2c, iron: 0x2b2624, sides: 20, rings: [0.2, 0.75, 1.3], profile: [[-0.35, 0.3], [0, 0.34], [0.6, 0.27], [1.3, 0.22], [1.6, 0.25], [1.9, 0.36], [1.95, 0.36], [1.95, 0.22], [1.5, 0.15]] },
  // long and narrow, for a high arc
  tide: { bronze: 0x55707a, iron: 0x35444f, sides: 20, rings: [0.15, 0.5, 0.85, 1.2, 1.55], profile: [[-0.35, 0.27], [0, 0.3], [0.5, 0.24], [1.6, 0.2], [1.8, 0.25], [1.95, 0.25], [1.95, 0.17], [1.5, 0.13]] },
  // eight-sided and as thick as it is long
  stone: { bronze: 0x6b5f3c, iron: 0x33362f, sides: 8, rings: [0.25, 0.95, 1.6], profile: [[-0.4, 0.36], [0, 0.42], [0.9, 0.38], [1.4, 0.36], [1.5, 0.42], [1.95, 0.42], [1.95, 0.27], [1.5, 0.22]] },
  // light, with a wide bell
  gale: { bronze: 0x9a8a63, iron: 0x5c666e, sides: 20, rings: [0.3, 0.6, 0.9], profile: [[-0.35, 0.24], [0, 0.28], [0.6, 0.2], [1.2, 0.18], [1.6, 0.26], [1.85, 0.4], [1.95, 0.44], [1.95, 0.36], [1.5, 0.12]] },
}

const cyl = (r0: number, r1: number, h: number, n = 14): THREE.BufferGeometry => new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed()

/** Everything along +z, the hinge at the origin. */
function makeBarrel(l: CannonLook): THREE.BufferGeometry {
  const heap = new Heap()
  const bronze = rgb(l.bronze)
  const iron = rgb(l.iron)
  const dark: Rgb = [0.012, 0.011, 0.01]
  const tube = new THREE.LatheGeometry(l.profile.map(([y, r]) => new THREE.Vector2(r, y)), l.sides).rotateX(Math.PI / 2).toNonIndexed()
  if (l.sides < 12) tube.computeVertexNormals()
  heap.add(paint(tube, (x, y, z) => (z > 1.4 && Math.hypot(x, y) < 0.3 && z < 1.94 ? dark : bronze)))
  heap.add(paint(new THREE.CircleGeometry(0.24, 14).toNonIndexed().translate(0, 0, 1.5), dark))
  const at = (z: number): number => {
    const p = l.profile
    for (let i = 1; i < p.length; i++) if (p[i][0] >= z) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (z - p[i - 1][0])) / Math.max(1e-6, p[i][0] - p[i - 1][0])
    return p[0][1]
  }
  for (const z of l.rings) heap.add(paint(cyl(at(z) + 0.035, at(z) + 0.035, 0.09, l.sides).rotateX(Math.PI / 2).translate(0, 0, z), iron))
  // the cage at the breech: bars from ring to ring round the core
  const back = l.profile[0][0]
  for (const z of [back - 0.04, back - 0.62]) heap.add(paint(new THREE.TorusGeometry(0.29, 0.045, 6, 18).toNonIndexed().translate(0, 0, z), iron))
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    heap.add(paint(block(0.05, 0.05, 0.6).translate(Math.cos(a) * 0.29, Math.sin(a) * 0.29, back - 0.33), bronze))
  }
  heap.add(paint(cyl(0.12, 0.05, 0.16).rotateX(-Math.PI / 2).translate(0, 0, back - 0.72), bronze))
  // the pins it hangs by, and a sight
  heap.add(paint(cyl(0.1, 0.1, 1.06).rotateZ(Math.PI / 2), iron))
  heap.add(paint(block(0.05, 0.12, 0.05).translate(0, at(1.5) + 0.05, 1.5), iron))
  return heap.build()
}

/** The core in its cage, and the slits it shows through. */
function makeCore(l: CannonLook, f: FactionId): THREE.BufferGeometry {
  const heap = new Heap()
  const c = rgb(FACTION_COLORS[f].accent)
  const back = l.profile[0][0]
  heap.add(paint(new THREE.IcosahedronGeometry(0.21, f === 'stone' || f === 'tide' ? 0 : 2).scale(1, 1, 1.15).translate(0, 0, back - 0.33).toNonIndexed(), (x, y, z) => {
    // brighter where it is thickest, so it reads as lit from inside
    const k = 0.45 + 1.1 * Math.abs(Math.sin(x * 23 + y * 31 + z * 17))
    return [c[0] * k + 0.12 * k, c[1] * k + 0.12 * k, c[2] * k + 0.12 * k]
  }))
  for (const s of [-1, 1]) for (const z of [0.42, 1.02]) heap.add(paint(block(0.02, 0.06, 0.3).translate(s * (l.profile[2][1] + 0.045), 0, z), c))
  return heap.build()
}

function makeCarriage(l: CannonLook): THREE.BufferGeometry {
  const heap = new Heap()
  const iron = rgb(l.iron)
  const bronze = rgb(l.bronze)
  const y = -CANNON.hinge
  heap.add(paint(cyl(0.8, 0.86, 0.14, 26).translate(0, y + 0.07, 0), iron))
  heap.add(paint(cyl(0.64, 0.7, 0.1, 26).translate(0, y + 0.19, 0), bronze))
  for (let i = 0; i < 14; i++) heap.add(paint(cyl(0.035, 0.035, 0.05, 6).translate(Math.sin((i / 14) * Math.PI * 2) * 0.75, y + 0.16, Math.cos((i / 14) * Math.PI * 2) * 0.75), bronze))
  // two cheeks that rise to the pins
  for (const s of [-1, 1]) {
    const cheek = new THREE.Shape([[-0.62, 0.22], [0.5, 0.22], [0.42, 0.7], [0.16, 1.62], [0.08, 1.74], [-0.08, 1.74], [-0.16, 1.62], [-0.5, 0.6]].map(([a, b]) => new THREE.Vector2(a, b)))
    const g = new THREE.ExtrudeGeometry(cheek, { depth: 0.1, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 })
    // (the shape's x runs along the barrel)
    g.rotateY(-Math.PI / 2).translate(s * 0.5 + 0.05, y, 0)
    heap.add(paint(g, iron))
    heap.add(paint(cyl(0.16, 0.16, 0.05).rotateZ(Math.PI / 2).translate(s * 0.6, 0, 0), bronze))
    // hand wheels
    heap.add(paint(new THREE.TorusGeometry(0.2, 0.025, 5, 16).toNonIndexed().rotateY(Math.PI / 2).translate(s * 0.7, y + 0.95, -0.28), bronze))
    for (const a of [0, Math.PI / 2]) heap.add(paint(block(0.025, 0.4, 0.03).rotateX(a).translate(s * 0.7, y + 0.95, -0.28), bronze))
    heap.add(paint(cyl(0.03, 0.03, 0.18).rotateZ(Math.PI / 2).translate(s * 0.62, y + 0.95, -0.28), iron))
  }
  for (const [a, b] of [[0.42, 0.3], [0.5, -0.4]]) heap.add(paint(block(0.92, 0.1, 0.12).translate(0, y + a, b), iron))
  return heap.build()
}

export class CannonVisuals {
  readonly group = new THREE.Group()
  private readonly carriage: THREE.InstancedMesh
  private readonly barrel: THREE.InstancedMesh
  private readonly core: THREE.InstancedMesh
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private readonly c = new THREE.Color()

  constructor(faction: FactionId, count: number) {
    this.group.name = 'wall-defense-cannons'
    const l = CANNON_LOOKS[faction]
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.78 })
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true })
    const make = (g: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(g, mat, count)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      this.group.add(mesh)
      return mesh
    }
    this.carriage = make(makeCarriage(l), metal)
    this.barrel = make(makeBarrel(l), metal)
    this.core = make(makeCore(l, faction), glow)
    this.carriage.castShadow = this.barrel.castShadow = this.carriage.receiveShadow = this.barrel.receiveShadow = true
    for (let i = 0; i < count; i++) this.core.setColorAt(i, this.c.setScalar(1))
  }

  update(list: readonly WallCannon[], time: number): void {
    list.forEach((c, i) => {
      const yaw = c.out + c.yaw
      const kick = recoilOf(c)
      this.e.set(0, yaw, 0)
      this.p.set(c.x - Math.sin(yaw) * kick * 0.12, c.y, c.z - Math.cos(yaw) * kick * 0.12)
      this.carriage.setMatrixAt(i, this.m.compose(this.p, this.q.setFromEuler(this.e), this.one))
      // the barrel runs back in its cheeks and its mouth lifts
      const flat = Math.cos(c.pitch) * kick
      this.e.set(-c.pitch - kick * 0.1, yaw, 0)
      this.p.set(c.x - Math.sin(yaw) * flat, c.y - Math.sin(c.pitch) * kick, c.z - Math.cos(yaw) * flat)
      this.m.compose(this.p, this.q.setFromEuler(this.e), this.one)
      this.barrel.setMatrixAt(i, this.m)
      this.core.setMatrixAt(i, this.m)
      // spent after a shot, brighter as it loads, breathing when it is ready
      const full = 1 - c.load / c.loadTime
      const k = c.load > 0 ? 0.12 + 0.7 * full * full : 1.25 + 0.3 * Math.sin(time * 3 + i * 1.7)
      this.core.setColorAt(i, this.c.setScalar(k))
    })
    this.carriage.instanceMatrix.needsUpdate = this.barrel.instanceMatrix.needsUpdate = this.core.instanceMatrix.needsUpdate = true
    if (this.core.instanceColor) this.core.instanceColor.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.carriage, this.barrel, this.core]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
  }
}
