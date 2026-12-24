// Shapes the landmarks are cut from. Every shape comes out non-indexed with position, normal, uv (metres) and colour,
// so any of them can be merged.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Rng } from '../../core/index.ts'

export type Geo = THREE.BufferGeometry
export type P3 = readonly [number, number, number]

// ---------- noise ----------

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth noise in -1..1: the same place always gives the same value, so split corners never come apart. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const f = (t: number): number => t * t * (3 - 2 * t)
  const u = f(x - xi), v = f(y - yi), w = f(z - zi)
  let sum = 0
  for (let i = 0; i < 8; i++) {
    const a = i & 1, b = (i >> 1) & 1, c = i >> 2
    sum += hash3(xi + a, yi + b, zi + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w)
  }
  return sum * 2 - 1
}

// ---------- finishing ----------

const WHITE = new THREE.Color(1, 1, 1)

/** Texture coordinates in metres, each face laid flat along its own facing. */
function faceUv(g: Geo): void {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i += 3) {
    let nx = 0, ny = 0, nz = 0
    for (let k = i; k < i + 3; k++) { nx += n.getX(k); ny += n.getY(k); nz += n.getZ(k) }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
    for (let k = i; k < i + 3; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k)
      if (ay > ax * 1.2 && ay > az * 1.2) { uv[k * 2] = x; uv[k * 2 + 1] = z }
      else if (ax > az) { uv[k * 2] = nx > 0 ? -z : z; uv[k * 2 + 1] = y }
      else { uv[k * 2] = nz > 0 ? x : -x; uv[k * 2 + 1] = y }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

export interface FinishOptions {
  color?: number
  /** Edges sharper than this (radians) stay sharp; 0 = every face flat. */
  crease?: number
  /** Keep the coordinates the shape came with. */
  keepUv?: boolean
}

export function finish(src: Geo, o: FinishOptions = {}): Geo {
  let g = src
  if (o.crease === 0) {
    g = src.index ? src.toNonIndexed() : src
    g.computeVertexNormals()
  } else if (o.crease !== undefined) g = toCreasedNormals(src, o.crease)
  else if (src.index) g = src.toNonIndexed()
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
  if (!o.keepUv || !g.getAttribute('uv')) faceUv(g)
  if (!g.getAttribute('color')) paint(g, o.color ?? 0xffffff)
  return g
}

export function paint(g: Geo, color: number, k = 1): Geo {
  const c = color === 0xffffff ? WHITE : new THREE.Color(color)
  const n = g.getAttribute('position').count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

/** Multiply the colour by `f(x, y, z)`: baked shade. */
export function shade(g: Geo, f: (x: number, y: number, z: number) => number): Geo {
  const p = g.getAttribute('position')
  const c = g.getAttribute('color')
  for (let i = 0; i < p.count; i++) {
    const k = f(p.getX(i), p.getY(i), p.getZ(i))
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
  }
  return g
}

/** Move every corner by `f`, before `finish`. */
export function bend(g: Geo, f: (v: THREE.Vector3) => void): Geo {
  const p = g.getAttribute('position')
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    f(v)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

/** A mesh from loose triangles and quads (corners counter-clockwise seen from outside). */
export class Faces {
  private pos: number[] = []
  private uv: number[] = []
  tri(a: P3, b: P3, c: P3, ua = [0, 0], ub = [0, 0], uc = [0, 0]): void {
    this.pos.push(...a, ...b, ...c)
    this.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1])
  }
  quad(a: P3, b: P3, c: P3, d: P3, uv?: readonly [number[], number[], number[], number[]]): void {
    this.tri(a, b, c, uv?.[0], uv?.[1], uv?.[2])
    this.tri(a, c, d, uv?.[0], uv?.[2], uv?.[3])
  }
  geometry(): Geo {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2))
    g.computeVertexNormals()
    return g
  }
}

// ---------- solids ----------

/** A dressed block with cut edges, middle at the origin. */
export function block(w: number, h: number, d: number, bevel = 0.08, color?: number): Geo {
  const b = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3)
  const H = [w / 2, h / 2, d / 2]
  // The corner's point that lies on the face of `axis`.
  const at = (axis: number, s: readonly number[]): P3 =>
    [0, 1, 2].map((i) => s[i] * (i === axis ? H[i] : H[i] - b)) as unknown as P3
  const f = new Faces()
  const face = (pts: P3[], out: readonly number[]): void => {
    const [a, q, c] = pts
    const n = [
      (q[1] - a[1]) * (c[2] - a[2]) - (q[2] - a[2]) * (c[1] - a[1]),
      (q[2] - a[2]) * (c[0] - a[0]) - (q[0] - a[0]) * (c[2] - a[2]),
      (q[0] - a[0]) * (c[1] - a[1]) - (q[1] - a[1]) * (c[0] - a[0]),
    ]
    const l = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? pts : [...pts].reverse()
    if (l.length === 3) f.tri(l[0], l[1], l[2])
    else f.quad(l[0], l[1], l[2], l[3])
  }
  const S = [-1, 1]
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3
    const s3 = (a: number, p: number, q: number): number[] => {
      const s = [0, 0, 0]
      s[ax] = a; s[u] = p; s[v] = q
      return s
    }
    for (const s of S) face([at(ax, s3(s, -1, -1)), at(ax, s3(s, 1, -1)), at(ax, s3(s, 1, 1)), at(ax, s3(s, -1, 1))], s3(s, 0, 0))
    // The edges that run along `ax`.
    for (const p of S) for (const q of S) face([at(u, s3(-1, p, q)), at(u, s3(1, p, q)), at(v, s3(1, p, q)), at(v, s3(-1, p, q))], s3(0, p, q))
  }
  for (const x of S) for (const y of S) for (const z of S) face([at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z])], [x, y, z])
  return finish(f.geometry(), { color })
}

export interface LatheOptions extends FinishOptions {
  sides?: number
  /** Turn of the first corner (radians). */
  turn?: number
  from?: number
  sweep?: number
  /** uv across = angle * this radius (m). Default: the widest. */
  uvRadius?: number
}

/** A turned shape from [radius, y] points, bottom to top on the outside. */
export function lathe(points: readonly (readonly [number, number])[], o: LatheOptions = {}): Geo {
  const sides = o.sides ?? 32
  const from = o.from ?? 0
  const sweep = o.sweep ?? Math.PI * 2
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), sides, from + (o.turn ?? 0), sweep)
  const R = o.uvRadius ?? Math.max(...points.map((p) => p[0]))
  const uv = g.getAttribute('uv')
  const run = [0]
  for (let i = 1; i < points.length; i++) run.push(run[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  for (let i = 0; i <= sides; i++) for (let j = 0; j < points.length; j++) uv.setXY(i * points.length + j, (i / sides) * sweep * R, run[j])
  return finish(g, { crease: o.crease ?? 0.6, keepUv: o.keepUv ?? true, color: o.color })
}

/** A flat ring or disc facing up; uv = metres on the ground. */
export function disc(r: number, y: number, inner = 0, sides = 40, color?: number): Geo {
  const g = inner > 0 ? new THREE.RingGeometry(inner, r, sides, 1) : new THREE.CircleGeometry(r, sides)
  g.rotateX(-Math.PI / 2)
  g.translate(0, y, 0)
  return finish(g, { color })
}

/** Something round or square swept along a line, thick `size(t)`; `wide` stretches it sideways. */
export function sweep(points: readonly P3[], size: (t: number) => number, o: {
  steps?: number; sides?: number; wide?: number; up?: P3; color?: number; crease?: number; closed?: boolean
} = {}): Geo {
  const steps = o.steps ?? 24
  const sides = o.sides ?? 6
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'centripetal')
  const f = new Faces()
  const rings: P3[][] = []
  const up = new THREE.Vector3(...(o.up ?? [0, 1, 0]))
  const t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, p)
    curve.getTangentAt(i / steps, t)
    b.crossVectors(t, up)
    if (b.lengthSq() < 1e-4) b.set(1, 0, 0)
    b.normalize()
    n.crossVectors(b, t).normalize()
    const s = Math.max(size(i / steps), 0.004)
    rings.push(Array.from({ length: sides }, (_, k) => {
      const a = ((k + 0.5) / sides) * Math.PI * 2
      const cx = Math.cos(a) * s * (o.wide ?? 1), cy = Math.sin(a) * s
      return [p.x + b.x * cx + n.x * cy, p.y + b.y * cx + n.y * cy, p.z + b.z * cx + n.z * cy] as const
    }))
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < sides; k++) {
    const q = (k + 1) % sides
    f.quad(rings[i][k], rings[i][q], rings[i + 1][q], rings[i + 1][k])
  }
  if (!o.closed) for (let k = 1; k < sides - 1; k++) {
    f.tri(rings[0][0], rings[0][k + 1], rings[0][k])
    f.tri(rings[steps][0], rings[steps][k], rings[steps][k + 1])
  }
  return finish(f.geometry(), { color: o.color, crease: o.crease ?? (sides > 5 ? 0.9 : 0.5) })
}

/** A flat band along points with a sideways direction each; uv.x = metres across, uv.y = metres along. */
export function ribbon(rows: readonly { p: P3; side: P3; half: number }[], across = 2): Geo {
  const f = new Faces()
  let run = 0
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i]
    const step = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2])
    const at = (r: typeof a, k: number): P3 => [r.p[0] + r.side[0] * r.half * k, r.p[1] + r.side[1] * r.half * k, r.p[2] + r.side[2] * r.half * k]
    for (let k = 0; k < across; k++) {
      const u = (k / across) * 2 - 1, v = ((k + 1) / across) * 2 - 1
      f.quad(at(a, u), at(a, v), at(b, v), at(b, u), [[u * a.half, run], [v * a.half, run], [v * b.half, run + step], [u * b.half, run + step]])
    }
    run += step
  }
  return finish(f.geometry(), { keepUv: true, crease: 1.2 })
}

/** A grown crystal: six faces with narrow cut edges between them, a slanted point. Colour red = how frosted. */
export function crystal(r: number, h: number, rnd: Rng, rows = 7): Geo {
  const corners: { a: number; k: number; edge: boolean }[] = []
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (rnd() - 0.5) * 0.32
    const k = 0.86 + rnd() * 0.24
    corners.push({ a: a - 0.055, k, edge: true }, { a: a + 0.055, k, edge: false })
  }
  const shoulder = 0.66 + rnd() * 0.14
  const tipX = (rnd() - 0.5) * r * 0.5, tipZ = (rnd() - 0.5) * r * 0.5
  const slant = corners.map(() => (rnd() - 0.5) * 0.1)
  const n = corners.length
  const ring = (j: number): P3[] => corners.map((c, i) => {
    const t = (j / rows) * (shoulder + slant[i & ~1])
    const s = r * c.k * (1 - 0.34 * (j / rows)) * (1 + 0.045 * noise3(c.a * 2.2, j * 0.9 + r, h * 0.1))
    return [Math.cos(c.a) * s, t * h, Math.sin(c.a) * s]
  })
  const f = new Faces()
  const frost: number[] = []
  let low = ring(0)
  for (let j = 1; j <= rows; j++) {
    const high = ring(j)
    for (let i = 0; i < n; i++) {
      const q = (i + 1) % n
      f.quad(low[i], high[i], high[q], low[q])
      for (let k = 0; k < 6; k++) frost.push(corners[i].edge ? 1 : 0)
    }
    low = high
  }
  const tip: P3 = [tipX, h, tipZ]
  for (let i = 0; i < n; i++) {
    f.tri(low[i], tip, low[(i + 1) % n])
    for (let k = 0; k < 3; k++) frost.push(corners[i].edge ? 1 : 0.12)
  }
  const g = finish(f.geometry(), { crease: 0 })
  const c = g.getAttribute('color')
  for (let i = 0; i < c.count; i++) c.setXYZ(i, frost[i], 0, 0)
  return g
}

/** Quarried rock: a tapering slab broken along flat faces. */
export function monolith(w: number, h: number, d: number, o: { seed: number; taper?: number; rough?: number; detail?: number; peak?: number }): Geo {
  const n = o.detail ?? 1
  const g = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round((w / 1.6) * n)), Math.max(3, Math.round((h / 1.8) * n)), Math.max(2, Math.round((d / 1.6) * n)))
  g.translate(0, h / 2, 0)
  const taper = o.taper ?? 0.25
  const rough = o.rough ?? 0.35
  const s = o.seed * 7.13
  bend(g, (v) => {
    const t = v.y / h
    const k = 1 - taper * t
    // Cut the corners so it is not a box.
    const ex = Math.abs(v.x) / (w / 2), ez = Math.abs(v.z) / (d / 2)
    const cut = 1 - 0.13 * Math.max(0, ex + ez - 1.35)
    const y0 = v.y
    v.x *= k * cut
    v.z *= k * cut
    if (t > 0.9) v.y += (o.peak ?? 0) * (0.5 + 0.5 * noise3(s, 3, 1) - Math.abs(v.x / (w / 2) - 0.25 * noise3(1, s, 4)) * 0.9)
    // Broken in steps: the same height of break over whole plates.
    const plate = Math.round(noise3(v.x * 0.35 + s, y0 * 0.22, v.z * 0.35 - s) * 3) / 3
    const fine = noise3(v.x * 1.1 - s, y0 * 0.9, v.z * 1.1 + s)
    const out = Math.hypot(v.x / w, v.z / d) || 1
    const push = rough * (plate * 0.8 + fine * 0.35)
    v.x += (v.x / w / out) * push
    v.z += (v.z / d / out) * push
    if (t > 0) v.y += rough * 0.35 * noise3(v.x * 0.6, s, v.z * 0.6) * t
  })
  return finish(g, { crease: 0.45 })
}

/** A loose boulder. */
export function boulder(r: number, seed: number, detail = 2, squash = 0.8): Geo {
  const g = new THREE.IcosahedronGeometry(r, detail)
  const s = seed * 3.7
  bend(g, (v) => {
    const a = noise3(v.x / r + s, v.y / r, v.z / r - s)
    const b = noise3((v.x / r) * 2.6 - s, (v.y / r) * 2.6, (v.z / r) * 2.6)
    v.multiplyScalar(1 + 0.3 * (Math.round(a * 4) / 4) + 0.09 * b)
    v.y *= squash
  })
  return finish(g, { crease: 0.5 })
}

/** One oval chain link, standing along y. */
export function chainLink(size: number): Geo {
  const g = new THREE.TorusGeometry(size * 0.5, size * 0.13, 6, 12)
  g.scale(0.72, 1, 1)
  return finish(g)
}

/** A bell with a thick lip and raised bands, hung from the origin: `r` at the mouth, `h` tall. */
export function bell(r: number, h: number, sides = 40): Geo {
  return lathe([
    [r * 0.9, -h * 0.94], [r * 0.95, -h], [r, -h * 0.985], [r * 1.0, -h * 0.94], [r * 0.9, -h * 0.84], [r * 0.92, -h * 0.82], [r * 0.9, -h * 0.79],
    [r * 0.8, -h * 0.66], [r * 0.72, -h * 0.5], [r * 0.745, -h * 0.485], [r * 0.745, -h * 0.455], [r * 0.7, -h * 0.44],
    [r * 0.665, -h * 0.3], [r * 0.69, -h * 0.285], [r * 0.69, -h * 0.26], [r * 0.64, -h * 0.245], [r * 0.6, -h * 0.17],
    [r * 0.48, -h * 0.09], [r * 0.26, -h * 0.05], [r * 0.14, -h * 0.04], [r * 0.13, 0], [0, 0.0],
  ], { sides, crease: 0.7 })
}

/** Places along a ring. */
export function around<T>(n: number, f: (angle: number, i: number) => T, turn = 0): T[] {
  return Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2 + turn, i))
}

/** A round wall on arches: `bays` openings, piers `pier` wide (share of a bay), pointed at `crown`. */
export function arcade(r0: number, r1: number, bays: number, y0: number, spring: number, crown: number, top: number, o: { pier?: number; turn?: number; steps?: number } = {}): Geo {
  const f = new Faces()
  const steps = o.steps ?? 12
  const pier = o.pier ?? 0.24
  const P = (a: number, r: number, y: number): P3 => [Math.sin(a) * r, y, Math.cos(a) * r]
  const bay = (Math.PI * 2) / bays
  // Outside, inside and underside between two angles whose undersides stand at `ya` and `yb`.
  const slice = (a: number, b: number, ya: number, yb: number, under: boolean): void => {
    f.quad(P(a, r1, ya), P(b, r1, yb), P(b, r1, top), P(a, r1, top))
    f.quad(P(b, r0, yb), P(a, r0, ya), P(a, r0, top), P(b, r0, top))
    f.quad(P(a, r1, top), P(b, r1, top), P(b, r0, top), P(a, r0, top))
    if (under) f.quad(P(a, r0, ya), P(b, r0, yb), P(b, r1, yb), P(a, r1, ya))
  }
  for (let i = 0; i < bays; i++) {
    const a0 = i * bay + (o.turn ?? 0)
    const half = (bay * pier) / 2
    slice(a0 - half, a0, y0, y0, false)
    slice(a0, a0 + half, y0, y0, false)
    const from = a0 + half, wide = bay - half * 2
    const rise = (u: number): number => spring + (crown - spring) * Math.pow(1 - Math.pow(Math.abs(u * 2 - 1), 1.9), 0.62)
    f.quad(P(from, r0, y0), P(from, r0, spring), P(from, r1, spring), P(from, r1, y0))
    f.quad(P(from + wide, r0, y0), P(from + wide, r1, y0), P(from + wide, r1, spring), P(from + wide, r0, spring))
    for (let k = 0; k < steps; k++) slice(from + (wide * k) / steps, from + (wide * (k + 1)) / steps, rise(k / steps), rise((k + 1) / steps), true)
  }
  return finish(f.geometry(), { crease: 0.5 })
}

/** Colour red from the middle (1) of a ribbon to its edges (0), `half` metres away; `f` changes it along the way. */
export function edgeFade(g: Geo, half: number, f?: (along: number) => number): Geo {
  const uv = g.getAttribute('uv')
  const c = g.getAttribute('color')
  for (let i = 0; i < uv.count; i++) {
    const k = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(uv.getX(i)) / half), 3)) * (f ? f(uv.getY(i)) : 1)
    c.setXYZ(i, k, k, k)
  }
  return g
}

/** Links of a chain from `a` down to `b`, turned every other one. */
export function chainAlong(a: P3, b: P3, size: number): THREE.Matrix4[] {
  const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from)
  const n = Math.max(2, Math.round(way.length() / (size * 0.76)))
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
  return Array.from({ length: n }, (_, i) => new THREE.Matrix4().compose(
    from.clone().addScaledVector(way, (i + 0.5) / n), i % 2 ? q.clone().multiply(turn) : q, new THREE.Vector3(1, 1, 1)))
}
