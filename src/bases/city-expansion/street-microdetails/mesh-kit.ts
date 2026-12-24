// Builds one prop's geometry out of chamfered blocks, turned shapes, tubes, sheets and lumps, all in one buffer.
import * as THREE from 'three'
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { layerOf } from './material.ts'
import { TILE_M, type Surface } from './surfaces.ts'

export type V3 = readonly [x: number, y: number, z: number]

export interface Paint {
  s: Surface
  /** 0xrrggbb, laid over the surface. */
  c: number
  glow?: number
  /** Metres the wind moves a point (in the prop's own frame). Below 0 swings as a weight on a line, above 0 waves as cloth. */
  sway?: (x: number, y: number, z: number) => number
  /** Frost, moss, ash or dust: 0 none, about 0.5 a dusting, 1 thick. */
  weather?: number
  /** Metres to a tile, in place of the surface's own. */
  tile?: number
  /** One tile over each face, for carvings. */
  fit?: boolean
}

const UP = new THREE.Vector3(0, 1, 0)

export class MeshKit {
  readonly rng: Rng
  /** The full model; without it, the one for far off. */
  readonly near: boolean
  private readonly faction: FactionId
  private readonly pos: number[] = []
  private readonly nrm: number[] = []
  private readonly uvs: number[] = []
  private readonly col: number[] = []
  private readonly fx: number[] = []
  private readonly index: number[] = []
  private m = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly n = new THREE.Vector3()
  private readonly colors = new Map<number, THREE.Color>()

  constructor(faction: FactionId, seed: number, near: boolean) {
    this.faction = faction
    this.rng = makeRng(seed)
    this.near = near
  }

  between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rng()
  }

  /** The fuller number near by, the smaller one far off. */
  lod(near: number, far: number): number {
    return this.near ? near : far
  }

  /** Draw in a frame of its own: moved, then turned (radians, about y, then x, then z). */
  at(x: number, y: number, z: number, draw: () => void, ry = 0, rx = 0, rz = 0): void {
    const was = this.m
    this.m = was.clone()
      .multiply(new THREE.Matrix4().makeTranslation(x, y, z))
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')))
    draw()
    this.m = was
  }

  private vert(p: V3, n: V3, u: number, v: number, a: Paint): number {
    const q = this.p.set(p[0], p[1], p[2]).applyMatrix4(this.m)
    const m = this.n.set(n[0], n[1], n[2]).transformDirection(this.m)
    let c = this.colors.get(a.c)
    if (!c) this.colors.set(a.c, (c = new THREE.Color(a.c)))
    // Dirt and shade where a thing meets the ground.
    const g = m.y < 0.7 && !a.glow ? 0.62 + 0.38 * THREE.MathUtils.smoothstep(q.y, 0, 0.32) : 1
    this.pos.push(q.x, q.y, q.z)
    this.nrm.push(m.x, m.y, m.z)
    this.uvs.push(u, v)
    this.col.push(c.r * g, c.g * g, c.b * g)
    this.fx.push(layerOf(this.faction, a.s), a.glow ?? 0, a.sway ? a.sway(q.x, q.y, q.z) : 0, a.weather ?? 0)
    return this.pos.length / 3 - 1
  }

  /** Turned over if need be, so its front is the side `n` points to. */
  private tri(a: number, b: number, c: number): void {
    const P = this.pos, N = this.nrm
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2]
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    if (nx * nx + ny * ny + nz * nz < 1e-14) return
    const k = nx * (N[a * 3] + N[b * 3] + N[c * 3]) + ny * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + nz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2])
    if (k >= 0) this.index.push(a, b, c)
    else this.index.push(a, c, b)
  }

  /** A flat four-sided face; `v` of the surface runs from the first corner to the last. */
  quad(a: V3, b: V3, c: V3, d: V3, paint: Paint, normal?: V3): void {
    const len = (p: V3, q: V3): number => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
    let n = normal
    if (!n) {
      const e = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize()
      n = [e.x, e.y, e.z]
    }
    const t = paint.tile ?? TILE_M[paint.s]
    const [w, h] = paint.fit ? [1, 1] : [Math.max(len(a, b), len(d, c)) / t, Math.max(len(a, d), len(b, c)) / t]
    // Each face begins somewhere else on the surface, so no two blocks are alike.
    const [u0, v0] = paint.fit ? [0, 0] : [this.rng(), this.rng()]
    const i = [this.vert(a, n, u0, v0, paint), this.vert(b, n, u0 + w, v0, paint), this.vert(c, n, u0 + w, v0 + h, paint), this.vert(d, n, u0, v0 + h, paint)]
    this.tri(i[0], i[1], i[2])
    this.tri(i[0], i[2], i[3])
  }

  /** A block standing on y = 0 round the middle, its edges taken off by `bevel` (near only). `top` narrows it upward. */
  box(w: number, h: number, d: number, paint: Paint, o: { bevel?: number; top?: number; y?: number; front?: Paint } = {}): void {
    const b = this.near ? Math.min(o.bevel ?? 0.015, w / 3, h / 3, d / 3) : 0
    const y0 = o.y ?? 0, k = o.top ?? 1
    const half: V3 = [w / 2, h / 2, d / 2]
    // A corner of the block: signs, and on which face it lies (its other two sides are the ones cut back).
    const at = (s: V3, face: number): V3 => {
      const q = [0, 1, 2].map((i) => s[i] * (half[i] - (i === face ? 0 : b)))
      const t = (q[1] + half[1]) / h
      const f = 1 + (k - 1) * t
      return [q[0] * f, y0 + q[1] + half[1], q[2] * f]
    }
    const signs = [-1, 1]
    const longest = half.indexOf(Math.max(...half))
    for (let f = 0; f < 3; f++) {
      let [i, j] = [(f + 1) % 3, (f + 2) % 3]
      // Grain runs along v, so v goes along the block; on carved fronts v is always up.
      if (longest === i) [i, j] = [j, i]
      if (o.front && f !== 1) { i = f === 0 ? 2 : 0; j = 1 }
      for (const s of signs) {
        const c = (si: number, sj: number): V3 => {
          const v = [0, 0, 0]
          v[f] = s; v[i] = si; v[j] = sj
          return at(v as unknown as V3, f)
        }
        const n = [0, 0, 0]
        n[f] = s
        if (f !== 1 && k !== 1) n[1] = (half[f] * (1 - k)) / h
        const l = Math.hypot(n[0], n[1], n[2])
        const flip = o.front && ((f === 2) !== (s > 0)) ? -1 : 1
        this.quad(c(-flip, -1), c(flip, -1), c(flip, 1), c(-flip, 1), o.front && f !== 1 ? o.front : paint, [n[0] / l, n[1] / l, n[2] / l])
      }
    }
    if (b <= 0) return
    const R = Math.SQRT1_2
    for (let e = 0; e < 3; e++) {
      const i = (e + 1) % 3, j = (e + 2) % 3
      for (const si of signs) {
        for (const sj of signs) {
          const c = (se: number, face: number): V3 => {
            const v = [0, 0, 0]
            v[e] = se; v[i] = si; v[j] = sj
            return at(v as unknown as V3, face)
          }
          const n = [0, 0, 0]
          n[i] = si * R; n[j] = sj * R
          this.quad(c(-1, i), c(-1, j), c(1, j), c(1, i), paint, n as unknown as V3)
        }
      }
    }
    const r3 = 1 / Math.sqrt(3)
    for (const x of signs) for (const y of signs) for (const z of signs) {
      const n: V3 = [x * r3, y * r3, z * r3], s: V3 = [x, y, z]
      const v = [0, 1, 2].map((f) => this.vert(at(s, f), n, 0.1 * f, 0.1 * (f % 2), paint))
      this.tri(v[0], v[1], v[2])
    }
  }

  /**
   * Turned about y: `profile` is [radius, height] pairs from the bottom (outside) up. `flat`: it has `seg` flat sides
   * (4, 6, 8 ...), the first one facing +z, and the radius is to the middle of a side.
   */
  turned(profile: readonly (readonly [r: number, y: number])[], seg: number, paint: Paint, flat = false): void {
    const slope = profile.slice(1).map((q, i) => {
      const dr = q[0] - profile[i][0], dy = q[1] - profile[i][1]
      const l = Math.hypot(dr, dy) || 1
      return [dy / l, -dr / l] as const
    })
    const grow = flat ? 1 / Math.cos(Math.PI / seg) : 1
    const t = paint.tile ?? TILE_M[paint.s]
    let v0 = this.rng()
    const u0 = paint.fit ? 0 : this.rng()
    slope.forEach((n, i) => {
      const a = profile[i], b = profile[i + 1]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < 1e-5) return
      // Rounds off where the line bends gently, stays sharp at a real edge.
      const soft = (other: readonly [number, number] | undefined): readonly [number, number] => {
        if (!other || other[0] * n[0] + other[1] * n[1] < 0.72) return n
        const x = other[0] + n[0], y = other[1] + n[1], l = Math.hypot(x, y)
        return [x / l, y / l]
      }
      const na = soft(slope[i - 1]), nb = soft(slope[i + 1])
      const v1 = v0 + (paint.fit ? 1 : len / t)
      if (paint.fit) v0 = 0
      const reps = Math.max(1, Math.round((Math.PI * (a[0] + b[0])) / t))
      const ring = (k: number, side: number): number[] => {
        const ang = (k / seg) * Math.PI * 2 + (flat ? -Math.PI / seg : 0)
        const na2 = flat ? ((side + 0.5) / seg) * Math.PI * 2 - Math.PI / seg : ang
        const s = Math.sin(ang), c = Math.cos(ang), ns = Math.sin(na2), nc = Math.cos(na2)
        const u = paint.fit ? k - side : u0 + (k / seg) * reps
        return [
          this.vert([a[0] * grow * s, a[1], a[0] * grow * c], [na[0] * ns, na[1], na[0] * nc], u, v0, paint),
          this.vert([b[0] * grow * s, b[1], b[0] * grow * c], [nb[0] * ns, nb[1], nb[0] * nc], u, paint.fit ? 1 : v1, paint),
        ]
      }
      let last = ring(0, 0)
      for (let k = 0; k < seg; k++) {
        const next = ring(k + 1, k)
        this.tri(last[0], next[0], next[1])
        this.tri(last[0], next[1], last[1])
        last = flat && k + 1 < seg ? ring(k + 1, k + 1) : next
      }
      v0 = v1
    })
  }

  /** A round bar through points. `shut`: the last joins the first. `r` may change along it (0..1). */
  tube(points: readonly V3[], r: number | ((t: number) => number), seg: number, paint: Paint, shut = false): void {
    const pts = points.map((p) => new THREE.Vector3(...p))
    const n = pts.length
    const count = shut ? n + 1 : n
    const t = paint.tile ?? TILE_M[paint.s]
    const side = new THREE.Vector3(), dir = new THREE.Vector3(), out = new THREE.Vector3()
    let v = this.rng(), prev: number[] = []
    for (let i = 0; i < count; i++) {
      const here = pts[i % n]
      const a = shut ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)], b = shut ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)]
      dir.subVectors(b, a).normalize()
      if (i === 0) side.crossVectors(Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP, dir).normalize()
      else {
        v += here.distanceTo(pts[(i - 1) % n]) / t
        side.addScaledVector(dir, -side.dot(dir)).normalize()
      }
      const rr = typeof r === 'number' ? r : r(i / (count - 1))
      const reps = Math.max(1, Math.round((Math.PI * 2 * (typeof r === 'number' ? r : r(0))) / t))
      const ring: number[] = []
      for (let k = 0; k <= seg; k++) {
        const ang = (k / seg) * Math.PI * 2
        out.copy(side).multiplyScalar(Math.cos(ang)).addScaledVector(dir.clone().cross(side), Math.sin(ang))
        ring.push(this.vert([here.x + out.x * rr, here.y + out.y * rr, here.z + out.z * rr], [out.x, out.y, out.z], (k / seg) * reps, v, paint))
      }
      for (let k = 0; k < seg && prev.length; k++) {
        this.tri(prev[k], prev[k + 1], ring[k + 1])
        this.tri(prev[k], ring[k + 1], ring[k])
      }
      prev = ring
    }
  }

  /** A sheet seen from both sides: `shape(u, v)` for u and v from 0 to 1. */
  sheet(shape: (u: number, v: number) => V3, nu: number, nv: number, paint: Paint): void {
    const e = 0.004
    const a = new THREE.Vector3(), b = new THREE.Vector3(), t = paint.tile ?? TILE_M[paint.s]
    const p0 = shape(0, 0), pu = shape(1, 0), pv = shape(0, 1)
    const w = paint.fit ? 1 : Math.hypot(pu[0] - p0[0], pu[1] - p0[1], pu[2] - p0[2]) / t
    const h = paint.fit ? 1 : Math.hypot(pv[0] - p0[0], pv[1] - p0[1], pv[2] - p0[2]) / t
    for (const face of [1, -1]) {
      const ids: number[] = []
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const u = i / nu, v = j / nv
          const u1 = Math.min(1, u + e), u2 = Math.max(0, u - e), v1 = Math.min(1, v + e), v2 = Math.max(0, v - e)
          const x1 = shape(u1, v), x2 = shape(u2, v), y1 = shape(u, v1), y2 = shape(u, v2)
          a.set(x1[0] - x2[0], x1[1] - x2[1], x1[2] - x2[2])
          b.set(y1[0] - y2[0], y1[1] - y2[1], y1[2] - y2[2])
          a.cross(b).normalize().multiplyScalar(face)
          ids.push(this.vert(shape(u, v), [a.x, a.y, a.z], u * w, v * h, paint))
        }
      }
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const q = j * (nu + 1) + i
          this.tri(ids[q], ids[q + 1], ids[q + nu + 2])
          this.tri(ids[q], ids[q + nu + 2], ids[q + nu + 1])
        }
      }
    }
  }

  /** An uneven lump round the middle. `dome`: only its upper half. */
  lump(rx: number, ry: number, rz: number, seg: number, paint: Paint, rough = 0.18, dome = false): void {
    const rows = Math.max(2, Math.round(dome ? seg / 3 : seg / 2))
    const t = paint.tile ?? TILE_M[paint.s]
    const u0 = this.rng(), v0 = this.rng()
    const ids: number[][] = []
    const cap = this.rng
    const bump: number[][] = Array.from({ length: rows + 1 }, () => Array.from({ length: seg }, () => 1 - rough + cap() * rough))
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows) * (dome ? Math.PI / 2 : Math.PI)
      const y = Math.cos(a), s = Math.sin(a)
      ids.push([])
      for (let i = 0; i <= seg; i++) {
        const b = (i / seg) * Math.PI * 2, k = j === 0 || (!dome && j === rows) ? 1 - rough / 2 : bump[j][i % seg]
        const x = s * Math.cos(b), z = s * Math.sin(b)
        const l = Math.hypot(x / rx, y / ry, z / rz)
        ids[j].push(this.vert([x * rx * k, y * ry * k, z * rz * k], [x / rx / l, y / ry / l, z / rz / l], u0 + (b * rx) / t, v0 + (a * ry) / t, paint))
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
      this.tri(ids[j][i], ids[j][i + 1], ids[j + 1][i + 1])
      this.tri(ids[j][i], ids[j + 1][i + 1], ids[j + 1][i])
    }
  }

  /** A chain hung between two points: real links near by, a thin bar far off. */
  chain(a: V3, b: V3, sag: number, size: number, paint: Paint): void {
    const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]
    if (!this.near) {
      this.tube([0, 0.25, 0.5, 0.75, 1].map(at), size * 0.3, 3, paint)
      return
    }
    let len = 0
    for (let i = 0; i < 16; i++) { const p = at(i / 16), q = at((i + 1) / 16); len += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) }
    const n = Math.max(1, Math.round(len / (size * 1.55)))
    for (let i = 0; i < n; i++) {
      const p = at(i / n), q = at((i + 1) / n), mid = at((i + 0.5) / n)
      const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize()
      const s = new THREE.Vector3().crossVectors(Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP, d).normalize()
      if (i % 2) s.cross(d)
      const l = size, w = size * 0.42
      this.tube(Array.from({ length: 8 }, (_, k): V3 => {
        const g = (k / 8) * Math.PI * 2 + Math.PI / 8, x = Math.cos(g) * l, y = Math.sin(g) * w
        return [mid[0] + d.x * x + s.x * y, mid[1] + d.y * x + s.y * y, mid[2] + d.z * x + s.z * y]
      }), size * 0.17, 4, paint, true)
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4))
    g.setIndex(this.index)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
