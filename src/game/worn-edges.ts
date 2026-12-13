// Look plan Step 20.2: worn edges on lacquer plates. Pure: which vertices sit on a plate's edge, found once per
// model at load from the triangle list (no curvature texture, no shader change). captain.ts lightens those
// vertices' colours toward a worn base, so the rims of the plates read as rubbed through.

/** How the rims look: `k` how far an edge vertex moves to the worn colour, `lift` the worn colour against the
 *  plate's average (brighter), `warm` a little warmth in it (the base under the lacquer), `seam` the normal
 *  agreement (dot) under which two vertices at one spot make a hard edge, `snap` the position grid (m) that tells
 *  two vertices are at the same spot. */
export const WORN_EDGE = { k: 0.5, lift: 1.55, warm: [1.06, 1.0, 0.9] as [number, number, number], seam: 0.6, snap: 0.0005 }

/**
 * Edge vertices of a mesh: on an open border (a triangle edge no other triangle shares, counted by spot so split
 * vertices join up) or on a hard seam (vertices at one spot whose normals disagree by more than `seam`).
 * `index` triangles (or null: every three vertices), `pos` / `nor` xyz per vertex. Returns a 0 / 1 flag per vertex.
 */
export function edgeVertices(
  index: ArrayLike<number> | null,
  pos: ArrayLike<number>,
  nor: ArrayLike<number>,
  seam = WORN_EDGE.seam,
  snap = WORN_EDGE.snap,
): Uint8Array {
  const n = pos.length / 3
  const out = new Uint8Array(n)
  // weld by spot
  const spotOf = new Int32Array(n)
  const spots = new Map<string, number>()
  const members: number[][] = []
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] / snap)},${Math.round(pos[i * 3 + 1] / snap)},${Math.round(pos[i * 3 + 2] / snap)}`
    let s = spots.get(key)
    if (s === undefined) {
      s = members.length
      spots.set(key, s)
      members.push([])
    }
    spotOf[i] = s
    members[s].push(i)
  }
  // hard seams: vertices at one spot that do not agree on the normal
  for (const m of members) {
    if (m.length < 2) continue
    let hard = false
    for (let a = 0; a < m.length && !hard; a++)
      for (let b = a + 1; b < m.length && !hard; b++) {
        const i = m[a] * 3
        const j = m[b] * 3
        if (nor[i] * nor[j] + nor[i + 1] * nor[j + 1] + nor[i + 2] * nor[j + 2] < seam) hard = true
      }
    if (hard) for (const v of m) out[v] = 1
  }
  // open borders: triangle edges (between spots) used once
  const tri = index ? index.length : n
  const edges = new Map<string, number>()
  const at = (k: number) => spotOf[index ? index[k] : k]
  for (let t = 0; t + 2 < tri; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = at(t + e)
      const b = at(t + ((e + 1) % 3))
      if (a === b) continue
      const key = a < b ? `${a}_${b}` : `${b}_${a}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  }
  for (const [key, count] of edges) {
    if (count !== 1) continue
    const [a, b] = key.split('_').map(Number)
    for (const v of members[a]) out[v] = 1
    for (const v of members[b]) out[v] = 1
  }
  return out
}
