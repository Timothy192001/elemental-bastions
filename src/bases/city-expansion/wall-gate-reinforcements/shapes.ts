// The barricade's and the drop rig's timber and iron, worn with the gate's own materials so they match its doors.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../core/index.ts'

export type V3 = readonly [number, number, number]
const NONE: V3 = [0, 0, 0]

/** Metres to one repeat of the gate's own surfaces. */
const TILE = { timber: 1.2, iron: 0.8, dressed: 1.6, cap: 1.6 } as const
export type Surface = keyof typeof TILE

/** Pieces of one surface, merged. Timber's grain runs along each piece's own y. */
export class Shape {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly surface: Surface

  constructor(surface: Surface) {
    this.surface = surface
  }

  add(g: THREE.BufferGeometry, at: V3, turn: V3 = NONE, tone = 1): this {
    const n = g.index ? g.toNonIndexed() : g
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name)
    const p = n.attributes.position
    const o = n.attributes.normal
    const uv = new Float32Array(p.count * 2)
    const color = new Uint8Array(p.count * 4).fill(255)
    const k = 1 / TILE[this.surface]
    const shift = this.list.length * 0.37
    for (let i = 0; i < p.count; i++) {
      const [ax, ay, az] = [Math.abs(o.getX(i)), Math.abs(o.getY(i)), Math.abs(o.getZ(i))]
      const flat = ay > ax && ay > az
      uv[i * 2] = ((flat || az >= ax ? p.getX(i) : p.getZ(i)) + shift) * k
      uv[i * 2 + 1] = ((flat ? p.getZ(i) : p.getY(i)) + shift * 1.7) * k
      color.fill(Math.round(255 * tone), i * 4, i * 4 + 3)
    }
    n.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    // four numbers a corner, as the gate's own meshes have: then the same shader program serves both
    n.setAttribute('color', new THREE.BufferAttribute(color, 4, true))
    this.list.push(n.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at)))
    return this
  }

  box(w: number, h: number, d: number, at: V3, turn?: V3, tone?: number): this {
    return this.add(new THREE.BoxGeometry(w, h, d), at, turn, tone)
  }

  rod(r: number, h: number, at: V3, turn?: V3, around = 8): this {
    return this.add(new THREE.CylinderGeometry(r, r, h, around), at, turn)
  }

  /** From one point to another, `w` by `d` thick. */
  beam(w: number, d: number, from: V3, to: V3, tone?: number): this {
    const a = new THREE.Vector3(...from)
    const along = new THREE.Vector3(...to).sub(a)
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.clone().normalize()))
    const mid = a.addScaledVector(along, 0.5)
    return this.box(w, along.length(), d, [mid.x, mid.y, mid.z], [e.x, e.y, e.z], tone)
  }

  turned(outline: readonly (readonly [number, number])[], at: V3 = NONE, around = 24): this {
    return this.add(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), around), at)
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)
    if (!g) throw new Error('gate parts do not merge')
    for (const p of this.list) p.dispose()
    return g
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const LIE = Math.PI / 2

/**
 * Half of a built-up beam, from its end at y = 0 to its middle at y = `len`. It is four strips that end at different
 * heights: turned half round about z, the same piece fits into itself. Whole it is one beam, broken it has a jagged end.
 */
export function halfBeam(len: number, w: number, d: number): THREE.BufferGeometry {
  const s = new Shape('timber')
  for (const [sx, sz, more, tone] of [[1, 1, 0.3, 1], [-1, 1, -0.3, 0.86], [1, -1, -0.16, 0.8], [-1, -1, 0.16, 0.94]] as const) {
    const h = len + more
    s.box(w / 2 - 0.006, h, d / 2 - 0.006, [(sx * w) / 4, h / 2, (sz * d) / 4], NONE, tone)
  }
  return s.done()
}

export function halfBeamIron(len: number, w: number, d: number): THREE.BufferGeometry {
  const s = new Shape('iron')
  s.box(w + 0.05, 0.22, d + 0.05, [0, 0.1, 0])
  for (const y of [len * 0.38, len - 0.5]) {
    s.box(w + 0.045, 0.11, d + 0.045, [0, y, 0])
    for (const x of [-1, 1]) for (const z of [-1, 1]) s.rod(0.028, 0.03, [(x * w) / 4, y, z * (d / 2 + 0.03)], [LIE, 0, 0], 6)
  }
  return s.done()
}

/** What the shores' feet are wedged against: a sill and two iron stakes. */
export function chockTimber(): THREE.BufferGeometry {
  return new Shape('timber').box(0.24, 0.9, 0.24, [0, 0.12, -0.24], [0, 0, LIE], 0.8).box(0.2, 0.42, 0.16, [0, 0.1, -0.05], [1.1, 0, 0]).done()
}
export function chockIron(): THREE.BufferGeometry {
  const s = new Shape('iron')
  for (const x of [-0.33, 0.33]) s.rod(0.035, 0.6, [x, 0.22, -0.4], [0.16, 0, 0], 6)
  return s.done()
}

// ---------- what hangs over the gate ----------

/** One vessel, its axle through the origin along x; `r` its half width. It tips towards +z. */
export function vessel(faction: FactionId, r: number, axle: number): { iron: THREE.BufferGeometry; timber: THREE.BufferGeometry | null } {
  const iron = new Shape('iron').rod(0.06, axle, NONE, [0, 0, LIE], 10)
  // the crew's lever, back over the parapet
  iron.beam(0.06, 0.06, [axle / 2 - 0.12, 0, 0], [axle / 2 - 0.12, 0.35, -1.5])
  if (faction === 'stone') {
    const timber = new Shape('timber')
    const w = r * 1.75
    const d = r * 1.5
    for (let i = 0; i < 5; i++) timber.box(w / 5 - 0.02, d, 0.1, [-w / 2 + ((i + 0.5) * w) / 5, -0.62, 0], [LIE, 0, 0], 0.8 + (i % 2) * 0.15)
    for (const y of [-0.45, -0.18, 0.09]) {
      for (const z of [-1, 1]) timber.box(0.24, w, 0.09, [0, y, (z * d) / 2], [0, 0, LIE], 0.9)
      for (const x of [-1, 1]) timber.box(0.24, d, 0.09, [(x * w) / 2, y, 0], [LIE, 0, LIE], 0.82)
    }
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) iron.box(0.14, 0.95, 0.14, [(x * w) / 2, -0.2, (z * d) / 2])
      iron.box(0.05, 0.3, 0.3, [x * (w / 2 + 0.06), 0, 0])
    }
    return { iron: iron.done(), timber: timber.done() }
  }
  if (faction === 'gale') {
    // a great horn, lying along z: its mouth is at +z
    const bell: [number, number][] = [[0.1, -0.85], [0.17, -0.8], [0.2, -0.3], [0.27, 0.2], [0.42, 0.65], [0.7, 0.98], [0.86, 1.06], [0.86, 1.1], [0.68, 1.03], [0.38, 0.66], [0.22, 0.2], [0.14, -0.5], [0, -0.52]]
    iron.add(new THREE.LatheGeometry(bell.map(([x, y]) => new THREE.Vector2(x * r, y)), 24).rotateX(LIE), NONE)
    for (const [z, k] of [[-0.8, 0.2], [-0.25, 0.24], [0.35, 0.36]]) iron.add(new THREE.TorusGeometry(k * r + 0.02, 0.035, 6, 20), [0, 0, z])
    return { iron: iron.done(), timber: null }
  }
  // a cauldron for pitch; for frost a wide, shallower basin
  const deep = faction === 'flame' ? 1.05 : 0.78
  const bowl: [number, number][] = [[0, -0.92], [0.35, -0.88], [0.7, -0.62], [0.9, -0.2], [0.93, 0.12], [1.02, 0.2], [1.02, 0.27], [0.86, 0.25], [0.84, 0.05], [0.8, -0.2], [0.6, -0.55], [0, -0.75]]
  iron.turned(bowl.map(([x, y]) => [x * r, y * deep] as const))
  for (const y of [-0.05, -0.42]) iron.add(new THREE.TorusGeometry(r * (y < -0.3 ? 0.83 : 0.95), 0.035, 6, 28), [0, y * deep, 0], [LIE, 0, 0])
  // the lip it pours over
  iron.box(r * 0.7, 0.05, 0.3, [0, 0.27 * deep, r * 0.98], [0.25, 0, 0])
  return { iron: iron.done(), timber: null }
}

/** Beams run out through the embrasures at `xs`, with struts to the wall under them. */
export function outriggers(xs: readonly number[], deck: number, front: number, out: number): { iron: THREE.BufferGeometry; timber: THREE.BufferGeometry } {
  const timber = new Shape('timber')
  const iron = new Shape('iron')
  const y = deck + 1.28
  const wall = front + 0.5
  for (const x of xs) {
    timber.beam(0.24, 0.26, [x, y, front - 0.45], [x, y, out + 0.45])
    timber.beam(0.2, 0.2, [x, deck, front - 0.3], [x, y, front - 0.3], 0.85)
    timber.beam(0.18, 0.18, [x, deck - 0.35, wall], [x, y - 0.1, out + 0.15], 0.85)
    iron.box(0.32, 0.12, 0.34, [x, y, front - 0.3])
    iron.box(0.3, 0.34, 0.14, [x, y + 0.02, out + 0.4])
    iron.box(0.34, 0.5, 0.06, [x, deck - 0.3, wall + 0.02])
    // the cheeks the axle turns in
    iron.box(0.28, 0.3, 0.24, [x, y + 0.14, out])
  }
  return { iron: iron.done(), timber: timber.done() }
}

/** A lump of the castle's own stone, about one unit in radius, split flat on a few sides. */
export function boulder(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const cuts = Array.from({ length: 7 }, () => ({ n: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), d: 0.68 + rnd() * 0.2 }))
  const g = new THREE.IcosahedronGeometry(1, 3)
  const p = g.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    v.multiplyScalar(1 + 0.07 * Math.sin(v.x * 5 + v.y * 3) + 0.06 * Math.sin(v.y * 7 - v.z * 4) + 0.03 * Math.sin(v.z * 13 + v.x * 9))
    for (const c of cuts) {
      const over = v.dot(c.n) - c.d
      if (over > 0) v.addScaledVector(c.n, -over * 0.94)
    }
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return new Shape('dressed').add(g, NONE).done()
}

/** A cluster of six-sided crystals about one unit across. */
export function iceChunk(): THREE.BufferGeometry {
  const rnd = makeRng(9)
  const s = new Shape('cap')
  for (let i = 0; i < 4; i++) {
    const turn: V3 = [rnd() * 6, rnd() * 6, rnd() * 6]
    s.add(new THREE.CylinderGeometry(0.22, 0.4, 1.1 + rnd() * 0.5, 6), [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.5], turn)
  }
  return s.done()
}
