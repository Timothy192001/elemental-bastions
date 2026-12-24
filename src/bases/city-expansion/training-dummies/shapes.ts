// Small shapes with real proportions and softened edges, gathered into one geometry whose corners say which layer of the
// yard's material they are. Texture coordinates are in metres, so grain and weave have one size everywhere.
import * as THREE from 'three'
import { LAYER, TILE, type LayerId } from './surfaces.ts'

export type V3 = readonly [number, number, number]

export interface Look {
  layer: LayerId
  /** 0xrrggbb over the layer's own colour. */
  tint?: number
  /** Brightness. */
  k?: number
}

const _c = new THREE.Color()

/** A growing pile of triangles. */
export class Shapes {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly col: number[] = []
  private readonly lay: number[] = []
  private readonly idx: number[] = []
  private readonly detail: number
  private m = new THREE.Matrix4()
  private readonly nm = new THREE.Matrix3()
  private readonly v = new THREE.Vector3()

  /** Below 1: rounder things get fewer sides, for phones. */
  constructor(detail = 1) {
    this.detail = detail
  }

  private fewer(n: number, least: number): number {
    return n <= least ? n : Math.max(least, Math.round(n * this.detail))
  }

  /** Where on the picture the next shapes begin (m): neighbours cut from one block need not look alike. */
  slip: readonly [number, number] = [0, 0]

  get triangles(): number {
    return this.idx.length / 3
  }

  /** Everything added in `fill` is placed by this, inside whatever placing is on already. */
  at(x: number, y: number, z: number, rot: V3, fill: () => void, scale: V3 = [1, 1, 1]): void {
    const before = this.m
    const own = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')),
      new THREE.Vector3(...scale),
    )
    this.m = before.clone().multiply(own)
    this.nm.getNormalMatrix(this.m)
    fill()
    this.m = before
    this.nm.getNormalMatrix(before)
  }

  /** One corner; `u`, `v` in metres. Returns its number. */
  corner(p: V3, n: V3, u: number, v: number, look: Look, k = 1): number {
    this.v.set(p[0], p[1], p[2]).applyMatrix4(this.m)
    this.pos.push(this.v.x, this.v.y, this.v.z)
    this.v.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize()
    this.nor.push(this.v.x, this.v.y, this.v.z)
    const t = TILE[look.layer]
    this.uv.push((u + this.slip[0]) / t, (v + this.slip[1]) / t)
    _c.setHex(look.tint ?? 0xffffff).multiplyScalar((look.k ?? 1) * k)
    this.col.push(_c.r, _c.g, _c.b)
    this.lay.push(LAYER[look.layer])
    return this.lay.length - 1
  }

  face(a: number, b: number, c: number): void {
    this.idx.push(a, b, c)
  }

  /** A grid of corners from `f(i, j)`, `nu` by `nv` steps, with normals from the surface itself. */
  sheet(nu: number, nv: number, f: (s: number, t: number) => V3, lenU: number, lenV: number, look: Look | ((s: number, t: number) => Look), shade?: (s: number, t: number) => number, flip = false): void {
    nu = this.fewer(nu, 5)
    nv = this.fewer(nv, 4)
    const first = this.lay.length
    const e = 1e-3
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const s = i / nu
        const t = j / nv
        const p = f(s, t)
        // (one-sided at the ends, so a sheet that is not closed keeps its edge's own slope)
        const s0 = f(Math.max(0, s - e), t)
        const s1 = f(Math.min(1, s + e), t)
        const t0 = f(s, Math.max(0, t - e))
        const t1 = f(s, Math.min(1, t + e))
        const ax = s1[0] - s0[0]
        const ay = s1[1] - s0[1]
        const az = s1[2] - s0[2]
        const bx = t1[0] - t0[0]
        const by = t1[1] - t0[1]
        const bz = t1[2] - t0[2]
        let nx = ay * bz - az * by
        let ny = az * bx - ax * bz
        let nz = ax * by - ay * bx
        const l = Math.hypot(nx, ny, nz)
        if (l < 1e-12) {
          // (a pole: straight on along the axis)
          nx = 0
          ny = t < 0.5 ? -1 : 1
          nz = 0
        }
        const k = (l < 1e-12 ? 1 : 1 / l) * (flip && l >= 1e-12 ? -1 : 1)
        this.corner(p, [nx * k, ny * k, nz * k], s * lenU, t * lenV, typeof look === 'function' ? look(s, t) : look, shade ? shade(s, t) : 1)
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = first + j * (nu + 1) + i
        const b = a + 1
        const c = a + nu + 1
        const d = c + 1
        if (flip) {
          this.face(a, c, b)
          this.face(b, c, d)
        } else {
          this.face(a, b, c)
          this.face(b, d, c)
        }
      }
    }
  }

  /** Turned about y: `profile` is [radius, height] from the bottom up. `out` bends the radius by angle and height. */
  lathe(profile: readonly (readonly [number, number])[], sides: number, look: Look, o: { sx?: number; sz?: number; out?: (a: number, y: number) => number; shade?: (s: number, t: number) => number; rings?: number } = {}): void {
    const curve = profile.length > 2 ? new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal') : null
    const p = new THREE.Vector3()
    let len = 0
    let most = 0
    profile.forEach(([r, y], i) => {
      most = Math.max(most, r)
      if (i > 0) len += Math.hypot(r - profile[i - 1][0], y - profile[i - 1][1])
    })
    const f = (s: number, t: number): V3 => {
      const a = -s * Math.PI * 2
      if (curve) curve.getPoint(t, p)
      else p.set(profile[0][0] + (profile[1][0] - profile[0][0]) * t, profile[0][1] + (profile[1][1] - profile[0][1]) * t, 0)
      const r = Math.max(0, p.x) * (o.out ? o.out(a, p.y) : 1)
      return [Math.sin(a) * r * (o.sx ?? 1), p.y, Math.cos(a) * r * (o.sz ?? 1)]
    }
    // (whole tiles round it, or the picture would break where the ends meet)
    const round = Math.max(1, Math.round((most * Math.PI * 2) / TILE[look.layer])) * TILE[look.layer]
    this.sheet(sides, o.rings ?? (curve ? (profile.length - 1) * 3 : 1), f, round, len, look, o.shade, true)
  }

  /** A round bar along a path; `radius` may change along it. Straight grain and strands run along the bar. */
  bar(path: readonly V3[], radius: number | ((t: number) => number), sides: number, look: Look, o: { steps?: number; caps?: boolean; shade?: (s: number, t: number) => number } = {}): void {
    sides = this.fewer(sides, 4)
    const pts = path.map((p) => new THREE.Vector3(...p))
    const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : new THREE.LineCurve3(pts[0], pts[1])
    const steps = this.fewer(o.steps ?? (pts.length > 2 ? (pts.length - 1) * 4 : 1), 4)
    const frames = pts.length > 2 ? curve.computeFrenetFrames(steps, false) : null
    const dir = pts[1].clone().sub(pts[0]).normalize()
    const n0 = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(dir).normalize() : new THREE.Vector3(1, 0, 0).cross(dir).normalize()
    const b0 = dir.clone().cross(n0)
    const len = curve.getLength()
    const rad = typeof radius === 'function' ? radius : () => radius
    const first = this.lay.length
    const p = new THREE.Vector3()
    const round = Math.max(1, Math.round((rad(0.5) * Math.PI * 2) / TILE[look.layer])) * TILE[look.layer]
    for (let j = 0; j <= steps; j++) {
      const t = j / steps
      curve.getPointAt(t, p)
      const n = frames ? frames.normals[j] : n0
      const b = frames ? frames.binormals[j] : b0
      const r = rad(t)
      const slope = ((rad(Math.min(1, t + 0.01)) - rad(Math.max(0, t - 0.01))) / 0.02) / Math.max(len, 1e-6)
      const tan = frames ? frames.tangents[j] : dir
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2
        const c = Math.cos(a)
        const s = Math.sin(a)
        const nx = n.x * c + b.x * s
        const ny = n.y * c + b.y * s
        const nz = n.z * c + b.z * s
        this.corner([p.x + nx * r, p.y + ny * r, p.z + nz * r], [nx - tan.x * slope, ny - tan.y * slope, nz - tan.z * slope], (i / sides) * round, t * len, look, o.shade ? o.shade(i / sides, t) : 1)
      }
    }
    for (let j = 0; j < steps; j++) {
      for (let i = 0; i < sides; i++) {
        const a = first + j * (sides + 1) + i
        this.face(a, a + 1, a + sides + 1)
        this.face(a + 1, a + sides + 2, a + sides + 1)
      }
    }
    if (o.caps === false) return
    for (const end of [0, 1]) {
      const j = end * steps
      curve.getPointAt(end, p)
      const t = frames ? frames.tangents[j] : dir
      const k = end ? 1 : -1
      const n: V3 = [t.x * k, t.y * k, t.z * k]
      const mid = this.corner([p.x, p.y, p.z], n, 0, 0, look, 0.8)
      const ring: number[] = []
      for (let i = 0; i <= sides; i++) {
        const q = (first + j * (sides + 1) + i) * 3
        // (already placed: taken back out by writing it straight in)
        ring.push(this.lay.length)
        this.pos.push(this.pos[q], this.pos[q + 1], this.pos[q + 2])
        this.nor.push(this.nor[mid * 3], this.nor[mid * 3 + 1], this.nor[mid * 3 + 2])
        const a = (i / sides) * Math.PI * 2
        const r = rad(end) / TILE[look.layer]
        this.uv.push(Math.cos(a) * r, Math.sin(a) * r)
        this.col.push(this.col[mid * 3], this.col[mid * 3 + 1], this.col[mid * 3 + 2])
        this.lay.push(LAYER[look.layer])
      }
      for (let i = 0; i < sides; i++) {
        if (end) this.face(mid, ring[i], ring[i + 1])
        else this.face(mid, ring[i + 1], ring[i])
      }
    }
  }

  /** A squared timber or block, `w` by `h` by `d` about the middle, its edges planed off; grain along the longest side. */
  block(w: number, h: number, d: number, look: Look, edge = Math.min(w, h, d) * 0.12): void {
    const half: V3 = [w / 2, h / 2, d / 2]
    const e = Math.min(edge, Math.min(...half) * 0.9)
    const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2
    const shift = this.lay.length * 0.0137
    // the six sides, then the twelve planed edges and eight cut corners
    const id: number[] = []
    for (let axis = 0; axis < 3; axis++) {
      const a = (axis + 1) % 3
      const b = (axis + 2) % 3
      for (const s of [-1, 1]) {
        for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = [0, 0, 0]
          p[axis] = s * half[axis]
          p[a] = q[0] * (half[a] - e)
          p[b] = q[1] * (half[b] - e)
          const n = [0, 0, 0]
          n[axis] = s
          // (v goes with the grain)
          const along = a === long ? p[a] : p[b]
          const across = a === long ? p[b] : p[a]
          id.push(this.corner(p as unknown as V3, n as unknown as V3, across + shift, along + shift * 1.7, look))
        }
        const k = id.length - 4
        if (s > 0) {
          this.face(id[k], id[k + 1], id[k + 2])
          this.face(id[k], id[k + 2], id[k + 3])
        } else {
          this.face(id[k], id[k + 2], id[k + 1])
          this.face(id[k], id[k + 3], id[k + 2])
        }
      }
    }
    // corner of a side: axis, sign, and the signs of the other two
    const cornerOf = (axis: number, sg: V3): number => {
      const a = sg[(axis + 1) % 3]
      const b = sg[(axis + 2) % 3]
      const q = a < 0 ? (b < 0 ? 0 : 3) : b < 0 ? 1 : 2
      return id[axis * 8 + (sg[axis] > 0 ? 4 : 0) + q]
    }
    const tri = (a: number, b: number, c: number, out: V3): void => {
      const P = (i: number): THREE.Vector3 => new THREE.Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])
      const n = P(b).sub(P(a)).cross(P(c).sub(P(a)))
      const o = new THREE.Vector3(...out).applyMatrix3(this.nm)
      if (n.dot(o) >= 0) this.face(a, b, c)
      else this.face(a, c, b)
    }
    for (let axis = 0; axis < 3; axis++) {
      const a = (axis + 1) % 3
      const b = (axis + 2) % 3
      for (const sa of [-1, 1]) {
        for (const sb of [-1, 1]) {
          const lo = [0, 0, 0]
          lo[axis] = -1
          lo[a] = sa
          lo[b] = sb
          const hi = [...lo]
          hi[axis] = 1
          const out = [...lo]
          out[axis] = 0
          const L = lo as unknown as V3
          const H = hi as unknown as V3
          const O = out as unknown as V3
          tri(cornerOf(a, L), cornerOf(a, H), cornerOf(b, L), O)
          tri(cornerOf(a, H), cornerOf(b, H), cornerOf(b, L), O)
        }
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(cornerOf(0, [x, y, z]), cornerOf(1, [x, y, z]), cornerOf(2, [x, y, z]), [x, y, z])
  }

  /** A flat round face looking along +z, in bands: `rings` is [outer radius, look] from the middle out. */
  target(rings: readonly (readonly [number, Look])[], sides: number, z: number, dome: number): void {
    let from = 0
    const most = rings[rings.length - 1][0]
    const lift = (r: number): number => z + dome * (1 - (r / most) ** 2)
    for (const [to, look] of rings) {
      const a = from
      this.sheet(sides, 1, (s, t) => {
        const r = Math.max(1e-4, a + (to - a) * t)
        const g = s * Math.PI * 2
        return [Math.cos(g) * r, Math.sin(g) * r, lift(r)]
      }, Math.max(1, Math.round((to * 5.4) / TILE[look.layer])) * TILE[look.layer], to - a, look, undefined, true)
      from = to
    }
  }

  /** The finished geometry. `ground` darkens what stands close to the floor, where little light gets in. */
  build(ground = true): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    if (ground) {
      for (let i = 0; i < this.lay.length; i++) {
        const y = Math.min(1, Math.max(0, this.pos[i * 3 + 1] / 0.34))
        const k = 0.5 + 0.5 * y * (2 - y)
        this.col[i * 3] *= k
        this.col[i * 3 + 1] *= k
        this.col[i * 3 + 2] *= k
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aLayer', new THREE.Float32BufferAttribute(this.lay, 1))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    return g
  }
}
