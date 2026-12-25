// A face put on one body. The fighters of a kind share their vertices, so the hero gets places and normals of their own
// for the meshes a face is part of (skin; eyes; hair with brows and lashes) and shows them in place of the shared ones,
// whichever level of detail is on. Bones, materials, shaders, triangles and draw calls stay as they are.
import * as THREE from 'three'
import { CHANNELS, applyMorphs, buildMorphs, measureFace, restWeights, sourceOf, type Channel, type FaceSource, type Morphs, type Weights } from './face-shape.ts'
import { FaceClock, NO_CUE, apart, type BodyState, type Cue } from './mood.ts'

type Vertices = THREE.BufferAttribute | THREE.InterleavedBufferAttribute
type Parts = unknown

/**
 * Of a body's full detail, by its vertices: which part each vertex is of (a level without its bracers, gear.ts and
 * hero/parts.ts, does not say) and all its triangles (the face is measured on these: a far level has too few round the eyes).
 */
const marks = new WeakMap<Vertices, { parts: Parts; index: THREE.BufferAttribute | null }>()
export function rememberParts(full: THREE.BufferGeometry): void {
  if (full.userData.parts) marks.set(full.getAttribute('position'), { parts: full.userData.parts, index: full.index })
}

/** The shapes of a kind of fighter, worked out with the first of them. */
const shapes = new WeakMap<Vertices, Map<Vertices, Morphs> | null>()

/** The cornea: a sharp, wet highlight from the sun and the lamps over the painted one. Values only, no other program. */
const WET = { clearcoat: 0.9, clearcoatRoughness: 0.05 } as const

/** How bright the skin of a lid is when it is all the way out (the vertices' colours are shadows baked over the picture;
 * the picture is greyer there than on the cheek). */
const LID = [1.4, 1.14, 1.05] as const

/** Smaller changes than this are not sent to the card. */
const STILL = 5e-4

interface Worn {
  mesh: THREE.SkinnedMesh
  morphs: Morphs
  channels: Channel[]
  own: { position: THREE.BufferAttribute; normal: THREE.BufferAttribute; color?: THREE.BufferAttribute }
  /** the shared colours, where a lid's skin has some */
  shade: Float32Array | null
  base: Float32Array
  baseN: Float32Array
  /** the vertices that ever move, as numbers of the array */
  from: number
  length: number
  shown: Weights
  /** the geometry that was there, the same with our vertices */
  levels: Map<THREE.BufferGeometry, THREE.BufferGeometry>
  was: THREE.BufferGeometry
}

const plain = (a: Vertices): Float32Array => {
  const n = a.itemSize
  const out = new Float32Array(a.count * n)
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k)
  return out
}
const live = (of: Float32Array, size: number): THREE.BufferAttribute => new THREE.BufferAttribute(of.slice(), size).setUsage(THREE.DynamicDrawUsage)

export class HeroFace {
  readonly clock: FaceClock
  private readonly undo: (() => void)[] = []

  private constructor(readonly root: THREE.Object3D, private readonly worn: Worn[], seed: number) {
    this.clock = new FaceClock(seed)
    const seen = new Set<THREE.Material>()
    for (const { mesh } of worn)
      for (const m of [mesh.material].flat()) {
        if (!(m instanceof THREE.MeshPhysicalMaterial) || !m.userData.heroEyes || !(m.clearcoat > 0) || seen.has(m)) continue
        seen.add(m)
        const { clearcoat, clearcoatRoughness } = m
        Object.assign(m, WET)
        this.undo.push(() => void Object.assign(m, { clearcoat, clearcoatRoughness }))
      }
  }

  /** Null for a body whose face this is not made for (the samurai have a face of their own in captain.ts). */
  static find(root: THREE.Object3D, seed = 1): HeroFace | null {
    const meshes: { mesh: THREE.SkinnedMesh; at: Vertices; source: FaceSource }[] = []
    root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh || mesh.name === 'crowd' || !mesh.geometry.index) return
      const at = mesh.geometry.getAttribute('position')
      const full = marks.get(at)
      const source = sourceOf(mesh.geometry, mesh.geometry.userData.parts ?? full?.parts, full?.index ?? mesh.geometry.index)
      if (source && mesh.geometry.getAttribute('normal')) meshes.push({ mesh, at, source })
    })
    const skin = meshes.find((m) => m.source.has('Skin'))
    if (!skin) return null
    let known = shapes.get(skin.at)
    if (known === undefined) {
      const face = measureFace(meshes.map((m) => m.source))
      known = face && new Map(meshes.map((m) => [m.at, buildMorphs(face, m.source)]))
      shapes.set(skin.at, known)
    }
    if (!known) return null
    const worn: Worn[] = []
    for (const { mesh, at, source } of meshes) {
      const morphs = known.get(at)
      const channels = CHANNELS.filter((c) => morphs?.[c])
      if (!morphs || !channels.length) continue
      const base = Float32Array.from(source.position)
      const baseN = plain(mesh.geometry.getAttribute('normal'))
      const own: Worn['own'] = { position: live(base, 3), normal: live(baseN, 3) }
      const color = morphs.lid?.light ? mesh.geometry.getAttribute('color') : undefined
      const shade = color ? plain(color) : null
      if (shade) own.color = live(shade, color!.itemSize)
      let least = Infinity
      let most = 0
      for (const c of channels) for (const i of morphs[c]!.verts) {
        least = Math.min(least, i)
        most = Math.max(most, i)
      }
      worn.push({ mesh, morphs, channels, own, shade, base, baseN, from: least * 3, length: (most - least + 1) * 3, shown: restWeights(), levels: new Map(), was: mesh.geometry })
    }
    return worn.length ? new HeroFace(root, worn, seed) : null
  }

  /** After the body has been posed. `show`: false when they are too far off for a face. */
  update(dt: number, s: BodyState, cue: Readonly<Cue> = NO_CUE, show = true): void {
    const w = this.clock.step(dt, s, cue)
    for (const x of this.worn) {
      this.dress(x)
      if (!show || apart(w, x.shown, x.channels) < STILL) continue
      this.lay(x, w)
    }
  }

  /** The level of detail that is on now, with the hero's own vertices. */
  private dress(x: Worn): void {
    const g = x.mesh.geometry
    if (g.getAttribute('position') === x.own.position) return
    x.was = g
    let mine = x.levels.get(g)
    if (!mine) {
      mine = new THREE.BufferGeometry()
      mine.setIndex(g.index)
      mine.boundingBox = g.boundingBox
      mine.boundingSphere = g.boundingSphere
      mine.userData = g.userData
      x.levels.set(g, mine)
    }
    // (what is baked into the shared shape after it was loaded comes too)
    for (const name in g.attributes) if (!(name in x.own) && mine.attributes[name] !== g.attributes[name]) mine.setAttribute(name, g.attributes[name])
    mine.setAttribute('position', x.own.position)
    mine.setAttribute('normal', x.own.normal)
    if (x.own.color) mine.setAttribute('color', x.own.color)
    x.mesh.geometry = mine
  }

  private lay(x: Worn, w: Readonly<Weights>): void {
    const { position, normal } = x.own
    applyMorphs(x.morphs, w, x.base, x.baseN, position.array as Float32Array, normal.array as Float32Array)
    if (x.own.color && w.lid !== x.shown.lid) this.lighten(x, x.own.color, w.lid)
    for (const c of CHANNELS) x.shown[c] = w[c]
    for (const a of [position, normal]) {
      // (three.js forgets the range once it has sent it)
      if (!a.updateRanges.length) a.addUpdateRange(x.from, x.length)
      a.needsUpdate = true
    }
  }

  private lighten(x: Worn, color: THREE.BufferAttribute, lid: number): void {
    const { verts, light } = x.morphs.lid!
    const n = color.itemSize
    for (let j = 0; j < verts.length; j++) {
      const k = light![j] * lid
      for (let c = 0; c < 3; c++) {
        const i = verts[j] * n + c
        color.array[i] = x.shade![i] + (Math.max(LID[c], x.shade![i]) - x.shade![i]) * k
      }
    }
    if (!color.updateRanges.length) color.addUpdateRange((x.from / 3) * n, (x.length / 3) * n)
    color.needsUpdate = true
  }

  /** The shared face again. */
  dispose(): void {
    for (const x of this.worn) {
      if (x.mesh.geometry.getAttribute('position') === x.own.position) x.mesh.geometry = x.was
      for (const g of x.levels.values()) {
        // (three.js would take the vertices shared with every other fighter off the card too)
        g.setIndex(null)
        for (const name of Object.keys(g.attributes)) if (!(name in x.own)) g.deleteAttribute(name)
        g.dispose()
      }
    }
    for (const back of this.undo) back()
    this.worn.length = this.undo.length = 0
  }

  /** For checks. */
  get info(): { mood: string; blinks: number; blink: number; meshes: number; weights: Weights } {
    const { mood, blinks, blink, weights } = this.clock
    return { mood, blinks, blink, meshes: this.worn.length, weights: { ...weights } }
  }
}
