// How Trial 2's stones get their crags (bending-earth-geo.ts cuts the blocks, this carves them). Pure: plain numbers,
// no three.js, so it can be tested.
//
// A block cut by planes has the right outline and dead flat sides. Here every long edge is halved until none is longer
// than `edge` (both triangles that share an edge halve it at the same place, so the skin never opens), then every
// corner is moved along its own facing: gullies and ridges, and ledges like the beds of a cliff. How far in a corner
// went is kept as `deep`: the shader darkens it, so a hollow reads as one from across the field.

export type Vec3 = [number, number, number]

export interface RoughTri {
  p: Vec3[]
  /** how far in each corner is, 0..1 */
  deep: number[]
  /** corners that must stay where they are (the tear two halves share) */
  held: boolean[]
  fresh: number
  extra: number
}

export interface Crag {
  /** no edge longer than this (m) */
  edge: number
  /** how far the deepest gully goes in (m); a ridge stands out a third of that */
  depth: number
  /** ledges a metre up the sides (0 = none) */
  ledge: number
  seed: number
}

const key = (p: Vec3): string => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`
const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

function hash(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  h = Math.imul(h ^ (h >>> 16), 2246822519)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

/** Smooth noise 0..1 through space. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  const e = (v: number): number => v * v * (3 - 2 * v)
  const fx = e(x - ix), fy = e(y - iy), fz = e(z - iz)
  let out = 0
  for (let i = 0; i < 8; i++) {
    const a = i & 1, b = (i >> 1) & 1, c = i >> 2
    out += hash(ix + a, iy + b, iz + c, seed) * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz)
  }
  return out
}

/** How far a corner at `p` moves, 0 (the bottom of a gully) .. 1 (the top of a ridge). */
export function cragAt(p: Vec3, c: Crag): number {
  const ridge = (k: number, s: number): number => 1 - Math.abs(2 * noise3(p[0] * k, p[1] * k * 0.8, p[2] * k, c.seed + s) - 1)
  let h = ridge(2.1, 0) * 0.55 + ridge(5.3, 7) * 0.45
  if (c.ledge > 0) {
    // each bed stands out at its head and is worn away under the next one
    const bed = p[1] * c.ledge + noise3(p[0] * 1.3, p[1] * 0.6, p[2] * 1.3, c.seed + 13) * 1.6
    h = h * 0.6 + (bed - Math.floor(bed)) ** 1.6 * 0.4
  }
  return clamp(h)
}

/** Halve every edge longer than `edge`, at most `rounds` times over. */
export function subdivide(tris: readonly RoughTri[], edge: number, rounds = 4): RoughTri[] {
  let now = [...tris]
  for (let r = 0; r < rounds; r++) {
    const next: RoughTri[] = []
    let cut = false
    for (const t of now) {
      const long = [0, 1, 2].map((i) => {
        const a = t.p[i], b = t.p[(i + 1) % 3]
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > edge
      })
      const n = long.filter(Boolean).length
      if (!n) {
        next.push(t)
        continue
      }
      cut = true
      type C = { p: Vec3; deep: number; held: boolean }
      const at = (i: number): C => ({ p: t.p[i % 3], deep: t.deep[i % 3], held: t.held[i % 3] })
      const mid = (i: number): C => {
        const a = at(i), b = at(i + 1)
        return { p: [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2], deep: (a.deep + b.deep) / 2, held: a.held && b.held }
      }
      const put = (a: C, b: C, c: C): void => void next.push({ p: [a.p, b.p, c.p], deep: [a.deep, b.deep, c.deep], held: [a.held, b.held, c.held], fresh: t.fresh, extra: t.extra })
      if (n === 3) {
        const [x, y, z] = [mid(0), mid(1), mid(2)]
        put(at(0), x, z)
        put(x, at(1), y)
        put(z, y, at(2))
        put(x, y, z)
      } else if (n === 2) {
        // turned so that the edge that stays whole is the last one
        const i = (long.indexOf(false) + 1) % 3
        const x = mid(i), y = mid(i + 1)
        put(x, at(i + 1), y)
        put(at(i), x, y)
        put(at(i), y, at(i + 2))
      } else {
        const i = long.indexOf(true)
        const x = mid(i)
        put(at(i), x, at(i + 2))
        put(x, at(i + 1), at(i + 2))
      }
    }
    now = next
    if (!cut) break
  }
  return now
}

/** Carve the stone: finer triangles, every corner moved along its facing. */
export function sculpt(tris: readonly RoughTri[], c: Crag): RoughTri[] {
  const fine = subdivide(tris, c.edge)
  const face = new Map<string, Vec3>()
  const held = new Set<string>()
  for (const t of fine) {
    const [a, b, d] = t.p
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    t.p.forEach((p, i) => {
      const k = key(p)
      const f = face.get(k)
      if (f) for (let j = 0; j < 3; j++) f[j] += n[j]
      else face.set(k, [...n])
      if (t.held[i]) held.add(k)
    })
  }
  const moved = new Map<string, { p: Vec3; deep: number }>()
  for (const t of fine) {
    for (const p of t.p) {
      const k = key(p)
      if (moved.has(k)) continue
      const n = face.get(k)!
      const l = Math.hypot(...n)
      if (held.has(k) || l < 1e-9) {
        moved.set(k, { p, deep: 0 })
        continue
      }
      const h = cragAt(p, c)
      const by = ((h * 4) / 3 - 1) * c.depth
      moved.set(k, { p: [p[0] + (n[0] / l) * by, p[1] + (n[1] / l) * by, p[2] + (n[2] / l) * by], deep: clamp((0.72 - h) * 1.5) })
    }
  }
  return fine.map((t) => {
    const m = t.p.map((p) => moved.get(key(p))!)
    return { ...t, p: m.map((v) => v.p), deep: m.map((v, i) => clamp(v.deep + t.deep[i] * 0.4)) }
  })
}

/** The same triangle list without the ones that have no area. */
export function solidOnly<T extends { pos: number[]; rock: number[]; turf: number[] }>(s: T): { pos: number[]; rock: number[]; turf: number[] } {
  const out = { pos: [] as number[], rock: [] as number[], turf: [] as number[] }
  for (let i = 0; i + 8 < s.pos.length; i += 9) {
    const p = s.pos
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2]
    const vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2]
    if (!(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-6)) continue
    for (let j = 0; j < 9; j++) {
      out.pos.push(p[i + j])
      out.rock.push(s.rock[i + j])
    }
    for (let j = 0; j < 3; j++) out.turf.push(s.turf[i / 3 + j])
  }
  return out
}
