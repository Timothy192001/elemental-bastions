// The timber stands: every plank, bench and hanging cloth of all four in one vertex-coloured geometry, one draw call.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { CLOTH, STAND, widthAt, type Bay } from './rules.ts'

const TIMBER = [0x8a6a48, 0x7a5b3c, 0x96785a, 0x6d5136] as const
const DARK = 0x3b2a1c

/** Boxes turned to face the middle, gathered into one geometry. */
class Joiner {
  private readonly at: number[] = []
  private readonly normal: number[] = []
  private readonly colour: number[] = []
  private readonly index: number[] = []
  private readonly box = new THREE.BoxGeometry(1, 1, 1)
  private readonly c = new THREE.Color()

  /** Middle at `d` metres out along the bay's angle and `along` its front; from `low` to `high`; `shade` darkens its foot. */
  add(a: number, d: number, along: number, low: number, high: number, wide: number, deep: number, colour: number, tone = 1, shade = 1): void {
    const { position, normal } = this.box.attributes
    const [s, k] = [Math.sin(a), Math.cos(a)]
    const first = this.at.length / 3
    this.c.set(colour).multiplyScalar(tone)
    for (let i = 0; i < position.count; i++) {
      const x = along + position.getX(i) * wide
      const z = d + position.getZ(i) * deep
      const top = position.getY(i) > 0
      this.at.push(x * k + z * s, top ? high : low, -x * s + z * k)
      const [nx, nz] = [normal.getX(i), normal.getZ(i)]
      this.normal.push(nx * k + nz * s, normal.getY(i), -nx * s + nz * k)
      const f = top ? 1 : shade
      this.colour.push(this.c.r * f, this.c.g * f, this.c.b * f)
    }
    for (const i of this.box.index!.array) this.index.push(first + i)
  }

  done(): THREE.BufferGeometry {
    this.box.dispose()
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    g.setIndex(this.index)
    return g
  }
}

export function buildStands(bays: readonly Bay[]): THREE.BufferGeometry {
  const j = new Joiner()
  const rnd = makeRng(1409)
  const wood = (): number => TIMBER[Math.floor(rnd() * TIMBER.length)]
  const tone = (): number => 0.78 + rnd() * 0.3
  for (const bay of bays) {
    const { a, rows, y } = bay
    const foot = bay.foot - 0.5
    const { depth, rise, from, wall } = STAND
    for (let row = 0; row < rows; row++) {
      const near = from + row * depth
      const floor = y + row * rise
      const wide = widthAt(bay, near + depth) // (a little wide in front, where the next bay's end covers it)
      // solid down to the ground, so the ends are closed; three boards to walk on, and the bench behind the feet
      j.add(a, near + depth / 2, 0, foot, floor - 0.05, wide, depth, DARK, 1.15, 0.5)
      for (let b = 0; b < 3; b++) j.add(a, near + ((b + 0.5) * depth) / 3, 0, floor - 0.05, floor, wide, depth / 3 - 0.02, wood(), tone())
      j.add(a, near + depth * 0.82, 0, floor + 0.36, floor + 0.43, wide, 0.3, wood(), tone() * 1.1)
    }
    // the front: upright planks with a rail on them, and the faction's cloth over it
    const front = widthAt(bay, from)
    const planks = 6
    for (let i = 0; i < planks; i++) j.add(a, from - 0.05, ((i + 0.5) / planks - 0.5) * front, foot, y + wall - rnd() * 0.04, front / planks - 0.03, 0.1, wood(), tone(), 0.55)
    j.add(a, from - 0.05, 0, y + wall, y + wall + 0.09, front + 0.06, 0.24, wood(), 0.8)
    const { main, dark, accent } = CLOTH[bay.faction]
    const low = Math.max(bay.foot + 0.12, y + wall - 1.35)
    j.add(a, from - 0.125, 0, low, y + wall + 0.02, front * 0.62, 0.05, main, 0.85, 0.75)
    j.add(a, from - 0.13, 0, low + 0.1, low + 0.2, front * 0.62, 0.06, accent, 0.7)
    for (const s of [-1, 1]) j.add(a, from - 0.13, s * front * 0.27, low, y + wall + 0.02, front * 0.035, 0.06, dark)
    // behind the last row: a back of two rails on posts
    const back = from + rows * depth + 0.06
    const last = y + (rows - 1) * rise
    const wide = widthAt(bay, back)
    for (const s of [-0.5, 0]) j.add(a, back, s * wide, foot, last + 1.25, 0.14, 0.14, DARK, 1.3, 0.6)
    for (const h of [0.55, 1.05]) j.add(a, back - 0.06, 0, last + h, last + h + 0.14, wide, 0.05, wood(), tone())
  }
  return j.done()
}

export class Stands {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

  constructor(bays: readonly Bay[]) {
    this.mesh = new THREE.Mesh(buildStands(bays), new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true }))
    this.mesh.name = 'arena-stands'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
