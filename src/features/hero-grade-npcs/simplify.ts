// Fewer triangles over a piece, for a crowd (pure). As the game's own levels of detail do it (src/game/lod.ts), space is cut
// into small boxes and what lies in one box becomes one corner; but here corners are found by place, not by vertex, so a seam
// in the cloth's picture stays closed however coarse it gets.
import type { Piece } from './hero.ts'

/** Corners: which vertex gives the place and the bones, and which gives the picture's place. */
export interface Simple {
  at: Uint32Array
  look: Uint32Array
  index: Uint32Array
}

export const whole = (p: Piece): Simple => {
  const all = Uint32Array.from({ length: p.count }, (_, i) => i)
  return { at: all, look: all, index: p.index }
}

/** Loose bits smaller than this share of `cell` are left out. */
const LEAST = 1.2

/** `cell`: nothing smaller than this is left (m). `only`: the triangles to look at. */
export function simplify(p: Piece, cell: number, only: Uint32Array = p.index): Simple {
  if (!(cell > 0)) return { ...whole(p), index: only }
  const n = p.count, spot = new Int32Array(n), first: number[] = [], at = new Map<number, number>()
  // Vertices in one place are one corner.
  for (let i = 0; i < n; i++) {
    // (a twentieth of a millimetre; the body is less than 2 m tall and 2 m across)
    const k = (Math.round((p.pos[i * 3] + 1.6) * 2e4) * 65536 + Math.round((p.pos[i * 3 + 1] + 1) * 2e4)) * 65536 + Math.round((p.pos[i * 3 + 2] + 1.6) * 2e4)
    let s = at.get(k)
    if (s === undefined) {
      at.set(k, (s = first.length))
      first.push(i)
    }
    spot[i] = s
  }
  // Which vertices hang together in the picture.
  const sheet = Int32Array.from({ length: n }, (_, i) => i)
  const root = (i: number): number => {
    while (sheet[i] !== i) i = sheet[i] = sheet[sheet[i]]
    return i
  }
  for (let i = 0; i < only.length; i += 3) for (const k of [1, 2]) sheet[root(only[i + k])] = root(only[i])
  // What is much smaller than a box (a stud, a lace) would only leave a splinter: it goes.
  const lump = first.map((_, i) => i), top = (i: number): number => {
    while (lump[i] !== i) i = lump[i] = lump[lump[i]]
    return i
  }
  for (let i = 0; i < only.length; i += 3) for (const k of [1, 2]) lump[top(spot[only[i + k]])] = top(spot[only[i]])
  const size = new Map<number, number[]>()
  first.forEach((v, i) => {
    const r = top(i), b = size.get(r) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
    for (let k = 0; k < 3; k++) {
      b[k] = Math.min(b[k], p.pos[v * 3 + k])
      b[k + 3] = Math.max(b[k + 3], p.pos[v * 3 + k])
    }
    size.set(r, b)
  })
  const slight = (v: number): boolean => {
    const b = size.get(top(spot[v]))!
    return Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < cell * LEAST
  }
  const m = first.length, facing = new Float32Array(m * 3)
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) facing[spot[i] * 3 + k] += p.nor[i * 3 + k]
  // One box: the place, the way it faces, and the bone it follows most (a finger never merges with the next one).
  const zones = new Map<string, number>(), box = new Map<number, number>(), of = new Int32Array(m), sum: number[] = []
  for (let s = 0; s < m; s++) {
    const v = first[s], [x, y, z] = [facing[s * 3], facing[s * 3 + 1], facing[s * 3 + 2]], [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)]
    const way = ax >= ay && ax >= az ? (x < 0 ? 1 : 0) : ay >= az ? (y < 0 ? 3 : 2) : z < 0 ? 5 : 4
    let bone = '', w = 0
    for (const [b, share] of p.bones[v]) if (share > w) {
      bone = b
      w = share
    }
    if (cell > 0.02) bone = bone.replace(/_0\d(?=_[lr]$)|_0\d_leaf(?=_[lr]$)/, '')
    if (!zones.has(bone)) zones.set(bone, zones.size)
    const c = (k: number): number => Math.floor(p.pos[v * 3 + k] / cell) + 1024
    const key = (((c(0) * 2048 + c(1)) * 2048 + c(2)) * 6 + way) * 128 + zones.get(bone)!
    let b = box.get(key)
    if (b === undefined) {
      box.set(key, (b = box.size))
      sum.push(0, 0, 0, 0)
    }
    of[s] = b
    for (let k = 0; k < 3; k++) sum[b * 4 + k] += p.pos[v * 3 + k]
    sum[b * 4 + 3]++
  }
  // The one nearest the middle stands for the box.
  const best = new Int32Array(box.size).fill(-1), near = new Float64Array(box.size).fill(Infinity)
  for (let s = 0; s < m; s++) {
    const b = of[s], v = first[s]
    let d = 0
    for (let k = 0; k < 3; k++) d += (p.pos[v * 3 + k] - sum[b * 4 + k] / sum[b * 4 + 3]) ** 2
    if (d < near[b]) {
      near[b] = d
      best[b] = v
    }
  }
  const corners = new Map<number, number>(), place: number[] = [], look: number[] = [], index: number[] = [], seen = new Set<number>()
  const far: number[] = []
  // (of each sheet, whichever of its vertices lies nearest the corner gives the picture)
  const corner = (v: number): number => {
    const b = of[spot[v]], a = best[b], key = b * n + root(v), d = Math.hypot(p.pos[v * 3] - p.pos[a * 3], p.pos[v * 3 + 1] - p.pos[a * 3 + 1], p.pos[v * 3 + 2] - p.pos[a * 3 + 2])
    let c = corners.get(key)
    if (c === undefined) {
      corners.set(key, (c = place.length))
      place.push(a)
      look.push(v)
      far.push(d)
    } else if (d < far[c]) {
      far[c] = d
      look[c] = v
    }
    return c
  }
  for (let i = 0; i < only.length; i += 3) {
    const [a, b, c] = [only[i], only[i + 1], only[i + 2]], [A, B, C] = [of[spot[a]], of[spot[b]], of[spot[c]]]
    if (A === B || B === C || A === C || slight(a)) continue
    const lo = Math.min(A, B, C), hi = Math.max(A, B, C), id = (lo * 65536 + A + B + C - lo - hi) * 65536 + hi
    if (seen.has(id)) continue
    seen.add(id)
    // (a corner that moved past the others would turn its triangle inside out)
    const [x, y, z] = [best[A], best[B], best[C]], out = turned(p.pos, x, y, z), k = out[0] * (p.nor[a * 3] + p.nor[b * 3] + p.nor[c * 3]) + out[1] * (p.nor[a * 3 + 1] + p.nor[b * 3 + 1] + p.nor[c * 3 + 1]) + out[2] * (p.nor[a * 3 + 2] + p.nor[b * 3 + 2] + p.nor[c * 3 + 2])
    if (k < 0) index.push(corner(a), corner(c), corner(b))
    else index.push(corner(a), corner(b), corner(c))
  }
  return { at: Uint32Array.from(place), look: Uint32Array.from(look), index: Uint32Array.from(index) }
}

/** Which way three corners face. */
function turned(q: ArrayLike<number>, a: number, b: number, c: number): [number, number, number] {
  const u = [0, 1, 2].map((k) => q[b * 3 + k] - q[a * 3 + k]), v = [0, 1, 2].map((k) => q[c * 3 + k] - q[a * 3 + k])
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
}
