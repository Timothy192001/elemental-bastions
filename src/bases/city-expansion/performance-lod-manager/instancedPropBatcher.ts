// Any number of repeated props (torches, crates, stalls, crenellations, banners) in a few draw calls: one instanced mesh
// for each kind, level of detail and material. As the camera moves each prop goes to the mesh of its level, shrinks away
// at the end of its range, or is left out; no mesh, material or shader is ever made while walking.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LOD, LOD_RANGES, presence, type LodRanges } from './tiers.ts'

/** One geometry with one material; a torch has two: iron and flame. */
export interface PropPart {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  /** for materials that move their vertices: the same movement for the shadow */
  depthMaterial?: THREE.Material
  /** false for flames and glass */
  shadow?: boolean
}

export interface PropKindDef {
  /** in full */
  near: readonly PropPart[]
  /** plainer, past the `detail` range; left out, the full one is drawn at every distance */
  far?: readonly PropPart[]
  /** how far it is seen: `micro` and `prop` by their ranges, `structure` (crenellations) always. 'prop' */
  reach?: 'micro' | 'prop' | 'structure'
  /** of a ball about its foot that holds all of it (m); measured from `near` if left out */
  radius?: number
  /** the batcher disposes the geometries (not the materials) */
  owned?: boolean
}

export interface PropSpot {
  kind: string
  x: number
  z: number
  /** height of the ground there (0) */
  y?: number
  /** radians; 0 faces +z */
  yaw?: number
  scale?: number
  /** multiplied into the material's colour */
  tint?: number
}

export interface PropBatchOptions {
  kinds: Readonly<Record<string, PropKindDef>>
  spots: readonly PropSpot[]
  name?: string
}

export interface PropBatchStats {
  props: number
  /** in some mesh now */
  drawn: number
  casting: number
  drawCalls: number
  triangles: number
}

interface LevelBatch {
  meshes: THREE.InstancedMesh[]
  /** shared by all parts */
  matrix: THREE.InstancedBufferAttribute
  color: THREE.InstancedBufferAttribute | null
  triangles: number
  fill: number
  /** the first this many cast shadows */
  casting: number
}

interface KindBatch {
  def: PropKindDef
  count: number
  matrices: Float32Array
  tints: Float32Array | null
  radius: Float32Array
  /** 0 near, 1 far */
  level: Uint8Array
  /** of LOD.sizes; 0 is not there */
  size: Uint8Array
  cast: Uint8Array
  seen: Uint8Array
  levels: LevelBatch[]
}

const trianglesOf = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3

function reachOf(parts: readonly PropPart[]): number {
  let r = 0
  for (const { geometry: g } of parts) {
    if (!g.boundingSphere) g.computeBoundingSphere()
    r = Math.max(r, g.boundingSphere!.center.length() + g.boundingSphere!.radius)
  }
  return r
}

export class InstancedPropBatcher {
  /** Add this to the scene. It may be moved and turned; not scaled. */
  readonly group = new THREE.Group()
  private readonly kinds: KindBatch[] = []
  private readonly eye = new THREE.Vector3()
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0)
  private readonly look = new THREE.Vector3()
  private readonly lastLook = new THREE.Vector3()
  private readonly lastRanges: LodRanges = { detail: -1, micro: -1, prop: -1, shadow: -1, motion: -1 }
  private lastLens = NaN
  private readonly view = new THREE.Matrix4()
  private readonly frustum = new THREE.Frustum()
  private readonly ball = new THREE.Sphere()
  private gone = false

  constructor(o: PropBatchOptions) {
    this.group.name = o.name ?? 'instanced-props'
    const byKind = new Map<string, PropSpot[]>()
    for (const s of o.spots) {
      if (!Object.hasOwn(o.kinds, s.kind)) throw new Error(`no prop kind '${s.kind}'`)
      const list = byKind.get(s.kind)
      if (list) list.push(s)
      else byKind.set(s.kind, [s])
    }
    const up = new THREE.Vector3(0, 1, 0)
    const at = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    for (const [name, spots] of byKind) {
      const def = o.kinds[name]
      const n = spots.length
      const reach = def.radius ?? reachOf(def.near)
      const k: KindBatch = {
        def, count: n, matrices: new Float32Array(n * 16), tints: spots.some((s) => s.tint !== undefined) ? new Float32Array(n * 3) : null, radius: new Float32Array(n),
        level: new Uint8Array(n), size: new Uint8Array(n).fill(LOD.sizes), cast: new Uint8Array(n).fill(1), seen: new Uint8Array(n).fill(1), levels: [],
      }
      spots.forEach((s, i) => {
        const scale = s.scale ?? 1
        m.compose(at.set(s.x, s.y ?? 0, s.z), turn.setFromAxisAngle(up, s.yaw ?? 0), size.setScalar(scale)).toArray(k.matrices, i * 16)
        if (k.tints) c.set(s.tint ?? 0xffffff).toArray(k.tints, i * 3)
        k.radius[i] = reach * scale
      })
      k.levels.push(this.makeLevel(name, 'near', def.near, k))
      if (def.far) k.levels.push(this.makeLevel(name, 'far', def.far, k))
      this.kinds.push(k)
      this.fill(k)
    }
  }

  private makeLevel(name: string, detail: string, parts: readonly PropPart[], k: KindBatch): LevelBatch {
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(k.count * 16), 16).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
    // there from the start where any prop has one, so the shader is never built again
    const color = k.tints && (new THREE.InstancedBufferAttribute(new Float32Array(k.count * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute)
    const b: LevelBatch = { meshes: [], matrix, color, triangles: 0, fill: 0, casting: 0 }
    for (const p of parts) {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, 0)
      mesh.name = `${name}:${detail}`
      mesh.instanceMatrix = matrix
      if (color) mesh.instanceColor = color
      if (p.depthMaterial) mesh.customDepthMaterial = p.depthMaterial
      mesh.receiveShadow = true
      mesh.userData.shadow = p.shadow !== false
      // each prop is tested by itself below
      mesh.frustumCulled = false
      // the casters come first: the shadow map draws only those
      mesh.onBeforeShadow = () => void (mesh.count = b.casting)
      mesh.onAfterShadow = () => void (mesh.count = b.fill)
      b.meshes.push(mesh)
      b.triangles += trianglesOf(p.geometry)
      this.group.add(mesh)
    }
    return b
  }

  /** Writes a kind's props into the meshes of their levels, casters first. */
  private fill(k: KindBatch): void {
    for (const b of k.levels) b.fill = b.casting = 0
    for (let casters = 1; casters >= 0; casters--) {
      for (let i = 0; i < k.count; i++) {
        // (one out of the picture may still throw its shadow into it)
        if (k.size[i] === 0 || k.cast[i] !== casters || !(k.seen[i] || casters)) continue
        const b = k.levels[k.level[i]]
        const to = b.matrix.array
        const s = k.size[i] / LOD.sizes
        const p = i * 16
        const q = b.fill * 16
        for (let j = 0; j < 12; j++) to[q + j] = k.matrices[p + j] * s
        for (let j = 12; j < 16; j++) to[q + j] = k.matrices[p + j]
        if (b.color) for (let j = 0; j < 3; j++) b.color.array[b.fill * 3 + j] = k.tints![i * 3 + j]
        b.fill++
        b.casting += casters
      }
    }
    for (const b of k.levels) {
      for (const mesh of b.meshes) {
        mesh.count = b.fill
        mesh.visible = b.fill > 0
        mesh.castShadow = b.casting > 0 && mesh.userData.shadow
      }
      if (b.fill === 0) continue
      for (const a of [b.matrix, b.color]) {
        if (!a) continue
        // only what is drawn goes to the card
        a.clearUpdateRanges()
        a.addUpdateRange(0, b.fill * a.itemSize)
        a.needsUpdate = true
      }
    }
  }

  /** Once a frame, after the camera has moved. Does nothing while the camera and the ranges stand still. */
  update(camera: THREE.Camera, ranges: Readonly<LodRanges> = LOD_RANGES.medium): void {
    this.group.updateWorldMatrix(true, false)
    this.view.copy(this.group.matrixWorld).invert()
    camera.getWorldPosition(this.eye).applyMatrix4(this.view)
    camera.getWorldDirection(this.look).transformDirection(this.view)
    const e = camera.projectionMatrix.elements
    const lens = e[0] + e[5] * 100
    const last = this.lastRanges
    const same = ranges.detail === last.detail && ranges.micro === last.micro && ranges.prop === last.prop && ranges.shadow === last.shadow
    if (same && lens === this.lastLens && this.eye.distanceToSquared(this.lastEye) < LOD.step * LOD.step && this.look.dot(this.lastLook) > LOD.turn) return
    Object.assign(last, ranges)
    this.lastLens = lens
    this.lastEye.copy(this.eye)
    this.lastLook.copy(this.look)
    this.frustum.setFromProjectionMatrix(this.view.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix).multiply(this.group.matrixWorld))
    for (const k of this.kinds) if (this.sort(k, ranges)) this.fill(k)
  }

  private sort(k: KindBatch, ranges: Readonly<LodRanges>): boolean {
    const { x: ex, y: ey, z: ez } = this.eye
    const reach = k.def.reach ?? 'prop'
    const range = reach === 'structure' ? Infinity : ranges[reach]
    let changed = false
    for (let i = 0; i < k.count; i++) {
      const p = i * 16
      const x = k.matrices[p + 12]
      const y = k.matrices[p + 13]
      const z = k.matrices[p + 14]
      const r = k.radius[i]
      const d = Math.max(0, Math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2) - r)
      const size = Math.round(presence(d, range) * LOD.sizes)
      const level = k.levels.length > 1 && d > ranges.detail - (k.level[i] ? LOD.slack : 0) ? 1 : 0
      const cast = size > 0 && ranges.shadow > 0 && d < ranges.shadow - (k.cast[i] ? 0 : LOD.slack) ? 1 : 0
      let seen = 0
      if (size > 0) {
        // (what a small step or turn shows before the next look; at least a few metres for those close by)
        this.ball.center.set(x, y, z)
        this.ball.radius = r + LOD.step + 1 + d * 0.036
        seen = this.frustum.intersectsSphere(this.ball) ? 1 : 0
      }
      if (size === k.size[i] && level === k.level[i] && cast === k.cast[i] && seen === k.seen[i]) continue
      k.size[i] = size
      k.level[i] = level
      k.cast[i] = cast
      k.seen[i] = seen
      changed = true
    }
    return changed
  }

  /** What it costs now, without the shadow pass. */
  stats(): PropBatchStats {
    const out: PropBatchStats = { props: 0, drawn: 0, casting: 0, drawCalls: 0, triangles: 0 }
    for (const k of this.kinds) {
      out.props += k.count
      for (const b of k.levels) {
        if (b.fill === 0) continue
        out.drawn += b.fill
        out.casting += b.casting
        out.drawCalls += b.meshes.length
        out.triangles += b.fill * b.triangles
      }
    }
    return out
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.group.removeFromParent()
    for (const k of this.kinds) {
      for (const b of k.levels) for (const m of b.meshes) m.dispose()
      if (k.def.owned) for (const p of [...k.def.near, ...(k.def.far ?? [])]) p.geometry.dispose()
    }
  }
}

/** Any model as parts: its meshes baked into its own frame and merged, one part for each material. The geometries are
 *  new; the materials are the model's own. */
export function partsOf(model: THREE.Object3D): PropPart[] {
  model.updateWorldMatrix(true, true)
  const home = model.matrixWorld.clone().invert()
  const by = new Map<THREE.Material, { list: THREE.BufferGeometry[]; mesh: THREE.Mesh }>()
  model.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const bake = home.clone().multiply(mesh.matrixWorld)
    if (Array.isArray(mesh.material) || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh || bake.determinant() <= 0) {
      throw new Error(`'${mesh.name}' cannot be batched: one material each, not instanced, skinned or mirrored`)
    }
    const g = mesh.geometry.clone().applyMatrix4(bake)
    const had = by.get(mesh.material)
    if (had) had.list.push(g)
    else by.set(mesh.material, { list: [g], mesh })
  })
  return [...by].map(([material, { list, mesh }]) => {
    const alike = list.every((g) => g.index) || list.every((g) => !g.index) ? list : list.map((g) => (g.index ? g.toNonIndexed() : g))
    const geometry = alike.length === 1 ? alike[0] : mergeGeometries(alike)
    if (!geometry) throw new Error(`the meshes of material '${material.name}' have different attributes`)
    if (geometry !== alike[0]) for (const g of new Set([...list, ...alike])) g.dispose()
    return { material, geometry, depthMaterial: mesh.customDepthMaterial, shadow: mesh.castShadow }
  })
}

/** A prop kind out of one or two models, near and far. */
export function kindFromModels(near: THREE.Object3D, far?: THREE.Object3D, reach: PropKindDef['reach'] = 'prop'): PropKindDef {
  return { near: partsOf(near), far: far && partsOf(far), reach, owned: true }
}
