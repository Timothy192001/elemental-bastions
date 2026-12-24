// Builds one model out of faces: positions, normals, a texture laid out in metres (so stones are one size everywhere),
// baked shade, and for each corner its surface and how far the wind moves it.
import * as THREE from 'three'
import { SURFACE, TILE, type SurfaceName } from './surfaces.ts'

export type V3 = readonly [number, number, number]

export interface FaceOptions {
  shade?: number
  /** One picture stretched over the face, corners in order from the lower left. */
  fit?: boolean
  normals?: readonly V3[]
  /** Slides the picture along, metres. */
  shift?: number
  /** Metres of sway per corner. */
  sway?: readonly number[]
}

export interface BoxOptions {
  shade?: number
  /** The top's size against the foot's. */
  taper?: number | readonly [number, number]
  bottom?: boolean
  top?: SurfaceName
  yaw?: number
}

/** A hole in a wall: a window's or a door's edges, metres from the wall's middle and its foot. */
export interface Opening {
  x0: number
  x1: number
  y0: number
  y1: number
  door?: boolean
}

export interface RoofOptions {
  line: readonly (readonly [number, number])[]
  over: number
  gable?: SurfaceName
  /** How far the corners turn up. */
  lift?: number
  fine?: boolean
}

export class Shape {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly col: number[] = []
  private readonly surf: number[] = []
  private frame = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly n = new THREE.Vector3()
  /** Everything drawn while this is below 1 is darker: under eaves, inside porches. */
  shade = 1

  get triangles(): number {
    return this.pos.length / 9
  }

  /** Draw inside a frame moved and turned (y, then x, then z) from the present one. */
  at(x: number, y: number, z: number, yaw: number, draw: () => void, pitch = 0, roll = 0): void {
    const keep = this.frame
    this.frame = keep.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z))
    draw()
    this.frame = keep
  }

  private corner(p: V3, n: V3, u: number, v: number, name: SurfaceName, shade: number, sway: number): void {
    this.p.set(...p).applyMatrix4(this.frame)
    this.n.set(...n).transformDirection(this.frame)
    this.pos.push(this.p.x, this.p.y, this.p.z)
    this.nor.push(this.n.x, this.n.y, this.n.z)
    this.uv.push(u, v)
    // Light falls off where things meet the ground.
    const foot = name === 'leaves' || this.n.y > 0.7 || this.p.y > 1.6 ? 1 : 0.6 + 0.4 * Math.max(0, this.p.y / 1.6)
    const k = shade * foot * this.shade
    this.col.push(k, k, k)
    this.surf.push(SURFACE[name], sway)
  }

  /** A flat face, corners anticlockwise from outside. */
  face(points: readonly V3[], name: SurfaceName, o: FaceOptions = {}): void {
    let nx = 0, ny = 0, nz = 0
    for (let i = 0; i < points.length; i++) {
      const a = points[i]
      const b = points[(i + 1) % points.length]
      nx += (a[1] - b[1]) * (a[2] + b[2])
      ny += (a[2] - b[2]) * (a[0] + b[0])
      nz += (a[0] - b[0]) * (a[1] + b[1])
    }
    const len = Math.hypot(nx, ny, nz)
    if (len < 1e-9) return
    const n: V3 = [nx / len, ny / len, nz / len]
    const flat = Math.abs(n[1]) > 0.97
    const tl = flat ? 1 : Math.hypot(n[0], n[2])
    let t: V3 = flat ? [1, 0, 0] : [n[2] / tl, 0, -n[0] / tl]
    let up: V3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]
    if (name === 'timber' || name === 'bark') {
      // Grain runs along a beam, whichever way it lies.
      const span = (d: V3): number => {
        const s = points.map((q) => q[0] * d[0] + q[1] * d[1] + q[2] * d[2])
        return Math.max(...s) - Math.min(...s)
      }
      if (span(up) > span(t) * 1.2) [t, up] = [up, t]
    }
    const tile = TILE[name]
    const map = (p: V3, i: number): [number, number] => {
      if (o.fit) return [i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0]
      return [(p[0] * t[0] + p[1] * t[1] + p[2] * t[2] + (o.shift ?? 0)) / tile, (p[0] * up[0] + p[1] * up[1] + p[2] * up[2]) / tile]
    }
    for (let i = 1; i + 1 < points.length; i++) {
      for (const k of [0, i, i + 1]) {
        const [u, v] = map(points[k], k)
        this.corner(points[k], o.normals ? o.normals[k] : n, u, v, name, o.shade ?? 1, o.sway ? o.sway[k] : 0)
      }
    }
  }

  /** A box standing on (x, y, z). */
  box(x: number, y: number, z: number, w: number, h: number, d: number, name: SurfaceName, o: BoxOptions = {}): void {
    const [tw, td] = typeof o.taper === 'object' ? o.taper : [o.taper ?? 1, o.taper ?? 1]
    const a = w / 2, b = d / 2, c = a * tw, e = b * td
    const s = { shade: o.shade }
    this.at(x, y, z, o.yaw ?? 0, () => {
      this.face([[-a, 0, b], [a, 0, b], [c, h, e], [-c, h, e]], name, s)
      this.face([[a, 0, -b], [-a, 0, -b], [-c, h, -e], [c, h, -e]], name, s)
      this.face([[a, 0, b], [a, 0, -b], [c, h, -e], [c, h, e]], name, s)
      this.face([[-a, 0, -b], [-a, 0, b], [-c, h, e], [-c, h, -e]], name, s)
      if (c > 0.001 && e > 0.001) this.face([[-c, h, e], [c, h, e], [c, h, -e], [-c, h, -e]], o.top ?? name, s)
      if (o.bottom) this.face([[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]], name, { shade: (o.shade ?? 1) * 0.55 })
    })
  }

  /** A shape turned on a wheel: [radius, height] from the foot up. `round` smooths it; few sides stay faceted. */
  lathe(x: number, y: number, z: number, profile: readonly (readonly [number, number])[], sides: number, name: SurfaceName, o: { round?: boolean; shade?: number; turn?: number; cap?: SurfaceName | false } = {}): void {
    const stepA = (Math.PI * 2) / sides
    const dir = (i: number): [number, number] => [Math.sin((i + 0.5) * stepA + (o.turn ?? 0)), Math.cos((i + 0.5) * stepA + (o.turn ?? 0))]
    this.at(x, y, z, 0, () => {
      for (let k = 0; k + 1 < profile.length; k++) {
        const [r0, y0] = profile[k]
        const [r1, y1] = profile[k + 1]
        if (Math.abs(r0 - r1) + Math.abs(y0 - y1) < 1e-6) continue
        const l = Math.hypot(y1 - y0, r0 - r1)
        const out = (y1 - y0) / l
        const rise = (r0 - r1) / l
        const wide = 2 * Math.max(r0, r1) * Math.sin(stepA / 2)
        for (let i = 0; i < sides; i++) {
          const [s0, c0] = dir(i)
          const [s1, c1] = dir(i + 1)
          const pts: V3[] = []
          const nrm: V3[] = []
          const add = (r: number, h: number, s: number, c: number): void => {
            pts.push([s * r, h, c * r])
            nrm.push([s * out, rise, c * out])
          }
          add(r0, y0, s0, c0)
          if (r0 > 1e-4) add(r0, y0, s1, c1)
          add(r1, y1, s1, c1)
          if (r1 > 1e-4) add(r1, y1, s0, c0)
          this.face(pts, name, { shade: o.shade, normals: o.round ? nrm : undefined, shift: i * wide })
        }
      }
      const [r, h] = profile[profile.length - 1]
      if (r > 0.001 && o.cap !== false) {
        this.face(Array.from({ length: sides }, (_, i): V3 => [dir(i)[0] * r, h, dir(i)[1] * r]), o.cap ?? name, { shade: o.shade })
      }
    })
  }

  /** A pipe along a line of points, its radius changing from point to point. */
  tube(path: readonly V3[], radius: (t: number) => number, sides: number, name: SurfaceName, o: { shade?: number; flat?: number } = {}): void {
    const rings: { p: V3[]; n: V3[] }[] = []
    const dir = new THREE.Vector3()
    const side = new THREE.Vector3()
    const up = new THREE.Vector3()
    let last = new THREE.Vector3(0, 0, 1)
    path.forEach((q, i) => {
      const a = path[Math.max(0, i - 1)]
      const b = path[Math.min(path.length - 1, i + 1)]
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      if (Math.abs(dir.dot(last)) > 0.95) last = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
      side.crossVectors(last, dir).normalize()
      up.crossVectors(dir, side).normalize()
      last = up.clone()
      const r = radius(i / (path.length - 1))
      const ring = { p: [] as V3[], n: [] as V3[] }
      for (let k = 0; k < sides; k++) {
        const an = (k / sides) * Math.PI * 2
        const c = Math.cos(an)
        const s = Math.sin(an) * (o.flat ?? 1)
        const n: V3 = [side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s]
        ring.p.push([q[0] + n[0] * r, q[1] + n[1] * r, q[2] + n[2] * r])
        ring.n.push(n)
      }
      rings.push(ring)
    })
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < sides; k++) {
        const j = (k + 1) % sides
        const a = rings[i]
        const b = rings[i + 1]
        this.face([a.p[k], a.p[j], b.p[j], b.p[k]], name, { shade: o.shade, normals: [a.n[k], a.n[j], b.n[j], b.n[k]] })
      }
    }
    const end = rings[rings.length - 1]
    if (radius(1) > 0.01) this.face(end.p, name, { shade: o.shade })
    if (radius(0) > 0.01) this.face([...rings[0].p].reverse(), name, { shade: o.shade })
  }

  /** A wall `len` wide looking along +z with holes in it. Each hole has its reveals, and a window or a door set back. */
  wall(len: number, h: number, holes: readonly Opening[], name: SurfaceName, deep = 0.24): void {
    const cut = (v: number[]): number[] => [...new Set(v)].sort((a, b) => a - b)
    const xs = cut([-len / 2, len / 2, ...holes.flatMap((o) => [o.x0, o.x1])])
    const ys = cut([0, h, ...(h > 2 ? [1.2, h - 0.6] : []), ...holes.flatMap((o) => [o.y0, o.y1])])
    for (let j = 0; j + 1 < ys.length; j++) {
      for (let i = 0; i + 1 < xs.length; i++) {
        const cx = (xs[i] + xs[i + 1]) / 2
        const cy = (ys[j] + ys[j + 1]) / 2
        if (holes.some((o) => cx > o.x0 && cx < o.x1 && cy > o.y0 && cy < o.y1)) continue
        this.face([[xs[i], ys[j], 0], [xs[i + 1], ys[j], 0], [xs[i + 1], ys[j + 1], 0], [xs[i], ys[j + 1], 0]], name)
      }
    }
    for (const o of holes) {
      const { x0, x1, y0, y1 } = o
      const b = -deep
      this.face([[x0, y1, b], [x0, y1, 0], [x0, y0, 0], [x0, y0, b]], name, { shade: 0.72 })
      this.face([[x1, y1, 0], [x1, y1, b], [x1, y0, b], [x1, y0, 0]], name, { shade: 0.72 })
      this.face([[x0, y1, b], [x1, y1, b], [x1, y1, 0], [x0, y1, 0]], name, { shade: 0.5 })
      this.face([[x0, y0, 0], [x1, y0, 0], [x1, y0, b], [x0, y0, b]], 'trim', { shade: 0.9 })
      const pane: V3[] = [[x0, y0, b], [x1, y0, b], [x1, y1, b], [x0, y1, b]]
      this.face(pane, o.door ? 'timber' : 'window', { fit: !o.door, shade: o.door ? 0.85 : 1 })
    }
  }

  /** A roof over a `w` by `d` house at height `y`, ridge along the longer side (gabled: along x). */
  roof(y: number, w: number, d: number, h: number, o: RoofOptions): void {
    const W = w / 2 + o.over
    const D = d / 2 + o.over
    const m = Math.min(W, D)
    const lift = o.lift ?? 0
    const cuts = lift > 0 && o.fine ? 6 : 1
    const ring = (s: number): [number, number] => (o.gable ? [W, D * (1 - s)] : [W - m * s * 0.999, D - m * s * 0.999])
    // Corners rise with the cube of how near a corner is, and less further up the slope.
    const up = (t: number, s: number): number => (cuts > 1 ? lift * Math.abs(2 * t - 1) ** 3 * (1 - s) ** 2 : 0)
    const sides: readonly ((a: number, b: number, t: number) => [number, number])[] = [
      (a, b, t) => [mix(-a, a, t), b], (a, b, t) => [a, mix(b, -b, t)], (a, b, t) => [mix(a, -a, t), -b], (a, b, t) => [-a, mix(-b, b, t)],
    ]
    sides.forEach((side, q) => {
      if (o.gable && q % 2 === 1) return
      const point = (s: number, t: number, drop = 0): V3 => {
        const [a, b] = ring(s)
        const [x, z] = side(a, b, t)
        return [x, y + yAt(o.line, s) * h + up(t, s) - drop, z]
      }
      const inner = (t: number): V3 => {
        const [x, z] = side(w / 2 - 0.02, d / 2 - 0.02, t)
        return [x, y - 0.02, z]
      }
      for (let c = 0; c < cuts; c++) {
        const t0 = c / cuts
        const t1 = (c + 1) / cuts
        for (let i = 0; i + 1 < o.line.length; i++) {
          const s0 = o.line[i][0]
          const s1 = o.line[i + 1][0]
          this.face([point(s0, t0), point(s0, t1), point(s1, t1), point(s1, t0)], 'roof')
        }
        // Edge of the eaves, and the boards under them.
        this.face([point(0, t0, 0.2), point(0, t1, 0.2), point(0, t1), point(0, t0)], 'timber', { shade: 0.85 })
        this.face([point(0, t1, 0.2), point(0, t0, 0.2), inner(t0), inner(t1)], 'timber', { shade: 0.5 })
      }
    })
    if (o.gable) {
      const g = w / 2
      for (const s of [-1, 1]) {
        for (let i = 0; i + 1 < o.line.length; i++) {
          const [, b0] = ring(o.line[i][0])
          const [, b1] = ring(o.line[i + 1][0])
          const y0 = y + o.line[i][1] * h
          const y1 = y + o.line[i + 1][1] * h
          const end: V3[] = [[s * g, y0, b0], [s * g, y0, -b0], [s * g, y1, -b1], [s * g, y1, b1]]
          this.face(s > 0 ? end : end.reverse(), o.gable)
          for (const q of [-1, 1]) {
            // Barge boards, and the shadowed side of the overhang behind them.
            const a: V3 = [s * W, y0 - 0.26, q * b0], b: V3 = [s * W, y1 - 0.26, q * b1], c: V3 = [s * W, y1 + 0.03, q * b1], e: V3 = [s * W, y0 + 0.03, q * b0]
            this.face(s * q > 0 ? [a, b, c, e] : [e, c, b, a], 'timber', { shade: 0.95 })
            const f: V3[] = [[s * g, y0 - 0.03, q * b0], [s * W, y0 - 0.03, q * b0], [s * W, y1 - 0.03, q * b1], [s * g, y1 - 0.03, q * b1]]
            this.face(s * q > 0 ? f.reverse() : f, 'timber', { shade: 0.45 })
          }
        }
      }
    }
    if (!o.fine) return
    const [ra, rb] = ring(1)
    const top = y + h
    const cap = (path: V3[]): void => this.tube(path, () => 0.15, 5, 'roof', { shade: 0.8 })
    if (ra > 0.3) cap([[-ra, top, 0], [ra, top, 0]])
    else if (rb > 0.3) cap([[0, top, -rb], [0, top, rb]])
    if (!o.gable) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        cap([0, 0.12, 0.3, 0.55, 0.8, 1].map((s): V3 => {
          const [a, b] = ring(s)
          return [sx * a, y + yAt(o.line, s) * h + up(0, s) + 0.02, sz * b]
        }))
      }
    }
  }

  /** Sprays of leaves over a ball or an ellipsoid; lit as one round mass. */
  leaves(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, count: number, size: number, rnd: () => number, sway = 0.05): void {
    const n = new THREE.Vector3()
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    for (let i = 0; i < count; i++) {
      // Even over the ball (golden spiral), a few deeper in.
      const v = 1 - ((i + 0.5) / count) * 1.82
      const an = i * 2.39996 + rnd() * 0.5
      const flat = Math.sqrt(Math.max(0, 1 - v * v))
      n.set(Math.cos(an) * flat, v, Math.sin(an) * flat)
      const deep = 0.6 + 0.4 * Math.sqrt(rnd())
      const s = size * (0.8 + rnd() * 0.4) * 0.5
      const px = cx + n.x * Math.max(0, rx - s) * deep
      const py = cy + n.y * Math.max(0, ry - s) * deep
      const pz = cz + n.z * Math.max(0, rz - s) * deep
      a.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(n).normalize()
      b.crossVectors(n, a).addScaledVector(n, (rnd() - 0.5) * 1.3).normalize()
      const at = (u: number, w: number): V3 => [px + (a.x * u + b.x * w) * s, py + (a.y * u + b.y * w) * s, pz + (a.z * u + b.z * w) * s]
      const quad: V3[] = [at(-0.7, -0.7), at(0.7, -0.7), at(0.7, 0.7), at(-0.7, 0.7)]
      const lit: V3 = [n.x * 0.8, n.y * 0.7 + 0.45, n.z * 0.8]
      const normals = [lit, lit, lit, lit]
      const o = { fit: true, normals, shade: 0.52 + 0.3 * deep + 0.22 * n.y, sway: [sway, sway, sway, sway] }
      this.face(quad, 'leaves', o)
      this.face([quad[1], quad[0], quad[3], quad[2]], 'leaves', o)
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 2))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t

function yAt(line: readonly (readonly [number, number])[], s: number): number {
  for (let i = 0; i + 1 < line.length; i++) {
    const [s0, y0] = line[i]
    const [s1, y1] = line[i + 1]
    if (s <= s1) return mix(y0, y1, (s - s0) / (s1 - s0))
  }
  return 1
}
