// What the archers hold: a bow whose string and limbs give as it is drawn, its arrow, and the quiver on the back. Three
// instanced meshes and one small shader, all made behind the loading screen; a frame only writes numbers.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { shapeOf } from '../siege-soldier-arms/shapes.ts'
import { BRACE } from './pose.ts'

const WOOD = 0x5b3b22
const HIDE = 0x3f2b1d
const LINEN = 0xd9ccb0
const STEEL = 0x9aa2aa
const FEATHER = 0xcfc6b4

/** `string` 1: a corner of the string. */
function part(g: THREE.BufferGeometry, hex: number, string = 0): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g
  o.deleteAttribute('uv')
  const n = o.getAttribute('position').count
  const c = new THREE.Color(hex)
  const colour = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(colour, i * 3)
  o.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  o.setAttribute('aString', new THREE.BufferAttribute(new Float32Array(n).fill(string), 1))
  return o
}

/** The bow's half length. */
const LIMB = 0.74
/** Grip at the origin, y along it, the string behind it (-z). */
function bowShape(): THREE.BufferGeometry {
  const at = [[-LIMB, -BRACE], [-0.68, -0.155], [-0.4, -0.045], [-0.12, 0.012], [0.12, 0.012], [0.4, -0.045], [0.68, -0.155], [LIMB, -BRACE]] as const
  const line = new THREE.CatmullRomCurve3(at.map(([y, z]) => new THREE.Vector3(0, y, z)))
  return mergeGeometries([
    part(new THREE.TubeGeometry(line, 18, 0.0145, 5), WOOD),
    part(new THREE.CylinderGeometry(0.02, 0.02, 0.15, 6), HIDE),
    part(new THREE.CylinderGeometry(0.004, 0.004, LIMB * 2, 3, 4).translate(0, 0, -BRACE), LINEN, 1),
  ])!
}
/** The nock at the origin, the point ahead (+z). */
const LONG = 0.78
function arrowShape(): THREE.BufferGeometry {
  const vane = (turn: number): THREE.BufferGeometry => part(new THREE.PlaneGeometry(0.022, 0.1).rotateX(Math.PI / 2).translate(0.013, 0, 0.075).rotateZ(turn), FEATHER)
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.0055, 0.0055, LONG, 4).rotateX(Math.PI / 2).translate(0, 0, LONG / 2), LINEN),
    part(new THREE.ConeGeometry(0.014, 0.06, 4).rotateX(Math.PI / 2).translate(0, 0, LONG + 0.02), STEEL),
    vane(Math.PI / 2), vane((Math.PI * 7) / 6), vane((Math.PI * 11) / 6),
  ])!
}
function quiverShape(): THREE.BufferGeometry {
  const g = shapeOf('quiver').clone()
  g.setAttribute('aString', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1))
  return g
}

function surface(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'siege-trench-gear', vertexColors: true, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide })
  m.onBeforeCompile = (s) => {
    s.vertexShader = `attribute float aString;\nattribute float aPull;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        // the limbs give toward the archer, the tips most, and the string's middle goes with the hand
        float h = abs(position.y) / ${LIMB.toFixed(2)};
        transformed.z -= aPull * (0.2 * h * h + aString * (1.0 - h) * (1.0 + 0.2 * h));
        transformed.y *= 1.0 - 0.13 * aPull * h;
      }`)
  }
  m.customProgramCacheKey = () => 'eb-trench-gear'
  return m
}

export type Kind = 0 | 1 | 2
export const [BOW, ARROW, QUIVER] = [0, 1, 2] as const

export class Gear {
  readonly group = new THREE.Group()
  /** a thing's place: where (3), the way it points (3); then how far the string is drawn */
  readonly at = new Float64Array(7)
  private readonly mat = surface()
  private readonly meshes: THREE.InstancedMesh[]
  private readonly pulls: THREE.InstancedBufferAttribute[]
  private readonly counts = new Int32Array(3)
  private readonly most: number

  constructor(most: number) {
    this.most = Math.max(1, most)
    this.group.name = 'siege-trench-gear'
    this.pulls = [0, 1, 2].map(() => new THREE.InstancedBufferAttribute(new Float32Array(this.most), 1).setUsage(THREE.DynamicDrawUsage))
    this.meshes = [bowShape(), arrowShape(), quiverShape()].map((g, i) => {
      g.setAttribute('aPull', this.pulls[i])
      const m = new THREE.InstancedMesh(g, this.mat, this.most)
      m.name = `siege-trench-${['bows', 'arrows', 'quivers'][i]}`
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      m.receiveShadow = true
      m.count = 0
      this.group.add(m)
      return m
    })
  }

  begin(): void {
    this.counts.fill(0)
  }

  /** One more of a kind, at `at`. It stands upright (its y as near to up as pointing that way allows), leaning by `cant` to its left. */
  put(kind: Kind, cant: number): void {
    const n = this.counts[kind]
    if (n >= this.most) return
    this.counts[kind] = n + 1
    const { at } = this
    const [e, o] = [this.meshes[kind].instanceMatrix.array, n * 16]
    let zx = at[3], zy = at[4], zz = at[5]
    const l = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1
    zx /= l
    zy /= l
    zz /= l
    // left = up x ahead
    let xx = zz, xz = -zx
    const w = Math.sqrt(xx * xx + xz * xz) || 1
    xx /= w
    xz /= w
    const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx
    const c = Math.cos(cant), s = Math.sin(cant)
    e[o] = xx * c - yx * s
    e[o + 1] = -yy * s
    e[o + 2] = xz * c - yz * s
    e[o + 3] = 0
    e[o + 4] = xx * s + yx * c
    e[o + 5] = yy * c
    e[o + 6] = xz * s + yz * c
    e[o + 7] = 0
    e[o + 8] = zx
    e[o + 9] = zy
    e[o + 10] = zz
    e[o + 11] = 0
    e[o + 12] = at[0]
    e[o + 13] = at[1]
    e[o + 14] = at[2]
    e[o + 15] = 1
    this.pulls[kind].array[n] = at[6]
  }

  end(): void {
    for (let i = 0; i < 3; i++) {
      this.meshes[i].count = this.counts[i]
      if (!this.counts[i]) continue
      this.meshes[i].instanceMatrix.needsUpdate = true
      this.pulls[i].needsUpdate = true
    }
  }

  count(kind: Kind): number {
    return this.counts[kind]
  }
  /** For checks. */
  matrix(kind: Kind, i: number): THREE.Matrix4 {
    const m = new THREE.Matrix4()
    this.meshes[kind].getMatrixAt(i, m)
    return m
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of this.meshes) {
      m.geometry.dispose()
      m.dispose()
    }
    this.mat.dispose()
  }
}
