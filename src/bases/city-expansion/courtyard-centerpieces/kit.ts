// The mason's tools: chamfered blocks, turned profiles, cut rock, ice, sails, chains. Everything carries its texture
// coordinates in metres and its tone in vertex colours, and all still parts of one material become one mesh.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Rng } from '../../core/index.ts'

const TAU = Math.PI * 2
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

/** Tones a part: one colour, darker toward `foot` (its lowest `depth` metres), where light hardly gets. */
export function tint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, shade = 0, foot = 0, depth = 1): THREE.BufferGeometry {
  const c = new THREE.Color(color)
  const p = g.getAttribute('position')
  const out = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = 1 - shade * (1 - Math.min(1, Math.max(0, (p.getY(i) - foot) / depth)))
    out[i * 3] = c.r * k
    out[i * 3 + 1] = c.g * k
    out[i * 3 + 2] = c.b * k
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3))
  return g
}

/** Texture coordinates in metres, laid on each face along the way it looks. */
export function boxUv(g: THREE.BufferGeometry, off = 0): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g
  const p = f.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  const [a, b, c, n] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize()
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)]
    ;[a, b, c].forEach((q, k) => {
      const [u, v] = y > x && y > z ? [q.x, -q.z] : x > z ? [-Math.sign(n.x) * q.z, q.y] : [Math.sign(n.z) * q.x, q.y]
      uv[(i + k) * 2] = u + off
      uv[(i + k) * 2 + 1] = v + off * 0.37
    })
  }
  f.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return f
}

/** Faces from corner points (counter-clockwise from outside), each flat. */
function faces(list: readonly (readonly THREE.Vector3[])[]): THREE.BufferGeometry {
  const pos: number[] = []
  for (const f of list) for (let i = 1; i < f.length - 1; i++) for (const v of [f[0], f[i], f[i + 1]]) pos.push(v.x, v.y, v.z)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** A dressed block with its edges taken off (`bevel` 0: a plain box). Its middle is the origin. */
export function block(w: number, h: number, d: number, bevel = 0.03): THREE.BufferGeometry {
  if (bevel <= 0) return boxUv(new THREE.BoxGeometry(w, h, d), w * 3.1 + h * 1.7)
  const b = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45)
  const half = [w / 2, h / 2, d / 2]
  const s = [-1, 1]
  /** the corner `sx, sy, sz`, pushed in along every axis but `ax` */
  const at = (sx: number, sy: number, sz: number, ax: number): THREE.Vector3 =>
    V(...([sx, sy, sz].map((k, i) => k * (half[i] - (i === ax ? 0 : b))) as [number, number, number]))
  const list: THREE.Vector3[][] = []
  const push = (f: THREE.Vector3[]): void => {
    const n = f[1].clone().sub(f[0]).cross(f[2].clone().sub(f[0]))
    const m = f.reduce((q, v) => q.add(v), V(0, 0, 0))
    list.push(n.dot(m) < 0 ? f.reverse() : f)
  }
  for (const k of s) {
    push([at(k, -1, -1, 0), at(k, 1, -1, 0), at(k, 1, 1, 0), at(k, -1, 1, 0)])
    push([at(-1, k, -1, 1), at(1, k, -1, 1), at(1, k, 1, 1), at(-1, k, 1, 1)])
    push([at(-1, -1, k, 2), at(1, -1, k, 2), at(1, 1, k, 2), at(-1, 1, k, 2)])
    for (const m of s) {
      push([at(k, m, -1, 0), at(k, m, 1, 0), at(k, m, 1, 1), at(k, m, -1, 1)])
      push([at(k, -1, m, 0), at(k, 1, m, 0), at(k, 1, m, 2), at(k, -1, m, 2)])
      push([at(-1, k, m, 1), at(1, k, m, 1), at(1, k, m, 2), at(-1, k, m, 2)])
      for (const o of s) push([at(k, m, o, 0), at(k, m, o, 1), at(k, m, o, 2)])
    }
  }
  return boxUv(faces(list), w * 3.1 + h * 1.7)
}

/** A stone of a round course: from `r0` to `r1`, `a0` to `a1`, standing on y = 0. Its upper edges are taken off. */
export function sector(r0: number, r1: number, a0: number, a1: number, h: number, bevel = 0.02, cuts = 1): THREE.BufferGeometry {
  const list: THREE.Vector3[][] = []
  const p = (r: number, a: number, y: number): THREE.Vector3 => V(Math.sin(a) * r, y, Math.cos(a) * r)
  const [i0, i1] = [r0 > 0 ? r0 + bevel : 0, r1 - bevel]
  const side = (a: number, dir: number): THREE.Vector3[] => {
    const e = dir * bevel
    const q = [p(r0, a, 0), p(r1, a, 0), p(r1, a, h - bevel), p(i1, a + e / r1, h), p(i0, a + e / Math.max(r0, 0.5), h), p(r0, a, h - bevel)]
    return dir > 0 ? q.reverse() : q
  }
  for (let i = 0; i < cuts; i++) {
    const a = a0 + ((a1 - a0) * i) / cuts
    const b = a0 + ((a1 - a0) * (i + 1)) / cuts
    const [ta, tb] = [i === 0 ? bevel : 0, i === cuts - 1 ? -bevel : 0]
    const inner = Math.max(r0, 0.5)
    list.push([p(i0, a + ta / inner, h), p(i1, a + ta / r1, h), p(i1, b + tb / r1, h), p(i0, b + tb / inner, h)])
    list.push([p(r1, a, 0), p(r1, b, 0), p(r1, b, h - bevel), p(r1, a, h - bevel)])
    list.push([p(r1, a, h - bevel), p(r1, b, h - bevel), p(i1, b + tb / r1, h), p(i1, a + ta / r1, h)])
    if (r0 > 0) list.push([p(r0, b, h - bevel), p(r0, a, h - bevel), p(i0, a + ta / inner, h), p(i0, b + tb / inner, h)])
  }
  list.push(side(a0, 1), side(a1, -1))
  return boxUv(faces(list), a0 * 5 + r0)
}

/** Turned work: `profile` is [radius, height] from the bottom up the outside. Smooth round, creased at its edges. */
export function lathe(profile: readonly (readonly [number, number])[], around: number, turn = 0): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const dir = profile.slice(1).map(([r, y], i) => {
    const [dr, dy] = [r - profile[i][0], y - profile[i][1]]
    const l = Math.hypot(dr, dy) || 1
    return [dy / l, -dr / l] as const
  })
  const wide = Math.max(1, Math.round(profile.reduce((m, q) => Math.max(m, q[0]), 0) * TAU * 0.6))
  let along = 0
  for (let i = 0; i < dir.length; i++) {
    const [p, q] = [profile[i], profile[i + 1]]
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const ease = (n: readonly [number, number], m: readonly [number, number] | undefined): [number, number] => {
      if (!m || n[0] * m[0] + n[1] * m[1] < 0.72) return [n[0], n[1]]
      const l = Math.hypot(n[0] + m[0], n[1] + m[1])
      return [(n[0] + m[0]) / l, (n[1] + m[1]) / l]
    }
    const ends = [ease(dir[i], dir[i - 1]), ease(dir[i], dir[i + 1])]
    const base = pos.length / 3
    ;[p, q].forEach(([r, y], e) => {
      for (let s = 0; s <= around; s++) {
        const a = (s / around) * TAU + turn
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r)
        nor.push(Math.sin(a) * ends[e][0], ends[e][1], Math.cos(a) * ends[e][0])
        uv.push((s / around) * wide * 1.67, along + e * len)
      }
    })
    const n = around + 1
    for (let s = 0; s < around; s++) idx.push(base + s, base + s + 1, base + n + s, base + s + 1, base + n + s + 1, base + n + s)
    along += len
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** A round bar along a curve, its texture running along it. */
export function bar(points: readonly THREE.Vector3[], radius: number, along = 12, around = 6, taper = 1): THREE.BufferGeometry {
  const curve = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3([...points])
  const g = new THREE.TubeGeometry(curve as THREE.Curve<THREE.Vector3>, along, radius, around)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  const len = curve.getLength()
  const mid = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    const t = uv.getX(i)
    if (taper !== 1) {
      curve.getPointAt(Math.min(1, t), mid)
      const k = 1 + (taper - 1) * t
      p.setXYZ(i, mid.x + (p.getX(i) - mid.x) * k, mid.y + (p.getY(i) - mid.y) * k, mid.z + (p.getZ(i) - mid.z) * k)
    }
    uv.setXY(i, t * len, uv.getY(i) * radius * TAU)
  }
  if (taper !== 1) g.computeVertexNormals()
  return g
}

/** A square beam from `a` to `b`, `w` wide; `plain`: with sharp edges. */
export function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, plain = false): THREE.BufferGeometry {
  const g = block(w, a.distanceTo(b), w, plain ? 0 : w * 0.12)
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())
  // the grain runs along it
  const uv = g.getAttribute('uv')
  const p = g.getAttribute('position')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getY(i), p.getX(i) + p.getZ(i) * 1.3)
  return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1)))
}

function hash(x: number, y: number, z: number, s: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(s, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth noise in space, -1..1. */
export function noise3(x: number, y: number, z: number, seed = 1): number {
  const [xi, yi, zi] = [Math.floor(x), Math.floor(y), Math.floor(z)]
  const e = (t: number): number => t * t * (3 - 2 * t)
  const [u, v, w] = [e(x - xi), e(y - yi), e(z - zi)]
  let sum = 0
  for (let i = 0; i < 8; i++) {
    const [a, b, c] = [i & 1, (i >> 1) & 1, i >> 2]
    sum += hash(xi + a, yi + b, zi + c, seed) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w)
  }
  return sum * 2 - 1
}

/** A quarried lump about `r` across its half, cut by flat splits. `face`: one clean side to +z, this far out. */
export function rock(rnd: Rng, r: number, detail = 3, face = 0): THREE.BufferGeometry {
  const seed = Math.floor(rnd() * 9999)
  const cuts = Array.from({ length: 13 }, () => {
    const n = V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize()
    return { n, d: r * (0.66 + rnd() * 0.24) }
  })
  if (face) cuts.push({ n: V(0, 0, 1), d: face })
  const g = mergeVertices(new THREE.IcosahedronGeometry(r, detail).deleteAttribute('uv').deleteAttribute('normal'))
  const p = g.getAttribute('position')
  const v = V(0, 0, 0)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    v.multiplyScalar(1 + 0.1 * noise3((v.x / r) * 2.5, (v.y / r) * 2.5, (v.z / r) * 2.5, seed))
    for (const c of cuts) {
      const over = v.dot(c.n) - c.d
      if (over > 0) v.addScaledVector(c.n, -over)
    }
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return boxUv(toCreasedNormals(g, 0.5), seed)
}

/** An ice crystal standing on y = 0: a six-sided prism with a slanted point. */
export function crystal(rnd: Rng, r: number, h: number, sides = 6): THREE.BufferGeometry {
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = ((i + rnd() * 0.5) / sides) * TAU
    return [Math.sin(a) * r, Math.cos(a) * r, 0.62 + rnd() * 0.2] as const
  })
  const tip = V((rnd() - 0.5) * r * 0.9, h, (rnd() - 0.5) * r * 0.9)
  const list: THREE.Vector3[][] = []
  ring.forEach(([x, z, k], i) => {
    const [X, Z, K] = ring[(i + 1) % sides]
    const [a, b, c, d] = [V(x * 0.72, 0, z * 0.72), V(X * 0.72, 0, Z * 0.72), V(X, h * K, Z), V(x, h * k, z)]
    list.push([a, b, c], [a, c, d], [d, c, tip])
  })
  return boxUv(faces(list), r * 7)
}

/**
 * A column of cut stone, four-sided with its corners taken off. `levels`, from the bottom: [height, half width, half
 * depth]. Its faces are cut into a mesh and dented a little; `break_` tears the bottom and the top.
 */
export function shaft(levels: readonly (readonly [number, number, number])[], seed: number, dent = 0.03, torn: [number, number] = [0, 0]): THREE.BufferGeometry {
  const rows: THREE.Vector3[][] = []
  const per = 7
  levels.forEach(([y, hx, hz], l) => {
    const c = Math.min(hx, hz) * 0.16
    const ring: THREE.Vector3[] = []
    const run: [number, number][] = [[-hx + c, hz], [hx - c, hz], [hx, hz - c], [hx, -hz + c], [hx - c, -hz], [-hx + c, -hz], [-hx, -hz + c], [-hx, hz - c]]
    for (let e = 0; e < 8; e++) {
      const [a, b] = [run[e], run[(e + 1) % 8]]
      const n = e % 2 ? 1 : per
      for (let i = 0; i < n; i++) ring.push(V(a[0] + ((b[0] - a[0]) * i) / n, y, a[1] + ((b[1] - a[1]) * i) / n))
    }
    for (const v of ring) {
      const k = noise3(v.x * 1.9, v.y * 1.9, v.z * 1.9, seed) * dent + Math.min(0, noise3(v.x * 4.3, v.y * 3.1, v.z * 4.3, seed + 1) + 0.35) * dent * 1.4
      const m = Math.hypot(v.x, v.z)
      v.x += (v.x / m) * k
      v.z += (v.z / m) * k
      const t = l === 0 ? torn[0] : l === levels.length - 1 ? torn[1] : 0
      if (t) v.y += noise3(v.x * 2.1, seed, v.z * 2.1, seed + 2) * t
    }
    rows.push(ring)
  })
  const list: THREE.Vector3[][] = []
  const n = rows[0].length
  for (let l = 0; l < rows.length - 1; l++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    list.push([rows[l][i], rows[l][j], rows[l + 1][j], rows[l + 1][i]])
  }
  // the two ends, each to a point a little off its middle
  const cap = (ring: THREE.Vector3[], up: boolean, t: number): void => {
    const m = ring.reduce((q, v) => q.add(v), V(0, 0, 0)).multiplyScalar(1 / n)
    if (t) m.y += t * (up ? 0.5 : -0.5)
    ring.forEach((v, i) => list.push(up ? [v, ring[(i + 1) % n], m] : [ring[(i + 1) % n], v, m]))
  }
  cap(rows[0], false, torn[0])
  cap(rows[rows.length - 1], true, torn[1])
  return boxUv(toCreasedNormals(faces(list), 0.45), seed)
}

/** A made-up sign of straight cuts, `size` high, in the plane z = 0 looking to +z; the strokes stand `deep` proud. */
export function glyph(rnd: Rng, size: number, deep = 0.02): THREE.BufferGeometry {
  const w = size * 0.075
  const strokes: THREE.BufferGeometry[] = []
  const line = (x0: number, y0: number, x1: number, y1: number): void => {
    const g = new THREE.BoxGeometry(w, Math.hypot(x1 - x0, y1 - y0) + w * 0.8, deep)
    g.rotateZ(-Math.atan2(x1 - x0, y1 - y0)).translate((x0 + x1) / 2, (y0 + y1) / 2, deep / 2)
    strokes.push(g)
  }
  const [h, x] = [size / 2, size * 0.27]
  const stem = rnd() < 0.5 ? 0 : -x
  line(stem, -h, stem, h)
  const marks = 2 + Math.floor(rnd() * 2)
  for (let i = 0; i < marks; i++) {
    const y = -h + (size * (i + 0.6)) / marks
    const side = stem === 0 ? (rnd() < 0.5 ? -1 : 1) : 1
    const to = stem + side * x * (stem ? 2 : 1)
    line(stem, y, to, y + size * (0.12 + rnd() * 0.16))
    if (rnd() < 0.45) line(to, y + size * 0.14, to, y - size * 0.14)
  }
  return mergeGeometries(strokes)
}

/**
 * A sail between three corners, bellied by the wind to `belly` metres. uv: along the spar and out from it, 0..1 — the
 * cloth's shader reads from them how loose it hangs.
 */
export function sail(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, belly: number, cuts: number): THREE.BufferGeometry {
  const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const v = V(0, 0, 0)
  for (let i = 0; i <= cuts; i++) {
    for (let j = 0; j <= cuts; j++) {
      const [s, t] = [i / cuts, j / cuts]
      // s along the spar a-b; t from it to the corner c
      v.copy(a).lerp(b, s).lerp(c, t * 0.985)
      const free = Math.sin(Math.PI * Math.min(1, t * 1.02)) * (0.35 + 0.65 * Math.sin(Math.PI * s))
      // the edges that no spar holds are cut hollow
      v.addScaledVector(n, belly * free)
      pos.push(v.x, v.y, v.z)
      uv.push(s, t)
    }
  }
  const w = cuts + 1
  for (let i = 0; i < cuts; i++) for (let j = 0; j < cuts; j++) {
    const q = i * w + j
    idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Where the links of a chain hang between two points, `sag` metres deep in its middle, each turned to the next. */
export function chainLinks(a: THREE.Vector3, b: THREE.Vector3, sag: number, pitch: number): THREE.Matrix4[] {
  const at = (t: number, out: THREE.Vector3): THREE.Vector3 => {
    out.copy(a).lerp(b, t)
    out.y -= sag * 4 * t * (1 - t)
    return out
  }
  const n = Math.max(2, Math.round((a.distanceTo(b) + (8 * sag * sag) / (3 * a.distanceTo(b))) / pitch))
  const [p, q, d] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]
  return Array.from({ length: n }, (_, i) => {
    at(i / n, p)
    at((i + 1) / n, q)
    d.subVectors(q, p).normalize()
    const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)
    turn.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), i % 2 ? Math.PI / 2 : 0))
    return new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), turn, V(1, 1, 1))
  })
}

/** One link, for chains with this `pitch`. */
export function chainLink(pitch: number, round: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(pitch * 0.38, pitch * 0.1, round > 8 ? 5 : 4, round).scale(0.82, 1.72, 1)
  g.computeVertexNormals()
  return g
}

/** Collects parts by material and turns them into one mesh each. */
export class Kit<M extends string> {
  private readonly parts = new Map<M, THREE.BufferGeometry[]>()

  add(mat: M, g: THREE.BufferGeometry, m?: THREE.Matrix4): void {
    if (m) g.applyMatrix4(m)
    if (!g.getAttribute('color')) tint(g, 0xffffff)
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
    if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i))
    const list = this.parts.get(mat)
    if (list) list.push(g)
    else this.parts.set(mat, [g])
  }

  /** The meshes, added to `into`. */
  build(into: THREE.Object3D, materials: Readonly<Record<M, THREE.Material>>, shadows: boolean, castless: readonly M[] = []): void {
    for (const [name, list] of this.parts) {
      const g = mergeGeometries(list)
      for (const old of list) old.dispose()
      const mesh = new THREE.Mesh(g, materials[name])
      mesh.name = name
      mesh.castShadow = shadows && !castless.includes(name)
      mesh.receiveShadow = shadows
      into.add(mesh)
    }
    this.parts.clear()
  }
}

/** A place and a turn about y, for `Kit.add`. */
export function put(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, scale = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), V(scale, scale, scale))
}

/** `r` metres out at `a`, `y` up. */
export function around(r: number, a: number, y = 0): THREE.Vector3 {
  return V(Math.sin(a) * r, y, Math.cos(a) * r)
}

/** Round paving from `r0` to `r1`: courses of stones about `size` long, each a shade of its own. */
export function paving<M extends string>(kit: Kit<M>, mat: M, rnd: Rng, r0: number, r1: number, courses: number, size: number, tone: number, h = 0.05): void {
  const c = new THREE.Color()
  for (let i = 0; i < courses; i++) {
    const [a, b] = [r0 + ((r1 - r0) * i) / courses, r0 + ((r1 - r0) * (i + 1)) / courses]
    const n = Math.max(6, Math.round((((a + b) / 2) * TAU) / size))
    const turn = rnd() * TAU
    for (let k = 0; k < n; k++) {
      const g = sector(a + 0.012, b - 0.012, turn + (k / n) * TAU + 0.012 / b, turn + ((k + 1) / n) * TAU - 0.012 / b, h + rnd() * 0.012, 0.018)
      kit.add(mat, tint(g, c.set(tone).multiplyScalar(0.8 + rnd() * 0.32), 0.45, 0, h * 0.8))
    }
  }
}
