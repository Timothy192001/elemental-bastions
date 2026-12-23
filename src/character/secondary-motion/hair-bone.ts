// The exported fighters' hair is fixed to the head bone. `addHairBone` (once a file, as its body is made) gives it one of
// its own: the roots stay on the scalp, the ends lean with it. At rest the body looks exactly as it was made.

import * as THREE from 'three'

export const HAIR_BONE = 'hair_sway'
/** the most of a vertex that goes with it (the tips) */
const MOST = 0.75

/** How much of a vertex sways: none at the scalp (`near`, the innermost hair), the most at the tips (`far`). */
export function hairShare(r: number, near: number, far: number): number {
  const u = Math.max(0, Math.min(1, (r - near) / Math.max(1e-6, far - near)))
  return MOST * u * u * (3 - 2 * u)
}

/** True when the hair now has a bone of its own. */
export function addHairBone(meshes: readonly THREE.SkinnedMesh[]): boolean {
  const hair = meshes.filter((m) => /^Hair/i.test(m.name))
  const old = hair[0]?.skeleton
  const h = old?.bones.findIndex((b) => b.name === 'Head') ?? -1
  if (!old || h < 0 || old.bones.some((b) => b.name === HAIR_BONE || b.userData.hang)) return false
  const same = (s: THREE.Skeleton): boolean => s === old || (s.bones.length === old.bones.length && s.bones.every((b, i) => b === old.bones[i]))
  const mine = hair.filter((m) => same(m.skeleton))
  // the middle of the head, as far as the hair knows it
  const mid = new THREE.Vector3()
  const p = new THREE.Vector3()
  const box = new THREE.Box3()
  for (const m of mine) {
    const pos = m.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) box.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix))
  }
  if (box.isEmpty()) return false
  box.getCenter(mid)
  const index = old.bones.length
  for (const m of mine) {
    const g = m.geometry
    const pos = g.getAttribute('position')
    const si = g.getAttribute('skinIndex')
    const sw = g.getAttribute('skinWeight')
    const r = Array.from({ length: pos.count }, (_, i) => p.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).distanceTo(mid))
    const sorted = [...r].sort((a, b) => a - b)
    const near = sorted[Math.floor(sorted.length * 0.25)]
    const far = sorted[sorted.length - 1]
    // (parts of one material are joined later: the numbers stay of the kind they were)
    const joints = like(si)
    const weights = like(sw)
    for (let i = 0; i < pos.count; i++) {
      let free = 3
      let head = -1
      for (let k = 0; k < 4; k++) {
        const j = si.getComponent(i, k)
        const w = sw.getComponent(i, k)
        joints.setComponent(i, k, j)
        weights.setComponent(i, k, w)
        if (w <= 0.002) free = k
        else if (j === h) head = k
      }
      const w = head < 0 || head === free ? 0 : sw.getComponent(i, head)
      const give = w * hairShare(r[i], near, far)
      if (give <= 0.004) continue
      weights.setComponent(i, head, w - give)
      joints.setComponent(i, free, index)
      weights.setComponent(i, free, give)
    }
    g.setAttribute('skinIndex', joints)
    g.setAttribute('skinWeight', weights)
  }
  // it lies where the head's bone lies, moved to the middle of the hair
  const head = old.bones[h]
  const at = new THREE.Matrix4().copy(old.boneInverses[h]).invert()
  const bone = new THREE.Bone()
  bone.name = HAIR_BONE
  bone.position.copy(mid).applyMatrix4(old.boneInverses[h])
  head.add(bone)
  bone.updateMatrixWorld(true)
  const inverse = at.multiply(new THREE.Matrix4().makeTranslation(bone.position)).invert()
  const all = new THREE.Skeleton([...old.bones, bone], [...old.boneInverses, inverse])
  for (const m of meshes) if (same(m.skeleton)) m.bind(all, m.bindMatrix)
  return true
}

function like(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute {
  const Kind = a.array.constructor as new (n: number) => THREE.TypedArray
  return new THREE.BufferAttribute(new Kind(a.count * 4), 4, a.normalized)
}
