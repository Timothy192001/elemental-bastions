// The thin ends of a card of hair. The export cuts a card out hard where its picture is less than 38% covered, which from
// close by is a row of paper teeth along the forehead. A second drawing of the same mesh adds only what lies below that,
// blended over the skin. One draw call, for the near levels of a head with open tips (Flame's); nobody else has any.
import { Material, SkinnedMesh, type BufferGeometry, type MeshStandardMaterial } from 'three'
import { EDGES, ROWS, thinEnds } from './shader.ts'

/** The last level of detail that still shows the ends. */
export const NEAR = 1

/** How many corners of a hair mesh lie between two rows of the picture. (A stray corner is no hairstyle.) */
const between = (g: BufferGeometry, from: number, to: number): boolean => {
  const uv = g.attributes.uv
  if (!uv) return false
  let n = 0
  for (let i = 0; i < uv.count; i++) if (uv.getY(i) > from && uv.getY(i) < to) n++
  return n > 60
}

/** Does this hair have cards with open tips (Flame's)? */
export const hasTips = (g: BufferGeometry): boolean => between(g, ROWS.long, ROWS.tufts)
/** Is it cropped (Stone's)? */
export const isCropped = (g: BufferGeometry): boolean => between(g, ROWS.tufts, ROWS.stubble)

/** A twin of the hair's material that goes on being the same colour, light and patches, but blends. */
export function fringeOf(mat: MeshStandardMaterial): MeshStandardMaterial {
  // (clone() copies userData through JSON, and what hangs there holds pictures and uniforms)
  const kept = mat.userData
  mat.userData = {}
  let twin: MeshStandardMaterial
  try {
    twin = mat.clone()
  } finally {
    mat.userData = kept
  }
  twin.name = 'hair-ends'
  twin.color = mat.color
  twin.emissive = mat.emissive
  twin.transparent = true
  twin.depthWrite = false
  twin.forceSinglePass = true
  twin.alphaTest = EDGES.least
  // Its shader is always the hair's own, with whatever was put into that, before or after. Some features patch every
  // material they find on a body, the hair's and this one: what they write here is let go, or they would be in twice and
  // the shader would not compile (the base's night rim did just that).
  const compile: Material['onBeforeCompile'] = (sh, r) => {
    mat.onBeforeCompile(sh, r)
    thinEnds(sh)
  }
  const key = (): string => (mat.customProgramCacheKey === Material.prototype.customProgramCacheKey ? mat.onBeforeCompile.toString() : mat.customProgramCacheKey()) + '|hair-ends'
  Object.defineProperty(twin, 'onBeforeCompile', { get: () => compile, set() {} })
  Object.defineProperty(twin, 'customProgramCacheKey', { get: () => key, set() {} })
  return twin
}

/** Hangs the fringe on a head's hair. It follows the hair's shape, bones and level by itself. */
export function addFringe(hair: SkinnedMesh, mat: MeshStandardMaterial): SkinnedMesh {
  const twin = fringeOf(mat)
  const mesh = new SkinnedMesh(hair.geometry, twin)
  mesh.name = 'hair-ends'
  mesh.bindMode = hair.bindMode
  mesh.bind(hair.skeleton, hair.bindMatrix)
  // (a skinned mesh measures itself on the processor to be culled; the whole body is hidden when it is out of view)
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.receiveShadow = hair.receiveShadow
  let version = mat.version
  mesh.onBeforeRender = () => {
    // (the hair was patched again after this was compiled)
    if (version !== mat.version) {
      version = mat.version
      twin.needsUpdate = true
    }
    if (mesh.geometry !== hair.geometry) mesh.geometry = hair.geometry
    if (mesh.skeleton !== hair.skeleton) mesh.skeleton = hair.skeleton
    twin.opacity = mat.opacity
    twin.emissiveIntensity = mat.emissiveIntensity
  }
  hair.add(mesh)
  return mesh
}
