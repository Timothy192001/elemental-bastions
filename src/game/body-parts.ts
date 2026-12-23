// The named parts of an exported character (Bracers, Coat, Hood ...). The game joins all parts of one material into one
// mesh to save draw calls (captain.ts levelBody), and the names are lost with that. These two keep them: each vertex
// is marked before the joining, and afterwards the joined geometry knows which part every one of its vertices is of
// (`geometry.userData.parts`). gear.ts reads it, to fit armour to a body and to take its own bracers off.

import * as THREE from 'three'

export interface BodyParts {
  names: string[]
  /** per vertex: which name */
  of: Uint8Array
}

/** "Hood_2" and "Hood001" are both the hood. */
export const partName = (name: string): string => name.replace(/^part_/, '').replace(/([._]?\d+)+$/, '')

export function markParts(meshes: readonly THREE.Mesh[]): string[] {
  const names: string[] = []
  for (const m of meshes) {
    const parent = m.parent && /^Hood|^Coat|^Skin/.test(m.parent.name) ? m.parent.name : ''
    const name = partName(m.name || parent)
    let i = names.indexOf(name)
    if (i < 0) i = names.push(name) - 1
    m.geometry.setAttribute('aPart', new THREE.BufferAttribute(new Uint8Array(m.geometry.getAttribute('position').count).fill(Math.min(255, i)), 1))
  }
  return names
}

export function keepParts(scene: THREE.Object3D, names: string[]): void {
  scene.traverse((o) => {
    const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null
    const at = g?.getAttribute('aPart')
    if (!g || !at) return
    g.userData.parts = { names, of: at.array as Uint8Array } satisfies BodyParts
    g.deleteAttribute('aPart') // (the graphics card has no use for it)
  })
}
