// The tools the four champions are made with: lofted plates with a thickness and rolled rims, tubes, blades, hewn stone and
// crystal, all gathered into one skinned mesh a material. Shapes only; what they are made into is `siegeBossMeshes.ts`.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '../../core/index.ts'
import { BONE, type BoneId } from './bossRig.ts'

export type Stuff = 'plate' | 'trim' | 'cloth' | 'accent' | 'glow'
export const STUFFS: readonly Stuff[] = ['plate', 'trim', 'cloth', 'accent', 'glow']

const TAU = Math.PI * 2
const RAD = Math.PI / 180

export interface Ring { y: number; rx: number; rz: number; x?: number; z?: number }
export interface LoftOptions {
  /** Degrees, 0 in front and + toward its left. Left out: all the way round. */
  arc?: readonly [number, number]
  seg?: number
  /** 2 is round, more is boxier. */
  square?: number
  /** A ridge down the front, in metres. */
  keel?: number
  /** Fine ridges all round: how many, how deep. */
  flutes?: readonly [number, number]
  thick?: number
  capTop?: boolean
  capBottom?: boolean
}

const pow = (v: number, e: number): number => Math.sign(v) * Math.abs(v) ** e

function ringPoint(r: Ring, a: number, o: LoftOptions, inset: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 2 / (o.square ?? 2)
  const [s, c] = [Math.sin(a), Math.cos(a)]
  const ridge = (o.keel ?? 0) * Math.max(0, c) ** 14
  const flute = o.flutes ? o.flutes[1] * Math.cos(a * o.flutes[0]) : 0
  return out.set((r.x ?? 0) + (r.rx - inset + flute) * pow(s, e), r.y, (r.z ?? 0) + (r.rz - inset + flute) * pow(c, e) + ridge)
}

/** Smooths a short list of rings into a longer one (a curve through all of them). */
export function curved(rings: readonly Ring[], n: number): Ring[] {
  if (n <= rings.length) return [...rings]
  const at = (i: number): Ring => rings[Math.min(rings.length - 1, Math.max(0, i))]
  const cr = (a: number, b: number, c: number, d: number, t: number): number =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  return Array.from({ length: n }, (_, i) => {
    const u = (i / (n - 1)) * (rings.length - 1)
    const k = Math.min(rings.length - 2, Math.floor(u))
    const t = u - k
    const f = (g: (r: Ring) => number): number => cr(g(at(k - 1)), g(at(k)), g(at(k + 1)), g(at(k + 2)), t)
    return { y: f((r) => r.y), rx: Math.max(0.001, f((r) => r.rx)), rz: Math.max(0.001, f((r) => r.rz)), x: f((r) => r.x ?? 0), z: f((r) => r.z ?? 0) }
  })
}

/** The line a ring runs along: for the rolled rim of a plate. */
export function rimLine(r: Ring, o: LoftOptions, grow = 0): THREE.Vector3[] {
  const seg = o.seg ?? 24
  const [a0, a1] = o.arc ? [o.arc[0] * RAD, o.arc[1] * RAD] : [0, TAU]
  return Array.from({ length: seg + (o.arc ? 1 : 0) }, (_, i) => ringPoint(r, a0 + ((a1 - a0) * i) / seg, o, -grow, new THREE.Vector3()))
}

class Weave {
  readonly pos: number[] = []
  readonly idx: number[] = []
  put(v: THREE.Vector3): number {
    return this.pos.push(v.x, v.y, v.z) / 3 - 1
  }
  /** Joins two rows of points; `wrap` closes the row on itself. */
  strip(a: readonly number[], b: readonly number[], wrap = false): void {
    const n = a.length - (wrap ? 0 : 1)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % a.length
      this.idx.push(a[i], a[j], b[i], a[j], b[j], b[i])
    }
  }
  fan(row: readonly number[], mid: THREE.Vector3, up: boolean, wrap: boolean): void {
    const m = this.put(mid)
    const ring = row.map((i) => this.put(new THREE.Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])))
    for (let i = 0; i < ring.length - (wrap ? 0 : 1); i++) {
      const j = (i + 1) % ring.length
      if (up) this.idx.push(m, ring[i], ring[j])
      else this.idx.push(m, ring[j], ring[i])
    }
  }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    return g
  }
}

/** A skin over rings, given from the bottom up. With `thick` it is a plate with an inside and edges. */
export function loft(rings: readonly Ring[], o: LoftOptions = {}): THREE.BufferGeometry {
  const seg = o.seg ?? 24
  const closed = !o.arc
  const [a0, a1] = o.arc ? [o.arc[0] * RAD, o.arc[1] * RAD] : [0, TAU]
  const n = seg + (closed ? 0 : 1)
  const w = new Weave()
  const v = new THREE.Vector3()
  const rows = (inset: number): number[][] =>
    rings.map((r) => Array.from({ length: n }, (_, i) => w.put(ringPoint(r, a0 + ((a1 - a0) * i) / seg, o, inset, v))))
  const outer = rows(0)
  for (let k = 0; k + 1 < rings.length; k++) w.strip(outer[k], outer[k + 1], closed)
  if (o.thick) {
    const inner = rows(o.thick)
    for (let k = 0; k + 1 < rings.length; k++) w.strip(inner[k + 1], inner[k], closed)
    const again = (row: readonly number[]): number[] => row.map((i) => w.put(v.set(w.pos[i * 3], w.pos[i * 3 + 1], w.pos[i * 3 + 2])))
    const last = rings.length - 1
    w.strip(again(outer[last]), again(inner[last]), closed)
    w.strip(again(inner[0]), again(outer[0]), closed)
    if (!closed) {
      const col = (rs: readonly number[][], i: number): number[] => again(rs.map((r) => r[i]))
      w.strip(col(outer, 0), col(inner, 0))
      w.strip(col(inner, seg), col(outer, seg))
    }
  }
  const mid = (r: Ring): THREE.Vector3 => new THREE.Vector3(r.x ?? 0, r.y, r.z ?? 0)
  if (o.capTop) w.fan(outer[rings.length - 1], mid(rings[rings.length - 1]), true, closed)
  if (o.capBottom) w.fan(outer[0], mid(rings[0]), false, closed)
  return w.done()
}

/** A tube along points. `radius` may change along it (0..1); `flat` squeezes it across its second axis. */
export function tube(points: readonly THREE.Vector3[], radius: number | ((t: number) => number), sides = 8, closed = false, flat = 1): THREE.BufferGeometry {
  const w = new Weave()
  const n = points.length
  const t = new THREE.Vector3()
  const last = new THREE.Vector3()
  const u = new THREE.Vector3()
  const b = new THREE.Vector3()
  const p = new THREE.Vector3()
  const rows: number[][] = []
  for (let i = 0; i < n; i++) {
    const prev = points[closed ? (i + n - 1) % n : Math.max(0, i - 1)]
    const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
    t.copy(next).sub(prev).normalize()
    if (i === 0) {
      u.set(0, 1, 0)
      if (Math.abs(t.y) > 0.9) u.set(1, 0, 0)
      u.addScaledVector(t, -u.dot(t)).normalize()
    } else u.addScaledVector(t, -u.dot(t)).normalize()
    last.copy(t)
    b.crossVectors(t, u)
    const r = typeof radius === 'number' ? radius : radius(n > 1 ? i / (n - 1) : 0)
    rows.push(Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * TAU
      return w.put(p.copy(points[i]).addScaledVector(u, Math.cos(a) * r * flat).addScaledVector(b, Math.sin(a) * r))
    }))
  }
  for (let i = 0; i + 1 < n; i++) w.strip(rows[i], rows[i + 1], true)
  if (closed) w.strip(rows[n - 1], rows[0], true)
  else {
    w.fan(rows[n - 1], points[n - 1], true, true)
    w.fan(rows[0], points[0], false, true)
  }
  return w.done()
}

export const vec = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

/** Points on a smooth curve through a few. */
export function bent(points: readonly THREE.Vector3[], n: number): THREE.Vector3[] {
  return new THREE.CatmullRomCurve3([...points]).getPoints(n - 1)
}

/** One height of a blade: how far its edge (+z) and its back (-z) stand out, and half its thickness at the ridge. */
export interface BladeRow { y: number; edge: number; back: number; thick: number; ridge?: number }

/** A blade standing on +y with its edge toward +z: ground to an edge on both sides, with a ridge or fuller between. */
export function blade(rows: readonly BladeRow[]): THREE.BufferGeometry {
  const w = new Weave()
  const cols = rows.map((r) => {
    const m = r.ridge ?? (r.edge - r.back) * 0.5 * 0.2
    const flat = Math.min(r.edge, r.back) * 0.35
    return [
      vec(0, r.y, r.edge), vec(r.thick, r.y, m + flat), vec(r.thick * 0.8, r.y, m - flat), vec(0, r.y, -r.back),
      vec(-r.thick * 0.8, r.y, m - flat), vec(-r.thick, r.y, m + flat),
    ].map((p) => w.put(p))
  })
  for (let i = 0; i + 1 < rows.length; i++) w.strip(cols[i], cols[i + 1], true)
  const end = (i: number): THREE.Vector3 => vec(0, rows[i].y, (rows[i].edge - rows[i].back) / 2)
  w.fan(cols[rows.length - 1], end(rows.length - 1), true, true)
  w.fan(cols[0], end(0), false, true)
  return toCreasedNormals(w.done(), 0.3)
}

/** A block of stone, broken and not cut: rounded corners, flat split faces, small dents. Its middle is at the origin. */
export function hewn(wide: number, high: number, deep: number, seed: number, detail = 7, rough = 0.05): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const g = new THREE.BoxGeometry(1, 1, 1, detail, detail, detail)
  const p = g.attributes.position as THREE.BufferAttribute
  const cuts = Array.from({ length: 9 }, () => ({
    n: vec(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), d: 0.42 + rnd() * 0.15,
  }))
  const v = new THREE.Vector3()
  const s = new THREE.Vector3()
  const phase = [rnd() * 9, rnd() * 9, rnd() * 9]
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    s.copy(v).normalize().multiplyScalar(0.62)
    v.lerp(s, 0.42)
    for (const c of cuts) {
      const over = v.dot(c.n) - c.d
      if (over > 0) v.addScaledVector(c.n, -over)
    }
    const k = 1 + rough * (Math.sin(v.x * 11 + phase[0]) * Math.sin(v.y * 13 + phase[1]) * Math.sin(v.z * 12 + phase[2]) * 1.6 + Math.sin(v.x * 27 + v.y * 31 + v.z * 23 + phase[0]) * 0.5)
    p.setXYZ(i, v.x * k * wide, v.y * k * high, v.z * k * deep)
  }
  return toCreasedNormals(g, 0.42)
}

/** A crystal growing up +y from the origin: six uneven faces, broken to a slanted point. */
export function crystal(length: number, radius: number, seed: number, lean = 0.12): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const w = new Weave()
  const sides = 6
  const size = Array.from({ length: sides }, () => 0.72 + rnd() * 0.5)
  const start = rnd() * TAU
  const tip = vec((rnd() - 0.5) * lean * length, length, (rnd() - 0.5) * lean * length)
  const row = (y: number, r: number, k: number): number[] =>
    size.map((s, i) => {
      const a = start + (i / sides) * TAU
      return w.put(vec(Math.sin(a) * r * s + tip.x * k, y + (rnd() - 0.5) * 0.08 * length * k, Math.cos(a) * r * s + tip.z * k))
    })
  const rows = [row(0, radius, 0), row(length * 0.34, radius * 1.06, 0.3), row(length * (0.66 + rnd() * 0.1), radius * 0.74, 0.7)]
  for (let i = 0; i < 2; i++) w.strip(rows[i], rows[i + 1], true)
  w.fan(rows[2], tip, true, true)
  return toCreasedNormals(w.done(), 0.2)
}

export interface Place { at?: readonly [number, number, number]; turn?: readonly [number, number, number]; size?: number | readonly [number, number, number] }

const M = new THREE.Matrix4()
export function put(g: THREE.BufferGeometry, p: Place): THREE.BufferGeometry {
  const s = p.size ?? 1
  M.compose(
    new THREE.Vector3(...(p.at ?? [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.turn ?? [0, 0, 0]), 'YXZ')),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
  )
  return g.applyMatrix4(M)
}

/** One bone, or how much of each of two at this place. */
export type Bind = BoneId | ((x: number, y: number, z: number) => readonly [BoneId, BoneId, number])

export interface AddOptions {
  /** Metres of texture to a repeat. */
  grain?: number
  /** Make it for both sides: it is given for the left one (+x), and its bones end in 'L'. */
  both?: boolean
  /** Darker toward the bottom (0..1): grime, and the shade under what lies over it. */
  shade?: number
}

interface Heap { pos: number[]; nor: number[]; uv: number[]; col: number[]; si: number[]; sw: number[] }

const other = (b: BoneId): BoneId => (/[a-z]L$/.test(b) ? (`${b.slice(0, -1)}R` as BoneId) : b)

export class Smith {
  /** How finely round things are cut: 1 is full. */
  readonly fine: number
  private readonly heaps = new Map<Stuff, Heap>()

  constructor(fine: number) {
    this.fine = fine
  }

  /** Round things get this many sides. */
  n(full: number, least = 6): number {
    return Math.max(least, Math.round(full * this.fine))
  }

  add(stuff: Stuff, geo: THREE.BufferGeometry, bind: Bind, color: number, o: AddOptions = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    this.take(stuff, g, bind, color, o, 1)
    if (o.both) this.take(stuff, g, bind, color, o, -1)
    if (g !== geo) g.dispose()
    geo.dispose()
    return this
  }

  private take(stuff: Stuff, g: THREE.BufferGeometry, bind: Bind, color: number, o: AddOptions, side: 1 | -1): void {
    let h = this.heaps.get(stuff)
    if (!h) this.heaps.set(stuff, (h = { pos: [], nor: [], uv: [], col: [], si: [], sw: [] }))
    const p = g.attributes.position
    const q = g.attributes.normal
    g.computeBoundingBox()
    const box = g.boundingBox!
    const high = Math.max(0.01, box.max.y - box.min.y)
    const c = new THREE.Color(color)
    const grain = 1 / (o.grain ?? 1)
    for (let t = 0; t < p.count; t += 3) {
      // the texture lies on each triangle from the side it faces most
      let [nx, ny, nz] = [0, 0, 0]
      for (let k = 0; k < 3; k++) {
        nx += Math.abs(q.getX(t + k))
        ny += Math.abs(q.getY(t + k))
        nz += Math.abs(q.getZ(t + k))
      }
      for (let k = 0; k < 3; k++) {
        const i = t + (side > 0 ? k : 2 - k)
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
        h.pos.push(x * side, y, z)
        h.nor.push(q.getX(i) * side, q.getY(i), q.getZ(i))
        if (ny >= nx && ny >= nz) h.uv.push(x * grain, z * grain)
        else if (nx >= nz) h.uv.push(z * grain, y * grain)
        else h.uv.push(x * grain, y * grain)
        const low = 1 - (o.shade ?? 0.25) * (1 - (y - box.min.y) / high)
        const spot = 0.93 + 0.07 * Math.sin(x * 5.1 + y * 3.7) * Math.sin(z * 4.3 - y * 2.9)
        h.col.push(c.r * low * spot, c.g * low * spot, c.b * low * spot)
        if (typeof bind === 'string') {
          h.si.push(BONE[side > 0 ? bind : other(bind)], 0, 0, 0)
          h.sw.push(1, 0, 0, 0)
        } else {
          const [a, b, w] = bind(x, y, z)
          const k2 = Math.min(1, Math.max(0, w))
          h.si.push(BONE[side > 0 ? a : other(a)], BONE[side > 0 ? b : other(b)], 0, 0)
          h.sw.push(1 - k2, k2, 0, 0)
        }
      }
    }
  }

  /** The heap of one material as a skinned shape, or null when nothing was made of it. */
  finish(stuff: Stuff): THREE.BufferGeometry | null {
    const h = this.heaps.get(stuff)
    if (!h) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(h.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(h.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(h.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(h.col, 3))
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(h.si, 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(h.sw, 4))
    this.heaps.delete(stuff)
    return g
  }
}
