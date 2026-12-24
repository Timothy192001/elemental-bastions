// A small workshop for solid shapes: planks with worn edges, turned and bent pieces, sheets of cloth. Everything is laid
// into one buffer per material, with texture coordinates in metres and a colour per corner.
import * as THREE from 'three'
import { makeRng, type Rng } from '../../core/index.ts'

/** `ware`: whatever is neither wood, metal nor canvas: clay, rope, leather. `glow`: lamps and essence. */
export type MatId = 'wood' | 'metal' | 'cloth' | 'ware' | 'glow'
export const MAT_IDS: readonly MatId[] = ['wood', 'metal', 'cloth', 'ware', 'glow']
export type Parts = Partial<Record<MatId, THREE.BufferGeometry>>

type V3 = readonly [number, number, number]
interface Buffer { p: number[]; n: number[]; uv: number[]; c: number[]; loose: number[]; i: number[] }

export interface PieceOptions {
  /** Radians about x, then y, then z. */
  readonly turn?: V3
  /** How far this piece's colour may be off, 0-1. */
  readonly vary?: number
  /** Width of the worn edge (m). */
  readonly edge?: number
  /** Which way the grain runs. */
  readonly grain?: 'x' | 'y' | 'z'
}

const color = new THREE.Color()
const m4 = new THREE.Matrix4(), m3 = new THREE.Matrix3(), v = new THREE.Vector3()
const quat = new THREE.Quaternion(), euler = new THREE.Euler()

export class Workshop {
  private readonly bufs = new Map<MatId, Buffer>()
  readonly rng: Rng
  constructor(seed: number) { this.rng = makeRng(seed) }

  private buf(mat: MatId): Buffer {
    let b = this.bufs.get(mat)
    if (!b) this.bufs.set(mat, (b = { p: [], n: [], uv: [], c: [], loose: [], i: [] }))
    return b
  }
  private shade(hex: number, vary = 0.1): V3 {
    color.setHex(hex)
    const k = 1 + (this.rng() * 2 - 1) * vary
    return [color.r * k, color.g * k, color.b * k * (1 - vary * 0.15 * this.rng())]
  }

  /** A block or plank: `size` across, up and along, round `at`; its edges catch the light. */
  box(mat: MatId, hex: number, size: V3, at: V3, o: PieceOptions = {}): this {
    const b = this.buf(mat), c = this.shade(hex, o.vary)
    const [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2]
    const e = Math.min(o.edge ?? 0.008, w * 0.6, h * 0.6, d * 0.6)
    const long = o.grain ?? (size[2] >= size[0] && size[2] >= size[1] ? 'z' : size[0] >= size[1] ? 'x' : 'y')
    m4.compose(v.set(...at), quat.setFromEuler(euler.set(...(o.turn ?? [0, 0, 0]))), new THREE.Vector3(1, 1, 1))
    m3.setFromMatrix4(m4)
    const start = b.p.length / 3, du = this.rng() * 7, dv = this.rng() * 7
    // three corners at each corner of the block, one a face: the narrow faces between them shade as a round edge
    const id = (sx: number, sy: number, sz: number, axis: number): number => start + ((sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0)) * 3 + axis
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let axis = 0; axis < 3; axis++) {
      const q = [sx * (w - (axis === 0 ? 0 : e)), sy * (h - (axis === 1 ? 0 : e)), sz * (d - (axis === 2 ? 0 : e))]
      v.set(q[0], q[1], q[2]).applyMatrix4(m4)
      b.p.push(v.x, v.y, v.z)
      v.set(axis === 0 ? sx : 0, axis === 1 ? sy : 0, axis === 2 ? sz : 0).applyMatrix3(m3)
      b.n.push(v.x, v.y, v.z)
      const along = long === 'x' ? q[0] : long === 'y' ? q[1] : q[2]
      const rest = [0, 1, 2].filter((a) => a !== axis && 'xyz'[a] !== long)
      const side = rest.length === 1 ? q[rest[0]] : q[rest[0]] + 0.3 * q[rest[1]]
      b.uv.push(side + du, along + dv)
      b.c.push(...c)
      b.loose.push(0)
    }
    const face = (a: number, bb: number, cc: number, dd: number, n: V3): void => this.quad(b, a, bb, cc, dd, v.set(...n).applyMatrix3(m3))
    const S = [-1, 1]
    for (const s of S) {
      face(id(s, -1, -1, 0), id(s, 1, -1, 0), id(s, 1, 1, 0), id(s, -1, 1, 0), [s, 0, 0])
      face(id(-1, s, -1, 1), id(1, s, -1, 1), id(1, s, 1, 1), id(-1, s, 1, 1), [0, s, 0])
      face(id(-1, -1, s, 2), id(1, -1, s, 2), id(1, 1, s, 2), id(-1, 1, s, 2), [0, 0, s])
      for (const t of S) {
        face(id(-1, s, t, 1), id(1, s, t, 1), id(1, s, t, 2), id(-1, s, t, 2), [0, s, t])
        face(id(s, -1, t, 0), id(s, 1, t, 0), id(s, 1, t, 2), id(s, -1, t, 2), [s, 0, t])
        face(id(s, t, -1, 0), id(s, t, 1, 0), id(s, t, 1, 1), id(s, t, -1, 1), [s, t, 0])
        for (const r of S) this.tri(b, id(s, t, r, 0), id(s, t, r, 1), id(s, t, r, 2), v.set(s, t, r).applyMatrix3(m3))
      }
    }
    return this
  }

  private tri(b: Buffer, a: number, c: number, d: number, out: THREE.Vector3): void {
    const P = b.p
    const ux = P[c * 3] - P[a * 3], uy = P[c * 3 + 1] - P[a * 3 + 1], uz = P[c * 3 + 2] - P[a * 3 + 2]
    const wx = P[d * 3] - P[a * 3], wy = P[d * 3 + 1] - P[a * 3 + 1], wz = P[d * 3 + 2] - P[a * 3 + 2]
    const dot = (uy * wz - uz * wy) * out.x + (uz * wx - ux * wz) * out.y + (ux * wy - uy * wx) * out.z
    if (dot >= 0) b.i.push(a, c, d)
    else b.i.push(a, d, c)
  }
  private quad(b: Buffer, a: number, c: number, d: number, e: number, out: THREE.Vector3): void {
    this.tri(b, a, c, d, out)
    this.tri(b, a, d, e, out)
  }

  /** A grid of points `(i, j)` as a smooth sheet; `loose`: how freely the wind moves it there. */
  sheet(mat: MatId, nu: number, nv: number, at: (u: number, w: number) => V3, paint: (u: number, w: number) => number, o: { uv?: (u: number, w: number) => readonly [number, number]; loose?: (u: number, w: number) => number; closed?: boolean; vary?: number; crisp?: boolean } = {}): this {
    const b = this.buf(mat), start = b.p.length / 3
    const k = 1 + (this.rng() * 2 - 1) * (o.vary ?? 0.05)
    const pts: V3[] = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(at(i / nu, j / nv))
    const P = (i: number, j: number): V3 => pts[j * (nu + 1) + i]
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = P(i, j)
      const l = o.closed ? P(i === 0 ? nu - 1 : i - 1, j) : P(Math.max(0, i - 1), j), r = o.closed ? P(i === nu ? 1 : i + 1, j) : P(Math.min(nu, i + 1), j)
      const d = P(i, Math.max(0, j - 1)), t = P(i, Math.min(nv, j + 1))
      const a = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], c = [t[0] - d[0], t[1] - d[1], t[2] - d[2]]
      v.set(a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0])
      if (v.lengthSq() < 1e-16) v.set(0, j ? 1 : -1, 0)
      v.normalize()
      b.p.push(...q)
      b.n.push(v.x, v.y, v.z)
      const [tu, tv] = o.uv?.(i / nu, j / nv) ?? [i / nu, j / nv]
      b.uv.push(tu, tv)
      color.setHex(paint(i / nu, j / nv))
      b.c.push(color.r * k, color.g * k, color.b * k)
      b.loose.push(o.loose?.(i / nu, j / nv) ?? 0)
    }
    if (o.crisp) this.cut(b, start, nu, nv, paint, k)
    else for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = start + j * (nu + 1) + i
      b.i.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1)
    }
    return this
  }

  /** Dyed cloth: every little square has one colour, so that a stripe ends at a clean line. */
  private cut(b: Buffer, start: number, nu: number, nv: number, paint: (u: number, w: number) => number, k: number): void {
    const take = <T>(list: T[], n: number): T[] => list.splice(start * n)
    const p = take(b.p, 3), n = take(b.n, 3), uv = take(b.uv, 2), loose = take(b.loose, 1)
    take(b.c, 3)
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const at = b.p.length / 3, a = j * (nu + 1) + i
      color.setHex(paint((i + 0.5) / nu, (j + 0.5) / nv))
      for (const q of [a, a + 1, a + nu + 2, a + nu + 1]) {
        b.p.push(...p.slice(q * 3, q * 3 + 3))
        b.n.push(...n.slice(q * 3, q * 3 + 3))
        b.uv.push(uv[q * 2], uv[q * 2 + 1])
        b.c.push(color.r * k, color.g * k, color.b * k)
        b.loose.push(loose[q])
      }
      b.i.push(at, at + 1, at + 2, at, at + 2, at + 3)
    }
  }

  /** A round piece along a line: `r` is its half width at each point; `flat` squeezes it across. Closed at both ends. */
  tube(mat: MatId, hex: number, line: readonly V3[], r: number | readonly number[], sides = 8, o: { flat?: number; vary?: number; open?: boolean } = {}): this {
    const n = line.length
    const at = line.map((p) => new THREE.Vector3(...p))
    const R = (i: number): number => (typeof r === 'number' ? r : r[i])
    const dir = at.map((_, i) => at[Math.min(n - 1, i + 1)].clone().sub(at[Math.max(0, i - 1)]).normalize())
    const side = new THREE.Vector3(Math.abs(dir[0].y) > 0.9 ? 1 : 0, Math.abs(dir[0].y) > 0.9 ? 0 : 1, 0).cross(dir[0]).normalize()
    const frames = dir.map((d) => {
      side.addScaledVector(d, -side.dot(d)).normalize()
      return [side.clone(), d.clone().cross(side)] as const
    })
    const c = this.shade(hex, o.vary)
    const run = [0]
    for (let i = 1; i < n; i++) run.push(run[i - 1] + at[i].distanceTo(at[i - 1]))
    const b = this.buf(mat), start = b.p.length / 3, off = this.rng() * 5
    const ring = (i: number, k: number, cap: number): void => {
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, [x, y] = frames[i]
        const cx = Math.cos(a), sy = Math.sin(a) * (o.flat ?? 1)
        b.p.push(at[i].x + (x.x * cx + y.x * sy) * R(i) * k, at[i].y + (x.y * cx + y.y * sy) * R(i) * k, at[i].z + (x.z * cx + y.z * sy) * R(i) * k)
        const nx = cx * (o.flat ?? 1), ny = Math.sin(a), len = Math.hypot(nx, ny)
        if (cap) b.n.push(dir[i].x * cap, dir[i].y * cap, dir[i].z * cap)
        else b.n.push((x.x * nx + y.x * ny) / len, (x.y * nx + y.y * ny) / len, (x.z * nx + y.z * ny) / len)
        b.uv.push((j / sides) * Math.max(0.12, R(i) * 6.28) + off, run[i] + off)
        b.c.push(...c)
        b.loose.push(0)
      }
    }
    for (let i = 0; i < n; i++) ring(i, 1, 0)
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
      const a = start + i * (sides + 1) + j
      b.i.push(a, a + 1, a + sides + 2, a, a + sides + 2, a + sides + 1)
    }
    if (!o.open) for (const end of [0, n - 1]) {
      const s = b.p.length / 3
      ring(end, 1, end ? 1 : -1)
      for (let j = 1; j < sides - 1; j++) end ? b.i.push(s, s + j, s + j + 1) : b.i.push(s, s + j + 1, s + j)
    }
    return this
  }

  /** Turned on a lathe: `[radius, height]` from the foot up, standing at `at`. Sharp where `sharp` says. */
  lathe(mat: MatId, hex: number, profile: readonly (readonly [number, number])[], at: V3, sides = 14, o: { vary?: number; lean?: number } = {}): this {
    const len = [0]
    for (let i = 1; i < profile.length; i++) len.push(len[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))
    const n = profile.length - 1
    return this.sheet(mat, sides, n, (u, w) => {
      const [r, y] = profile[Math.round(w * n)]
      const a = -u * Math.PI * 2
      return [at[0] + Math.cos(a) * r, at[1] + y, at[2] + Math.sin(a) * r + (o.lean ?? 0) * y]
    }, () => hex, { closed: true, vary: o.vary, uv: (u, w) => [u * Math.max(...profile.map((p) => p[0])) * 6.28, len[Math.round(w * n)]] })
  }

  build(): Parts {
    const out: Parts = {}
    for (const [mat, b] of this.bufs) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3))
      if (mat === 'cloth') g.setAttribute('aLoose', new THREE.Float32BufferAttribute(b.loose, 1))
      g.setIndex(b.i)
      out[mat] = g
    }
    return out
  }
}
