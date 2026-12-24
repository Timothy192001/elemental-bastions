// The mason: puts chamfered stones, beams, curved roofs and turned shapes together into one geometry, with true-size
// texture coordinates, a surface number per vertex and shade baked in near the ground.
import * as THREE from 'three'
import { TILE_METRES, surfaceIndex, type Surface } from './surfaces.ts'

export interface Place {
  /** Turns about y, z and x, in radians. */
  ry?: number
  rz?: number
  rx?: number
  /** Multiplies the surface's own colour. */
  color?: number
  /** Metres cut off every edge of a block. */
  cut?: number
}

export interface RoofShape {
  /** Outline at the eaves, metres. */
  w: number
  d: number
  /** Rise from eaves to ridge. */
  h: number
  /** 1: straight slopes; above 1: sweeping up to the ridge. */
  curve?: number
  /** How far the corners of the eaves turn up. */
  flick?: number
  /** Ridge length as a share of the longer side: 1 is a gable, 0 a pyramid. */
  ridge?: number
  /** Ridge caps, eaves boards and rafter ends. */
  trim?: boolean
}

/** Metres: what a far-off piece leaves out for being short, or for being thin. */
const PLAIN_LEAST = 0.55
const PLAIN_THIN = 0.11

const m4 = new THREE.Matrix4()
const nm = new THREE.Matrix3()
const e = new THREE.Euler()
const q = new THREE.Quaternion()
const one = new THREE.Vector3(1, 1, 1)
const pos = new THREE.Vector3()
const v3 = new THREE.Vector3()
const n3 = new THREE.Vector3()
const tone = new THREE.Color()

export class Mason {
  private readonly p: number[] = []
  private readonly n: number[] = []
  private readonly uv: number[] = []
  private readonly c: number[] = []
  private readonly layers: number[] = []
  /** Everything added is placed inside this frame. */
  private frame = new THREE.Matrix4()
  /** For seeing from afar: plain edges, fewer sides, and nothing small. */
  private readonly plain: boolean

  constructor(plain = false) {
    this.plain = plain
  }

  private box(w: number, h: number, d: number, cut: number): THREE.BufferGeometry {
    return this.plain || cut <= 0.004 ? new THREE.BoxGeometry(w, h, d) : cutBox(w, h, d, cut)
  }
  private sides(n: number): number {
    return this.plain ? Math.max(4, Math.min(n, 8)) : n
  }

  /** Do `work` with everything moved to (x, y, z) and turned by `ry`. */
  at(x: number, y: number, z: number, ry: number, work: () => void): void {
    const before = this.frame
    this.frame = before.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z))
    work()
    this.frame = before
  }

  /** Add a finished shape. `uv: 'box'` lays the surface on by facing in metres; 'own' keeps the shape's own, scaled. */
  shape(g: THREE.BufferGeometry, surface: Surface, x: number, y: number, z: number, o: Place = {}, uv: 'box' | readonly [number, number] = 'box'): void {
    if (this.plain && surface !== 'glow') {
      g.computeBoundingBox()
      const b = g.boundingBox!.getSize(v3)
      const across = [b.x, b.y, b.z].sort((i, j) => i - j)
      if (across[2] < PLAIN_LEAST || across[1] < PLAIN_THIN) {
        g.dispose()
        return
      }
    }
    const flat = g.index ? g.toNonIndexed() : g
    const gp = flat.getAttribute('position')
    const gn = flat.getAttribute('normal')
    const gu = flat.getAttribute('uv')
    const tile = TILE_METRES[surface]
    const layer = surfaceIndex(surface)
    q.setFromEuler(e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ'))
    m4.compose(pos.set(x, y, z), q, one).premultiply(this.frame)
    nm.getNormalMatrix(m4)
    tone.set(o.color ?? 0xffffff)
    // Beams: the grain follows the longest side.
    flat.computeBoundingBox()
    const size = flat.boundingBox!.getSize(new THREE.Vector3())
    const long = surface === 'timber' ? (size.y >= size.x && size.y >= size.z ? 1 : size.x >= size.z ? 0 : 2) : -1
    // Pieces of the same size must not all show the same patch of the surface.
    const off = ((x * 0.37 + y * 0.71 + z * 0.53) % 1) * tile
    const own = uv === 'box' ? [1, 1] : uv
    // One facing per triangle, or a shape's coordinates would tear inside it.
    for (let i = 0; i < gp.count; i += 3) {
      let axis = 1
      n3.set(0, 0, 0)
      for (let k = 0; k < 3; k++) n3.add(v3.fromBufferAttribute(gn, i + k))
      // The flat ends of turned shapes are laid by facing too: their own coordinates would stretch.
      const facing = uv === 'box' || Math.abs(n3.y) > 2.9
      if (facing) {
        const ax = Math.abs(n3.x)
        const ay = Math.abs(n3.y)
        const az = Math.abs(n3.z)
        axis = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2
      }
      for (let k = i; k < i + 3; k++) {
        v3.fromBufferAttribute(gp, k)
        if (facing) {
          const xyz = [v3.x, v3.y, v3.z]
          let a = axis === 0 ? 2 : 0
          let b = axis === 1 ? 2 : 1
          if (b === long) [a, b] = [b, a]
          this.uv.push((xyz[a] + off) / tile, (xyz[b] + (long >= 0 ? off : 0)) / tile)
        } else this.uv.push((gu.getX(k) * own[0]) / tile, (gu.getY(k) * own[1]) / tile)
        v3.applyMatrix4(m4)
        n3.fromBufferAttribute(gn, k).applyMatrix3(nm).normalize()
        this.p.push(v3.x, v3.y, v3.z)
        this.n.push(n3.x, n3.y, n3.z)
        // Walls darken toward the ground they stand on.
        const low = surface === 'glow' || n3.y > 0.7 ? 1 : 0.62 + 0.38 * THREE.MathUtils.smoothstep(v3.y, -0.1, 1.5)
        this.c.push(tone.r * low, tone.g * low, tone.b * low)
        this.layers.push(layer)
      }
    }
    if (flat !== g) flat.dispose()
    g.dispose()
  }

  /** A block standing on y, its edges cut. */
  block(surface: Surface, w: number, h: number, d: number, x: number, y: number, z: number, o: Place = {}): void {
    const cut = Math.min(o.cut ?? 0.04, w * 0.3, h * 0.3, d * 0.3)
    this.shape(this.box(w, h, d, cut), surface, x, y + h / 2, z, o)
  }

  /** A block narrower at the top. */
  taper(surface: Surface, w: number, h: number, d: number, top: number, x: number, y: number, z: number, o: Place = {}): void {
    const g = faceted(this.box(w, h, d, Math.min(o.cut ?? 0.05, h * 0.2)))
    const a = g.getAttribute('position')
    for (let i = 0; i < a.count; i++) {
      const k = 1 + (top - 1) * (a.getY(i) / h + 0.5)
      a.setXYZ(i, a.getX(i) * k, a.getY(i), a.getZ(i) * k)
    }
    g.computeVertexNormals()
    this.shape(g, surface, x, y + h / 2, z, o)
  }

  /** A round or many-sided post standing on y. */
  post(surface: Surface, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 10, o: Place = {}): void {
    sides = this.sides(sides)
    const g = new THREE.CylinderGeometry(r1, r0, h, sides, 1)
    this.shape(sides <= 8 ? faceted(g) : g, surface, x, y + h / 2, z, o, sides <= 8 ? 'box' : [Math.max(0.5, Math.round(2 * Math.PI * r0)), h])
  }

  /** A beam from one point to another. */
  beam(surface: Surface, a: readonly [number, number, number], b: readonly [number, number, number], thick: number, o: Place = {}): void {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const dz = b[2] - a[2]
    const len = Math.hypot(dx, dy, dz)
    this.shape(this.box(thick, thick, len, thick * 0.12), surface, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, {
      ...o, ry: Math.atan2(dx, dz), rx: -Math.asin(dy / len),
    })
  }

  /** A turned shape: radius and height, from the bottom up. */
  lathe(surface: Surface, points: readonly (readonly [number, number])[], x: number, y: number, z: number, sides = 14, o: Place = {}): void {
    sides = this.sides(sides)
    let r = 0
    let len = 0
    points.forEach(([pr, py], i) => {
      r = Math.max(r, pr)
      if (i) len += Math.hypot(pr - points[i - 1][0], py - points[i - 1][1])
    })
    const g = new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), sides)
    this.shape(sides <= 8 ? faceted(g) : g, surface, x, y, z, o, [Math.max(1, Math.round(2 * Math.PI * r)), len])
  }

  /** A lump: a ball pushed out of round, the same way every time for the same `salt`. */
  lump(surface: Surface, rx: number, ry: number, rz: number, x: number, y: number, z: number, salt = 0, detail = 1, rough = 0.18, o: Place = {}): void {
    const g = new THREE.IcosahedronGeometry(1, this.plain ? Math.max(0, detail - 1) : detail)
    const a = g.getAttribute('position')
    for (let i = 0; i < a.count; i++) {
      v3.fromBufferAttribute(a, i)
      const k = 1 + rough * (Math.sin(v3.x * 3.1 + salt) * Math.sin(v3.y * 2.7 + salt * 1.7) + 0.6 * Math.sin(v3.z * 4.3 + salt * 2.3))
      a.setXYZ(i, v3.x * k * rx, v3.y * k * ry, v3.z * k * rz)
    }
    g.computeVertexNormals()
    if (surface === 'leaf') {
      // Rounded light on foliage: facings from the middle, not from the faces.
      const n = g.getAttribute('normal')
      for (let i = 0; i < a.count; i++) {
        v3.fromBufferAttribute(a, i).normalize()
        n.setXYZ(i, v3.x, v3.y, v3.z)
      }
    }
    this.shape(g, surface, x, y, z, o)
  }

  /** A half-round opening's ring of stones, standing in the x-y plane. */
  arch(surface: Surface, r: number, thick: number, deep: number, x: number, y: number, z: number, stones = 9): void {
    for (let i = 0; i < stones; i++) {
      const a = ((i + 0.5) / stones) * Math.PI
      const mid = r + thick / 2
      const wide = ((Math.PI * mid) / stones) * 0.97
      const key = i === (stones - 1) / 2 ? 1.25 : 1
      this.shape(this.box(wide, thick * key, deep * (key > 1 ? 1.12 : 1), 0.03), surface, x + Math.cos(a) * mid, y + Math.sin(a) * mid, z, { rz: a - Math.PI / 2 })
    }
  }

  /** A roof whose eaves lie at y. The ridge runs along the longer side. */
  roof(shape: RoofShape, x: number, y: number, z: number, o: Place = {}): void {
    const { w, d, h, curve = 1, flick = 0, ridge = 1, trim = true } = shape
    const alongX = w >= d
    const long = alongX ? w : d
    const wide = alongX ? d : w
    const r = Math.min(long * ridge, long) / 2
    const bent = curve > 1 || flick > 0
    const steps = bent ? (this.plain ? 2 : 5) : 1
    const cols = flick > 0 ? (this.plain ? 4 : 6) : 1
    // A point of the roof: t up the slope, s from -1 to 1 along the side.
    const halfLong = (t: number): number => long / 2 + (r - long / 2) * t
    const halfWide = (t: number): number => (wide / 2) * (1 - t)
    const rise = (t: number, s: number): number => h * t ** curve + flick * Math.abs(s) ** 3 * (1 - t) ** 2
    const side = (point: (t: number, s: number) => [number, number, number], width: (t: number) => number, flip: boolean): THREE.BufferGeometry => {
      const g = new THREE.PlaneGeometry(1, 1, cols, steps)
      const a = g.getAttribute('position')
      const u = g.getAttribute('uv')
      for (let i = 0; i < a.count; i++) {
        const s = a.getX(i) * 2
        const t = a.getY(i) + 0.5
        const [px, py, pz] = point(t, flip ? -s : s)
        a.setXYZ(i, px, py, pz)
        u.setXY(i, s * width(t), Math.hypot(t * (wide / 2), h * t ** curve))
      }
      g.computeVertexNormals()
      return g
    }
    const out = (a: number, b: number, c: number): [number, number, number] => (alongX ? [a, b, c] : [c, b, -a])
    for (const k of [1, -1]) {
      this.shape(side((t, s) => out(k * s * halfLong(t), rise(t, s), k * halfWide(t)), halfLong, false), 'roof', x, y, z, o, [1, 1])
      if (ridge < 1) this.shape(side((t, s) => out(k * halfLong(t), rise(t, s), -k * s * halfWide(t)), halfWide, false), 'roof', x, y, z, o, [1, 1])
    }
    // The underside, and boards along the eaves so the roof has a thickness.
    const under = new THREE.BoxGeometry(w - 0.1, 0.1, d - 0.1)
    this.shape(under, 'timber', x, y - 0.04, z, { ...o, color: 0x8a8078 })
    if (!trim) return
    this.at(x, y, z, o.ry ?? 0, () => {
      for (const k of [1, -1]) {
        for (let i = 0; i < cols; i++) {
          const s0 = (i / cols) * 2 - 1
          const s1 = ((i + 1) / cols) * 2 - 1
          this.beam('timber', out((s0 * long) / 2, rise(0, s0) - 0.05, (k * wide) / 2), out((s1 * long) / 2, rise(0, s1) - 0.05, (k * wide) / 2), 0.14)
          if (ridge < 1) this.beam('timber', out((k * long) / 2, rise(0, s0) - 0.05, (s0 * wide) / 2), out((k * long) / 2, rise(0, s1) - 0.05, (s1 * wide) / 2), 0.14)
        }
        // Hips, or the gable's barge boards.
        for (const j of [1, -1]) {
          for (let i = 0; i < steps; i++) {
            const t0 = i / steps
            const t1 = (i + 1) / steps
            const a = out(k * halfLong(t0), rise(t0, 1) + 0.03, j * halfWide(t0))
            const b = out(k * halfLong(t1), rise(t1, 1) + 0.03, j * halfWide(t1))
            this.beam(ridge < 1 ? 'dressed' : 'timber', a, b, ridge < 1 ? 0.17 : 0.18)
          }
        }
        const rafters = this.plain ? 0 : Math.max(2, Math.round(long / 0.8))
        for (let i = 0; i < rafters; i++) {
          const a = ((i + 0.5) / rafters - 0.5) * (long - 0.5)
          this.beam('timber', out(a, -0.16, k * (wide / 2 - 0.55)), out(a, -0.14, k * (wide / 2 - 0.05)), 0.1)
        }
      }
      if (r > 0.05) this.beam('dressed', out(-r - 0.08, h + 0.05, 0), out(r + 0.08, h + 0.05, 0), 0.26)
    })
  }

  get triangles(): number {
    return this.layers.length / 3
  }

  /** Everything added so far as one geometry. */
  finish(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('aSurface', new THREE.Float32BufferAttribute(this.layers, 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

function faceted(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g
  if (f !== g) g.dispose()
  f.computeVertexNormals()
  return f
}

/** A box with every edge and corner cut by `c`: 44 triangles, flat faces, round its own middle. */
export function cutBox(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2]
  const out: number[] = []
  // The corner of face `axis` nearest box corner (sx, sy, sz).
  const corner = (axis: number, sign: readonly number[]): number[] => half.map((v, i) => sign[i] * (i === axis ? v : v - c))
  const tri = (a: number[], b: number[], e2: number[]): void => {
    // Wound to face away from the middle.
    const nx = (b[1] - a[1]) * (e2[2] - a[2]) - (b[2] - a[2]) * (e2[1] - a[1])
    const ny = (b[2] - a[2]) * (e2[0] - a[0]) - (b[0] - a[0]) * (e2[2] - a[2])
    const nz = (b[0] - a[0]) * (e2[1] - a[1]) - (b[1] - a[1]) * (e2[0] - a[0])
    const away = nx * (a[0] + b[0] + e2[0]) + ny * (a[1] + b[1] + e2[1]) + nz * (a[2] + b[2] + e2[2])
    if (away >= 0) out.push(...a, ...b, ...e2)
    else out.push(...a, ...e2, ...b)
  }
  const quad = (a: number[], b: number[], e2: number[], f: number[]): void => {
    tri(a, b, e2)
    tri(a, e2, f)
  }
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3
    const v = (axis + 2) % 3
    const at = (a: number, su: number, sv: number): number[] => {
      const sign = [0, 0, 0]
      sign[axis] = a
      sign[u] = su
      sign[v] = sv
      return sign
    }
    for (const a of [1, -1]) quad(...([[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([su, sv]) => corner(axis, at(a, su, sv))) as [number[], number[], number[], number[]]))
    // The edges that run along `axis`.
    for (const su of [1, -1]) {
      for (const sv of [1, -1]) quad(corner(u, at(1, su, sv)), corner(u, at(-1, su, sv)), corner(v, at(-1, su, sv)), corner(v, at(1, su, sv)))
    }
  }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) tri(corner(0, [x, y, z]), corner(1, [x, y, z]), corner(2, [x, y, z]))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  g.computeVertexNormals()
  return g
}
