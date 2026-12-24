// Builds one piece of the city out of flat faces: positions, face normals, a texture laid out in metres (so stones are
// the same size on every wall) and the number of the surface. Everything is a shape in a frame that can be moved about.
import * as THREE from 'three'
import { SURFACE, TILE, type Surface } from './surfaces.ts'

type V3 = readonly [number, number, number]

/** How a roof rises from its eaves (0) to its ridge (1). */
export type RoofLine = readonly (readonly [number, number])[]

export interface BoxOptions {
  tint?: number
  /** The top's size against the foot's. */
  taper?: number | readonly [number, number]
  /** The surface of the top, if another. */
  top?: Surface
  bottom?: boolean
  yaw?: number
}

export class Shape {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private col: number[] = []
  private surf: number[] = []
  private ox = 0
  private oy = 0
  private oz = 0
  private yaw = 0

  get triangles(): number {
    return this.surf.length / 3
  }

  /** Draw inside a frame moved and turned from the present one. */
  at(x: number, y: number, z: number, yaw: number, draw: () => void): void {
    const keep = [this.ox, this.oy, this.oz, this.yaw]
    const s = Math.sin(this.yaw)
    const c = Math.cos(this.yaw)
    this.ox += x * c + z * s
    this.oz += z * c - x * s
    this.oy += y
    this.yaw += yaw
    draw()
    ;[this.ox, this.oy, this.oz, this.yaw] = keep
  }

  private corner(p: V3, n: V3, u: number, v: number, surface: Surface, tint: number): void {
    const s = Math.sin(this.yaw)
    const c = Math.cos(this.yaw)
    this.pos.push(this.ox + p[0] * c + p[2] * s, this.oy + p[1], this.oz + p[2] * c - p[0] * s)
    this.nor.push(n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s)
    this.uv.push(u, v)
    // Light falls off where a wall meets the ground: baked in, so it costs nothing.
    const y = this.oy + p[1]
    const foot = Math.abs(n[1]) < 0.7 && y < 1.8 ? 0.66 + 0.34 * Math.max(0, y / 1.8) : 1
    const k = tint * foot
    this.col.push(k, k, k)
    this.surf.push(SURFACE[surface])
  }

  /** A flat face, corners anticlockwise from outside. `shift` slides the texture along; `fit` stretches one tile over it. */
  face(points: readonly V3[], surface: Surface, tint = 1, opts: { shift?: number; fit?: boolean; normals?: readonly V3[] } = {}): void {
    const [a, b] = points
    const c = points[points.length - 1]
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    let len = Math.hypot(nx, ny, nz)
    if (len < 1e-9 && points.length === 4) {
      // The first corner is folded flat: take the other side.
      const d = points[2]
      const wx = d[0] - b[0], wy = d[1] - b[1], wz = d[2] - b[2]
      nx = uy * wz - uz * wy
      ny = uz * wx - ux * wz
      nz = ux * wy - uy * wx
      len = Math.hypot(nx, ny, nz)
    }
    if (len < 1e-9) return
    const n: V3 = [nx / len, ny / len, nz / len]
    // Along the face, level; then up it.
    const flat = Math.abs(n[1]) > 0.97
    const tl = flat ? 1 : Math.hypot(n[0], n[2])
    const t: V3 = flat ? [1, 0, 0] : [n[2] / tl, 0, -n[0] / tl]
    const up: V3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]
    const tile = TILE[surface]
    const map = (p: V3, i: number): [number, number] => {
      if (opts.fit) return [i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0]
      return [(p[0] * t[0] + p[2] * t[2] + (opts.shift ?? 0)) / tile, (p[0] * up[0] + p[1] * up[1] + p[2] * up[2]) / tile]
    }
    for (let i = 1; i + 1 < points.length; i++) {
      for (const k of [0, i, i + 1]) {
        const [s, r] = map(points[k], k)
        this.corner(points[k], opts.normals ? opts.normals[k] : n, s, r, surface, tint)
      }
    }
  }

  /** A box standing on (x, y, z), `w` by `d` and `h` tall. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, surface: Surface, o: BoxOptions = {}): void {
    const [tw, td] = typeof o.taper === 'object' ? o.taper : [o.taper ?? 1, o.taper ?? 1]
    const k = o.tint ?? 1
    this.at(x, y, z, o.yaw ?? 0, () => {
      const a = w / 2, b = d / 2, c = (w * tw) / 2, e = (d * td) / 2
      this.face([[-a, 0, b], [a, 0, b], [c, h, e], [-c, h, e]], surface, k)
      this.face([[a, 0, -b], [-a, 0, -b], [-c, h, -e], [c, h, -e]], surface, k)
      this.face([[a, 0, b], [a, 0, -b], [c, h, -e], [c, h, e]], surface, k)
      this.face([[-a, 0, -b], [-a, 0, b], [-c, h, e], [-c, h, -e]], surface, k)
      if (c > 0.001 && e > 0.001) this.face([[-c, h, e], [c, h, e], [c, h, -e], [-c, h, -e]], o.top ?? surface, k)
      if (o.bottom) this.face([[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]], surface, k * 0.6)
    })
  }

  /** A many-sided drum or cone, narrowing from `r0` to `r1`. */
  drum(
    x: number, y: number, z: number, r0: number, r1: number, h: number, sides: number, surface: Surface,
    o: { tint?: number; cap?: Surface | false; smooth?: boolean } = {},
  ): void {
    const k = o.tint ?? 1
    this.at(x, y, z, 0, () => {
      const step = (Math.PI * 2) / sides
      const p = (i: number, r: number, py: number): V3 => {
        const a = (i + 0.5) * step
        return [Math.sin(a) * r, py, Math.cos(a) * r]
      }
      const slope = (r0 - r1) / Math.hypot(h, r0 - r1)
      const nrm = (i: number): V3 => {
        const a = (i + 0.5) * step
        const l = Math.sqrt(Math.max(0, 1 - slope * slope))
        return [Math.sin(a) * l, slope, Math.cos(a) * l]
      }
      const wide = 2 * Math.max(r0, r1) * Math.sin(step / 2)
      for (let i = 0; i < sides; i++) {
        const pts = r1 < 0.001 ? [p(i, r0, 0), p(i + 1, r0, 0), p(i, 0, h)] : [p(i, r0, 0), p(i + 1, r0, 0), p(i + 1, r1, h), p(i, r1, h)]
        const normals = o.smooth ? (r1 < 0.001 ? [nrm(i), nrm(i + 1), nrm(i + 0.5)] : [nrm(i), nrm(i + 1), nrm(i + 1), nrm(i)]) : undefined
        this.face(pts, surface, k, { shift: i * wide, normals })
      }
      if (r1 > 0.001 && o.cap !== false) this.face(Array.from({ length: sides }, (_, i) => p(i, r1, h)), o.cap ?? surface, k)
    })
  }

  /** A round roof on a drum. */
  cone(x: number, y: number, z: number, r: number, h: number, sides: number, line: RoofLine, tint = 1): void {
    for (let i = 0; i + 1 < line.length; i++) {
      const [s0, y0] = line[i]
      const [s1, y1] = line[i + 1]
      this.drum(x, y + y0 * h, z, r * (1 - s0), r * (1 - s1), (y1 - y0) * h, sides, 'roof', { tint, cap: false })
    }
    this.at(x, y, z, 0, () => {
      const step = (Math.PI * 2) / sides
      // The dark underside of the eaves.
      this.face(Array.from({ length: sides }, (_, i): V3 => [Math.sin(-(i + 0.5) * step) * r, 0, Math.cos(-(i + 0.5) * step) * r]), 'wood', 0.45)
    })
  }

  /**
   * A roof over a `w` by `d` house whose ridge runs along x. A hipped roof slopes in on all four sides; a gabled one
   * only front and back, its ends filled with `end`.
   */
  roof(x: number, y: number, z: number, w: number, d: number, h: number, line: RoofLine, o: { gable?: Surface; over?: number; tint?: number } = {}): void {
    const over = o.over ?? 0.6
    const k = o.tint ?? 1
    this.at(x, y, z, 0, () => {
      const W = w / 2 + over
      const D = d / 2 + over
      const along = W >= D
      const ring = (s: number): [number, number] => {
        const inset = Math.min(W, D) * s
        if (o.gable) return [W, D * (1 - s)]
        return along ? [W - inset, D - inset] : [W - inset, D - inset]
      }
      for (let i = 0; i + 1 < line.length; i++) {
        const [a, b] = ring(line[i][0])
        const [c, e] = ring(line[i + 1][0])
        const y0 = line[i][1] * h
        const y1 = line[i + 1][1] * h
        this.face([[-a, y0, b], [a, y0, b], [c, y1, e], [-c, y1, e]], 'roof', k)
        this.face([[a, y0, -b], [-a, y0, -b], [-c, y1, -e], [c, y1, -e]], 'roof', k)
        if (!o.gable) {
          this.face([[a, y0, b], [a, y0, -b], [c, y1, -e], [c, y1, e]], 'roof', k)
          this.face([[-a, y0, -b], [-a, y0, b], [-c, y1, e], [-c, y1, -e]], 'roof', k)
        } else {
          const g = w / 2
          this.face([[g, y0, b], [g, y0, -b], [g, y1, -e], [g, y1, e]], o.gable, k)
          this.face([[-g, y0, -b], [-g, y0, b], [-g, y1, e], [-g, y1, -e]], o.gable, k)
          // Barge boards along the slopes, and the dark side of the overhang behind them.
          for (const s of [-1, 1]) {
            for (const q of [-1, 1]) {
              const p0: V3 = [s * W, y0 - 0.22, q * b], p1: V3 = [s * W, y1 - 0.22, q * e], p2: V3 = [s * W, y1, q * e], p3: V3 = [s * W, y0, q * b]
              this.face(s * q > 0 ? [p0, p1, p2, p3] : [p3, p2, p1, p0], 'wood', 0.8)
            }
          }
          for (const q of [-1, 1]) {
            const f: V3[] = [[-W, y0 - 0.02, q * b], [W, y0 - 0.02, q * b], [W, y1 - 0.02, q * e], [-W, y1 - 0.02, q * e]]
            this.face(q > 0 ? f.reverse() : f, 'wood', 0.4)
          }
        }
      }
      // Fascia and soffit.
      const t = 0.16
      if (!o.gable) this.face([[-W, 0, -D], [W, 0, -D], [W, 0, D], [-W, 0, D]], 'wood', 0.4)
      this.box(0, -t, D - 0.05, W * 2, t + 0.04, 0.1, 'wood', { tint: 0.8 })
      this.box(0, -t, -D + 0.05, W * 2, t + 0.04, 0.1, 'wood', { tint: 0.8 })
      if (!o.gable) {
        this.box(W - 0.05, -t, 0, 0.1, t + 0.04, D * 2, 'wood', { tint: 0.8 })
        this.box(-W + 0.05, -t, 0, 0.1, t + 0.04, D * 2, 'wood', { tint: 0.8 })
      }
      const [ra, rb] = ring(1)
      if (ra > 0.4 || rb > 0.4) this.box(0, h - 0.12, 0, Math.max(0.3, ra * 2 + 0.2), 0.3, Math.max(0.3, rb * 2 + 0.2), 'roof', { tint: 0.72, taper: [0.98, 0.5] })
    })
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}
