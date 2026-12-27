// Puts the hero's stride into the crowd's baked soldiers. `crowd.ts` bakes each element's soldier once, its walk, jog and
// sprint from raw clips; here the same body is walked by the hero's own motion and those pictures are written in the place
// of the old ones: the same mesh, materials and shaders, one texture for another. Whatever does not fit leaves the soldier
// as he was baked.
import * as THREE from 'three'
import type { ClipSpan, CrowdClip } from '../../game/army.ts'
import { ARMY, CROWD_GAIT } from '../../game/army.ts'
import { GRIPS, type Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { GAITS, STRIDE } from './rules.ts'
import { takeStride, type Walker } from './stride.ts'

/** What crowd.ts keeps of a baked soldier, as far as it is read here (refitting stops if it looks otherwise). */
export interface Band {
  meshes: THREE.InstancedMesh[]
  matrix: THREE.InstancedBufferAttribute
  anim: THREE.InstancedBufferAttribute
  glow: THREE.InstancedBufferAttribute
  fade: THREE.InstancedBufferAttribute
  count: number
  tris: number
}
export interface Baked {
  spans: Record<CrowdClip, ClipSpan>
  dur: Record<CrowdClip, number>
  bands: Band[]
  verts: number
  vatBytes: number
  grips: Float32Array
}
export const bakedOf = (crowd: Crowd, id: ElementId): Baked | null => ((crowd as unknown as { els?: Map<ElementId, Baked> }).els?.get(id)) ?? null

/** The gaits of a refitted soldier. */
export interface Gaits {
  /** per gait: its first picture in the texture, and the metres one stride covers */
  readonly start: Int32Array
  readonly ground: Float64Array
  /** what the crowd's own seconds into a clip are multiplied by to reach the right picture */
  readonly scale: Readonly<Partial<Record<CrowdClip, number>>>
}
const FITTED = new Map<Baked, Gaits>()
export const gaitsOf = (b: Baked): Gaits | null => FITTED.get(b) ?? null

/** A body that can be walked. `root` holds the skinned meshes; `holder` is carried over the ground. */
export interface Model extends Walker {
  readonly root: THREE.Object3D
  readonly holder: THREE.Object3D
}

interface Vat { uVatPos: { value: THREE.DataTexture }; uVatNrm: { value: THREE.DataTexture }; uVatRows: { value: number } }

/** One part's vertices with the bones that move them. */
interface Part {
  mesh: THREE.SkinnedMesh
  first: number
  rest: Float32Array
  nrm: Float32Array
  skin: Uint16Array
  weight: Float32Array
}

const bits = new Float32Array(1)
const whole = new Int32Array(bits.buffer)
const mixIn = (h: number, v: number): number => {
  bits[0] = v
  return Math.imul(h ^ whole[0], 0x01000193)
}
const KEYS = [['position', 3], ['normal', 3], ['uv', 2]] as const

/** Finds each crowd vertex in the body it was taken from (crowd.ts copies place, facing and texture spot as they are). */
function partOf(geo: THREE.BufferGeometry, mesh: THREE.SkinnedMesh): Part | null {
  const vid = geo.getAttribute('aVid')
  const from = mesh.geometry
  const index = from.getAttribute('skinIndex')
  const share = from.getAttribute('skinWeight')
  const pairs = KEYS.flatMap(([name, size]) => {
    const a = geo.getAttribute(name)
    const b = from.getAttribute(name)
    return a && b ? [{ a, b, size }] : []
  })
  if (!vid || !index || !share || pairs.length < 2 || pairs[0].size !== 3) return null
  const n = vid.count
  const hash = (side: 'a' | 'b', i: number): number => {
    let h = 0x811c9dc5 | 0
    for (const p of pairs) for (let k = 0; k < p.size; k++) h = mixIn(h, p[side].getComponent(i, k))
    return h
  }
  const at = new Map<number, number>()
  const need = new Set<number>()
  const mine = new Int32Array(n)
  for (let i = 0; i < n; i++) need.add((mine[i] = hash('a', i)))
  for (let i = 0; i < from.getAttribute('position').count; i++) {
    const h = hash('b', i)
    if (need.has(h) && !at.has(h)) at.set(h, i)
  }
  const out: Part = { mesh, first: vid.getX(0), rest: new Float32Array(n * 3), nrm: new Float32Array(n * 3), skin: new Uint16Array(n * 4), weight: new Float32Array(n * 4) }
  for (let j = 0; j < n; j++) {
    const i = at.get(mine[j])
    if (i === undefined) return null
    for (let k = 0; k < 3; k++) {
      out.rest[j * 3 + k] = pairs[0].b.getComponent(i, k)
      out.nrm[j * 3 + k] = pairs[1].b.getComponent(i, k)
      if (Math.abs(out.rest[j * 3 + k] - pairs[0].a.getComponent(j, k)) > 1e-5) return null
    }
    for (let k = 0; k < 4; k++) {
      out.skin[j * 4 + k] = index.getComponent(i, k)
      out.weight[j * 4 + k] = share.getComponent(i, k)
    }
  }
  return out
}

/**
 * A captain whose lighter levels were ready before the crowd was baked has one more mesh, hidden: his whole body in one
 * piece, for when he is far off (`CaptainLod`). The bake takes it for a part like the others, so his soldiers are drawn
 * twice over, one skin inside the other.
 */
const DOUBLE = 'crowd'
function undouble(b: Baked): void {
  for (const band of b.bands) {
    band.meshes = band.meshes.filter((m) => {
      if ((m.material as THREE.Material).name !== DOUBLE) return true
      band.tris -= m.geometry.index!.count / 3
      m.count = 0
      m.removeFromParent()
      return false
    })
  }
}

/** The parts of a body that the baked soldier is made of, in his own order; null when they are not the same body's. */
function partsOf(b: Baked, root: THREE.Object3D): Part[] | null {
  const by = new Map<string, THREE.SkinnedMesh[]>()
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || Array.isArray(m.material)) return
    const name = m.material.name
    const list = by.get(name)
    if (list) list.push(m)
    else by.set(name, [m])
  })
  const parts: Part[] = []
  for (const m of b.bands[0].meshes) {
    const name = (m.material as THREE.Material).name
    if (name === DOUBLE) continue
    let part: Part | null = null
    for (const mesh of by.get(name) ?? []) if ((part = partOf(m.geometry, mesh))) break
    if (!part) return null
    parts.push(part)
  }
  return parts
}

const BONE = new THREE.Matrix4()
const HOME = new THREE.Matrix4()
const matrices: THREE.Matrix4[] = []

/** The body as it stands now, its skin worked out, in the space of its holder: 6 numbers a vertex from `at` on. */
function takeShape(parts: readonly Part[], holder: THREE.Object3D, out: Float32Array, at: number): void {
  HOME.copy(holder.matrixWorld).invert()
  let last: THREE.Skeleton | null = null
  for (const p of parts) {
    const { mesh, rest, nrm, skin, weight } = p
    const { skeleton } = mesh
    if (skeleton !== last) skeleton.update()
    last = skeleton
    for (let b = 0; b < skeleton.bones.length; b++) {
      BONE.fromArray(skeleton.boneMatrices as Float32Array, b * 16)
      ;(matrices[b] ??= new THREE.Matrix4()).multiplyMatrices(HOME, mesh.matrixWorld).multiply(mesh.bindMatrixInverse).multiply(BONE).multiply(mesh.bindMatrix)
    }
    for (let j = 0; j < rest.length / 3; j++) {
      const x = rest[j * 3], y = rest[j * 3 + 1], z = rest[j * 3 + 2]
      const u = nrm[j * 3], v = nrm[j * 3 + 1], w = nrm[j * 3 + 2]
      let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0
      for (let q = 0; q < 4; q++) {
        const s = weight[j * 4 + q]
        if (s === 0) continue
        const e = matrices[skin[j * 4 + q]].elements
        px += s * (e[0] * x + e[4] * y + e[8] * z + e[12])
        py += s * (e[1] * x + e[5] * y + e[9] * z + e[13])
        pz += s * (e[2] * x + e[6] * y + e[10] * z + e[14])
        nx += s * (e[0] * u + e[4] * v + e[8] * w)
        ny += s * (e[1] * u + e[5] * v + e[9] * w)
        nz += s * (e[2] * u + e[6] * v + e[10] * w)
      }
      const o = at + (p.first + j) * 6
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      out[o] = px
      out[o + 1] = py
      out[o + 2] = pz
      out[o + 3] = nx / l
      out[o + 4] = ny / l
      out[o + 5] = nz / l
    }
  }
}

/** Where weapons and hats go (crowd.ts `GRIPS`): right fist, left fist, head top; x, y, z axes and place, 16 numbers each. */
class Hold {
  private readonly bones: (THREE.Object3D | undefined)[]
  constructor(root: THREE.Object3D) {
    const n = (s: string): string[] => [`hand_${s}`, `index_01_${s}`, `pinky_01_${s}`, `middle_01_${s}`]
    this.bones = [...n('r'), ...n('l'), 'Head', 'neck_01'].map((b) => root.getObjectByName(b))
  }

  take(out: Float32Array, at: number): void {
    const p = this.bones.map((b) => (b ? new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(HOME) : new THREE.Vector3()))
    for (const k of [0, 1]) {
      const [hand, index, pinky, middle] = p.slice(k * 4, k * 4 + 4)
      const along = middle.clone().sub(hand)
      const y = index.clone().sub(pinky)
      this.put(out, at + k * 16, index.clone().add(pinky).multiplyScalar(0.5).lerp(hand, 0.3).addScaledVector(along, 0.35), y, along)
    }
    const up = p[8].clone().sub(p[9]).normalize()
    const top = p[8].clone().addScaledVector(up, 0.17)
    this.put(out, at + 32, top, up.lerp(new THREE.Vector3(0, 1, 0), 0.6), new THREE.Vector3(0, 0, 1))
  }

  private put(out: Float32Array, at: number, o: THREE.Vector3, up: THREE.Vector3, ahead: THREE.Vector3): void {
    const y = up.clone().normalize()
    const z = ahead.clone().addScaledVector(y, -ahead.dot(y))
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z)
    z.normalize()
    const x = new THREE.Vector3().crossVectors(y, z)
    out.set([x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, o.x, o.y, o.z, 1], at)
  }
}

/** Nobody turns the crowd's seconds into these pictures any more: the strides go on as clips of its own, at its own rate. */
export function release(): void {
  for (const [b, g] of FITTED) for (const c of Object.keys(g.scale) as CrowdClip[]) b.dur[c] = STRIDE.frames / ARMY.bakeFps
  FITTED.clear()
}

const OLD: readonly CrowdClip[] = ['walk', 'run', 'sprint']

/**
 * Walks `model` at every gait and writes its strides into the baked soldier. `breath` lets a picture be drawn in between.
 * False, and nothing changed, when the body is not the soldier's or does not walk.
 */
export async function refit(b: Baked, model: Model, breath: () => Promise<void> = async () => {}): Promise<boolean> {
  if (FITTED.has(b)) return true
  const vat = (b.bands[0]?.meshes[0]?.material as THREE.Material | undefined)?.userData.vat as Vat | undefined
  const old = vat && [vat.uVatPos.value, vat.uVatNrm.value]
  if (!vat || !old?.every((t) => t?.image?.data instanceof Uint16Array)) return false
  model.holder.updateMatrixWorld(true)
  const parts = partsOf(b, model.root)
  if (!parts) return false
  await breath()

  const { frames } = STRIDE
  const { width } = old[0].image
  const rows = vat.uVatRows.value
  const row = rows * width * 4
  const verts = parts.reduce((n, p) => Math.max(n, p.first + p.rest.length / 3), 0)
  // the clips that stay move up, the strides come after them
  const spans = {} as Record<CrowdClip, ClipSpan>
  let kept = 0
  for (const [c, s] of Object.entries(b.spans) as [CrowdClip, ClipSpan][]) {
    if (OLD.includes(c)) continue
    spans[c] = { ...s, start: kept }
    kept += s.frames
  }
  const total = kept + GAITS.length * frames
  const data = old.map(() => new Uint16Array(total * row))
  const grips = new Float32Array(total * GRIPS * 16)
  for (const [c, s] of Object.entries(spans) as [CrowdClip, ClipSpan][]) {
    const was = b.spans[c].start
    data.forEach((d, i) => d.set((old[i].image.data as unknown as Uint16Array).subarray(was * row, (was + s.frames) * row), s.start * row))
    grips.set(b.grips.subarray(was * GRIPS * 16, (was + s.frames) * GRIPS * 16), s.start * GRIPS * 16)
  }

  const start = new Int32Array(GAITS.length)
  const ground = new Float64Array(GAITS.length)
  const hold = new Hold(model.root)
  const half = THREE.DataUtils.toHalfFloat
  const size = verts * 6
  const shapes = new Float32Array((frames + 1) * size)
  for (let g = 0; g < GAITS.length; g++) {
    await breath()
    start[g] = kept + g * frames
    ground[g] = await takeStride(model, GAITS[g].speed, frames, (k) => {
      model.holder.updateMatrixWorld(true)
      takeShape(parts, model.holder, shapes, k * size)
      if (k < frames) hold.take(grips, (start[g] + k) * GRIPS * 16)
    }, breath)
    if (!(ground[g] > 0.3)) return false
    await breath()
    for (let k = 0; k < frames; k++) {
      const u = k / frames
      for (let v = 0; v < verts; v++) {
        const from = k * size + v * 6
        // (what breath and cloth have moved on by when the stride comes round is shared out over it: no jump at its seam)
        const to = (start[g] + k) * row + v * 4
        for (let q = 0; q < 3; q++) {
          data[0][to + q] = half(shapes[from + q] - (shapes[frames * size + v * 6 + q] - shapes[v * 6 + q]) * u)
          data[1][to + q] = half(shapes[from + 3 + q])
        }
        data[0][to + 3] = half(1)
      }
    }
  }

  // all at once: from the next picture on
  const scale: Partial<Record<CrowdClip, number>> = {}
  GAITS.forEach(({ clip }, g) => {
    if (!clip) return
    spans[clip] = { start: start[g], frames, loop: true }
    // `gaitCycles` plays a clip so that its feet do `CROWD_GAIT.ground` m/s: as long as it takes them to cover a stride
    b.dur[clip] = ground[g] / CROWD_GAIT.ground[clip]
    scale[clip] = frames / (ARMY.bakeFps * b.dur[clip])
  })
  b.spans = spans
  b.grips = grips
  b.vatBytes = data[0].byteLength + data[1].byteLength
  ;[vat.uVatPos, vat.uVatNrm].forEach((u, i) => {
    const t = new THREE.DataTexture(data[i], width, total * rows, THREE.RGBAFormat, THREE.HalfFloatType)
    t.magFilter = t.minFilter = THREE.NearestFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    u.value = t
    old[i].dispose()
  })
  undouble(b)
  FITTED.set(b, { start, ground, scale })
  return true
}
