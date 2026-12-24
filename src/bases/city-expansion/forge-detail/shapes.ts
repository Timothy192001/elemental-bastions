// The shapes the forge is built from, and `Kit`, which joins them into one mesh a surface. Edges are chamfered so that
// they catch the light, and every face is mapped in metres, so that wood has the same grain on a beam as on a haft.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TILE, type SurfaceId } from './surfaces.ts'

export type KitSurface = SurfaceId | 'glow'
export type Tint = readonly [number, number, number]

/** A box with worn edges, in 44 triangles: every corner keeps its own side's normal, so the bevels shade round. */
export function block(w: number, h: number, d: number, edge = 0.02): THREE.BufferGeometry {
  const e = Math.min(edge, w * 0.45, h * 0.45, d * 0.45)
  const half = [w / 2, h / 2, d / 2]
  const position: number[] = []
  const normal: number[] = []
  type Corner = readonly [axis: number, s: readonly number[]]
  const spot = ([axis, s]: Corner): number[] => [0, 1, 2].map((k) => s[k] * (half[k] - (k === axis ? 0 : e)))
  const tri = (a: Corner, b: Corner, c: Corner, out: readonly number[]): void => {
    const [p, q, r] = [spot(a), spot(b), spot(c)]
    const [ux, uy, uz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
    const [vx, vy, vz] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
    const facing = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2]
    for (const v of facing > 0 ? [a, b, c] : [a, c, b]) {
      position.push(...spot(v))
      normal.push(...[0, 1, 2].map((k) => (k === v[0] ? v[1][k] : 0)))
    }
  }
  const signs = [-1, 1]
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3
    const v = (axis + 2) % 3
    const s = (a: number, b: number, c: number): number[] => {
      const o = [0, 0, 0]
      o[axis] = a
      o[u] = b
      o[v] = c
      return o
    }
    for (const a of signs) {
      tri([axis, s(a, -1, -1)], [axis, s(a, 1, -1)], [axis, s(a, 1, 1)], s(a, 0, 0))
      tri([axis, s(a, -1, -1)], [axis, s(a, 1, 1)], [axis, s(a, -1, 1)], s(a, 0, 0))
    }
    for (const b of signs) for (const c of signs) {
      tri([u, s(-1, b, c)], [u, s(1, b, c)], [v, s(1, b, c)], s(0, b, c))
      tri([u, s(-1, b, c)], [v, s(1, b, c)], [v, s(-1, b, c)], s(0, b, c))
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) tri([0, [x, y, z]], [1, [x, y, z]], [2, [x, y, z]], [x, y, z])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2))
  return g
}

/** Turned about y: `points` are radius, height, from the foot up. */
export const turned = (points: readonly (readonly [number, number])[], sides = 16): THREE.BufferGeometry =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides)

/** A pole along y, its middle at the origin. */
export const pole = (r: number, h: number, sides = 9, top = r): THREE.BufferGeometry => new THREE.CylinderGeometry(top, r, h, sides, 1)

/** A bent bar, cord or strap through some points. */
export const bar = (points: readonly (readonly [number, number, number])[], r: number, segments = 12, sides = 6, closed = false): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), segments, r, sides, closed)

export const ring = (r: number, tube: number, sides = 18, around = 6): THREE.BufferGeometry => new THREE.TorusGeometry(r, tube, around, sides)

/** One place along a blade: the middle, how far the metal goes to either side along (nx, ny), and half its thickness. */
export interface Station { x: number; y: number; nx: number; ny: number; a: number; b: number; t: number }

/** A forged blade in the xy plane: a ridge along its middle, ground down to both edges, facet by facet. */
export function blade(stations: readonly Station[]): THREE.BufferGeometry {
  const position: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => { position.push(...a, ...b, ...c, ...a, ...c, ...d) }
  const section = (s: Station): number[][] => [
    [s.x - s.nx * s.a, s.y - s.ny * s.a, 0], [s.x, s.y, s.t], [s.x + s.nx * s.b, s.y + s.ny * s.b, 0], [s.x, s.y, -s.t],
  ]
  for (let i = 1; i < stations.length; i++) {
    const p = section(stations[i - 1])
    const q = section(stations[i])
    for (let k = 0; k < 4; k++) quad(p[k], p[(k + 1) % 4], q[(k + 1) % 4], q[k])
  }
  for (const [s, turn] of [[stations[0], true], [stations[stations.length - 1], false]] as const) {
    const p = section(s)
    if (turn) quad(p[3], p[2], p[1], p[0])
    else quad(p[0], p[1], p[2], p[3])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.computeVertexNormals()
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2))
  return g
}

/** A blade along +y from `y0`, `length` long, curving to -x by `curve`, single-edged when `back` is small. */
export function straightBlade(y0: number, length: number, width: number, t: number, curve = 0, back = width, steps = 14, tip = 0.16): THREE.BufferGeometry {
  return blade(Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps
    const end = u > 1 - tip ? Math.max(0.02, (1 - u) / tip) : 1
    const slope = (-2 * curve * u) / length
    const l = Math.hypot(1, slope)
    return { x: -curve * u * u, y: y0 + u * length, nx: 1 / l, ny: -slope / l, a: back * Math.sqrt(end) * (1 - u * 0.2), b: width * end * (1 - u * 0.12), t: t * (1 - u * 0.45) * Math.max(0.15, end) }
  }))
}

/** A crescent about the origin, open toward -y, from angle `-half` to `half` off +y. */
export function crescent(r: number, width: number, t: number, half = 1.9, steps = 22): THREE.BufferGeometry {
  return blade(Array.from({ length: steps + 1 }, (_, i) => {
    const u = (i / steps) * 2 - 1
    const a = u * half
    const w = Math.max(0.02, 1 - Math.abs(u) ** 2.2) * width
    return { x: Math.sin(a) * r, y: Math.cos(a) * r, nx: Math.sin(a), ny: Math.cos(a), a: w * 0.45, b: w * 0.6, t: t * Math.max(0.12, 1 - u * u) }
  }))
}

/** A part of a rounded shell, y up: for plates that go round a chest or a shoulder. Radii along x and z at each height. */
export function shell(rows: readonly { y: number; rx: number; rz: number }[], from: number, to: number, thick = 0.012, steps = 12): THREE.BufferGeometry {
  const position: number[] = []
  const at = (i: number, k: number, off: number): number[] => {
    const a = from + ((to - from) * k) / steps
    const r = rows[i]
    return [Math.sin(a) * (r.rx + off), r.y, Math.cos(a) * (r.rz + off)]
  }
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => { position.push(...a, ...b, ...c, ...a, ...c, ...d) }
  for (let i = 1; i < rows.length; i++) for (let k = 0; k < steps; k++) {
    quad(at(i - 1, k, thick), at(i - 1, k + 1, thick), at(i, k + 1, thick), at(i, k, thick))
    quad(at(i, k, 0), at(i, k + 1, 0), at(i - 1, k + 1, 0), at(i - 1, k, 0))
  }
  for (const [i, flip] of [[0, true], [rows.length - 1, false]] as const) for (let k = 0; k < steps; k++) {
    const p = [at(i, k, 0), at(i, k + 1, 0), at(i, k + 1, thick), at(i, k, thick)]
    if (flip) quad(p[0], p[1], p[2], p[3])
    else quad(p[3], p[2], p[1], p[0])
  }
  for (const [k, flip] of [[0, true], [steps, false]] as const) for (let i = 1; i < rows.length; i++) {
    const p = [at(i - 1, k, 0), at(i - 1, k, thick), at(i, k, thick), at(i, k, 0)]
    if (flip) quad(p[0], p[1], p[2], p[3])
    else quad(p[3], p[2], p[1], p[0])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  // (smooth round the shell, sharp at its rims: the normals come from the shape, not from the triangles)
  g.computeVertexNormals()
  return softened(g, 0.75)
}

/** Shares normals between faces that meet at less than about `cos`. */
export function softened(g: THREE.BufferGeometry, cos: number): THREE.BufferGeometry {
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const groups = new Map<string, number[]>()
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 4000)},${Math.round(pos.getY(i) * 4000)},${Math.round(pos.getZ(i) * 4000)}`
    const list = groups.get(key)
    if (list) list.push(i)
    else groups.set(key, [i])
  }
  const out = new Float32Array(pos.count * 3)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const sum = new THREE.Vector3()
  for (const list of groups.values()) for (const i of list) {
    a.fromBufferAttribute(nor, i)
    sum.set(0, 0, 0)
    for (const k of list) if (a.dot(b.fromBufferAttribute(nor, k)) > cos) sum.add(b)
    sum.normalize().toArray(out, i * 3)
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2))
  return g
}

/** A lump: a ball pushed about by its own numbers, for coals and rough stone. */
export function lump(seed: number, r: number, detail = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail)
  const pos = g.getAttribute('position')
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = v.clone().normalize()
    const k = 1 + 0.22 * Math.sin(n.x * 4.1 + seed) * Math.cos(n.y * 3.7 + seed * 2) + 0.14 * Math.sin(n.z * 7.3 + seed * 3)
    pos.setXYZ(i, v.x * k, v.y * k * 0.82, v.z * k)
  }
  g.computeVertexNormals()
  return g
}

export function joined(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  const out = mergeGeometries(flat)
  if (!out) throw new Error('forge: shapes that do not fit together')
  for (const g of new Set([...parts, ...flat])) g.dispose()
  return out
}

/** Map every triangle from the side it faces, in metres; the longest side of the piece is the grain. */
function mapMetres(g: THREE.BufferGeometry, tile: number, off: number): void {
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new THREE.Vector3()).toArray()
  const grain = size.indexOf(Math.max(...size))
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i += 3) {
    const n = [0, 0, 0]
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) n[c] += nor.getComponent(i + k, c)
    const m = n.map(Math.abs)
    const face = m.indexOf(Math.max(...m))
    const axes = [0, 1, 2].filter((x) => x !== face)
    const u = axes.includes(grain) ? grain : axes[0]
    const v = axes.find((x) => x !== u)!
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = pos.getComponent(i + k, u) / tile + off
      uv[(i + k) * 2 + 1] = pos.getComponent(i + k, v) / tile + off * 0.7
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** Stone keeps its courses level: upright faces are mapped by their height, whichever side of the block is long. */
function mapWalls(g: THREE.BufferGeometry, tile: number): void {
  const pos = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i += 3) {
    const n = [0, 0, 0]
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) n[c] += Math.abs(nor.getComponent(i + k, c))
    const flat = n[1] > n[0] && n[1] > n[2]
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = (n[0] > n[2] && !flat ? pos.getZ(i + k) : pos.getX(i + k)) / tile
      uv[(i + k) * 2 + 1] = (flat ? pos.getZ(i + k) : pos.getY(i + k)) / tile
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

export interface AddOptions {
  /** Colour over the surface's own; 1,1,1 leaves it. */
  tint?: Tint
  /** `own`: the shape brings its uv. `world`: mapped after it is placed, courses level (walls and floors). */
  uv?: 'own' | 'world'
  /** Darken toward the ground over this many metres, as everything that stands on one does. */
  foot?: number
  /** Shade by place in the forge (soot, wear), 1 = as it is. */
  paint?: (x: number, y: number, z: number) => number
}

/** Turn and move, for `Kit.add`. */
export function placed(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, scale = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(scale, scale, scale))
}

export class Kit {
  private readonly parts = new Map<KitSurface, THREE.BufferGeometry[]>()
  private count = 0
  private readonly frames: THREE.Matrix4[] = [new THREE.Matrix4()]

  /** Everything added inside `build` stands at this place. */
  at(place: THREE.Matrix4, build: () => void): void {
    this.frames.push(this.frames[this.frames.length - 1].clone().multiply(place))
    build()
    this.frames.pop()
  }

  add(surface: KitSurface, shape: THREE.BufferGeometry, place: THREE.Matrix4 | readonly [number, number, number] = [0, 0, 0], o: AddOptions = {}): void {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    if (!o.uv) mapMetres(g, surface === 'glow' ? 1 : TILE[surface], (this.count++ * 0.377) % 1)
    g.applyMatrix4(place instanceof THREE.Matrix4 ? place : new THREE.Matrix4().makeTranslation(...place))
    g.applyMatrix4(this.frames[this.frames.length - 1])
    if (o.uv === 'world') mapWalls(g, surface === 'glow' ? 1 : TILE[surface])
    const pos = g.getAttribute('position')
    const [r, gr, b] = o.tint ?? [1, 1, 1]
    const color = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const k = (o.foot ? 0.5 + 0.5 * Math.min(1, Math.max(0, pos.getY(i) / o.foot)) : 1) * (o.paint?.(pos.getX(i), pos.getY(i), pos.getZ(i)) ?? 1)
      color[i * 3] = r * k
      color[i * 3 + 1] = gr * k
      color[i * 3 + 2] = b * k
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
    const list = this.parts.get(surface)
    if (list) list.push(g)
    else this.parts.set(surface, [g])
  }

  /** One geometry for each surface that was used. */
  build(): Map<KitSurface, THREE.BufferGeometry> {
    const out = new Map<KitSurface, THREE.BufferGeometry>()
    for (const [id, list] of this.parts) out.set(id, joined(list))
    this.parts.clear()
    return out
  }
}

export const triangles = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3
