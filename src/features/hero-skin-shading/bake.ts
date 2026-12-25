// The rules, worked out once for each vertex of a fighter's skin and kept in one small attribute (four bytes a vertex).
// Shared shapes are never written to: `ToneShapes` hands out a shape of its own that borrows everything of the fighter's and
// adds that attribute, so the bakes, merges and levels of detail that read the originals see what they always saw.
import * as THREE from 'three'
import { SKIN_RULES, clamp01, clothShade, dist, faceTone, handBack, handTone, join, type Hand, type Tone, type V3 } from './rules.ts'

export const TONE = 'aSkinTone'
/** Bare skin, as character-forge ("skin") and the samurai ("fire_face_skin") name it. */
export const isSkin = (name: string): boolean => /(^|_)skin$/.test(name)
const isEye = (name: string): boolean => /(^|_)eyes?$/.test(name)
/** What lies on the head but casts no shade worth painting: it is painted on the skin already. */
const isBody = (name: string): boolean => /skin$|eyes?$|hair|brows|lash|nail|^gear_/.test(name)

/** Everything of a body the rules ask for, in the space its skin was bound in. */
export interface Landmarks {
  /** between the eyes (m), and half the distance of the pupils (mm); null: a body without eyes gets no face */
  eyes: { x: number; y: number; z: number; pupil: number } | null
  hands: Hand[]
  /** points on the cloth near the skin */
  cloth: Cloud
}

/** Points in boxes of `cell` metres, no two of them nearer than `grain`: how far it is to the nearest one. */
export class Cloud {
  private readonly boxes = new Map<number, number[]>()
  private readonly taken = new Set<number>()
  private readonly cell: number
  private readonly grain: number
  size = 0

  constructor(cell: number = SKIN_RULES.head.reach, grain = 0.006) {
    this.cell = cell
    this.grain = grain
  }

  private static key(x: number, y: number, z: number, s: number): number {
    return (Math.floor(x / s) + 1024) * 4194304 + (Math.floor(y / s) + 1024) * 2048 + Math.floor(z / s) + 1024
  }

  add(x: number, y: number, z: number): void {
    const g = Cloud.key(x, y, z, this.grain)
    if (this.taken.has(g)) return
    this.taken.add(g)
    const k = Cloud.key(x, y, z, this.cell)
    let box = this.boxes.get(k)
    if (!box) this.boxes.set(k, (box = []))
    box.push(x, y, z)
    this.size++
  }

  /** A whole triangle, so that wide ones have no holes. */
  triangle(a: V3, b: V3, c: V3): void {
    const n = Math.min(24, Math.max(1, Math.ceil(Math.max(dist(a, b), dist(b, c), dist(c, a)) / this.grain)))
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const u = i / n
        const v = j / n
        const w = 1 - u - v
        this.add(a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v)
      }
    }
  }

  /** Metres to the nearest point; Infinity when there is none within a box's width. */
  nearest(x: number, y: number, z: number): number {
    const { cell } = this
    let best = cell * cell
    let found = false
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const box = this.boxes.get(Cloud.key(x + i * cell, y + j * cell, z + k * cell, cell))
      if (!box) continue
      for (let q = 0; q < box.length; q += 3) {
        const d = (box[q] - x) ** 2 + (box[q + 1] - y) ** 2 + (box[q + 2] - z) ** 2
        if (d > best) continue
        best = d
        found = true
      }
    }
    return found ? Math.sqrt(best) : Infinity
  }
}

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>

export function skinnedParts(root: THREE.Object3D): Skinned[] {
  const out: Skinned[] = []
  root.traverse((o) => {
    const m = o as Skinned
    // (`crowd` is the whole body as one far-off mesh, the lid shells take the skin's picture and not its shape)
    if (m.isSkinnedMesh && !Array.isArray(m.material) && m.name !== 'crowd' && m.name !== 'lid_shells') out.push(m)
  })
  return out
}

const v = new THREE.Vector3()
/** Where the skeleton's bones were when the skin was bound to them. */
function joints(m: Skinned): Map<string, V3> {
  const at = new Map<string, V3>()
  const rest = new THREE.Matrix4()
  m.skeleton.bones.forEach((b, i) => {
    v.setFromMatrixPosition(rest.copy(m.skeleton.boneInverses[i]).invert())
    at.set(b.name, [v.x, v.y, v.z])
  })
  return at
}

function handsOf(at: Map<string, V3>): Hand[] {
  const hands: Hand[] = []
  for (const side of ['l', 'r'] as const) {
    const j = (name: string): V3 | undefined => at.get(`${name}_${side}`)
    const [wrist, middle, first, last] = [j('hand'), j('middle_01'), j('index_01'), j('pinky_01')]
    if (!wrist || !middle || !first || !last) continue
    const fingers = ['index', 'middle', 'ring', 'pinky', 'thumb']
    const have = (names: string[]): V3[] => names.map(j).filter((p): p is V3 => !!p)
    hands.push({
      wrist,
      back: handBack(side, wrist, middle, first, last),
      knuckles: have(fingers.flatMap((f) => [`${f}_01`, `${f}_02`, `${f}_03`])),
      tips: have(fingers.map((f) => `${f}_04_leaf`)),
    })
  }
  return hands
}

/** One vertex in the space of the skeleton at rest. */
const place = (m: Skinned, i: number): V3 => {
  v.fromBufferAttribute(m.geometry.getAttribute('position'), i).applyMatrix4(m.bindMatrix)
  return [v.x, v.y, v.z]
}

export function landmarks(parts: readonly Skinned[]): Landmarks | null {
  const skins = parts.filter((m) => isSkin(m.material.name))
  if (!skins.length) return null
  const hands = handsOf(joints(skins[0]))
  let eyes: Landmarks['eyes'] = null
  const eye = parts.find((m) => isEye(m.material.name))
  if (eye) {
    const box = new THREE.Box3()
    const n = eye.geometry.getAttribute('position').count
    for (let i = 0; i < n; i++) box.expandByPoint(v.set(...place(eye, i)))
    const c = box.getCenter(new THREE.Vector3())
    // (an eyeball is 13 mm from its middle to its side; the face's depth is counted from the middle of the head)
    eyes = { x: c.x, y: c.y, z: 0, pupil: Math.max(20, (box.max.x - box.min.x) * 500 - 13) }
  }
  const cloth = new Cloud()
  const near = SKIN_RULES.head.reach
  const boxes = skins.flatMap((m) => {
    // the head and each hand by itself: one box round them all would hold the whole body
    const three = [new THREE.Box3(), new THREE.Box3(), new THREE.Box3()]
    const n = m.geometry.getAttribute('position').count
    for (let i = 0; i < n; i++) {
      const p = place(m, i)
      const head = eyes && Math.abs(p[0] - eyes.x) < 0.2 && p[1] > eyes.y - 0.3
      three[head ? 0 : p[0] < 0 ? 1 : 2].expandByPoint(v.set(...p))
    }
    return three.filter((b) => !b.isEmpty()).map((b) => b.expandByScalar(near))
  })
  const tri = new THREE.Box3()
  for (const m of parts) {
    if (isBody(m.material.name)) continue
    const { index } = m.geometry
    const n = index ? index.count : m.geometry.getAttribute('position').count
    for (let i = 0; i + 2 < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => place(m, index ? index.getX(i + k) : i + k))
      tri.makeEmpty()
      for (const p of [a, b, c]) tri.expandByPoint(v.set(...p))
      if (boxes.some((x) => x.intersectsBox(tri))) cloth.triangle(a, b, c)
    }
  }
  return { eyes, hands, cloth }
}

/** The tone of every vertex of a skin: shade, blush, thin and a spare byte. */
export function bakeTone(m: Skinned, marks: Landmarks): THREE.BufferAttribute {
  const { eyes, hands, cloth } = marks
  const g = m.geometry
  const count = g.getAttribute('position').count
  const normal = g.getAttribute('normal')
  const turn = new THREE.Matrix3().getNormalMatrix(m.bindMatrix)
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const p = place(m, i)
    if (normal) v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize()
    else v.set(0, 0, 1)
    const n: V3 = [v.x, v.y, v.z]
    const head = !!eyes && Math.abs(p[0] - eyes.x) < 0.2 && p[1] > eyes.y - 0.3
    let t: Tone = { shade: 0, blush: 0, thin: 0 }
    if (head) t = faceTone([(p[0] - eyes.x) * 1000, (p[1] - eyes.y) * 1000, (p[2] - eyes.z) * 1000], n, eyes.pupil)
    else if (hands.length) t = handTone(p, n, hands.reduce((a, b) => (dist(p, a.wrist) <= dist(p, b.wrist) ? a : b)))
    out[i * 3] = join(t.shade, clothShade(cloth.nearest(...p), head ? 'head' : 'hand'))
    out[i * 3 + 1] = t.blush
    out[i * 3 + 2] = t.thin
  }
  soften(out, g.index, count)
  const bytes = new Uint8Array(count * 4)
  for (let i = 0; i < count; i++) {
    bytes[i * 4] = Math.round(255 * Math.min(SKIN_RULES.most, clamp01(out[i * 3])))
    bytes[i * 4 + 1] = Math.round(255 * clamp01(out[i * 3 + 1]))
    bytes[i * 4 + 2] = Math.round(255 * clamp01(out[i * 3 + 2]))
  }
  return new THREE.BufferAttribute(bytes, 4, true)
}

/** Each vertex half way to the mean of its neighbours: no shadow ends at the edge of a triangle. */
function soften(tone: Float32Array, index: THREE.BufferAttribute | null, count: number): void {
  if (!index) return
  const sum = new Float32Array(count * 3)
  const n = new Uint16Array(count)
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i)
    const b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
    for (const [to, from] of [[a, b], [b, a]]) {
      n[to]++
      for (let k = 0; k < 3; k++) sum[to * 3 + k] += tone[from * 3 + k]
    }
  }
  for (let i = 0; i < count; i++) if (n[i]) for (let k = 0; k < 3; k++) tone[i * 3 + k] = (tone[i * 3 + k] + sum[i * 3 + k] / n[i]) / 2
}

/** The fighters' skin shapes with their tone, each made once for everybody who shares it. */
export class ToneShapes {
  /** by the vertices, which all levels of detail of a skin share */
  private readonly tones = new Map<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, THREE.BufferAttribute | null>()
  private readonly made = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()
  private readonly own = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()

  /** Works out the tone of these parts' skins, unless that has been done. */
  prepare(parts: readonly Skinned[]): void {
    const todo = parts.filter((m) => isSkin(m.material.name) && !this.tones.has(this.source(m.geometry).getAttribute('position')))
    if (!todo.length) return
    const marks = landmarks(parts)
    for (const m of todo) this.tones.set(m.geometry.getAttribute('position'), marks && bakeTone(m, marks))
  }

  /** This shape with its tone; the shape itself when nothing is known of it. */
  toned(g: THREE.BufferGeometry): THREE.BufferGeometry {
    if (this.own.has(g)) return g
    const tone = this.tones.get(g.getAttribute('position'))
    if (!tone) return g
    let t = this.made.get(g)
    if (!t) {
      t = new THREE.BufferGeometry()
      t.name = g.name
      t.userData = g.userData
      t.boundingBox = g.boundingBox
      t.boundingSphere = g.boundingSphere
      for (const { start, count, materialIndex } of g.groups) t.addGroup(start, count, materialIndex)
      t.setAttribute(TONE, tone)
      this.made.set(g, t)
      this.own.set(t, g)
    }
    // (colours baked after loading come late)
    if (t.index !== g.index) t.setIndex(g.index)
    for (const name in g.attributes) if (t.attributes[name] !== g.attributes[name]) t.setAttribute(name, g.attributes[name])
    return t
  }

  /** The fighter's own shape behind one of ours. */
  source(g: THREE.BufferGeometry): THREE.BufferGeometry {
    return this.own.get(g) ?? g
  }

  get count(): number {
    return this.made.size
  }

  dispose(): void {
    for (const t of this.made.values()) {
      // what is borrowed is let go of first: `dispose` would take it off the graphics card for everybody
      t.setIndex(null)
      for (const name of Object.keys(t.attributes)) if (name !== TONE) t.deleteAttribute(name)
      t.dispose()
    }
    this.made.clear()
    this.own.clear()
    this.tones.clear()
  }
}
