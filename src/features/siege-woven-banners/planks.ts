// Takes the flat boards that stood for flags out of a merged mesh, by their size, and says where they were.
import * as THREE from 'three'
import type { Plank } from './rules.ts'

export type Size = readonly [x: number, y: number, z: number]

/** Every loose piece of `g` with one of these sizes is left out of the drawing from now on (its corners stay where they are). */
export function takeOut(g: THREE.BufferGeometry, sizes: readonly Size[]): Plank[] {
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
    const key = `${Math.round(at.getX(i) * 1e4)},${Math.round(at.getY(i) * 1e4)},${Math.round(at.getZ(i) * 1e4)}`
    const first = spots.get(key)
    if (first === undefined) spots.set(key, i)
    else root[find(i)] = find(first)
  }
  for (let i = 0; i < index.length; i += 3) {
    root[find(index[i + 1])] = find(index[i])
    root[find(index[i + 2])] = find(index[i])
  }
  const boxes = new Map<number, Plank>()
  for (const i of index) {
    const r = find(i)
    let b = boxes.get(r)
    if (!b) boxes.set(r, (b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity }))
    b.minX = Math.min(b.minX, at.getX(i))
    b.maxX = Math.max(b.maxX, at.getX(i))
    b.minY = Math.min(b.minY, at.getY(i))
    b.maxY = Math.max(b.maxY, at.getY(i))
    b.minZ = Math.min(b.minZ, at.getZ(i))
    b.maxZ = Math.max(b.maxZ, at.getZ(i))
  }
  const is = (b: Plank, [x, y, z]: Size): boolean => Math.abs(b.maxX - b.minX - x) < 0.01 && Math.abs(b.maxY - b.minY - y) < 0.01 && Math.abs(b.maxZ - b.minZ - z) < 0.01
  const out = new Map([...boxes].filter(([, b]) => sizes.some((s) => is(b, s))))
  if (out.size) {
    const left: number[] = []
    for (let i = 0; i < index.length; i += 3) if (!out.has(find(index[i]))) left.push(index[i], index[i + 1], index[i + 2])
    g.setIndex(left)
  }
  return [...out.values()].sort((a, b) => a.minX - b.minX)
}
