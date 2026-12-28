// Puts the layer on fighters' outfit materials and takes it off again. One program per kind of material (the key says
// which layer, and whether another feature has woven the cloth already); every fighter shares the four maps and two
// uniforms, so a change of quality is a uniform and never a new shader.
import * as THREE from 'three'
import { edgeField } from './edges.ts'
import { LOOK, THREAD, layerOf, type Layer } from './rules.ts'
import { ATTR, KEY, layerInto } from './shader.ts'
import { slopeRange, type DetailMaps } from './textures.ts'

/** cloth another layer has woven already: `astra-visual-upgrade` and `hero-cloth-folds-physics` mark their keys so */
const WOVEN = /ebav-weave|\|ebcf-/

type Patched = THREE.MeshStandardMaterial & { userData: { lpca?: Layer } }

export class Outfits {
  /** x level 0 / 1 / 2, y slope range, z tile pixels */
  readonly global: { value: THREE.Vector4 }
  private readonly maps: DetailMaps
  private readonly undo = new Map<THREE.Material, () => void>()
  /** one edge attribute per position buffer: every level of detail and every copy of a body shares it */
  private readonly edges = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, THREE.BufferAttribute>()
  /** shapes looked at and found without what an edge needs (no index of three, no normals) */
  private readonly bare = new WeakSet<THREE.BufferGeometry>()
  /** shapes given the attribute, so it can be taken off again */
  private readonly shapes = new Set<THREE.BufferGeometry>()
  private readonly gone = (e: { target: THREE.BufferGeometry }): void => {
    this.shapes.delete(e.target)
  }
  made = 0
  edgeMs = 0

  constructor(maps: DetailMaps, level: number) {
    this.maps = maps
    this.global = { value: new THREE.Vector4(level, slopeRange(maps.size), maps.size, 0) }
  }

  get level(): number {
    return this.global.value.x
  }

  set level(v: number) {
    this.global.value.x = v
  }

  get count(): number {
    return this.undo.size
  }

  /** The edge attribute on a shape (and on every shape sharing its corners). */
  edge(geo: THREE.BufferGeometry): void {
    if (geo.getAttribute(ATTR) || this.bare.has(geo)) return
    const pos = geo.getAttribute('position')
    if (!pos) return
    let attr = this.edges.get(pos)
    if (!attr) {
      if (!(pos instanceof THREE.BufferAttribute) || pos.itemSize !== 3) {
        this.bare.add(geo)
        return
      }
      const nor = geo.getAttribute('normal')
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0
      const field = edgeField(geo.index ? geo.index.array : null, pos.array, nor instanceof THREE.BufferAttribute ? nor.array : null)
      if (typeof performance !== 'undefined') this.edgeMs += performance.now() - t0
      attr = new THREE.BufferAttribute(field, 1)
      this.edges.set(pos, attr)
    }
    geo.setAttribute(ATTR, attr)
    this.shapes.add(geo)
    geo.addEventListener('dispose', this.gone)
  }

  /** Layers a material if it is an outfit's and has not got it yet. Returns its layer, or null. */
  dress(mat: THREE.Material): Layer | null {
    const m = mat as Patched
    if (!m.isMeshStandardMaterial) return null
    if (this.undo.has(m)) return m.userData.lpca ?? null
    const layer = layerOf(m.name)
    if (!layer) return null
    const maps = this.maps
    const tile = layer === 'cloth' ? maps.weave : layer === 'leather' ? maps.leather : maps.metal
    const own = {
      lpcaTile: { value: tile },
      lpcaMacro: { value: maps.macro },
      lpcaG: this.global,
      lpcaM: { value: new THREE.Vector4(1, m.metalness > 0.5 ? 1 : 0, 0, 0) },
      lpcaThread: { value: new THREE.Color(THREAD[0], THREAD[1], THREAD[2]) },
    }
    const before = m.onBeforeCompile
    const oldKey = m.customProgramCacheKey
    // (three's own key is the text of onBeforeCompile: keep the one that was there, or every layer would read alike)
    const base = oldKey === THREE.Material.prototype.customProgramCacheKey ? before.toString() : null
    let live = true
    const compile: THREE.Material['onBeforeCompile'] = (sh, renderer) => {
      before.call(m, sh, renderer)
      if (!live) return
      if (!layerInto(sh, layer)) return
      own.lpcaM.value.z = layer === 'cloth' && WOVEN.test(m.customProgramCacheKey()) ? 1 : 0
      Object.assign(sh.uniforms, own)
      this.made++
    }
    const key = (): string => {
      const prev = base ?? oldKey.call(m)
      return live ? prev + KEY + layer + (layer === 'cloth' && WOVEN.test(prev) ? '-w' : '') : prev
    }
    const restore = (): void => {
      live = false
      if (m.onBeforeCompile === compile) m.onBeforeCompile = before
      if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
      m.removeEventListener('dispose', restore)
      this.undo.delete(m)
      delete m.userData.lpca
      m.needsUpdate = true
    }
    m.onBeforeCompile = compile
    m.customProgramCacheKey = key
    m.userData.lpca = layer
    m.addEventListener('dispose', restore)
    this.undo.set(m, restore)
    m.needsUpdate = true
    return layer
  }

  /** A mesh of an outfit: its shape gets edges, its material the layer. */
  mesh(mesh: THREE.Mesh, extraGeos?: readonly (THREE.BufferGeometry | null)[]): void {
    const mats = mesh.material
    let any = false
    if (Array.isArray(mats)) {
      for (const mm of mats) if (layerOf(mm.name)) any = true
    } else any = !!layerOf(mats.name)
    if (!any) return
    // (the full shape first: its triangles decide the edges every level shares)
    if (extraGeos) for (const g of extraGeos) if (g) this.edge(g)
    this.edge(mesh.geometry)
    if (Array.isArray(mats)) for (const mm of mats) this.dress(mm)
    else this.dress(mats)
  }

  /** How a layer would be set up, for checks (depth and repeat of its tile). */
  static look(l: Layer) {
    return LOOK[l]
  }

  dispose(): void {
    for (const restore of [...this.undo.values()]) restore()
    this.undo.clear()
    for (const g of this.shapes) {
      g.removeEventListener('dispose', this.gone)
      if (g.getAttribute(ATTR)) g.deleteAttribute(ATTR)
    }
    this.shapes.clear()
  }
}
