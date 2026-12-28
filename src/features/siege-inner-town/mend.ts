// A corner without a facing: the soldiers' lodge has a few under its roof, where a face has no width. Lit, such a corner is no
// number at all, and the glow of the picture then spreads it over the whole page: black from edge to edge. Pure.
import type * as THREE from 'three'

/** Gives every corner of `g` that faces nowhere the way its triangle faces, or up. Returns how many there were. */
export function mendNormals(g: THREE.BufferGeometry): number {
  const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined
  const p = g.getAttribute('position') as THREE.BufferAttribute
  if (!n) return 0
  const lost = new Set<number>()
  for (let i = 0; i < n.count; i++) if (!(n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 > 1e-6)) lost.add(i)
  if (!lost.size) return 0
  for (const i of lost) n.setXYZ(i, 0, 1, 0)
  const corners = g.index ? g.index.count : p.count
  const at = (k: number): number => (g.index ? g.index.getX(k) : k)
  for (let k = 0; k + 2 < corners; k += 3) {
    const [a, b, c] = [at(k), at(k + 1), at(k + 2)]
    if (!lost.has(a) && !lost.has(b) && !lost.has(c)) continue
    const [ux, uy, uz] = [p.getX(b) - p.getX(a), p.getY(b) - p.getY(a), p.getZ(b) - p.getZ(a)]
    const [vx, vy, vz] = [p.getX(c) - p.getX(a), p.getY(c) - p.getY(a), p.getZ(c) - p.getZ(a)]
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const l = Math.sqrt(x * x + y * y + z * z)
    if (l > 1e-9) for (const i of [a, b, c]) if (lost.has(i)) n.setXYZ(i, x / l, y / l, z / l)
  }
  n.needsUpdate = true
  return lost.size
}
