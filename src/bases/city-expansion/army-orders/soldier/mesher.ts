// Builds one merged geometry out of curved grids and bevelled blocks, each vertex with its bones, dye slot and surface.
import * as THREE from 'three'
import { BONE, type BoneName } from './rig.ts'
import { SLOT } from './look.ts'
import { LAYER } from './material.ts'

export type SlotName = keyof typeof SLOT
export interface Paint {
  slot: SlotName
  layer: keyof typeof LAYER
  rough: number
  metal?: number
  glow?: number
}
/** Two bones and the second one's share. */
export type Skin = readonly [BoneName, BoneName, number]
export type SkinOf = (x: number, y: number, z: number) => Skin
export type V = readonly [number, number, number]

export interface GridOptions {
  rows: number
  cols: number
  /** The surface: `v` 0..1 down the rows, `u` 0..1 along the columns. */
  at: (u: number, v: number) => V
  /** Row places, 0..1; even if left out. */
  vs?: readonly number[]
  us?: readonly number[]
  /** The last column meets the first. */
  closed?: boolean
  paint: Paint | ((v: number) => Paint)
  skin: SkinOf
  /** How open to the sky, 1 fully. */
  open?: (u: number, v: number) => number
  /** Metres across and down, for the cloth's threads. */
  size?: readonly [number, number]
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export { smooth }

export const only = (bone: BoneName): SkinOf => {
  const s: Skin = [bone, bone, 0]
  return () => s
}

export class Mesher {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private bone: number[] = []
  private part: number[] = []
  private surf: number[] = []
  private index: number[] = []
  /** For people far off: about a third of each surface's rows and columns, and nothing smaller than a few centimetres. */
  coarse = false
  /** Where the next parts go. */
  place = new THREE.Matrix4()

  grid(full: GridOptions): void {
    const o = this.coarse ? this.thin(full) : full
    if (!o) return
    const { rows, cols } = o, w = cols + 1
    const vs = o.vs ?? Array.from({ length: rows + 1 }, (_, i) => i / rows)
    const us = o.us ?? Array.from({ length: w }, (_, j) => j / cols)
    const p: THREE.Vector3[] = []
    for (const v of vs) for (const u of us) p.push(new THREE.Vector3(...o.at(u, v)))
    const get = (i: number, j: number): THREE.Vector3 => p[i * w + j]
    const n: THREE.Vector3[] = [], a = new THREE.Vector3(), b = new THREE.Vector3()
    for (let i = 0; i < vs.length; i++) for (let j = 0; j < w; j++) {
      const l = o.closed ? (j === 0 ? cols - 1 : j - 1) : Math.max(0, j - 1)
      const r = o.closed ? (j === cols ? 1 : j + 1) : Math.min(cols, j + 1)
      a.subVectors(get(i, r), get(i, l))
      b.subVectors(get(Math.min(vs.length - 1, i + 1), j), get(Math.max(0, i - 1), j))
      n.push(new THREE.Vector3().crossVectors(b, a))
    }
    // Where a row closes to a point, it faces the way its neighbours lean together.
    for (let i = 0; i < vs.length; i++) {
      if (!Array.from({ length: w }, (_, j) => n[i * w + j]).every((q) => q.lengthSq() < 1e-14)) continue
      const near = i === 0 ? 1 : i - 1, sum = new THREE.Vector3()
      for (let j = 0; j < cols; j++) sum.add(n[near * w + j])
      for (let j = 0; j < w; j++) n[i * w + j].copy(sum)
    }
    // A corner pinched to nothing takes the next row's facing (a normal of no length would shade as NaN).
    n.forEach((q, i) => {
      if (q.lengthSq() < 1e-14) q.copy(n[i >= w ? i - w : i + w])
      if (q.lengthSq() < 1e-14) q.set(0, 1, 0)
    })
    const size = o.size ?? [1, 1]
    const paintAt = (i: number): Paint => (typeof o.paint === 'function' ? o.paint((vs[i] + vs[i + 1]) / 2) : o.paint)
    const row = (i: number, paint: Paint): number => {
      const base = this.pos.length / 3
      for (let j = 0; j < w; j++) this.vertex(get(i, j), n[i * w + j], us[j] * size[0], vs[i] * size[1], o.skin, paint, o.open?.(us[j], vs[i]) ?? 1)
      return base
    }
    // Bands of another dye get rows of their own, so a hem has a clean edge.
    let top = row(0, paintAt(0))
    for (let i = 0; i < vs.length - 1; i++) {
      const paint = paintAt(i)
      const bottom = row(i + 1, paint)
      for (let j = 0; j < cols; j++) {
        if (get(i, j).distanceToSquared(get(i, j + 1)) > 1e-12) this.index.push(top + j, bottom + j, top + j + 1)
        if (get(i + 1, j).distanceToSquared(get(i + 1, j + 1)) > 1e-12) this.index.push(top + j + 1, bottom + j, bottom + j + 1)
      }
      const next = i + 2 < vs.length ? paintAt(i + 1) : paint
      top = next === paint || (next.slot === paint.slot && next.layer === paint.layer) ? bottom : row(i + 1, next)
    }
  }

  private thin(o: GridOptions): GridOptions | null {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i <= o.rows; i++) for (let j = 0; j <= 6; j++) o.at(j / 6, o.vs?.[i] ?? i / o.rows).forEach((x, k) => {
      lo[k] = Math.min(lo[k], x)
      hi[k] = Math.max(hi[k], x)
    })
    if (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 0.045) return null
    const vs = o.vs ?? Array.from({ length: o.rows + 1 }, (_, i) => i / o.rows), us = o.us ?? Array.from({ length: o.cols + 1 }, (_, i) => i / o.cols)
    const paint = (i: number): Paint => (typeof o.paint === 'function' ? o.paint((vs[i] + vs[i + 1]) / 2) : o.paint)
    // The ends stay, and every line where the dye changes.
    const every = vs.length > 12 ? 3 : vs.length > 5 ? 2 : 1
    const rows = vs.filter((_, i) => i === 0 || i === vs.length - 1 || i % every === 0 || paint(i).slot !== paint(i - 1).slot)
    const n = Math.min(o.cols, o.closed ? Math.max(4, Math.round(o.cols * 0.36)) : Math.max(2, Math.round(o.cols * 0.4)))
    return { ...o, vs: rows, rows: rows.length - 1, us: Array.from({ length: n + 1 }, (_, k) => us[Math.round((k * o.cols) / n)]), cols: n }
  }

  /** Rings [y, half width, half depth, z] from top to bottom; `push(angle, v)` moves the skin out (m). Angle 0 is the front. */
  loft(rings: readonly (readonly [number, number, number, number?])[], cols: number, o: {
    paint: Paint | ((v: number) => Paint); skin: SkinOf; x?: number; push?: (a: number, y: number) => number; between?: number
    open?: (a: number, y: number) => number; arc?: readonly [number, number]; square?: number
  }): void {
    const fine: [number, number, number, number][] = [], n = o.between ?? 1
    const val = (i: number, k: 0 | 1 | 2 | 3): number => rings[Math.max(0, Math.min(rings.length - 1, i))][k] ?? 0
    for (let i = 0; i < rings.length; i++) for (let s = 0; s < (i === rings.length - 1 ? 1 : n); s++) {
      const t = s / n
      const curve = (k: 0 | 1 | 2 | 3): number => {
        const [a, b, c, d] = [val(i - 1, k), val(i, k), val(i + 1, k), val(i + 2, k)]
        const m = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
        return Math.max(Math.min(b, c), Math.min(Math.max(b, c), m))
      }
      fine.push([curve(0), curve(1), curve(2), curve(3)])
    }
    const rows = fine.length - 1, [from, to] = o.arc ?? [-Math.PI, Math.PI], e = o.square ?? 1
    let around = 0, down = 0
    fine.forEach((r, i) => {
      around += ((r[1] + r[2]) * (to - from)) / 2 / fine.length
      if (i) down += Math.hypot(r[0] - fine[i - 1][0], r[1] - fine[i - 1][1])
    })
    const pow = (x: number): number => Math.sign(x) * Math.pow(Math.abs(x), e)
    this.grid({
      rows, cols, closed: !o.arc, paint: o.paint, skin: o.skin, size: [around, down],
      at: (u, v) => {
        const r = fine[Math.round(v * rows)], a = from + (to - from) * u, k = o.push?.(a, r[0]) ?? 0
        return [(o.x ?? 0) + pow(Math.sin(a)) * (r[1] + k), r[0], (r[3] ?? 0) + pow(Math.cos(a)) * (r[2] + k)]
      },
      ...(o.open ? { open: (u: number, v: number) => o.open!(from + (to - from) * u, fine[Math.round(v * rows)][0]) } : {}),
    })
  }

  /** A round bar along a line of points. */
  tube(line: readonly V[], radius: number | ((v: number) => number), cols: number, paint: Paint | ((v: number) => Paint), skin: SkinOf, flat = 1): void {
    const pts = line.map((q) => new THREE.Vector3(...q)), rows = pts.length - 1
    const len = pts.reduce((s, q, i) => (i ? s + q.distanceTo(pts[i - 1]) : 0), 0)
    const r = typeof radius === 'number' ? () => radius : radius
    const side: THREE.Vector3[] = [], up: THREE.Vector3[] = []
    let ref = Math.abs(pts[1].clone().sub(pts[0]).normalize().y) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)
    pts.forEach((_, i) => {
      const t = pts[Math.min(rows, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize()
      const s = new THREE.Vector3().crossVectors(t, ref).normalize(), q = new THREE.Vector3().crossVectors(s, t)
      side.push(s)
      up.push(q)
      ref = q
    })
    this.grid({
      rows, cols, closed: true, paint, skin, size: [r(0.5) * 6.28, len],
      at: (u, v) => {
        const i = Math.round(v * rows), a = u * Math.PI * 2, k = r(v), c = Math.cos(a) * k, s = Math.sin(a) * k * flat, q = pts[i]
        return [q.x + side[i].x * c + up[i].x * s, q.y + side[i].y * c + up[i].y * s, q.z + side[i].z * c + up[i].z * s]
      },
    })
  }

  ball(c: V, r: V, rows: number, cols: number, paint: Paint, skin: SkinOf, tilt = 0): void {
    const ct = Math.cos(tilt), st = Math.sin(tilt)
    this.grid({
      rows, cols, closed: true, paint, skin, size: [(r[0] + r[2]) * 3.14, r[1] * 3.14],
      at: (u, v) => {
        const a = u * Math.PI * 2, b = v * Math.PI, s = v === 0 || v === 1 ? 0 : Math.sin(b)
        const x = Math.sin(a) * s * r[0], y = Math.cos(b) * r[1], z = Math.cos(a) * s * r[2]
        return [c[0] + x, c[1] + y * ct - z * st, c[2] + y * st + z * ct]
      },
    })
  }

  /** A block with bevelled edges and flat faces; `taper` narrows its top. */
  block(c: V, h: V, bevel: number, paint: Paint, skin: SkinOf, taper = 1): void {
    if (this.coarse && Math.max(...h) < 0.02) return
    const b = Math.min(bevel, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9)
    const ring = (y: number, inset: number): V[] => {
      const k = 1 + (taper - 1) * ((y / h[1] + 1) / 2)
      const x = h[0] * k - inset, z = h[2] * k - inset, q = Math.min(b, x * 0.9, z * 0.9)
      return ([[x - q, z], [x, z - q], [x, -z + q], [x - q, -z], [-x + q, -z], [-x, -z + q], [-x, z - q], [-x + q, z]] as const)
        .map(([px, pz]) => [c[0] + px, c[1] + y, c[2] + pz] as const)
    }
    const rings = [ring(-h[1], b), ring(-h[1] + b, 0), ring(h[1] - b, 0), ring(h[1], b)]
    for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) this.face([rings[i][j], rings[i][(j + 1) % 8], rings[i + 1][(j + 1) % 8], rings[i + 1][j]], paint, skin)
    this.face(rings[3], paint, skin)
    this.face([...rings[0]].reverse(), paint, skin)
  }

  /** One flat, many-sided face. */
  face(pts: readonly V[], paint: Paint, skin: SkinOf): void {
    const q = pts.map((v) => new THREE.Vector3(...v)), n = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3()
    for (let i = 1; i < q.length - 1; i++) n.add(e.subVectors(q[i], q[0]).cross(f.subVectors(q[i + 1], q[0])))
    n.normalize()
    const base = this.pos.length / 3
    const [u, v]: ('x' | 'y' | 'z')[] = Math.abs(n.y) > 0.7 ? ['x', 'z'] : Math.abs(n.x) > 0.7 ? ['z', 'y'] : ['x', 'y']
    for (const s of q) this.vertex(s, n, s[u], s[v], skin, paint, 1)
    for (let i = 1; i < q.length - 1; i++) this.index.push(base, base + i, base + i + 1)
  }

  /** A flat outline (x, y) given a thickness and a sharper rim: blades, plates. */
  plate(outline: readonly (readonly [number, number])[], thick: number, paint: Paint, skin: SkinOf, edge = 0.25): void {
    const cx = outline.reduce((s, q) => s + q[0], 0) / outline.length, cy = outline.reduce((s, q) => s + q[1], 0) / outline.length
    const inner = outline.map(([x, y]) => [cx + (x - cx) * (1 - edge), cy + (y - cy) * (1 - edge * 0.6)] as const)
    for (const s of [1, -1]) {
      this.face(inner.map(([x, y]) => [x, y, s * thick] as const), paint, skin)
      outline.forEach((a, i) => {
        const j = (i + 1) % outline.length, b = outline[j]
        this.face([[inner[i][0], inner[i][1], s * thick], [a[0], a[1], 0], [b[0], b[1], 0], [inner[j][0], inner[j][1], s * thick]], paint, skin)
      })
    }
  }

  private vertex(q: THREE.Vector3, n: THREE.Vector3, u: number, v: number, skin: SkinOf, paint: Paint, open: number): void {
    const t = q.clone().applyMatrix4(this.place), m = n.clone().transformDirection(this.place)
    const s = skin(t.x, t.y, t.z)
    this.pos.push(t.x, t.y, t.z)
    this.nor.push(m.x, m.y, m.z)
    this.uv.push(u, v)
    this.bone.push(BONE[s[0]], BONE[s[1]], s[2])
    this.part.push(SLOT[paint.slot], open)
    this.surf.push(paint.rough, paint.metal ?? 0, LAYER[paint.layer], paint.glow ?? 0)
  }

  get triangles(): number {
    return this.index.length / 3
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    const put = (name: string, a: number[], n: number): void => void g.setAttribute(name, new THREE.Float32BufferAttribute(a, n))
    put('position', this.pos, 3)
    put('normal', this.nor, 3)
    put('uv', this.uv, 2)
    put('aBone', this.bone, 3)
    put('aPart', this.part, 2)
    put('aSurf', this.surf, 4)
    g.setIndex(this.index)
    return g
  }
}
