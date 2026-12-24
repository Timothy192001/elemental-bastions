// Fewer triangles for the same shape (pure): edges are collapsed one by one, always the one that is missed least, so cloth
// stays whole where a grid of cubes would tear it. Vertices are never moved or made, only left out: bones, colours and
// pictures of the ones that stay are right by themselves, and every level draws from the same list.

export interface Shape {
  /** xyz, and optionally uv and rgb per vertex */
  positions: ArrayLike<number>
  uvs?: ArrayLike<number>
  /** Which way each vertex faces: a lining never takes the place of the cloth outside it. */
  normals?: ArrayLike<number>
  colors?: ArrayLike<number>
  index: ArrayLike<number>
  /** Per vertex: the piece it belongs to (pieces never grow together), and how much it is looked at (1 = as any other). */
  piece?: ArrayLike<number>
  worth?: ArrayLike<number>
}

/** The triangle lists at each of `targets` (triangles, falling), worked out in one go; loose bits smaller than
 * `least` (metres, per level) are dropped before a level is made: rivets go before sleeves do. Yields now and then: a page can breathe. */
export function* simplifySteps(s: Shape, targets: readonly number[], least: readonly number[] = []): Generator<void, Uint32Array[]> {
  const P = s.positions, n = P.length / 3, UV = s.uvs, RGB = s.colors, N = s.normals
  /** How differently two vertices face: 0 alike, 2 opposite. */
  const apart = (a: number, b: number): number => (N ? 1 - (N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2]) : 0)
  // vertices at one place are one point of the surface, whatever their picture says
  const point = new Int32Array(n), at: number[] = []
  {
    const seen = new Map<string, number>()
    for (let i = 0; i < n; i++) {
      const k = `${s.piece?.[i] ?? 0}|${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`
      let p = seen.get(k)
      if (p === undefined) {
        seen.set(k, (p = at.length))
        at.push(i)
      }
      point[i] = p
    }
  }
  yield
  mendCracks(s, point, at, apart)
  yield
  const count = at.length, T: number[] = [], tris: number[][] = Array.from({ length: count }, () => [])
  for (let i = 0; i < s.index.length; i += 3) {
    const [a, b, c] = [s.index[i], s.index[i + 1], s.index[i + 2]], [p, q, r] = [point[a], point[b], point[c]]
    if (p === q || q === r || r === p) continue
    const t = T.length / 3
    T.push(a, b, c)
    tris[p].push(t)
    tris[q].push(t)
    tris[r].push(t)
  }
  let alive = T.length / 3
  const gone = new Uint8Array(alive), dead = new Uint8Array(count), stamp = new Int32Array(count)
  const Q = new Float64Array(count * 10), F = new Float32Array(alive * 3) // (each triangle's own facing, from the start)
  const X = (p: number): number => P[at[p] * 3], Y = (p: number): number => P[at[p] * 3 + 1], Z = (p: number): number => P[at[p] * 3 + 2]
  const plane = (p: number, a: number, b: number, c: number, d: number, w: number): void => {
    const q = p * 10
    Q[q] += a * a * w
    Q[q + 1] += a * b * w
    Q[q + 2] += a * c * w
    Q[q + 3] += a * d * w
    Q[q + 4] += b * b * w
    Q[q + 5] += b * c * w
    Q[q + 6] += b * d * w
    Q[q + 7] += c * c * w
    Q[q + 8] += c * d * w
    Q[q + 9] += d * d * w
  }
  const share = (t: number, p: number, q: number): boolean => {
    let k = 0
    for (let j = 0; j < 3; j++) {
      const o = point[T[t * 3 + j]]
      if (o === p || o === q) k++
    }
    return k === 2
  }
  const edgeTris = (p: number, q: number): number => {
    let k = 0
    for (const t of tris[p]) if (!gone[t] && share(t, p, q)) k++
    return k
  }
  for (let t = 0; t < alive; t++) {
    const [p, q, r] = [point[T[t * 3]], point[T[t * 3 + 1]], point[T[t * 3 + 2]]]
    const ux = X(q) - X(p), uy = Y(q) - Y(p), uz = Z(q) - Z(p), vx = X(r) - X(p), vy = Y(r) - Y(p), vz = Z(r) - Z(p)
    let a = uy * vz - uz * vy, b = uz * vx - ux * vz, c = ux * vy - uy * vx
    const l = Math.hypot(a, b, c)
    if (l < 1e-14) continue
    a /= l
    b /= l
    c /= l
    F.set([a, b, c], t * 3)
    for (const o of [p, q, r]) plane(o, a, b, c, -(a * X(p) + b * Y(p) + c * Z(p)), (l / 2) * (s.worth?.[at[o]] ?? 1))
    // an open edge (a hem, a collar) is held by a wall standing on it
    for (const [e, f] of [[p, q], [q, r], [r, p]]) if (edgeTris(e, f) === 1) {
      const dx = X(f) - X(e), dy = Y(f) - Y(e), dz = Z(f) - Z(e), len = Math.hypot(dx, dy, dz) || 1
      const wx = (dy * c - dz * b) / len, wy = (dz * a - dx * c) / len, wz = (dx * b - dy * a) / len, d = -(wx * X(e) + wy * Y(e) + wz * Z(e))
      plane(e, wx, wy, wz, d, len * len * 3)
      plane(f, wx, wy, wz, d, len * len * 3)
    }
    if (t % 6000 === 5999) yield
  }

  // ---- a heap of collapses, cheapest first; old entries are found out by their stamps ----
  /** 0: seams and hems hold; 1: pictures may slip a little; 2: anything goes. */
  let loose = 0
  let cost: number[] = [], from: number[] = [], to: number[] = [], sf: number[] = [], st: number[] = []
  const swap = (i: number, j: number): void => {
    for (const a of [cost, from, to, sf, st]) {
      const k = a[i]
      a[i] = a[j]
      a[j] = k
    }
  }
  const push = (c: number, u: number, v: number): void => {
    let i = cost.length
    cost.push(c)
    from.push(u)
    to.push(v)
    sf.push(stamp[u])
    st.push(stamp[v])
    while (i > 0) {
      const p = (i - 1) >> 1
      if (cost[p] <= cost[i]) break
      swap(p, i)
      i = p
    }
  }
  const pop = (): void => {
    const last = cost.length - 1
    swap(0, last)
    for (const a of [cost, from, to, sf, st]) a.pop()
    let i = 0
    for (;;) {
      const l = i * 2 + 1, r = l + 1
      let m = i
      if (l < last && cost[l] < cost[m]) m = l
      if (r < last && cost[r] < cost[m]) m = r
      if (m === i) return
      swap(i, m)
      i = m
    }
  }
  const missed = (u: number, v: number): number => {
    const x = X(v), y = Y(v), z = Z(v)
    let e = 0
    for (const o of [u * 10, v * 10]) {
      e += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]
    }
    const d2 = (X(u) - x) ** 2 + (Y(u) - y) ** 2 + (Z(u) - z) ** 2, w = s.worth?.[at[u]] ?? 1
    e = Math.max(0, e) + d2 * d2 * 0.02 * w
    if (RGB) {
      const a = at[u] * 3, b = at[v] * 3
      e += d2 * 0.02 * w * ((RGB[a] - RGB[b]) ** 2 + (RGB[a + 1] - RGB[b + 1]) ** 2 + (RGB[a + 2] - RGB[b + 2]) ** 2)
    }
    return e
  }
  const offer = (u: number, v: number): void => {
    const a = missed(u, v), b = missed(v, u)
    // both ways: where the better one is not allowed, the other may be
    push(a, u, v)
    push(b, v, u)
  }
  const around = (p: number): Set<number> => {
    const out = new Set<number>()
    for (const t of tris[p]) if (!gone[t]) for (let j = 0; j < 3; j++) {
      const o = point[T[t * 3 + j]]
      if (o !== p) out.add(o)
    }
    return out
  }
  const fill = (): void => {
    cost = []
    from = []
    to = []
    sf = []
    st = []
    for (let p = 0; p < count; p++) if (!dead[p]) for (const q of around(p)) if (q > p) offer(p, q)
  }

  const wedge = new Map<number, number>()
  /** Whether `u` may go to `v`; `wedge` then says which vertex of `v` takes the place of each of `u`'s. */
  const allowed = (u: number, v: number): boolean => {
    wedge.clear()
    let shared = 0
    for (const t of tris[u]) if (!gone[t] && share(t, u, v)) {
      shared++
      let a = -1, b = -1
      for (let j = 0; j < 3; j++) {
        const i = T[t * 3 + j]
        if (point[i] === u) a = i
        else if (point[i] === v) b = i
      }
      if (loose < 2 && apart(a, b) > 1.1) return false
      const was = wedge.get(a)
      if (was === undefined) wedge.set(a, b)
      else if (was !== b && loose < 1) return false
    }
    if (!shared) return false
    if (loose < 2) {
      // a point on an open edge only slides along it
      let open = false
      for (const q of around(u)) if (edgeTris(u, q) === 1) open = true
      if (open && shared !== 1) return false
      // and nothing is pinched shut
      const other = around(v)
      let both = 0
      for (const q of around(u)) if (other.has(q)) both++
      if (both > shared) return false
    }
    for (const t of tris[u]) {
      if (gone[t]) continue
      let j = 0
      while (point[T[t * 3 + j]] !== u) j++
      const i = T[t * 3 + j]
      if (!wedge.has(i)) {
        // no edge of its own to `v`: the vertex there with the nearest place in the picture
        let best = -1, d = loose ? Infinity : 0.0009
        for (const q of tris[v]) if (!gone[q]) for (let k = 0; k < 3; k++) {
          const o = T[q * 3 + k]
          if (point[o] !== v) continue
          const turn = apart(i, o)
          if (loose < 2 && turn > 0.7) continue
          const e = turn * 0.0004 + (UV ? (UV[o * 2] - UV[i * 2]) ** 2 + (UV[o * 2 + 1] - UV[i * 2 + 1]) ** 2 : 0)
          if (e < d) {
            d = e
            best = o
          }
        }
        if (best < 0) return false
        wedge.set(i, best)
      }
      if (share(t, u, v)) continue
      // no triangle turns over
      const b = point[T[t * 3 + ((j + 1) % 3)]], c = point[T[t * 3 + ((j + 2) % 3)]]
      const ex = X(c) - X(b), ey = Y(c) - Y(b), ez = Z(c) - Z(b)
      const ax = X(u) - X(b), ay = Y(u) - Y(b), az = Z(u) - Z(b), vx = X(v) - X(b), vy = Y(v) - Y(b), vz = Z(v) - Z(b)
      const n1x = ey * az - ez * ay, n1y = ez * ax - ex * az, n1z = ex * ay - ey * ax, n2x = ey * vz - ez * vy, n2y = ez * vx - ex * vz, n2z = ex * vy - ey * vx
      const l1 = Math.hypot(n1x, n1y, n1z), l2 = Math.hypot(n2x, n2y, n2z)
      if (l1 > 1e-12 && (l2 < 1e-12 || (n1x * n2x + n1y * n2y + n1z * n2z) / (l1 * l2) < (loose > 1 ? 0 : 0.3))) return false
      // (nor little by little)
      if (l2 > 1e-12 && (F[t * 3] * n2x + F[t * 3 + 1] * n2y + F[t * 3 + 2] * n2z) / l2 < (loose > 1 ? -0.2 : 0.15)) return false
    }
    return true
  }

  const out: Uint32Array[] = []
  const take = (): Uint32Array => {
    const list = new Uint32Array(alive * 3)
    let k = 0
    for (let t = 0; t < gone.length; t++) if (!gone[t]) for (let j = 0; j < 3; j++) list[k++] = T[t * 3 + j]
    return list
  }
  fill()
  yield
  let work = 0
  for (const [level, target] of targets.entries()) {
    if (least[level] > 0) {
      const met = new Uint8Array(count)
      for (let p = 0; p < count; p++) {
        if (dead[p] || met[p]) continue
        const bit = [p], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
        met[p] = 1
        for (let i = 0; i < bit.length; i++) {
          const o = at[bit[i]] * 3
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], P[o + k])
            hi[k] = Math.max(hi[k], P[o + k])
          }
          for (const q of around(bit[i])) if (!met[q]) {
            met[q] = 1
            bit.push(q)
          }
        }
        if (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) >= least[level]) continue
        for (const q of bit) {
          for (const t of tris[q]) if (!gone[t]) {
            gone[t] = 1
            alive--
          }
          dead[q] = 1
        }
      }
      yield
    }
    while (alive > target) {
      if (!cost.length) {
        // nothing left that costs nothing at the seams: from here on, far off, they may slip
        if (loose === 2) break
        loose++
        fill()
        yield
        continue
      }
      const u = from[0], v = to[0], fresh = !dead[u] && !dead[v] && sf[0] === stamp[u] && st[0] === stamp[v]
      pop()
      if (!fresh || !allowed(u, v)) continue
      for (const t of tris[u]) {
        if (gone[t]) continue
        if (share(t, u, v)) {
          gone[t] = 1
          alive--
          continue
        }
        for (let j = 0; j < 3; j++) if (point[T[t * 3 + j]] === u) T[t * 3 + j] = wedge.get(T[t * 3 + j])!
        tris[v].push(t)
      }
      dead[u] = 1
      tris[u] = []
      tris[v] = tris[v].filter((t) => !gone[t])
      for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k]
      stamp[v]++
      for (const q of around(v)) offer(v, q)
      if (++work % 1500 === 0) yield
    }
    out.push(take())
  }
  return out
}

/** Scanned cloth is often cut: two open edges a hair apart. They are made one, or the cut would gape as the cloth gets coarser. */
function mendCracks(s: Shape, point: Int32Array, at: readonly number[], apart: (a: number, b: number) => number): void {
  const P = s.positions, edges = new Map<number, number>(), N = at.length, near = 0.003
  for (let i = 0; i < s.index.length; i += 3) {
    const t = [point[s.index[i]], point[s.index[i + 1]], point[s.index[i + 2]]]
    if (t[0] === t[1] || t[1] === t[2] || t[2] === t[0]) continue
    for (let j = 0; j < 3; j++) {
      const a = Math.min(t[j], t[(j + 1) % 3]), b = Math.max(t[j], t[(j + 1) % 3])
      edges.set(a * N + b, (edges.get(a * N + b) ?? 0) + 1)
    }
  }
  const open = new Set<number>()
  for (const [e, k] of edges) if (k === 1) {
    open.add(Math.floor(e / N))
    open.add(e % N)
  }
  const cell = (p: number, dx: number, dy: number, dz: number): string => `${s.piece?.[at[p]] ?? 0}|${Math.floor(P[at[p] * 3] / near) + dx},${Math.floor(P[at[p] * 3 + 1] / near) + dy},${Math.floor(P[at[p] * 3 + 2] / near) + dz}`
  const grid = new Map<string, number[]>(), goes = new Map<number, number>()
  for (const p of open) {
    let best = -1, d = near * near
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of grid.get(cell(p, x, y, z)) ?? []) {
      const e = (P[at[p] * 3] - P[at[q] * 3]) ** 2 + (P[at[p] * 3 + 1] - P[at[q] * 3 + 1]) ** 2 + (P[at[p] * 3 + 2] - P[at[q] * 3 + 2]) ** 2
      if (e < d && apart(at[p], at[q]) < 0.6 && !edges.has(Math.min(p, q) * N + Math.max(p, q))) {
        d = e
        best = q
      }
    }
    if (best >= 0) goes.set(p, best)
    else {
      const k = cell(p, 0, 0, 0), list = grid.get(k)
      if (list) list.push(p)
      else grid.set(k, [p])
    }
  }
  for (let i = 0; i < point.length; i++) point[i] = goes.get(point[i]) ?? point[i]
}

export function simplify(s: Shape, targets: readonly number[], least: readonly number[] = []): Uint32Array[] {
  const steps = simplifySteps(s, targets, least)
  for (;;) {
    const r = steps.next()
    if (r.done) return r.value
  }
}
