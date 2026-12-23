// Leaving a piece of a fighter's clothing off (Flame's plated shoulder guard is for battle, not for the first day at
// home). Only the triangle lists differ: every level of detail keeps the shapes it shares with the other fighters.

import * as THREE from 'three'

interface PartMarks {
  names: readonly string[]
  of: ArrayLike<number>
}

/** A triangle list without the triangles that touch a part that is left off. */
export function trimIndex(index: ArrayLike<number>, parts: PartMarks, off: readonly string[]): Uint32Array {
  const gone = parts.names.map((n) => off.includes(n))
  const kept = new Uint32Array(index.length)
  let k = 0
  for (let i = 0; i < index.length; i += 3) {
    if (gone[parts.of[index[i]]] || gone[parts.of[index[i + 1]]] || gone[parts.of[index[i + 2]]]) continue
    kept[k++] = index[i]
    kept[k++] = index[i + 1]
    kept[k++] = index[i + 2]
  }
  return kept.slice(0, k)
}

/** One trimmed copy per shape for all heroes. It is never disposed: that would take the shared vertices off the card. */
const trimmed = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()

/** For `CaptainLod.through`: a level of detail (`g`) of a mesh (`full`) as this outfit shows it. */
export function leaveOff(off: readonly string[]): (g: THREE.BufferGeometry, full: THREE.BufferGeometry) => THREE.BufferGeometry {
  return (g, full) => {
    const parts = full.userData.parts as PartMarks | undefined
    if (!parts || !g.index || !parts.names.some((n) => off.includes(n))) return g
    let t = trimmed.get(g)
    if (!t) {
      t = new THREE.BufferGeometry()
      t.setIndex(new THREE.BufferAttribute(trimIndex(g.index.array, parts, off), 1))
      trimmed.set(g, t)
    }
    for (const [name, a] of Object.entries(full.attributes)) if (t.getAttribute(name) !== a) t.setAttribute(name, a)
    return t
  }
}
