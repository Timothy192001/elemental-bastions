// The shapes the quarters are built from, and `Kit`, which joins them into one mesh a surface. Edges are chamfered so that
// they catch the light, and every face is mapped in metres, so wood has the same grain on a beam as on a bench.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TILE, type SurfaceId } from './surfaces.ts'

export type SolidSurface = SurfaceId | 'glow'

/** A box with worn edges, in 44 triangles: every corner keeps its own side's normal, so the bevels shade round. */
export function block(w: number, h: number, d: number, edge = 0.02): THREE.BufferGeometry {
  const e = Math.min(edge, w * 0.45, h * 0.45, d * 0.45)
  const half = [w / 2, h / 2, d / 2]
  const position: number[] = []
  const normal: number[] = []
  /** The corner towards `s` on the side that looks along `axis`. */
  const corner = (axis: number, s: readonly number[]): void => {
    for (let k = 0; k < 3; k++) {
      position.push(s[k] * (half[k] - (k === axis ? 0 : e)))
      normal.push(k === axis ? s[k] : 0)
    }
  }
  type Corner = readonly [axis: number, s: readonly number[]]
  const tri = (a: Corner, b: Corner, c: Corner, out: readonly number[]): void => {
    // wound so that it looks outwards
    const at = ([axis, s]: Corner): THREE.Vector3 => new THREE.Vector3(...([0, 1, 2].map((k) => s[k] * (half[k] - (k === axis ? 0 : e))) as [number, number, number]))
    const [p, q, r] = [at(a), at(b), at(c)]
    const turn = q.clone().sub(p).cross(r.clone().sub(p)).dot(new THREE.Vector3(out[0], out[1], out[2]))
    for (const v of turn > 0 ? [a, b, c] : [a, c, b]) corner(...v)
  }
  const signs = [-1, 1]
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
    const s = (a: number, b: number, c: number): number[] => {
      const o = [0, 0, 0]
      o[axis] = a
      o[u] = b
      o[v] = c
      return o
    }
    // the side, and the four bevels that run along this axis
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

/** Turned about y: `points` are radius, height. */
export function turned(points: readonly (readonly [number, number])[], sides = 14): THREE.BufferGeometry {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides)
}

/** A pole along y, its foot at 0. */
export function pole(r: number, h: number, sides = 9, top = r): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(top, r, h, sides, 1).translate(0, h / 2, 0)
}

/** A rope or a bent bar through some points. */
export function rope(points: readonly THREE.Vector3[], r: number, segments = 10): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...points]), segments, r, 5)
}

/** Turns of rope round a pole at the origin. */
export function lashing(r: number, y: number, turns = 3, sides = 10): THREE.BufferGeometry {
  const parts = Array.from({ length: turns }, (_, i) => new THREE.TorusGeometry(r, 0.014, 4, sides).rotateX(Math.PI / 2 + 0.05).translate(0, y + (i - (turns - 1) / 2) * 0.027, 0))
  return joined(parts)
}

export function joined(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  const out = mergeGeometries(flat)
  if (!out) throw new Error('quarters: shapes that do not fit together')
  for (const g of new Set([...parts, ...flat])) g.dispose()
  return out
}

/** Map every triangle from the side it faces, in metres; the longest side of the piece is the grain. `level`: masonry, whose courses lie flat whatever the shape. */
export function mapMetres(g: THREE.BufferGeometry, tile: number, off = 0, level = false): void {
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new THREE.Vector3()).toArray()
  const grain = level ? (size[0] >= size[2] ? 0 : 2) : size.indexOf(Math.max(...size))
  const pos = g.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, i + 1).sub(a)
    c.fromBufferAttribute(pos, i + 2).sub(a)
    const n = b.cross(c).toArray().map(Math.abs)
    const face = n.indexOf(Math.max(...n))
    const axes = [0, 1, 2].filter((x) => x !== face)
    const u = axes.includes(grain) ? grain : axes.find((x) => !level || x !== 1)!
    const v = axes.find((x) => x !== u)!
    for (let k = 0; k < 3; k++) {
      uv[(i + k) * 2] = pos.getComponent(i + k, u) / tile + off
      uv[(i + k) * 2 + 1] = pos.getComponent(i + k, v) / tile + off * 0.7
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

export interface AddOptions {
  /** Colour over the surface's own; 1,1,1 leaves it. */
  tint?: readonly [number, number, number]
  /** The shape brings its own uv (painted faces). */
  ownUv?: boolean
  /** Darken toward the ground over this many metres, as everything that stands outdoors does. */
  foot?: number
}

const M = new THREE.Matrix4()

export class Kit {
  private readonly parts = new Map<SolidSurface, THREE.BufferGeometry[]>()
  private count = 0
  private readonly frames: THREE.Matrix4[] = [new THREE.Matrix4()]

  /** Everything added inside `build` stands at this place. */
  at(x: number, y: number, z: number, yaw: number, build: () => void): void {
    this.frames.push(this.frames[this.frames.length - 1].clone().multiply(M.makeRotationY(yaw).setPosition(x, y, z)))
    build()
    this.frames.pop()
  }

  add(surface: SolidSurface, shape: THREE.BufferGeometry, place: THREE.Matrix4 | readonly [number, number, number] = [0, 0, 0], o: AddOptions = {}): void {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    if (!o.ownUv) mapMetres(g, surface === 'glow' ? 1 : TILE[surface], (this.count++ * 0.377) % 1, surface === 'wall' || surface === 'floor')
    g.applyMatrix4(place instanceof THREE.Matrix4 ? place : M.makeTranslation(place[0], place[1], place[2]))
    g.applyMatrix4(this.frames[this.frames.length - 1])
    const pos = g.getAttribute('position')
    const painted = g.getAttribute('color')
    const [r, gr, b] = o.tint ?? [1, 1, 1]
    const color = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const k = o.foot ? 0.55 + 0.45 * Math.min(1, Math.max(0, pos.getY(i) / o.foot)) : 1
      color[i * 3] = r * k * (painted ? painted.getX(i) : 1)
      color[i * 3 + 1] = gr * k * (painted ? painted.getY(i) : 1)
      color[i * 3 + 2] = b * k * (painted ? painted.getZ(i) : 1)
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
    const list = this.parts.get(surface)
    if (list) list.push(g)
    else this.parts.set(surface, [g])
  }

  /** One geometry for each surface that was used. */
  build(): Map<SolidSurface, THREE.BufferGeometry> {
    const out = new Map<SolidSurface, THREE.BufferGeometry>()
    for (const [id, list] of this.parts) out.set(id, joined(list))
    this.parts.clear()
    return out
  }
}

/** Turn and move, for `Kit.add`. */
export function placed(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)
}

// ---- worked pieces: metal, wood, leather and glass on one material ----

/** Colour (linear), metal, roughness, glow. */
export type Stuff = readonly [r: number, g: number, b: number, metal: number, rough: number, glow: number]

export const hexStuff = (hex: number, k: number, metal: number, rough: number, glow = 0): Stuff => {
  const c = new THREE.Color(hex)
  return [c.r * k, c.g * k, c.b * k, metal, rough, glow]
}

/** Joins shapes into one geometry for the `arms` material; its corners say what they are made of (`color`, `aPlate`). */
export class Piece {
  private readonly parts: THREE.BufferGeometry[] = []
  add(shape: THREE.BufferGeometry, stuff: Stuff, at?: THREE.Matrix4): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    mapMetres(g, 0.5)
    if (at) g.applyMatrix4(at)
    const n = g.getAttribute('position').count
    const color = new Float32Array(n * 3)
    const plate = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      color.set([stuff[0], stuff[1], stuff[2]], i * 3)
      plate.set([stuff[3], stuff[4], stuff[5]], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    g.setAttribute('aPlate', new THREE.BufferAttribute(plate, 3))
    this.parts.push(g)
    return this
  }
  /** Another finished piece, set down here. */
  join(g: THREE.BufferGeometry, at: THREE.Matrix4): this {
    this.parts.push(g.applyMatrix4(at))
    return this
  }
  get empty(): boolean {
    return this.parts.length === 0
  }
  build(): THREE.BufferGeometry {
    return joined(this.parts)
  }
}

/** A flat blade with a ridge down both faces: outline as half-width by height; `edge` is its ground rim. */
export function bladeShape(outline: readonly (readonly [w: number, y: number])[], thick: number): { flat: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const strip = (from: number, to: number): THREE.BufferGeometry => {
    const p: number[] = []
    const at = (i: number, k: number, side: number, face: number): [number, number, number] => {
      const [w, y] = outline[i]
      return [side * w * k, y, face * thick * (1 - k) * (w > 0.004 ? 1 : 0)]
    }
    for (let i = 0; i < outline.length - 1; i++) for (const side of [-1, 1]) for (const face of [-1, 1]) {
      const a = at(i, from, side, face)
      const b = at(i + 1, from, side, face)
      const c = at(i + 1, to, side, face)
      const d = at(i, to, side, face)
      p.push(...(side * face > 0 ? [...a, ...d, ...c, ...a, ...c, ...b] : [...a, ...c, ...d, ...a, ...b, ...c]))
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2))
    g.computeVertexNormals()
    return g
  }
  return { flat: strip(0, 0.76), edge: strip(0.76, 1) }
}

/** Bend a piece that stands along +y sideways: `by(y)` metres toward +x. */
export function swept(g: THREE.BufferGeometry, by: (y: number) => number): THREE.BufferGeometry {
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + by(pos.getY(i)))
  g.computeVertexNormals()
  return g
}
