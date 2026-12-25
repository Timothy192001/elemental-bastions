// What the shader knows of a shape: for every corner how deep in a crease it lies, how far out on a crest, and how loose
// the cloth hangs there. Worked out once for each set of corners (all levels of detail of a fighter share theirs).
import * as THREE from 'three'
import { creases, looseness } from './rules.ts'
import { SHAPE } from './cloth-shader.ts'

const known = new WeakMap<object, THREE.BufferAttribute>()

const flat = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array => {
  const out = new Float32Array(a.count * 3)
  for (let i = 0; i < a.count; i++) {
    out[i * 3] = a.getX(i)
    out[i * 3 + 1] = a.getY(i)
    out[i * 3 + 2] = a.getZ(i)
  }
  return out
}

/** `full`: the shape with all its triangles. Null for one that has no normals or no triangle list. */
export function shapeOf(full: THREE.BufferGeometry, bones: readonly string[]): THREE.BufferAttribute | null {
  const { position, normal, skinIndex, skinWeight } = full.attributes
  if (!position || !normal || !full.index) return null
  const had = known.get(position)
  if (had) return had
  const c = creases({ position: flat(position as THREE.BufferAttribute), normal: flat(normal as THREE.BufferAttribute), index: full.index.array })
  const loose = bones.map(looseness)
  const out = new Uint8Array(position.count * 4)
  for (let i = 0; i < position.count; i++) {
    let hangs = 0
    if (skinIndex && skinWeight) for (let k = 0; k < 4; k++) hangs += skinWeight.getComponent(i, k) * (loose[skinIndex.getComponent(i, k)] ?? 0)
    out[i * 4] = Math.round(c[i * 2] * 255)
    out[i * 4 + 1] = Math.round(c[i * 2 + 1] * 255)
    out[i * 4 + 2] = Math.round(Math.min(1, hangs) * 255)
  }
  const a = new THREE.BufferAttribute(out, 4, true)
  known.set(position, a)
  return a
}

/** Puts it on the shape a mesh shows now. True if that changed anything. */
export function shapeOnto(mesh: THREE.SkinnedMesh): boolean {
  const g = mesh.geometry
  if (!g.attributes.position || g.attributes[SHAPE]) return false
  const a = shapeOf(g, mesh.skeleton.bones.map((b) => b.name))
  if (a) g.setAttribute(SHAPE, a)
  return !!a
}
