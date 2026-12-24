// The stall's workshop: pieces painted corner by corner and merged, so that a whole stall is three meshes.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '../../bases/core/index.ts'

export interface Put {
  at?: readonly [number, number, number]
  /** Euler angles, YXZ */
  turn?: readonly [number, number, number]
  /** round things keep their soft light, hewn ones show their faces */
  smooth?: boolean
}

export class Pieces {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly rnd: () => number
  /** `uneven`: how far one plank's shade is from the next one's */
  private readonly uneven: number

  constructor(seed: number, uneven = 0.16) {
    this.rnd = makeRng(seed)
    this.uneven = uneven
  }

  add(shape: THREE.BufferGeometry, color: THREE.ColorRepresentation, { at = [0, 0, 0], turn = [0, 0, 0], smooth = false }: Put = {}): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, 'YXZ')), new THREE.Vector3(1, 1, 1)))
    if (!smooth) g.computeVertexNormals()
    const { position: p, normal: n } = g.attributes
    const c = new THREE.Color(color).multiplyScalar(1 - this.uneven / 2 + this.rnd() * this.uneven)
    const colors = new Float32Array(p.count * 3)
    const uv = new Float32Array(p.count * 2)
    const slip = this.rnd()
    for (let i = 0; i < p.count; i++) {
      c.toArray(colors, i * 3)
      // (the grain lies along the wood: a long tile across, a short one up)
      const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
      const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]
      uv[i * 2] = u * 0.8 + slip
      uv[i * 2 + 1] = v * 0.8 + slip
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    this.list.push(g)
    return this
  }

  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, turn?: Put['turn']): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, { at: [x, y, z], turn })
  }

  /** Turned on a wheel: (radius, height) from the foot up. */
  lathe(profile: readonly (readonly [number, number])[], sides: number, color: THREE.ColorRepresentation, put?: Put): this {
    return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides), color, { smooth: sides > 8, ...put })
  }

  /** A cord hung between two points, `sag` deep in its middle. */
  cord(a: THREE.Vector3, b: THREE.Vector3, sag: number, color: THREE.ColorRepresentation, thick = 0.014): this {
    const at = Array.from({ length: 9 }, (_, i) => hang(a, b, sag, i / 8, new THREE.Vector3()))
    return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at), 12, thick, 4), color, { smooth: true })
  }

  get empty(): boolean {
    return !this.list.length
  }

  finish(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list)
    if (!g) throw new Error('these shapes do not go together')
    for (const p of this.list) p.dispose()
    this.list.length = 0
    g.computeBoundingSphere()
    return g
  }
}

/** A point `t` of the way along a cord that hangs. */
export function hang(a: THREE.Vector3, b: THREE.Vector3, sag: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  out.lerpVectors(a, b, t)
  out.y -= sag * 4 * t * (1 - t)
  return out
}

/** A tiling grain, drawn out along one side: wood close up, wear from further off. */
export function grain(): THREE.DataTexture {
  const N = 64
  const rnd = makeRng(29)
  const v = new Float32Array(N * N)
  for (const [across, along, k] of [[4, 4, 0.3], [16, 4, 0.3], [64, 8, 0.4]] as const) {
    const grid = Array.from({ length: across * along }, rnd)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const [u, w] = [(x / N) * along, (y / N) * across]
      const [i, j] = [Math.floor(u), Math.floor(w)]
      const [fu, fw] = [THREE.MathUtils.smoothstep(u - i, 0, 1), THREE.MathUtils.smoothstep(w - j, 0, 1)]
      const at = (a: number, b: number): number => grid[(b % across) * along + (a % along)]
      v[y * N + x] += k * ((at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fw) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fw)
    }
  }
  const px = new Uint8Array(N * N * 4)
  v.forEach((a, i) => px.fill(Math.round(255 * Math.min(1, 0.58 + a * 0.7)), i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4))
  const t = new THREE.DataTexture(px, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
