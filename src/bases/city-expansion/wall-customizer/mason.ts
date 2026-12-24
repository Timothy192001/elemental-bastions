// The mason's tools: shapes with stone laid on them by the metre, gathered into one geometry per material.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ExtrudeGeometry, Matrix4, Shape, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ROOF_SURFACE, TILE_METRES, WOOD_SURFACE } from './surfacePainter.ts'

export type MaterialKind = 'stone' | 'roof' | 'wood' | 'metal' | 'gem'

const TILE: Readonly<Record<MaterialKind, number>> = { stone: 4, roof: TILE_METRES[ROOF_SURFACE.pattern], wood: TILE_METRES[WOOD_SURFACE.pattern], metal: 1, gem: 1 }

/** Texture coordinates by the metre, on whichever way each face looks. Timber's grain runs along the piece. */
function layByTheMetre(g: BufferGeometry, tile: number, grain: boolean): void {
  const p = g.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  let long = 1
  if (grain) {
    g.computeBoundingBox()
    const s = (g.boundingBox as NonNullable<BufferGeometry['boundingBox']>).getSize(new Vector3())
    long = s.y >= s.x && s.y >= s.z ? 1 : s.x >= s.z ? 0 : 2
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1).sub(a)
    c.fromBufferAttribute(p, i + 2).sub(a)
    const n = b.cross(c)
    const [nx, ny, nz] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)]
    const flat = ny > nx && ny > nz ? 1 : nx > nz ? 0 : 2
    let [iu, iv] = flat === 1 ? [0, 2] : flat === 0 ? [2, 1] : [0, 1]
    if (grain && iu === long) [iu, iv] = [iv, iu]
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = p.getComponent(k, iu) / tile
      uv[k * 2 + 1] = p.getComponent(k, iv) / tile
    }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2))
}

export class Mason {
  /** Where the piece being built stands; everything put is moved by it. */
  readonly place = new Matrix4()
  private readonly heaps = new Map<MaterialKind, BufferGeometry[]>()
  private readonly m = new Matrix4()
  private readonly c = new Color()

  /** `uv: 'own'` keeps the shape's own texture coordinates (already by the tile). */
  put(kind: MaterialKind, shape: BufferGeometry, color: number, x = 0, y = 0, z = 0, turn: { x?: number; y?: number; z?: number } = {}, uv: 'metre' | 'own' = 'metre'): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    // around x first, then z, then y
    if (turn.x) g.rotateX(turn.x)
    if (turn.z) g.rotateZ(turn.z)
    if (turn.y) g.rotateY(turn.y)
    if (x || y || z) g.translate(x, y, z)
    if (uv === 'metre') layByTheMetre(g, TILE[kind], kind === 'wood')
    g.applyMatrix4(this.place)
    const count = g.getAttribute('position').count
    const tint = new Float32Array(count * 3)
    this.c.set(color)
    for (let i = 0; i < count; i++) this.c.toArray(tint, i * 3)
    g.setAttribute('color', new BufferAttribute(tint, 3))
    const heap = this.heaps.get(kind)
    if (heap) heap.push(g)
    else this.heaps.set(kind, [g])
    return this
  }

  box(kind: MaterialKind, w: number, h: number, d: number, color: number, x: number, y: number, z: number, turn?: { x?: number; y?: number; z?: number }): this {
    return this.put(kind, new BoxGeometry(w, h, d), color, x, y, z, turn)
  }

  /** Stands the next pieces at a spot, facing `yaw`. */
  at(x: number, y: number, z: number, yaw: number): this {
    this.place.makeRotationY(yaw).setPosition(x, y, z)
    return this
  }

  /** The same, reckoned from the place before. */
  within(x: number, y: number, z: number, yaw = 0): this {
    this.place.multiply(this.m.makeRotationY(yaw).setPosition(x, y, z))
    return this
  }

  /** One geometry per material; the mason is empty afterwards. */
  done(): Map<MaterialKind, BufferGeometry> {
    const out = new Map<MaterialKind, BufferGeometry>()
    for (const [kind, heap] of this.heaps) {
      const g = mergeGeometries(heap, false)
      if (!g) throw new Error(`${kind} pieces do not merge`)
      for (const piece of heap) piece.dispose()
      out.set(kind, g)
    }
    this.heaps.clear()
    return out
  }
}

export type Outline = readonly (readonly [radius: number, y: number])[]

/** Turns an outline (walked upward along its outside) about the upright. Up to eight sides are flat faces, and `radius`
 *  is then to the middle of a face; `side 0` faces +z. Rows of stone stay level and meet all the way round. */
export function turned(outline: Outline, sides: number, kind: MaterialKind): BufferGeometry {
  const tile = TILE[kind]
  const flat = sides <= 8
  const reach = flat ? 1 / Math.cos(Math.PI / sides) : 1
  const from = flat ? -Math.PI / sides : 0
  const widest = Math.max(...outline.map(([r]) => r))
  const around = flat ? 2 * Math.tan(Math.PI / sides) * widest * sides : 2 * Math.PI * widest
  const repeats = Math.max(1, Math.round(around / tile))
  // how each joint of the outline looks: a smooth bend shares one normal, a sharp one does not
  const dir = outline.slice(1).map(([r, y], i) => {
    const dr = r - outline[i][0], dy = y - outline[i][1]
    const l = Math.hypot(dr, dy) || 1
    return [dy / l, -dr / l] as const
  })
  const bend = (i: number, own: number): readonly [number, number] => {
    const a = dir[i - 1], b = dir[i]
    if (!a || !b || a[0] * b[0] + a[1] * b[1] < 0.8) return dir[own]
    const l = Math.hypot(a[0] + b[0], a[1] + b[1])
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = []
  let v0 = outline[0][1] / tile
  for (let i = 0; i + 1 < outline.length; i++) {
    const [r0, y0] = outline[i], [r1, y1] = outline[i + 1]
    // stone courses follow the height, so that walls and towers line up; tiles follow the slope
    const steep = kind === 'stone' && Math.abs(y1 - y0) > Math.abs(r1 - r0)
    if (steep) v0 = y0 / tile
    const v1 = steep ? y1 / tile : v0 + Math.hypot(r1 - r0, y1 - y0) / tile
    const n0 = bend(i, i), n1 = bend(i + 1, i)
    for (let s = 0; s < sides; s++) {
      const a0 = from + (s / sides) * Math.PI * 2, a1 = from + ((s + 1) / sides) * Math.PI * 2
      const mid = (a0 + a1) / 2
      const corner = (a: number, r: number, y: number, n: readonly [number, number], u: number, v: number): void => {
        const na = flat ? mid : a
        pos.push(Math.sin(a) * r * reach, y, Math.cos(a) * r * reach)
        nor.push(Math.sin(na) * n[0], n[1], Math.cos(na) * n[0])
        uv.push(u, v)
      }
      const u0 = (s / sides) * repeats, u1 = ((s + 1) / sides) * repeats
      if (r0 > 1e-4) { corner(a0, r0, y0, n0, u0, v0); corner(a1, r0, y0, n0, u1, v0); corner(a1, r1, y1, n1, u1, v1) }
      if (r1 > 1e-4) { corner(a0, r0, y0, n0, u0, v0); corner(a1, r1, y1, n1, u1, v1); corner(a0, r1, y1, n1, u0, v1) }
    }
    v0 = v1
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  return g
}

/** A flat outline given thickness, its back at z = 0. */
export function cut(points: readonly (readonly [number, number])[], depth: number, bevel = 0): BufferGeometry {
  const s = new Shape()
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  const g = new ExtrudeGeometry(s, bevel ? { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, bevelOffset: -bevel } : { depth, bevelEnabled: false })
  return bevel ? g.translate(0, 0, bevel) : g
}
