// The field works as they are seen: rows of sharpened stakes to both sides of the road, and a standard in the
// base's colours that falls when the stand is lost. Two instanced meshes, one material, no light; made once a siege, and
// nothing is written after that but a standard on its way down.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { hewn } from '../siege-hewn-works/seam.ts'
import { WORKS, type Work } from './rules.ts'

const WOOD = 0x6b4c2e
const FRESH = 0xb08a58
const ROPE = 0x9a835a
type Ground = (x: number, z: number) => number

function paint(g: THREE.BufferGeometry, hex: number, shade = 1): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g
  if (flat !== g) g.dispose()
  flat.deleteAttribute('uv')
  const c = new THREE.Color(hex).multiplyScalar(shade)
  const n = flat.getAttribute('position').count
  const rgb = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3)
  flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  return flat
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const all = mergeGeometries(parts)!
  for (const g of parts) g.dispose()
  return all
}

/** Stakes along x, leaning toward -z (whoever attacks comes from there), lashed to a rail on forked posts. */
function stakes(): THREE.BufferGeometry {
  const rng = makeRng(71)
  const parts: THREE.BufferGeometry[] = []
  const n = 9
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) - 0.5) * WORKS.row + (rng() - 0.5) * 0.12
    const long = 1.75 + rng() * 0.35
    const lean = -0.78 + (rng() - 0.5) * 0.14
    const lay = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateX(lean).rotateY((rng() - 0.5) * 0.1).translate(x, -0.12, 0.62)
    const turn = rng()
    // (the point is cut fresh)
    const shaft = new THREE.CylinderGeometry(0.06, 0.075, long, 6).rotateY(turn).translate(0, long / 2, 0)
    const point = new THREE.ConeGeometry(0.06, 0.32, 6).rotateY(turn).translate(0, long + 0.16, 0)
    // one lay for both: the same lean and twist
    const whole = lay(merged([paint(shaft, WOOD, 0.85 + rng() * 0.35), paint(point, FRESH, 0.95 + rng() * 0.15)]))
    parts.push(whole)
    parts.push(paint(new THREE.TorusGeometry(0.1, 0.028, 4, 7).rotateX(0.5).translate(x, 0.6, -0.04), ROPE))
  }
  parts.push(paint(new THREE.CylinderGeometry(0.06, 0.06, WORKS.row + 0.5, 6).rotateZ(Math.PI / 2).translate(0, 0.55, 0.06), WOOD, 0.75))
  for (const x of [-WORKS.row / 2 + 0.3, WORKS.row / 2 - 0.3]) parts.push(paint(new THREE.CylinderGeometry(0.07, 0.09, 0.95, 6).translate(x, 0.35, 0.16), WOOD, 0.7))
  const all = merged(parts)
  all.computeVertexNormals()
  return all
}

/** A pole with a cross-bar and a long cloth, both of its sides, a stripe along the hem and a pale round sign. */
function standard(f: FactionId): THREE.BufferGeometry {
  const { main, accent } = FACTION_COLORS[f]
  const parts = [
    paint(new THREE.CylinderGeometry(0.045, 0.06, 4.4, 7).translate(0, 2.1, 0), WOOD, 0.8),
    paint(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 6).rotateZ(Math.PI / 2).translate(0.42, 4.1, 0), WOOD, 0.9),
    paint(new THREE.ConeGeometry(0.09, 0.3, 6).translate(0, 4.45, 0), accent),
  ]
  const cloth = (w: number, h: number, y: number, lift: number, hex: number): void => {
    for (const s of [1, -1]) {
      const g = new THREE.PlaneGeometry(w, h, 5, 6)
      const at = g.getAttribute('position')
      for (let i = 0; i < at.count; i++) {
        const v = at.getY(i) + y
        // (it hangs in folds, fuller toward the hem)
        at.setZ(i, Math.sin(at.getX(i) * 6 + v * 1.7) * 0.05 * Math.min(1, (4.1 - v) / 1.2))
      }
      g.translate(0.45, y, 0)
      if (s < 0) for (let i = 0, ix = g.index!; i < ix.count; i += 3) {
        const a = ix.getX(i)
        ix.setX(i, ix.getX(i + 1))
        ix.setX(i + 1, a)
      }
      parts.push(paint(g.translate(0, 0, s * lift), hex))
    }
  }
  cloth(1, 2.3, 2.9, 0.012, main)
  cloth(1, 0.22, 1.95, 0.024, accent)
  for (const s of [1, -1]) parts.push(paint(new THREE.CircleGeometry(0.27, 18).rotateY(s > 0 ? 0 : Math.PI).translate(0.45, 3.2, s * 0.085), 0xefe6cf))
  const all = merged(parts)
  all.computeVertexNormals()
  return all
}

export class WorksLooks {
  readonly group = new THREE.Group()
  private readonly mat = new THREE.MeshStandardMaterial({ name: 'field-works', vertexColors: true, roughness: 0.9, flatShading: true })
  private readonly flags: THREE.InstancedMesh
  private readonly rows: THREE.InstancedMesh
  private readonly works: readonly Work[]
  private readonly ground: Ground
  /** Seconds each standard has been falling. */
  private readonly down: Float32Array
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)

  constructor(faction: FactionId, works: readonly Work[], ground: Ground) {
    this.works = works
    this.ground = ground
    this.group.name = 'field-works'
    const rows = works.flatMap((w) => w.rows)
    this.rows = this.make('field-stakes', stakes(), rows.length)
    this.flags = this.make('field-standards', standard(faction), works.length)
    this.down = new Float32Array(works.length)
    rows.forEach((r, i) => {
      // (along the lie of the land)
      const dx = Math.cos(r.yaw)
      const dz = -Math.sin(r.yaw)
      const tilt = Math.atan2(ground(r.x + dx * 2, r.z + dz * 2) - ground(r.x - dx * 2, r.z - dz * 2), 4)
      this.rows.setMatrixAt(i, this.m.compose(this.p.set(r.x, ground(r.x, r.z), r.z), this.q.setFromEuler(this.e.set(0, r.yaw, tilt)), this.s))
    })
    works.forEach((_, i) => this.flag(i))
    hewn.dress?.(this.group)
    for (const o of [this.rows, this.flags]) o.computeBoundingSphere()
  }

  private make(name: string, g: THREE.BufferGeometry, n: number): THREE.InstancedMesh {
    const o = new THREE.InstancedMesh(g, this.mat, Math.max(1, n))
    o.name = name
    o.count = n
    o.castShadow = o.receiveShadow = true
    this.group.add(o)
    return o
  }

  private flag(i: number): void {
    const { flag } = this.works[i]
    if (!flag) {
      this.flags.setMatrixAt(i, this.m.makeScale(0, 0, 0))
      return
    }
    // (it tips slowly at first and lands hard, away from the attackers)
    const k = Math.min(1, this.down[i] / WORKS.fall)
    this.flags.setMatrixAt(i, this.m.compose(this.p.set(flag.x, this.ground(flag.x, flag.z) - 0.1 + 0.12 * k, flag.z), this.q.setFromEuler(this.e.set(k * k * 1.5, 0, 0)), this.s))
  }

  update(dt: number, lost: readonly boolean[]): void {
    for (let i = 0; i < this.works.length; i++) {
      if (this.down[i] >= WORKS.fall || !this.works[i].flag || !lost[i]) continue
      this.down[i] += dt
      this.flag(i)
      this.flags.instanceMatrix.needsUpdate = true
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.rows, this.flags]) {
      o.geometry.dispose()
      o.dispose()
    }
    this.mat.dispose()
  }
}
