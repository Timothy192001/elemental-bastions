// Triangles for the city: a builder that gathers parts (position, normal, true-size uv, shade) into one geometry,
// and the shapes the parts are made of.
import * as THREE from 'three'
import type { Vec3 } from './plan.ts'

export type RGB = readonly [number, number, number]
/** A part's shade: a colour, or one worked out from where a corner is and which way it faces. */
export type Tint = RGB | ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => RGB)

const WHITE: RGB = [1, 1, 1]
const v = new THREE.Vector3()
const n = new THREE.Vector3()

export class Mesher {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uvs: number[] = []
  private readonly col: number[] = []
  private readonly idx: number[] = []
  private readonly at = new THREE.Matrix4()
  private readonly turn = new THREE.Matrix3()
  private tint: Tint = WHITE
  private readonly fine: boolean

  /** Not `fine`: boxes keep their hard edges and round pieces have at most seven sides (phones). */
  constructor(fine = true) {
    this.fine = fine
  }

  get triangles(): number {
    return this.idx.length / 3
  }

  get corners(): number {
    return this.pos.length / 3
  }

  /** Height of a corner. */
  heightOf(corner: number): number {
    return this.pos[corner * 3 + 1]
  }

  /** Parts added from now on stand here. */
  place(matrix: THREE.Matrix4 | null, tint: Tint = WHITE): this {
    if (matrix) this.at.copy(matrix)
    else this.at.identity()
    this.turn.getNormalMatrix(this.at)
    this.tint = tint
    return this
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number): number {
    v.set(x, y, z).applyMatrix4(this.at)
    n.set(nx, ny, nz).applyMatrix3(this.turn).normalize()
    this.pos.push(v.x, v.y, v.z)
    this.nor.push(n.x, n.y, n.z)
    this.uvs.push(u, w)
    const c = typeof this.tint === 'function' ? this.tint(v.x, v.y, v.z, n.x, n.y, n.z) : this.tint
    this.col.push(c[0], c[1], c[2])
    return this.pos.length / 3 - 1
  }

  /** A triangle, turned so that it faces the way its corners' normals do. */
  tri(a: number, b: number, c: number): void {
    const p = this.pos
    const ax = p[b * 3] - p[a * 3], ay = p[b * 3 + 1] - p[a * 3 + 1], az = p[b * 3 + 2] - p[a * 3 + 2]
    const bx = p[c * 3] - p[a * 3], by = p[c * 3 + 1] - p[a * 3 + 1], bz = p[c * 3 + 2] - p[a * 3 + 2]
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
    if (cx * cx + cy * cy + cz * cz < 1e-14) return
    const q = this.nor
    let d = 0
    for (const i of [a, b, c]) d += cx * q[i * 3] + cy * q[i * 3 + 1] + cz * q[i * 3 + 2]
    if (d >= 0) this.idx.push(a, b, c)
    else this.idx.push(a, c, b)
  }

  /** Corners in order round the edge. */
  quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }

  /** A flat face through its corners (in order round the edge), facing `normal`; uv in metres over `tile`. */
  face(points: readonly (readonly [number, number, number])[], normal: RGB, tile: number, uAxis?: RGB): void {
    const N = new THREE.Vector3(...normal).normalize()
    const U = uAxis ? new THREE.Vector3(...uAxis) : Math.abs(N.y) > 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(N.z, 0, -N.x)
    U.normalize()
    const W = new THREE.Vector3().crossVectors(N, U)
    const ids = points.map((p) => {
      const q = new THREE.Vector3(...p)
      return this.vertex(p[0], p[1], p[2], N.x, N.y, N.z, q.dot(U) / tile, q.dot(W) / tile)
    })
    for (let i = 2; i < ids.length; i++) this.tri(ids[0], ids[i - 1], ids[i])
  }

  /** A box round (x, y, z) with its edges taken off; `long`: which way the grain runs (v along it). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, tile: number, long: 'x' | 'y' | 'z' = 'y', edge = 0): void {
    const bevel = this.fine ? edge : 0
    const s = [w / 2, h / 2, d / 2]
    const c = [x, y, z]
    const L = { x: 0, y: 1, z: 2 }[long]
    // grain starts somewhere else on every piece
    const slip = (x * 0.37 + z * 0.73 + y * 0.19) % 1
    for (let axis = 0; axis < 3; axis++) {
      const p = (axis + 1) % 3
      const q = (axis + 2) % 3
      const [U, V] = p === L ? [q, p] : [p, q]
      for (const sign of [1, -1]) {
        const nn = [0, 0, 0]
        nn[axis] = sign
        const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
          const o = [0, 0, 0]
          o[axis] = sign * s[axis]
          o[U] = a * (s[U] - bevel)
          o[V] = b * (s[V] - bevel)
          return this.vertex(c[0] + o[0], c[1] + o[1], c[2] + o[2], nn[0], nn[1], nn[2], (o[U] + s[U]) / tile + slip, (o[V] + s[V]) / tile + slip)
        })
        this.quad(ids[0], ids[1], ids[2], ids[3])
      }
      if (bevel <= 0) continue
      // the four edges that run along `axis`
      for (const a of [1, -1]) {
        for (const b of [1, -1]) {
          const nn = [0, 0, 0]
          nn[p] = a
          nn[q] = b
          const corner = (end: number, side: number): number => {
            const o = [0, 0, 0]
            o[axis] = end * (s[axis] - bevel)
            o[p] = a * (s[p] - (side ? bevel : 0))
            o[q] = b * (s[q] - (side ? 0 : bevel))
            return this.vertex(c[0] + o[0], c[1] + o[1], c[2] + o[2], nn[0], nn[1], nn[2], side * bevel / tile + slip, (o[axis] + s[axis]) / tile + slip)
          }
          this.quad(corner(-1, 0), corner(1, 0), corner(1, 1), corner(-1, 1))
        }
      }
    }
  }

  /**
   * A profile drawn along a level-ish path. Profile points are [out, up]; going up the outer face and back over the
   * top. Out is to the left of the way the path goes seen from above with +z down the page: +z for a path along +x.
   */
  sweep(path: readonly Vec3[], profile: readonly (readonly [number, number])[], tile: number, ends = false): void {
    const outs = path.map((_, i) => {
      const a = path[Math.max(0, i - 1)]
      const b = path[Math.min(path.length - 1, i + 1)]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const l = Math.hypot(dx, dz) || 1
      return [-dz / l, dx / l]
    })
    const along = [0]
    for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y, path[i].z - path[i - 1].z))
    let up = 0
    for (let j = 1; j < profile.length; j++) {
      const a = profile[j - 1]
      const b = profile[j]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (l < 1e-6) continue
      const no = (b[1] - a[1]) / l
      const ny = -(b[0] - a[0]) / l
      let before: [number, number] | null = null
      for (let i = 0; i < path.length; i++) {
        const p = path[i]
        const [ox, oz] = outs[i]
        const lo = this.vertex(p.x + ox * a[0], p.y + a[1], p.z + oz * a[0], ox * no, ny, oz * no, along[i] / tile, up / tile)
        const hi = this.vertex(p.x + ox * b[0], p.y + b[1], p.z + oz * b[0], ox * no, ny, oz * no, along[i] / tile, (up + l) / tile)
        if (before) this.quad(before[0], lo, hi, before[1])
        before = [lo, hi]
      }
      up += l
    }
    if (!ends) return
    for (const end of [0, path.length - 1]) {
      const p = path[end]
      const [ox, oz] = outs[end]
      const s = end === 0 ? -1 : 1
      this.face(profile.map(([o, y]) => [p.x + ox * o, p.y + y, p.z + oz * o] as const), [oz * s, 0, -ox * s], tile)
    }
  }

  /** A turned piece round the y axis at (x, y, z): profile of [radius, height], bottom to top. */
  lathe(x: number, y: number, z: number, profile: readonly (readonly [number, number])[], corners: number, tile: number): void {
    const sides = this.fine ? corners : Math.min(7, corners)
    const round = Math.max(1, Math.round((Math.max(...profile.map((p) => p[0])) * Math.PI * 2) / tile))
    let up = 0
    const slopes = profile.map((_, i) => {
      const a = profile[Math.max(0, i - 1)]
      const b = profile[Math.min(profile.length - 1, i + 1)]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
    })
    let before: number[] = []
    profile.forEach(([r, h], i) => {
      if (i) up += Math.hypot(r - profile[i - 1][0], h - profile[i - 1][1])
      const ring: number[] = []
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2
        ring.push(this.vertex(x + Math.sin(a) * r, y + h, z + Math.cos(a) * r, Math.sin(a) * slopes[i][0], slopes[i][1], Math.cos(a) * slopes[i][0], (s / sides) * round, up / tile))
      }
      if (i) for (let s = 0; s < sides; s++) this.quad(before[s], before[s + 1], ring[s + 1], ring[s])
      before = ring
    })
  }

  /** A round bar from a to b. */
  bar(a: Vec3, b: Vec3, r: number, sides: number, tile: number): void {
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z)
    const len = dir.length()
    dir.normalize()
    const side = new THREE.Vector3(0, 1, 0).cross(dir)
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
    side.normalize()
    const other = new THREE.Vector3().crossVectors(dir, side)
    let before: [number, number] | null = null
    for (let s = 0; s <= sides; s++) {
      const t = (s / sides) * Math.PI * 2
      const nx = side.x * Math.cos(t) + other.x * Math.sin(t)
      const ny = side.y * Math.cos(t) + other.y * Math.sin(t)
      const nz = side.z * Math.cos(t) + other.z * Math.sin(t)
      const u = (s / sides) * Math.PI * 2 * r / tile
      const lo = this.vertex(a.x + nx * r, a.y + ny * r, a.z + nz * r, nx, ny, nz, u, 0)
      const hi = this.vertex(b.x + nx * r, b.y + ny * r, b.z + nz * r, nx, ny, nz, u, len / tile)
      if (before) this.quad(before[0], lo, hi, before[1])
      before = [lo, hi]
    }
  }

  /** A sheet of points (rows by columns), smooth, facing the way `toward` says. uv from `uvOf`. */
  sheet(rows: number, cols: number, at: (r: number, c: number) => Vec3, uvOf: (r: number, c: number, p: Vec3) => [number, number], toward: (p: Vec3) => RGB): void {
    const pts: Vec3[] = []
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) pts.push(at(r, c))
    const w = cols + 1
    const get = (r: number, c: number): Vec3 => pts[Math.min(rows, Math.max(0, r)) * w + Math.min(cols, Math.max(0, c))]
    // a sheet that closes on itself has no seam in its light
    const closed = Math.hypot(pts[0].x - pts[cols].x, pts[0].y - pts[cols].y, pts[0].z - pts[cols].z) < 1e-6
    const ids: number[] = []
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const p = get(r, c)
        const l = get(r, closed && c === 0 ? cols - 1 : c - 1)
        const k = get(r, closed && c === cols ? 1 : c + 1)
        const d = get(r - 1, c)
        const u = get(r + 1, c)
        let nx = (k.y - l.y) * (u.z - d.z) - (k.z - l.z) * (u.y - d.y)
        let ny = (k.z - l.z) * (u.x - d.x) - (k.x - l.x) * (u.z - d.z)
        let nz = (k.x - l.x) * (u.y - d.y) - (k.y - l.y) * (u.x - d.x)
        const t = toward(p)
        if (nx * t[0] + ny * t[1] + nz * t[2] < 0) { nx = -nx; ny = -ny; nz = -nz }
        if (nx * nx + ny * ny + nz * nz < 1e-12) { nx = t[0]; ny = t[1]; nz = t[2] }
        const [tu, tv] = uvOf(r, c, p)
        ids.push(this.vertex(p.x, p.y, p.z, nx, ny, nz, tu, tv))
      }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) this.quad(ids[r * w + c], ids[r * w + c + 1], ids[(r + 1) * w + c + 1], ids[(r + 1) * w + c])
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1))
    g.computeBoundingSphere()
    return g
  }
}

/** Smooth value noise in space, 0..1: the slow swells of rock and the uneven staining of walls. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const s = (t: number): number => t * t * (3 - 2 * t)
  const fx = s(x - xi), fy = s(y - yi), fz = s(z - zi)
  const h = (a: number, b: number, c: number): number => {
    let k = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2147483647 - 1274126177)
    k = Math.imul(k ^ (k >>> 13), 1274126177)
    return ((k ^ (k >>> 16)) >>> 0) / 4294967296
  }
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t
  const layer = (c: number): number => mix(mix(h(xi, yi, c), h(xi + 1, yi, c), fx), mix(h(xi, yi + 1, c), h(xi + 1, yi + 1, c), fx), fy)
  return mix(layer(zi), layer(zi + 1), fz)
}
