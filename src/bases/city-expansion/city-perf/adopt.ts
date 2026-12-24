// Finds the repeated meshes of a city kit that was built one mesh at a time, so they can be drawn as instances.
import { InstancedMesh, Matrix4, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three'

export interface AdoptedBatch {
  geometry: BufferGeometry
  material: Material
  depth: Material | undefined
  cast: boolean
  receive: boolean
  matrices: Float32Array
  colors: Float32Array | null
  sources: Mesh[]
}

/** Why a mesh is left as it is. */
function mustStay(mesh: Mesh): boolean {
  const g = mesh.geometry
  const special = mesh as Mesh & { isSkinnedMesh?: boolean; isBatchedMesh?: boolean }
  return Array.isArray(mesh.material) || !!special.isSkinnedMesh || !!special.isBatchedMesh || !!mesh.morphTargetInfluences?.length ||
    !!mesh.customDistanceMaterial || mesh.renderOrder !== 0 || mesh.userData.cityPerf === 'keep' ||
    // See-through things are sorted one by one.
    mesh.material.transparent ||
    // Per-copy data of its own would have to be sorted along with the copies.
    Object.values(g.attributes).some((a) => 'isInstancedBufferAttribute' in a)
}

/** Shown, along with everything above it up to `root`. */
function shown(o: Object3D, root: Object3D): boolean {
  for (let at: Object3D | null = o; at; at = at === root ? null : at.parent) if (!at.visible) return false
  return true
}

/** Meshes under `root` that share a shape and a material, `least` copies or more. Matrices are in the space of `into`. */
export function findRepeats(root: Object3D, into: Object3D, least = 3): AdoptedBatch[] {
  root.updateWorldMatrix(true, true)
  into.updateWorldMatrix(true, false)
  const home = into.matrixWorld.clone().invert()
  const m = new Matrix4()
  const one = new Matrix4()
  const kinds = new Map<string, { sources: Mesh[]; matrices: number[]; colors: number[]; tinted: boolean }>()
  root.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh || mustStay(mesh) || !shown(mesh, root)) return
    const copies: Matrix4[] = []
    const inst = mesh instanceof InstancedMesh ? mesh : null
    m.multiplyMatrices(home, mesh.matrixWorld)
    if (inst) for (let i = 0; i < inst.count; i++) copies.push((inst.getMatrixAt(i, one), new Matrix4().multiplyMatrices(m, one)))
    else copies.push(m.clone())
    // A mirrored copy would be drawn inside out beside the others.
    if (copies.length === 0 || copies.some((c) => c.determinant() <= 0)) return
    const key = `${mesh.geometry.uuid}/${(mesh.material as Material).uuid}/${mesh.customDepthMaterial?.uuid}/${mesh.castShadow}/${mesh.receiveShadow}`
    let k = kinds.get(key)
    if (!k) kinds.set(key, (k = { sources: [], matrices: [], colors: [], tinted: false }))
    k.sources.push(mesh)
    copies.forEach((c, i) => {
      k.matrices.push(...c.elements)
      const tint = inst?.instanceColor
      if (tint) k.tinted = true
      for (let n = 0; n < 3; n++) k.colors.push(tint ? tint.getComponent(i, n) : 1)
    })
  })
  const out: AdoptedBatch[] = []
  for (const k of kinds.values()) {
    if (k.matrices.length / 16 < least) continue
    const first = k.sources[0]
    out.push({
      geometry: first.geometry, material: first.material as Material, depth: first.customDepthMaterial, cast: first.castShadow, receive: first.receiveShadow,
      matrices: Float32Array.from(k.matrices), colors: k.tinted ? Float32Array.from(k.colors) : null, sources: k.sources,
    })
  }
  return out
}

/** Takes meshes out of the picture without hiding what hangs from them; call the answer to bring them back. */
export function standAside(meshes: readonly Mesh[]): () => void {
  const masks = meshes.map((m) => m.layers.mask)
  for (const m of meshes) m.layers.mask = 0
  return () => meshes.forEach((m, i) => { m.layers.mask = masks[i] })
}
