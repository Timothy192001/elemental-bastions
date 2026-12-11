// Pure mesh simplification for captain levels of detail (MASTER_PLAN 1.7). No Three, no DOM.
//
// Vertex clustering: space is cut into cubes of side `cell`; every vertex in a cube (that also faces the
// same way and sits on the same part of the texture) is replaced by one of them, the one nearest the
// cube's average, and triangles that collapse are dropped. Only the triangle list changes: positions,
// skin weights and UVs stay, so a simplified skinned mesh still animates with the same skeleton.
// The cube size is the largest error, which is what decides how far away a level can be shown
// without a visible pop.

export interface ClusterInput {
  positions: ArrayLike<number> // xyz per vertex
  index: ArrayLike<number> // three vertex numbers per triangle
  normals?: ArrayLike<number> // xyz per vertex: keeps the two sides of thin parts apart
  uvs?: ArrayLike<number> // uv per vertex: keeps texture seams apart
  uvGrid?: number // texture squares per side that a cluster never crosses (default 8; the crowd uses fewer)
  groups?: ArrayLike<number> // one number per vertex (its main bone): vertices of different groups never merge,
  // so an animated mesh cannot grow triangles stretched between two bones that move apart
}

const normalBucket = (nx: number, ny: number, nz: number): number => {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
  if (ax >= ay && ax >= az) return nx >= 0 ? 0 : 1
  if (ay >= az) return ny >= 0 ? 2 : 3
  return nz >= 0 ? 4 : 5
}

/** The triangle list after clustering with cubes of side `cell` (metres). */
export function clusterSimplify(m: ClusterInput, cell: number): Uint32Array {
  const n = m.positions.length / 3
  // a repeating (tiled) texture has UVs past 0-1: its seams are not islands, so they do not split clusters
  let uvs = m.uvs
  if (uvs) for (let i = 0; i < uvs.length; i++) if (uvs[i] < -0.01 || uvs[i] > 1.01) { uvs = undefined; break }
  const key = new Array<string>(n)
  const sums = new Map<string, [number, number, number, number]>()
  for (let i = 0; i < n; i++) {
    const x = m.positions[i * 3], y = m.positions[i * 3 + 1], z = m.positions[i * 3 + 2]
    let k = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`
    if (m.normals) k += `|${normalBucket(m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2])}`
    const ug = m.uvGrid ?? 8
    if (uvs) k += `|${Math.floor(uvs[i * 2] * ug)},${Math.floor(uvs[i * 2 + 1] * ug)}`
    if (m.groups) k += `|b${m.groups[i]}`
    key[i] = k
    const s = sums.get(k) ?? [0, 0, 0, 0]
    s[0] += x; s[1] += y; s[2] += z; s[3]++
    sums.set(k, s)
  }
  // representative: the vertex nearest its cluster's average
  const rep = new Map<string, { v: number; d: number }>()
  for (let i = 0; i < n; i++) {
    const s = sums.get(key[i])!
    const dx = m.positions[i * 3] - s[0] / s[3], dy = m.positions[i * 3 + 1] - s[1] / s[3], dz = m.positions[i * 3 + 2] - s[2] / s[3]
    const d = dx * dx + dy * dy + dz * dz
    const r = rep.get(key[i])
    if (!r || d < r.d) rep.set(key[i], { v: i, d })
  }
  const out: number[] = []
  const seen = new Set<string>()
  for (let t = 0; t < m.index.length; t += 3) {
    const a = rep.get(key[m.index[t]])!.v, b = rep.get(key[m.index[t + 1]])!.v, c = rep.get(key[m.index[t + 2]])!.v
    if (a === b || b === c || a === c) continue
    // the same triangle twice (after collapsing) is drawn once
    const id = [a, b, c].sort((p, q) => p - q).join(',')
    if (seen.has(id)) continue
    seen.add(id)
    out.push(a, b, c)
  }
  return Uint32Array.from(out)
}

/** Cluster until at most `targetTris` triangles remain: the smallest cube size (found by halving) that gets
 * there, but never coarser than `maxCell`. Returns the triangle list and the cube size used (the level's
 * largest error). */
export function simplifyTo(m: ClusterInput, targetTris: number, maxCell = 0.5): { index: Uint32Array; cell: number } {
  const tris = m.index.length / 3
  if (targetTris >= tris) return { index: Uint32Array.from(m.index), cell: 0 }
  let lo = 0.0005, hi = maxCell
  let best = clusterSimplify(m, hi)
  if (best.length / 3 > targetTris) return { index: best, cell: hi }
  for (let i = 0; i < 14; i++) {
    const mid = Math.sqrt(lo * hi)
    const idx = clusterSimplify(m, mid)
    if (idx.length / 3 <= targetTris) {
      hi = mid
      best = idx
    } else lo = mid
  }
  return { index: best, cell: hi }
}

/**
 * Which level to show at a distance. A level may be shown once its largest error (`cells[level]`, metres)
 * covers at most `maxPx` pixels on screen; `pxPerMetreAt1m` is the screen's pixels per metre at 1 m
 * (drawing-buffer height / (2 tan(fov / 2))). `current` adds a little hysteresis so it does not flicker.
 */
export function pickLod(cells: number[], distance: number, pxPerMetreAt1m: number, current: number, maxPx = 1.5): number {
  let want = 0
  for (let l = 1; l < cells.length; l++) {
    const px = (cells[l] * pxPerMetreAt1m) / Math.max(0.01, distance)
    if (px <= maxPx) want = l
  }
  if (want < current) {
    // going finer: only when clearly needed (10% closer than the switch point)
    const px = (cells[current] * pxPerMetreAt1m) / Math.max(0.01, distance)
    if (px <= maxPx * 1.1) return current
  }
  return want
}

// ---- crowd level (big armies) ----
//
// A fighter shorter than CROWD.px on screen (drawing-buffer pixels) is drawn as one merged mesh with its
// textures baked into vertex colours: one draw call instead of about fifteen. At that size a texel of the
// armour is smaller than a pixel, so the look does not change; the switch back to the full model happens a
// little closer than the switch away (CROWD.back), so a fighter at the edge does not flicker.
export const CROWD = { px: 48, back: 1.12, height: 1.8 }

/** True when a fighter `distance` metres away should be drawn at the crowd level. */
export function wantsCrowd(distance: number, pxPerMetreAt1m: number, now: boolean): boolean {
  const px = (CROWD.height * pxPerMetreAt1m) / Math.max(0.01, distance)
  return now ? px < CROWD.px * CROWD.back : px < CROWD.px
}

/** Look plan Step 27.1: a soldier taking up or handing back a full captain cross-fades (dithered) over `time` s. */
export const LOD_FADE = { time: 0.3 }

/** Steps the captain's share (0 crowd soldier .. 1 full captain) toward 1 when `toCaptain`, else toward 0. */
export function stepFade(share: number, dt: number, toCaptain: boolean): number {
  const d = Math.max(0, dt) / LOD_FADE.time
  return toCaptain ? Math.min(1, share + d) : Math.max(0, share - d)
}

/** The same screen-door pattern the shaders use (interleaved gradient noise, 0..1) at a pixel. A pixel shows
 *  the captain when its value is under the share and the crowd soldier otherwise, so the two never overlap. */
export function ditherAt(px: number, py: number): number {
  const f = (v: number) => v - Math.floor(v)
  return f(52.9829189 * f(px * 0.06711056 + py * 0.00583715))
}

/** `ditherAt` in GLSL: `float ebDither()` at this fragment. */
export const DITHER_GLSL = `
float ebDither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
`

/** Sphere-in-view test for culling a fighter: the body (radius r) or its shadow's far end. Planes are
 * [nx, ny, nz, d] with the inside where n·p + d >= 0 (three.js Frustum planes). */
export function sphereSeen(planes: readonly (readonly [number, number, number, number])[], x: number, y: number, z: number, r: number): boolean {
  for (const [nx, ny, nz, d] of planes) if (nx * x + ny * y + nz * z + d < -r) return false
  return true
}
