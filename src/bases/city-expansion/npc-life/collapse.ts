// Pure: fewer triangles without a tear. Edges are drawn together the cheapest first (quadric error), always onto a corner
// the mesh already has, so skin weights and texture places stay true. Corners that share a spot move as one, whatever
// seam runs through them: that is what keeps a robe whole.

export interface Mesh {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  index: ArrayLike<number>
  /** Corners of different shells (a robe and its lining) never become one, even on the same spot. */
  shell: ArrayLike<number>
  /** The bone each corner mostly follows: places where that changes (elbows, knees) are kept longer. */
  bone: ArrayLike<number>
}

export const COLLAPSE = {
  /** How much dearer it is to move an open edge, a texture seam, a joint. */
  border: 12, seam: 2, joint: 4,
  /** A corner may change to another place in the texture at most this far off. */
  slip: 0.05,
} as const

/** An index per target (triangles, falling), into the mesh's own corners. */
export function collapse(m: Mesh, targets: readonly number[]): Uint32Array[] {
  const { positions: P, uvs: U, normals: N } = m
  const n = P.length / 3
  // the spots: corners at one place
  const spot = new Int32Array(n)
  const first: number[] = []
  const seen = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(P[i * 3] * 5e4)},${Math.round(P[i * 3 + 1] * 5e4)},${Math.round(P[i * 3 + 2] * 5e4)},${m.shell[i]}`
    let s = seen.get(key)
    if (s === undefined) {
      seen.set(key, (s = first.length))
      first.push(i)
    }
    spot[i] = s
  }
  const S = first.length
  const X = new Float64Array(S * 3)
  first.forEach((i, s) => { for (let k = 0; k < 3; k++) X[s * 3 + k] = P[i * 3 + k] })
  const corner = Int32Array.from(m.index as ArrayLike<number>)
  const T = corner.length / 3
  const dead = new Uint8Array(T)
  const of: number[][] = Array.from({ length: S }, () => [])
  let live = 0
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [spot[corner[t * 3]], spot[corner[t * 3 + 1]], spot[corner[t * 3 + 2]]]
    if (a === b || b === c || a === c) {
      dead[t] = 1
      continue
    }
    of[a].push(t); of[b].push(t); of[c].push(t)
    live++
  }

  const Q = new Float64Array(S * 10)
  const plane = (s: number, x: number, y: number, z: number, d: number, w: number): void => {
    const o = s * 10
    Q[o] += w * x * x; Q[o + 1] += w * x * y; Q[o + 2] += w * x * z; Q[o + 3] += w * x * d
    Q[o + 4] += w * y * y; Q[o + 5] += w * y * z; Q[o + 6] += w * y * d
    Q[o + 7] += w * z * z; Q[o + 8] += w * z * d; Q[o + 9] += w * d * d
  }
  const err = (q: number, s: number): number => {
    const o = q * 10
    const x = X[s * 3], y = X[s * 3 + 1], z = X[s * 3 + 2]
    return Math.max(0, Q[o] * x * x + Q[o + 4] * y * y + Q[o + 7] * z * z + Q[o + 9] + 2 * (Q[o + 1] * x * y + Q[o + 2] * x * z + Q[o + 5] * y * z + Q[o + 3] * x + Q[o + 6] * y + Q[o + 8] * z))
  }
  const cross = (a: number, b: number, c: number): [number, number, number, number] => {
    const ux = X[b * 3] - X[a * 3], uy = X[b * 3 + 1] - X[a * 3 + 1], uz = X[b * 3 + 2] - X[a * 3 + 2]
    const vx = X[c * 3] - X[a * 3], vy = X[c * 3 + 1] - X[a * 3 + 1], vz = X[c * 3 + 2] - X[a * 3 + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    const l = Math.hypot(x, y, z)
    return l > 1e-14 ? [x / l, y / l, z / l, l / 2] : [0, 0, 0, 0]
  }
  // where edges are open or a seam runs, a wall stands on them
  const edges = new Map<number, number>()
  for (let t = 0; t < T; t++) if (!dead[t]) for (let k = 0; k < 3; k++) {
    const a = spot[corner[t * 3 + k]]
    const b = spot[corner[t * 3 + ((k + 1) % 3)]]
    const key = Math.min(a, b) * S + Math.max(a, b)
    edges.set(key, edges.has(key) ? -1 : t * 3 + k)
  }
  const open = new Uint8Array(S)
  for (let t = 0; t < T; t++) {
    if (dead[t]) continue
    const s = [0, 1, 2].map((k) => spot[corner[t * 3 + k]])
    const [x, y, z, area] = cross(s[0], s[1], s[2])
    for (const a of s) plane(a, x, y, z, -(x * X[a * 3] + y * X[a * 3 + 1] + z * X[a * 3 + 2]), area)
    for (let k = 0; k < 3; k++) {
      const a = s[k]
      const b = s[(k + 1) % 3]
      const border = edges.get(Math.min(a, b) * S + Math.max(a, b)) !== -1
      const ca = corner[t * 3 + k]
      const cb = corner[t * 3 + ((k + 1) % 3)]
      const seam = !border && !of[a].some((o) => o !== t && has(corner, o, ca) && has(corner, o, cb))
      if (!border && !seam) continue
      if (border) open[a] = open[b] = 1
      const ex = X[b * 3] - X[a * 3], ey = X[b * 3 + 1] - X[a * 3 + 1], ez = X[b * 3 + 2] - X[a * 3 + 2]
      let px = ey * z - ez * y, py = ez * x - ex * z, pz = ex * y - ey * x
      const l = Math.hypot(px, py, pz)
      if (l < 1e-12) continue
      px /= l; py /= l; pz /= l
      const d = -(px * X[a * 3] + py * X[a * 3 + 1] + pz * X[a * 3 + 2])
      const w = (ex * ex + ey * ey + ez * ez) * (border ? COLLAPSE.border : COLLAPSE.seam)
      plane(a, px, py, pz, d, w)
      plane(b, px, py, pz, d, w)
    }
  }

  // the queue: cheapest first; what was put in before something changed is thrown away when it comes up
  const stamp = new Uint32Array(S)
  const heap: { cost: number; a: number; b: number; sa: number; sb: number }[] = []
  type Entry = (typeof heap)[number]
  const push = (e: Entry): void => {
    let i = heap.push(e) - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p].cost <= e.cost) break
      heap[i] = heap[p]
      i = p
    }
    heap[i] = e
  }
  const pop = (): Entry | undefined => {
    const top = heap[0]
    const e = heap.pop()
    if (!top || !e || !heap.length) return top
    let i = 0
    for (;;) {
      let c = i * 2 + 1
      if (c >= heap.length) break
      if (c + 1 < heap.length && heap[c + 1].cost < heap[c].cost) c++
      if (heap[c].cost >= e.cost) break
      heap[i] = heap[c]
      i = c
    }
    heap[i] = e
    return top
  }
  const offer = (a: number, b: number): void => {
    if (open[a] && !open[b]) return
    const dx = X[a * 3] - X[b * 3], dy = X[a * 3 + 1] - X[b * 3 + 1], dz = X[a * 3 + 2] - X[b * 3 + 2]
    const long = dx * dx + dy * dy + dz * dz
    let cost = err(a, b) + long * long * 0.02 + 1e-13
    if (m.bone[first[a]] !== m.bone[first[b]]) cost *= COLLAPSE.joint
    push({ cost, a, b, sa: stamp[a], sb: stamp[b] })
  }
  const around = (a: number, skip = -1): Set<number> => {
    const out = new Set<number>()
    for (const t of of[a]) for (let k = 0; k < 3; k++) {
      const s = spot[corner[t * 3 + k]]
      if (s !== a && s !== skip) out.add(s)
    }
    return out
  }
  for (let s = 0; s < S; s++) for (const b of around(s)) offer(s, b)

  /** Which corner at b each corner at a becomes; null when the edge must stay. */
  const fit = (a: number, b: number): Map<number, number> | null => {
    const shared = of[a].filter((t) => hasSpot(t, b))
    if (!shared.length || (open[a] && shared.length !== 1)) return null
    const others = around(b, a)
    let common = 0
    for (const s of around(a, b)) if (others.has(s)) common++
    if (common !== shared.length) return null
    const to = new Map<number, number>()
    for (const t of shared) {
      const from = cornerAt(t, a)
      const next = cornerAt(t, b)
      if (to.has(from) && to.get(from) !== next) return null
      to.set(from, next)
    }
    const there = new Set(of[b].map((t) => cornerAt(t, b)))
    for (const t of of[a]) {
      if (hasSpot(t, b)) continue
      const from = cornerAt(t, a)
      if (!to.has(from)) {
        let best = -1
        let least: number = COLLAPSE.slip
        for (const c of there) {
          const facing = N[from * 3] * N[c * 3] + N[from * 3 + 1] * N[c * 3 + 1] + N[from * 3 + 2] * N[c * 3 + 2]
          const d = Math.hypot(U[from * 2] - U[c * 2], U[from * 2 + 1] - U[c * 2 + 1])
          if (d < least && facing > 0.3) {
            least = d
            best = c
          }
        }
        if (best < 0) return null
        to.set(from, best)
      }
      // no triangle may turn over
      const s = [0, 1, 2].map((k) => spot[corner[t * 3 + k]])
      const [x, y, z, was] = cross(s[0], s[1], s[2])
      const [u, v, w, is] = cross(s[0] === a ? b : s[0], s[1] === a ? b : s[1], s[2] === a ? b : s[2])
      if (was > 0 && (is < 1e-12 || x * u + y * v + z * w < 0.3)) return null
    }
    return to
  }
  function hasSpot(t: number, s: number): boolean {
    return spot[corner[t * 3]] === s || spot[corner[t * 3 + 1]] === s || spot[corner[t * 3 + 2]] === s
  }
  function cornerAt(t: number, s: number): number {
    for (let k = 0; k < 3; k++) if (spot[corner[t * 3 + k]] === s) return corner[t * 3 + k]
    return -1
  }

  return targets.map((target) => {
    while (live > target) {
      const e = pop()
      if (!e) break
      const { a, b } = e
      if (stamp[a] !== e.sa || stamp[b] !== e.sb) continue
      const to = fit(a, b)
      if (!to) continue
      for (const t of of[a]) {
        if (hasSpot(t, b)) {
          dead[t] = 1
          live--
          for (let k = 0; k < 3; k++) {
            const s = spot[corner[t * 3 + k]]
            if (s !== a) of[s].splice(of[s].indexOf(t), 1)
          }
          continue
        }
        for (let k = 0; k < 3; k++) if (spot[corner[t * 3 + k]] === a) corner[t * 3 + k] = to.get(corner[t * 3 + k])!
        of[b].push(t)
      }
      of[a] = []
      stamp[a]++
      stamp[b]++
      for (let k = 0; k < 10; k++) Q[b * 10 + k] += Q[a * 10 + k]
      for (const s of around(b)) {
        offer(b, s)
        offer(s, b)
      }
    }
    const out = new Uint32Array(live * 3)
    let at = 0
    for (let t = 0; t < T; t++) if (!dead[t]) for (let k = 0; k < 3; k++) out[at++] = corner[t * 3 + k]
    return out
  })
}

function has(corner: Int32Array, t: number, c: number): boolean {
  return corner[t * 3] === c || corner[t * 3 + 1] === c || corner[t * 3 + 2] === c
}
