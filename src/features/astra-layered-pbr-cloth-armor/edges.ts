// Pure: where a piece of outfit has an edge. Found once per shape from its triangle list and kept as one float a corner
// (`aLpcaEdge`), 1 on an edge and 0 elsewhere. The shader reads how far a pixel is from that edge in metres from the
// gradient of the interpolated value, so wear, burnish and stitch rows keep their real width on any triangle size.
//
// An edge is an open border (a triangle side no other triangle shares, counted by position so split corners join up)
// or a hard crease (corners at one spot whose normals part by more than `seam`). It is `src/game/worn-edges.ts`'s
// rule, written with numeric hash tables instead of string keys so a 45,000 triangle armour takes a few milliseconds.

/** dot of two normals under which corners at one spot make a hard crease; position grid (m) that tells one spot */
export const EDGE = { seam: 0.6, snap: 0.0005 }

function tableSize(n: number): number {
  let s = 16
  while (s < n * 2) s *= 2
  return s
}

/**
 * Edge flags of a mesh. `index` triangles (or null: every three corners), `pos` / `nor` xyz per corner.
 * Returns 1 / 0 per corner as floats, ready for a `BufferAttribute`.
 */
export function edgeField(
  index: ArrayLike<number> | null,
  pos: ArrayLike<number>,
  nor: ArrayLike<number> | null,
  seam = EDGE.seam,
  snap = EDGE.snap,
): Float32Array {
  const n = Math.floor(pos.length / 3)
  const out = new Float32Array(n)
  if (n === 0) return out
  // ---- weld corners by spot (open addressing on the quantised position)
  const qx = new Int32Array(n), qy = new Int32Array(n), qz = new Int32Array(n)
  const size = tableSize(n)
  const mask = size - 1
  const slot = new Int32Array(size).fill(-1) // spot id
  const spotRep = new Int32Array(n) // a corner of each spot
  const spotOf = new Int32Array(n)
  const head = new Int32Array(n).fill(-1)
  const next = new Int32Array(n).fill(-1)
  let spots = 0
  const inv = 1 / snap
  for (let i = 0; i < n; i++) {
    const x = Math.round(pos[i * 3] * inv), y = Math.round(pos[i * 3 + 1] * inv), z = Math.round(pos[i * 3 + 2] * inv)
    qx[i] = x
    qy[i] = y
    qz[i] = z
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask
    for (;;) {
      const s = slot[h]
      if (s < 0) {
        slot[h] = spots
        spotRep[spots] = i
        spotOf[i] = spots++
        break
      }
      const r = spotRep[s]
      if (qx[r] === x && qy[r] === y && qz[r] === z) {
        spotOf[i] = s
        break
      }
      h = (h + 1) & mask
    }
    const s = spotOf[i]
    next[i] = head[s]
    head[s] = i
  }
  // ---- hard creases: corners at one spot that disagree on the normal
  if (nor) {
    for (let s = 0; s < spots; s++) {
      const first = head[s]
      if (next[first] < 0) continue
      let hard = false
      for (let a = first; a >= 0 && !hard; a = next[a]) {
        for (let b = next[a]; b >= 0 && !hard; b = next[b]) {
          const d = nor[a * 3] * nor[b * 3] + nor[a * 3 + 1] * nor[b * 3 + 1] + nor[a * 3 + 2] * nor[b * 3 + 2]
          if (d < seam) hard = true
        }
      }
      if (hard) for (let a = first; a >= 0; a = next[a]) out[a] = 1
    }
  }
  // ---- open borders: sides between two spots used by one triangle only
  const corners = index ? index.length : n
  const sides = tableSize(corners)
  const smask = sides - 1
  const keyA = new Int32Array(sides).fill(-1)
  const keyB = new Int32Array(sides)
  const count = new Uint8Array(sides)
  for (let t = 0; t + 2 < corners; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i0 = index ? index[t + e] : t + e
      const i1 = index ? index[t + (e === 2 ? 0 : e + 1)] : t + (e === 2 ? 0 : e + 1)
      let a = spotOf[i0], b = spotOf[i1]
      if (a === b) continue
      if (a > b) {
        const c = a
        a = b
        b = c
      }
      let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77)) & smask
      for (;;) {
        if (keyA[h] < 0) {
          keyA[h] = a
          keyB[h] = b
          count[h] = 1
          break
        }
        if (keyA[h] === a && keyB[h] === b) {
          if (count[h] < 255) count[h]++
          break
        }
        h = (h + 1) & smask
      }
    }
  }
  for (let h = 0; h < sides; h++) {
    if (keyA[h] < 0 || count[h] !== 1) continue
    for (let a = head[keyA[h]]; a >= 0; a = next[a]) out[a] = 1
    for (let b = head[keyB[h]]; b >= 0; b = next[b]) out[b] = 1
  }
  return out
}

/** Share of corners that are on an edge (for checks). */
export function edgeShare(field: ArrayLike<number>): number {
  let k = 0
  for (let i = 0; i < field.length; i++) k += field[i]
  return field.length ? k / field.length : 0
}
