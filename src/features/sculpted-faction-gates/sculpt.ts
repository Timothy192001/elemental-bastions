// The carver's bench: ready geometries, coloured and laid in place, merged into one mesh a material. Its corners carry
// what the city's own walls carry (a colour of four bytes, texture places in metres), so the same shader serves both.
import * as THREE from 'three'

export type Slot = 'timber' | 'stone' | 'metal' | 'glow'
export type V2 = readonly [number, number]
export type V3 = readonly [number, number, number]

/** Metres to one repeat of each surface. */
const TILE: Readonly<Record<Slot, number>> = { timber: 1.2, stone: 1.6, metal: 0.7, glow: 1 }
const NONE: V3 = [0, 0, 0]
const UP = new THREE.Vector3(0, 1, 0)

interface Sheet { pos: number[]; nor: number[]; uv: number[]; col: number[] }

export class Sculptor {
  /** Fewer sides and no chamfers, for weak phones. */
  readonly lite: boolean
  private readonly sheets = new Map<Slot, Sheet>()
  private frame = new THREE.Matrix4()
  private pieces = 0

  constructor(lite: boolean) {
    this.lite = lite
  }

  /** Draws in a frame of its own; `mirror` turns left and right about. */
  at(place: V3, draw: () => void, turn: V3 = NONE, mirror = false): void {
    const was = this.frame
    this.frame = was.clone().multiply(placed(place, turn))
    if (mirror) this.frame.multiply(new THREE.Matrix4().makeScale(-1, 1, 1))
    draw()
    this.frame = was
  }

  /** Takes the geometry and frees it. Timber's grain runs along the piece's own y. */
  add(slot: Slot, geometry: THREE.BufferGeometry, color: number, at: V3 = NONE, turn: V3 = NONE): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    let s = this.sheets.get(slot)
    if (!s) this.sheets.set(slot, (s = { pos: [], nor: [], uv: [], col: [] }))
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const m = this.frame.clone().multiply(placed(at, turn))
    const nm = new THREE.Matrix3().getNormalMatrix(m)
    const order = m.determinant() < 0 ? [0, 2, 1] : [0, 1, 2]
    const c = new THREE.Color(color)
    const rgb = [c.r, c.g, c.b].map((v) => Math.min(255, Math.round(v * 255)))
    const k = 1 / TILE[slot]
    // (no two pieces show the same bit of the surface)
    const shift = (this.pieces++ * 0.37) % 7
    const own = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const [ab, ac, v] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < p.count; i += 3) {
      own.forEach((q, j) => q.fromBufferAttribute(p, i + j))
      // a triangle without area is a white-hot square under the bloom
      if (ab.subVectors(own[1], own[0]).cross(ac.subVectors(own[2], own[0])).length() < 1e-6) continue
      for (const j of order) {
        const [nx, ny, nz] = [n.getX(i + j), n.getY(i + j), n.getZ(i + j)]
        const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)]
        const flat = ay > ax && ay > az
        const q = own[j]
        s.uv.push(((flat || az >= ax ? q.x : q.z) + shift) * k, ((flat ? q.z : q.y) + shift * 1.7) * k)
        v.copy(q).applyMatrix4(m)
        s.pos.push(v.x, v.y, v.z)
        v.set(nx, ny, nz).applyMatrix3(nm).normalize()
        s.nor.push(v.x, v.y, v.z)
        s.col.push(rgb[0], rgb[1], rgb[2], 255)
      }
    }
    if (g !== geometry) g.dispose()
    geometry.dispose()
  }

  /** A block by its middle, its front edges chamfered. */
  box(slot: Slot, w: number, h: number, d: number, at: V3, color: number, turn: V3 = NONE, chamfer = 0): void {
    if (chamfer > 0 && !this.lite) this.add(slot, chamfered(w, h, d, Math.min(chamfer, w / 3, h / 3, d / 3)), color, at, turn)
    else this.add(slot, new THREE.BoxGeometry(w, h, d), color, at, turn)
  }

  /** From one point to another, `w` across by `d` thick. */
  beam(slot: Slot, w: number, d: number, from: V3, to: V3, color: number): void {
    const a = new THREE.Vector3(...from)
    const along = new THREE.Vector3(...to).sub(a)
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize()))
    const mid = a.addScaledVector(along, 0.5)
    this.box(slot, w, along.length(), d, [mid.x, mid.y, mid.z], color, [e.x, e.y, e.z])
  }

  /** An outline (x, y) given depth from z0 to z1, its edges cut. */
  slab(slot: Slot, outline: readonly V2[], z0: number, z1: number, color: number, chamfer = 0.015): void {
    this.add(slot, slab(outline, z0, z1, this.lite ? 0 : chamfer), color)
  }

  /** (radius, y) pairs going up, turned round the y axis. */
  turned(slot: Slot, outline: readonly V2[], color: number, at: V3 = NONE, around = 12, turn: V3 = NONE): void {
    const g = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), this.lite ? Math.max(4, Math.round(around * 0.6)) : around)
    this.add(slot, g, color, at, turn)
  }

  /** A round bar along a smooth line. */
  tube(slot: Slot, line: readonly V3[], r: number, color: number, steps = 12, around = 6): void {
    const curve = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p)))
    this.add(slot, new THREE.TubeGeometry(curve, this.lite ? Math.ceil(steps / 2) : steps, r, this.lite ? 4 : around), color)
  }

  /** The finished geometry of each slot in use. */
  done(): Map<Slot, THREE.BufferGeometry> {
    const out = new Map<Slot, THREE.BufferGeometry>()
    for (const [slot, s] of this.sheets) {
      if (!s.pos.length) continue
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3))
      // (four bytes a corner: graphics cards read them in fours)
      const n = s.nor.length / 3
      const nor = new Int8Array(n * 4)
      for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) nor[i * 4 + d] = Math.round(s.nor[i * 3 + d] * 127)
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2))
      g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(s.col), 4, true))
      g.computeBoundingSphere()
      out.set(slot, g)
    }
    this.sheets.clear()
    return out
  }
}

const placed = (at: V3, turn: V3): THREE.Matrix4 => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at)

export function slab(outline: readonly V2[], z0: number, z1: number, chamfer: number): THREE.BufferGeometry {
  const deep = z1 - z0
  const cut = Math.min(chamfer, deep * 0.4)
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  return new THREE.ExtrudeGeometry(shape, cut > 0
    ? { depth: deep - cut * 2, bevelEnabled: true, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1, curveSegments: 1 }
    : { depth: deep, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, z0 + cut)
}

function chamfered(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  return slab([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], -d / 2, d / 2, c)
}

/** What of a geometry lies on one side of the plane x = 0 (`side` 1: where x is over 0). The cut is left open. */
export function halfOf(geometry: THREE.BufferGeometry, side: 1 | -1): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const pos: number[] = []
  const nor: number[] = []
  for (let i = 0; i < p.count; i += 3) {
    const kept: number[][] = []
    for (let j = 0; j < 3; j++) {
      const read = (k: number): number[] => [p.getX(k), p.getY(k), p.getZ(k), n.getX(k), n.getY(k), n.getZ(k)]
      const a = read(i + j)
      const b = read(i + ((j + 1) % 3))
      const [da, db] = [a[0] * side, b[0] * side]
      if (da >= 0) kept.push(a)
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) kept.push(a.map((v, k) => v + ((b[k] - v) * da) / (da - db)))
    }
    for (let j = 1; j + 1 < kept.length; j++) for (const v of [kept[0], kept[j], kept[j + 1]]) {
      pos.push(v[0], v[1], v[2])
      nor.push(v[3], v[4], v[5])
    }
  }
  if (g !== geometry) g.dispose()
  geometry.dispose()
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  return out
}
