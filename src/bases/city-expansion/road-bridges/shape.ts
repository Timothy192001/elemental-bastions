// Builds one mesh out of many faces: position, normal, colour, texture place and which surface each corner shows.
import * as THREE from 'three'
import type { Point } from '../../layout/index.ts'
import type { Station } from './ortho.ts'
import { SURF, TILE, type SurfaceId } from './textures.ts'

export type V3 = readonly [number, number, number]
export type Tint = number | V3
export interface ProfilePoint {
  /** Metres in from the outline, and up. */
  d: number
  y: number
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2])
const unit = (a: V3): V3 => {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

export class Shape {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly uv: number[] = []
  readonly col: number[] = []
  readonly surf: number[] = []
  readonly idx: number[] = []
  private frame: THREE.Matrix4 | null = null
  private turn = new THREE.Matrix3()
  private readonly v = new THREE.Vector3()

  /** Everything added inside `draw` is placed by `m`, which may turn and move but not mirror. */
  within(m: THREE.Matrix4, draw: () => void): void {
    const before = this.frame
    this.frame = before ? before.clone().multiply(m) : m
    this.turn.getNormalMatrix(this.frame)
    draw()
    this.frame = before
    if (before) this.turn.getNormalMatrix(before)
  }

  /** `u`, `v` in metres on the surface. */
  vertex(p: V3, n: V3, u: number, v: number, surf: SurfaceId, tint: Tint = 1): number {
    this.v.set(p[0], p[1], p[2])
    if (this.frame) this.v.applyMatrix4(this.frame)
    this.pos.push(this.v.x, this.v.y, this.v.z)
    this.v.set(n[0], n[1], n[2])
    if (this.frame) this.v.applyMatrix3(this.turn).normalize()
    this.nor.push(this.v.x, this.v.y, this.v.z)
    this.uv.push(u / TILE[surf], v / TILE[surf])
    if (typeof tint === 'number') this.col.push(tint, tint, tint)
    else this.col.push(tint[0], tint[1], tint[2])
    this.surf.push(SURF[surf])
    return this.surf.length - 1
  }

  /** Four corners, counter-clockwise seen from outside. `u` runs from a to b, `v` from a to d. */
  quad(a: V3, b: V3, c: V3, d: V3, surf: SurfaceId, tint: Tint = 1, u0 = 0, v0 = 0, normals?: readonly [V3, V3, V3, V3]): void {
    const n = unit(cross(sub(c, a), sub(d, b)))
    const w = Math.max(len(sub(b, a)), len(sub(c, d)))
    const h = Math.max(len(sub(d, a)), len(sub(c, b)))
    const i = this.vertex(a, normals?.[0] ?? n, u0, v0, surf, tint)
    this.vertex(b, normals?.[1] ?? n, u0 + w, v0, surf, tint)
    this.vertex(c, normals?.[2] ?? n, u0 + w, v0 + h, surf, tint)
    this.vertex(d, normals?.[3] ?? n, u0, v0 + h, surf, tint)
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  /** An upright block, `y0` to `y1`, its top edges cut back by `bevel` so that they catch the light. No underside unless asked. */
  block(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, surf: SurfaceId, tint: Tint = 1, bevel = 0.03, under = false): void {
    this.frustum(x0, x1, z0, z1, x0, x1, z0, z1, y0, y1 - bevel, surf, tint)
    if (bevel) this.frustum(x0, x1, z0, z1, x0 + bevel, x1 - bevel, z0 + bevel, z1 - bevel, y1 - bevel, y1, surf, tint)
    this.quad([x0 + bevel, y1, z1 - bevel], [x1 - bevel, y1, z1 - bevel], [x1 - bevel, y1, z0 + bevel], [x0 + bevel, y1, z0 + bevel], surf, tint, x0, z0)
    if (under) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], surf, tint)
  }

  /** Four sides between a lower and an upper rectangle. */
  frustum(ax0: number, ax1: number, az0: number, az1: number, bx0: number, bx1: number, bz0: number, bz1: number, y0: number, y1: number, surf: SurfaceId, tint: Tint = 1): void {
    const o = ax0 * 1.7 + az0 * 2.3
    this.quad([ax0, y0, az1], [ax1, y0, az1], [bx1, y1, bz1], [bx0, y1, bz1], surf, tint, o, y0)
    this.quad([ax1, y0, az0], [ax0, y0, az0], [bx0, y1, bz0], [bx1, y1, bz0], surf, tint, o + 1, y0)
    this.quad([ax1, y0, az1], [ax1, y0, az0], [bx1, y1, bz0], [bx1, y1, bz1], surf, tint, o + 2, y0)
    this.quad([ax0, y0, az0], [ax0, y0, az1], [bx0, y1, bz1], [bx0, y1, bz0], surf, tint, o + 3, y0)
  }

  /** Turned on a lathe about an upright line: `[radius, height]` from the foot up. Few sides give a cut look. */
  lathe(x: number, z: number, line: readonly (readonly [number, number])[], sides: number, surf: SurfaceId, tint: Tint = 1, flat = false, twist = 0): void {
    for (let j = 0; j + 1 < line.length; j++) {
      const [r0, y0] = line[j]
      const [r1, y1] = line[j + 1]
      const l = Math.hypot(r1 - r0, y1 - y0) || 1
      const ny = (r0 - r1) / l
      const nr = (y1 - y0) / l
      const wide = Math.PI * 2 * Math.max(r0, r1)
      for (let i = 0; i < sides; i++) {
        const a = twist + (i / sides) * Math.PI * 2
        const b = twist + ((i + 1) / sides) * Math.PI * 2
        const mid = (a + b) / 2
        // Turned from +x toward -z, so that the outside is seen counter-clockwise.
        const p = (r: number, t: number, y: number): V3 => [x + Math.cos(t) * r, y, z - Math.sin(t) * r]
        const n = (t: number): V3 => [Math.cos(flat ? mid : t) * nr, ny, -Math.sin(flat ? mid : t) * nr]
        const i0 = this.vertex(p(r0, a, y0), n(a), (i / sides) * wide, y0, surf, tint)
        this.vertex(p(r0, b, y0), n(b), ((i + 1) / sides) * wide, y0, surf, tint)
        this.vertex(p(r1, b, y1), n(b), ((i + 1) / sides) * wide, y0 + l, surf, tint)
        this.vertex(p(r1, a, y1), n(a), (i / sides) * wide, y0 + l, surf, tint)
        if (r0 > 1e-4) this.idx.push(i0, i0 + 1, i0 + 2)
        if (r1 > 1e-4) this.idx.push(i0, i0 + 2, i0 + 3)
      }
    }
  }

  /** A square bar from one point to another. */
  bar(a: V3, b: V3, half: number, surf: SurfaceId, tint: Tint = 1): void {
    const along = unit(sub(b, a))
    const side = unit(cross(Math.abs(along[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], along))
    const up = cross(along, side)
    const at = (p: V3, s: number, t: number): V3 => [p[0] + (side[0] * s + up[0] * t) * half, p[1] + (side[1] * s + up[1] * t) * half, p[2] + (side[2] * s + up[2] * t) * half]
    for (const [s0, t0, s1, t1] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) this.quad(at(a, s0, t0), at(a, s1, t1), at(b, s1, t1), at(b, s0, t0), surf, tint)
  }

  /** A profile carried along a rounded outline. `u` runs along it, `v` across the profile. */
  sweep(line: readonly Station[], profile: readonly ProfilePoint[], surf: SurfaceId, tints: readonly number[] = []): void {
    let v = 0
    for (let j = 0; j + 1 < profile.length; j++) {
      const p = profile[j]
      const q = profile[j + 1]
      const l = Math.hypot(q.d - p.d, q.y - p.y)
      const up = (q.d - p.d) / l
      const inward = -(q.y - p.y) / l
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i]
        const b = line[i + 1]
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1
        // At a sharp corner the mitre is no way to face; the edge's own way is.
        const face = (s: Station): V3 => {
          const sharp = Math.hypot(s.mx, s.mz) > 1.01
          const [nx, nz] = sharp ? [-(b.z - a.z) / run, (b.x - a.x) / run] : [s.mx, s.mz]
          return [nx * inward, up, nz * inward]
        }
        const at = (s: Station, k: ProfilePoint): V3 => [s.x + s.mx * k.d, k.y, s.z + s.mz * k.d]
        const t = tints[j] ?? 1
        const k = this.vertex(at(a, p), face(a), a.s, v, surf, t)
        this.vertex(at(a, q), face(a), a.s, v + l, surf, t)
        this.vertex(at(b, q), face(b), b.s, v + l, surf, t)
        this.vertex(at(b, p), face(b), b.s, v, surf, t)
        this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
      }
      v += l
    }
  }

  /** Flat ground inside outlines, `ring` the outer one and `holes` left open. */
  ground(ring: readonly Point[], holes: readonly (readonly Point[])[], y: number, surf: SurfaceId, tint: Tint = 1): void {
    const flat = (l: readonly Point[]): THREE.Vector2[] => l.map((p) => new THREE.Vector2(p.x, p.z))
    const all = [ring, ...holes].flat()
    const base = this.surf.length
    for (const p of all) this.vertex([p.x, y, p.z], [0, 1, 0], p.x, p.z, surf, tint)
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat(ring), holes.map(flat))) {
      const [p, q, r] = [all[a], all[b], all[c]]
      const turn = (q.x - p.x) * (r.z - p.z) - (r.x - p.x) * (q.z - p.z)
      if (Math.abs(turn) < 1e-9) continue
      if (turn > 0) this.idx.push(base + a, base + c, base + b)
      else this.idx.push(base + a, base + b, base + c)
    }
  }

  /** A bent sheet: `at(i, j)` for `i` along and `j` across, lit smoothly. Faces the way `sweep` does. */
  sheet(rows: number, cols: number, at: (i: number, j: number) => V3, place: (i: number, j: number) => readonly [number, number], surf: SurfaceId, tint: (i: number, j: number) => number): void {
    const p: V3[] = []
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) p.push(at(i, j))
    const shut = len(sub(p[0], p[(rows - 1) * cols])) < 1e-3
    const get = (i: number, j: number): V3 => {
      const k = shut ? (i + rows - 1) % (rows - 1) : Math.min(rows - 1, Math.max(0, i))
      return p[k * cols + Math.min(cols - 1, Math.max(0, j))]
    }
    const base = this.surf.length
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      let round = sub(get(i + 1, j), get(i - 1, j))
      // Where a row shrinks to a point its neighbour says which way round goes.
      if (len(round) < 1e-4) round = sub(get(i + 1, j ? j - 1 : 1), get(i - 1, j ? j - 1 : 1))
      const n = unit(cross(sub(get(i, j + 1), get(i, j - 1)), round))
      const [u, v] = place(i, j)
      this.vertex(p[i * cols + j], n, u, v, surf, tint(i, j))
    }
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
      const k = base + i * cols + j
      this.idx.push(k, k + 1, k + cols + 1, k, k + cols + 1, k + cols)
    }
  }

  get triangles(): number {
    return this.idx.length / 3
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 1))
    g.setIndex(this.idx)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
