// Takes the plain cones that stood for tents out of the siege's own mesh, which they share with the pennants of the camp.
import * as THREE from 'three'

/** `roof(2.6, 2.7)` of stage3/siege-world.ts: how high it is, and at least how wide however it is turned (m). */
export const CONE = { high: [2.55, 2.85], wide: 3 } as const

/** Leaves every loose piece shaped like a tent out of the drawing (its corners stay in the buffer). How many there were. */
export function takeCones(g: THREE.BufferGeometry): number {
  const at = g.getAttribute('position')
  const n = at.count
  const index = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i)
  // corners at one spot are one; triangles join them into pieces
  const root = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]]
    return i
  }
  const spots = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(at.getX(i) * 1e3)},${Math.round(at.getY(i) * 1e3)},${Math.round(at.getZ(i) * 1e3)}`
    const first = spots.get(key)
    if (first === undefined) spots.set(key, i)
    else root[find(i)] = find(first)
  }
  for (let i = 0; i < index.length; i += 3) {
    root[find(index[i + 1])] = find(index[i])
    root[find(index[i + 2])] = find(index[i])
  }
  const boxes = new Map<number, THREE.Box3>()
  const p = new THREE.Vector3()
  for (const i of index) {
    const r = find(i)
    let b = boxes.get(r)
    if (!b) boxes.set(r, (b = new THREE.Box3()))
    b.expandByPoint(p.fromBufferAttribute(at, i))
  }
  const cones = new Set<number>()
  for (const [r, b] of boxes) {
    b.getSize(p)
    if (p.y > CONE.high[0] && p.y < CONE.high[1] && p.x > CONE.wide && p.z > CONE.wide) cones.add(r)
  }
  if (cones.size) {
    const left: number[] = []
    for (let i = 0; i < index.length; i += 3) if (!cones.has(find(index[i]))) left.push(index[i], index[i + 1], index[i + 2])
    g.setIndex(left)
  }
  return cones.size
}
