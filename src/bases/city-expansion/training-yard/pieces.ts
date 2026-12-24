// The shapes the yard is built from, and `Kit`, which joins them into one mesh a surface. Edges are chamfered so that
// they catch the light, and every face is mapped in metres, so wood has the same grain on a rail as on a sword.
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
  if (!out) throw new Error('training yard: shapes that do not fit together')
  for (const g of new Set([...parts, ...flat])) g.dispose()
  return out
}

/** Map every triangle from the side it faces, in metres; the longest side of the piece is the grain. */
export function mapMetres(g: THREE.BufferGeometry, tile: number, off = 0): void {
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new THREE.Vector3()).toArray()
  const grain = size.indexOf(Math.max(...size))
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
    const u = axes.includes(grain) ? grain : axes[0]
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
  /** The shape brings its own uv (banners, painted faces). */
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
    if (!o.ownUv) mapMetres(g, surface === 'glow' ? 1 : TILE[surface], (this.count++ * 0.377) % 1)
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

// ---- arms: the same shapes hang on the racks and are held in the drills ----

/** An oak practice blade along +y, the middle of its grip at the origin. */
export function practiceBlade(): THREE.BufferGeometry {
  // an oval section that is swept along a slight curve and thins toward the point
  const rings = 12
  const sides = 8
  const g = new THREE.CylinderGeometry(1, 1, 1, sides, rings)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getY(i) + 0.5
    const y = -0.13 + u * 1.02
    const thin = u < 0.27 ? 1 : 1 - (u - 0.27) * 0.42
    const tip = u > 0.96 ? 0.45 : 1
    pos.setXYZ(i, pos.getX(i) * 0.0125 * thin * tip, y, pos.getZ(i) * 0.0185 * thin * tip - u * u * 0.045)
  }
  g.computeVertexNormals()
  // the guard, a ring of the same oak
  return joined([g, new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14).translate(0, 0.135, -0.004)])
}

export const SHIELD = { radius: 0.37, dome: 0.075 } as const

/** A round shield facing +z: planks, and separately its iron rim, boss and rivets. */
export function roundShield(): { wood: THREE.BufferGeometry; iron: THREE.BufferGeometry } {
  const { radius: R, dome } = SHIELD
  const planks: THREE.BufferGeometry[] = []
  const n = 6
  for (let i = 0; i < n; i++) {
    const w = (R * 2) / n
    const x = -R + w * (i + 0.5)
    const half = Math.sqrt(Math.max(0.0004, R * R - Math.min(Math.abs(x - w / 2), Math.abs(x + w / 2)) ** 2))
    const g = new THREE.BoxGeometry(w - 0.005, half * 2, 0.016, 2, 6, 1).translate(x, 0, 0)
    const pos = g.getAttribute('position')
    for (let k = 0; k < pos.count; k++) {
      const px = pos.getX(k)
      const most = Math.sqrt(Math.max(0, R * R - px * px))
      const py = Math.max(-most, Math.min(most, pos.getY(k)))
      pos.setXYZ(k, px, py, pos.getZ(k) + dome * (1 - (px * px + py * py) / (R * R)))
    }
    g.computeVertexNormals()
    planks.push(g)
  }
  const boss = turned([[0.085, 0], [0.08, 0.018], [0.062, 0.05], [0.03, 0.068], [0.001, 0.072]], 16).rotateX(Math.PI / 2).translate(0, 0, dome + 0.004)
  const rim = new THREE.TorusGeometry(R, 0.0125, 6, 30)
  const rivets = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2
    return new THREE.SphereGeometry(0.011, 6, 4).translate(Math.cos(a) * R * 0.88, Math.sin(a) * R * 0.88, dome * 0.24 + 0.011)
  })
  return { wood: joined(planks), iron: joined([boss, rim, ...rivets]) }
}
