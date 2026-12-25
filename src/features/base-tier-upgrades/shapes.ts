// The shapes of the upgrades, painted corner by corner and joined: everything flat is one mesh, everything that stands is
// one, and flames and halos are one.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { emblemGeometry, emblemShapes } from '../../bases/city-details/banners-emblems-water/index.ts'
import type { ThemeConfig } from '../../bases/city-details/street-props/index.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { MEDALLIONS, awningOf, type Slab, type Stall, type Stand, type Tier } from './rules.ts'

type V3 = readonly [number, number, number]
const { PI } = Math

export interface Paint {
  color: THREE.ColorRepresentation
  rough?: number
  metal?: number
  /** shines with the city's lanterns */
  lamp?: number
  /** always burns */
  fire?: number
}

export interface Palette { stone: Paint; dark: Paint; metal: Paint; wood: Paint; iron: Paint; clothA: Paint; clothB: Paint; glow: number }

export function paletteOf({ colors: c }: ThemeConfig): Palette {
  return {
    stone: { color: c.stone, rough: 0.9 }, dark: { color: c.stoneDark, rough: 0.86 }, metal: { color: c.trim, rough: 0.42, metal: 0.7 },
    wood: { color: c.woodDark, rough: 0.8 }, iron: { color: c.iron, rough: 0.5, metal: 0.6 },
    clothA: { color: c.clothA, rough: 0.95 }, clothB: { color: c.clothB, rough: 0.95 }, glow: c.glow,
  }
}

/** Corners as they come, for triangles laid out by hand. */
class Corners {
  readonly position: number[] = []
  readonly normal: number[] = []
  readonly color: number[] = []
  readonly uv: number[] = []

  put(p: V3, n: V3, c: THREE.Color, k = 1, u = p[0] * 0.8, v = p[2] * 0.8): void {
    this.position.push(...p)
    this.normal.push(...n)
    this.color.push(c.r * k, c.g * k, c.b * k)
    this.uv.push(u, v)
  }

  build(index?: number[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(this[name], size))
    if (index) g.setIndex(index)
    return g
  }
}

const UP: V3 = [0, 1, 0]

/** All stones that lie flat, in the order they are painted over each other. Null where nothing is laid (tier 1). */
export function floorGeometry(faction: FactionId, slabs: readonly Slab[], tier: Tier, p: Palette): THREE.BufferGeometry | null {
  if (!slabs.length) return null
  const out = new Corners()
  const index: number[] = []
  const color = new THREE.Color()
  const [stone, dark, metal] = [p.stone, p.dark, p.metal].map((x) => new THREE.Color(x.color))
  // (a faction that builds in black stone has the paler of it cut for its floors: they must tell from the dark ground)
  const lift = Math.max(1, 0.25 / (0.2126 * stone.r + 0.7152 * stone.g + 0.0722 * stone.b))
  stone.multiplyScalar(lift)
  dark.multiplyScalar(Math.sqrt(lift))
  const medallions = tier === 3 ? MEDALLIONS : []
  for (const what of ['flag', 'band', 'line'] as const) for (const s of slabs) {
    if (s.what !== what) continue
    if (what === 'line') color.copy(metal).multiplyScalar(0.8)
    else color.copy(what === 'band' ? dark : stone).lerp(dark, what === 'flag' ? s.shade * 0.42 : 0).multiplyScalar(0.62 + s.shade * 0.2)
    const at = out.position.length / 3
    // a chamfer all round: dark at the joint, and lit on the side that looks at the sun
    const b = what === 'line' ? 0 : 0.035
    const slip = s.shade * 7
    const corners = [[-1, -1], [-1, 1], [1, 1], [1, -1]] as const
    const uv = (x: number, z: number): [number, number] => [x * 0.8 + slip, z * 0.8 + slip * 1.7]
    for (const [i, j] of corners) {
      const [x, z] = [s.x + i * (s.hx - b), s.z + j * (s.hz - b)]
      out.put([x, 0, z], UP, color, 1, ...uv(x, z))
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3)
    if (!b) continue
    for (let k = 0; k < 4; k++) {
      const [a, c] = [corners[k], corners[(k + 1) % 4]]
      const nx = (a[0] + c[0]) / 2
      const nz = (a[1] + c[1]) / 2
      const o = out.position.length / 3
      const lean: V3 = [nx * 0.6, 0.8, nz * 0.6]
      for (const [q, w, shade] of [[a, b, 1.06], [a, 0, 0.5], [c, 0, 0.5], [c, b, 1.06]] as const) {
        const [x, z] = [s.x + q[0] * (s.hx - w), s.z + q[1] * (s.hz - w)]
        out.put([x, 0, z], lean, color, shade, ...uv(x, z))
      }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
  }
  const flat = (g: THREE.BufferGeometry, x: number, z: number, c: THREE.Color): void => {
    // (drawn in x, y; its top looks at the War Gate's end, the way one comes in)
    const at = out.position.length / 3
    const { position } = g.attributes
    for (let i = 0; i < position.count; i++) out.put([x + position.getX(i), 0, z - position.getY(i)], UP, c)
    const tri = g.index!.array
    for (let i = 0; i < tri.length; i += 3) {
      const [a, b, d] = [tri[i], tri[i + 1], tri[i + 2]]
      const area = (position.getX(b) - position.getX(a)) * (position.getY(d) - position.getY(a)) - (position.getX(d) - position.getX(a)) * (position.getY(b) - position.getY(a))
      // (one without area is a white-hot spot once it is lit)
      if (area > 1e-7) index.push(at + a, at + b, at + d)
    }
    g.dispose()
  }
  for (const { x, z, r } of medallions) {
    flat(new THREE.CircleGeometry(r, 40), x, z, color.copy(dark).multiplyScalar(0.62))
    flat(new THREE.RingGeometry(r * 0.9, r * 0.95, 40), x, z, color.copy(metal).multiplyScalar(0.85))
    flat(new THREE.CircleGeometry(r * 0.8, 40), x, z, color.copy(stone).multiplyScalar(0.72))
    const size = r * 0.66
    const shapes = emblemShapes(faction).map((s) => {
      const shape = new THREE.Shape(s.outline.map(([a, b]) => new THREE.Vector2(a * size, b * size)))
      for (const h of s.holes ?? []) shape.holes.push(new THREE.Path(h.map(([a, b]) => new THREE.Vector2(a * size, b * size))))
      return shape
    })
    flat(new THREE.ShapeGeometry(shapes, 1), x, z, color.copy(metal).multiplyScalar(0.95))
  }
  const g = out.build(index)
  g.computeBoundingSphere()
  return g
}

// ---- what stands

/** How far a corner moves in the wind, in the thing's own metres. */
type Sway = (x: number, y: number, z: number) => V3

class Works {
  private readonly list: THREE.BufferGeometry[] = []
  /** the thing's own metres to the yard's */
  readonly place = new THREE.Matrix4()
  phase = 0

  at(x: number, z: number, yaw: number, phase: number): this {
    this.place.makeRotationY(yaw).setPosition(x, 0, z)
    this.phase = phase
    return this
  }

  add(shape: THREE.BufferGeometry, paint: Paint, [x, y, z]: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], sway?: Sway): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(x, y, z))
    const { position, normal } = g.attributes
    const n = position.count
    const c = new THREE.Color(paint.color)
    const color = new Float32Array(n * 3)
    const uv = new Float32Array(n * 2)
    const finish = new Float32Array(n * 4)
    const wind = new Float32Array(n * 4)
    const v = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)]
      c.toArray(color, i * 3)
      const [ax, ay, az] = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs)
      uv.set(ay > ax && ay > az ? [px, pz] : ax > az ? [pz, py] : [px, py], i * 2)
      finish.set([paint.rough ?? 0.85, paint.metal ?? 0, paint.lamp ?? 0, paint.fire ?? 0], i * 4)
      if (sway) wind.set([...v.set(...sway(px, py, pz)).transformDirection(this.place).multiplyScalar(Math.hypot(...sway(px, py, pz))).toArray(), this.phase + px * 0.9 - py * 0.7], i * 4)
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    g.clearGroups()
    for (const [name, a, size] of [['color', color, 3], ['uv', uv, 2], ['aFinish', finish, 4], ['aSway', wind, 4]] as const) g.setAttribute(name, new THREE.BufferAttribute(a, size))
    this.list.push(g.applyMatrix4(this.place))
    return this
  }

  box(w: number, h: number, d: number, paint: Paint, x: number, y: number, z: number, turn?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), paint, [x, y, z], turn)
  }

  /** A drum from `y0` to `y1`. */
  drum(r0: number, r1: number, y0: number, y1: number, sides: number, paint: Paint): this {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, sides, 1)
    return this.add(g, paint, [0, (y0 + y1) / 2, 0], [0, PI / sides, 0])
  }

  beam(a: V3, b: V3, thick: number, paint: Paint): this {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
    const g = new THREE.BoxGeometry(thick, thick, p.distanceTo(q))
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), q.clone().sub(p).normalize()))
    return this.add(g, paint, p.add(q).multiplyScalar(0.5).toArray())
  }

  finish(): THREE.BufferGeometry | null {
    if (!this.list.length) return null
    const g = mergeGeometries(this.list)
    if (!g) throw new Error('these shapes do not go together')
    for (const p of this.list) p.dispose()
    g.computeBoundingSphere()
    return g
  }
}

/** Sides of what is turned, as each city builds: square, six, eight, round. */
const SIDES: Readonly<Record<FactionId, number>> = { stone: 4, flame: 6, tide: 8, gale: 12 }
export const FLAME_Y = 1.36
export const PANE_Y = 2.2

function lantern(w: Works, f: FactionId, p: Palette): void {
  const n = SIDES[f]
  const k = n === 4 ? 1.15 : 1
  w.drum(0.34, 0.31, 0, 0.16, n, p.dark).drum(0.25, 0.21, 0.16, 0.42, n, p.stone).drum(0.13, 0.11, 0.42, 1.78, n, p.stone)
    .drum(0.15, 0.15, 1.1, 1.17, n, p.metal).drum(0.14, 0.3 * k, 1.78, 1.92, n, p.dark)
    // the light behind its frame
    .drum(0.17 * k, 0.2 * k, 1.92, 2.44, n, { color: p.glow, rough: 0.5, lamp: 1.5 })
    .drum(0.4 * k, 0.12, 2.44, 2.66, n, p.dark).drum(0.42 * k, 0.4 * k, 2.4, 2.46, n, p.metal).drum(0.07, 0.02, 2.64, 2.9, 6, p.metal)
  for (let i = 0; i < Math.min(n, 6); i++) {
    const a = (i / Math.min(n, 6)) * PI * 2 + (n === 4 ? PI / 4 : 0)
    const [s, c] = [Math.sin(a), Math.cos(a)]
    w.beam([s * 0.185 * k, 1.9, c * 0.185 * k], [s * 0.22 * k, 2.46, c * 0.22 * k], 0.035, p.iron)
  }
}

function brazier(w: Works, f: FactionId, p: Palette): void {
  const n = SIDES[f]
  w.drum(0.56, 0.54, 0, 0.14, 8, p.dark).drum(0.44, 0.4, 0.14, 0.28, 8, p.stone).drum(0.27, 0.22, 0.28, 0.82, n, p.stone).drum(0.29, 0.29, 0.52, 0.58, n, p.metal)
  const bowl = [[0.1, 0.8], [0.3, 0.87], [0.45, 1.02], [0.52, 1.2], [0.47, 1.2], [0.4, 1.08], [0.0, 1.02]].map(([r, y]) => new THREE.Vector2(r, y))
  w.add(new THREE.LatheGeometry(bowl, 14), p.iron)
  w.add(new THREE.TorusGeometry(0.5, 0.03, 5, 18), p.metal, [0, 1.2, 0], [PI / 2, 0, 0])
  const rnd = makeRng(41)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4
    const r = 0.1 + 0.27 * Math.sqrt(i / 9)
    w.add(new THREE.DodecahedronGeometry(0.1 + rnd() * 0.05), { color: 0x2a1812, rough: 1, fire: 0.7 + rnd() * 0.6 }, [Math.sin(a) * r, 1.13 + rnd() * 0.05, Math.cos(a) * r], [rnd() * 3, rnd() * 3, 0])
  }
  // the faction's sign, cut in relief on the bowl's front
  w.add(emblemGeometry(f, 0.13, 0.03), p.metal, [0, 1.05, 0.45], [-0.42, 0, 0])
}

const CLOTH = { half: 0.62, top: 3.72, long: 2.35 } as const

function banner(w: Works, f: FactionId, p: Palette): void {
  w.drum(0.34, 0.31, 0, 0.18, 8, p.dark).drum(0.24, 0.17, 0.18, 0.5, 8, p.stone).drum(0.065, 0.05, 0.5, 4.02, 8, p.wood)
  // a carved bar with its ends bound in metal
  w.box(1.5, 0.11, 0.11, p.wood, 0, 3.78, 0.06)
  for (const s of [-1, 1]) w.box(0.09, 0.16, 0.16, p.metal, s * 0.74, 3.78, 0.06).beam([s * 0.5, 3.76, 0.05], [0, 3.38, 0], 0.045, p.wood)
  // the faction's sign, carved in a round shield on top
  w.add(new THREE.CylinderGeometry(0.31, 0.31, 0.09, 24), p.wood, [0, 4.26, 0.02], [PI / 2, 0, 0])
  w.add(new THREE.TorusGeometry(0.31, 0.035, 6, 28), p.metal, [0, 4.26, 0.02])
  for (const s of [1, -1]) w.add(emblemGeometry(f, 0.24, 0.05), p.metal, [0, 4.26, 0.02 + s * 0.045], [0, s > 0 ? 0 : PI, 0])
  // cloth, freer the further down
  const hang: Sway = (_x, y) => [0, 0, 0.13 * Math.max(0, (CLOTH.top - y) / CLOTH.long) ** 1.6]
  const sheet = (half: number, long: number, z: number, paint: Paint): void => {
    const g = new THREE.PlaneGeometry(half * 2, long, 4, 9).translate(0, CLOTH.top - long / 2, z)
    const { position } = g.attributes
    // its hem comes to a point
    for (let i = 0; i < position.count; i++) if (position.getY(i) < CLOTH.top - long + 0.01) position.setY(i, position.getY(i) - 0.34 * (1 - Math.abs(position.getX(i)) / half))
    g.computeVertexNormals()
    w.add(g, paint, [0, 0, 0], [0, 0, 0], hang)
  }
  sheet(CLOTH.half, CLOTH.long, 0.12, p.clothB)
  for (const s of [1, -1]) {
    sheet(CLOTH.half * 0.86, CLOTH.long - 0.1, 0.12 + s * 0.012, p.clothA)
    w.add(emblemGeometry(f, 0.36, 0.014, false), p.clothB, [0, 2.72, 0.12 + s * 0.02], [0, s > 0 ? 0 : PI, 0], hang)
  }
}

function awning(w: Works, { scale }: Stall, p: Palette): void {
  const a = awningOf(scale)
  const deep = a.front - a.back
  const height = (v: number): number => a.high + (a.low - a.high) * v
  const lift: Sway = (_x, _y, z) => [0, 0.03 * Math.max(0, (z - a.back) / deep) ** 2, 0]
  const flap: Sway = (_x, y) => [0, 0, 0.05 * Math.max(0, (a.low - y) / 0.3)]
  const stripes = 7
  const wide = (a.half * 2) / stripes
  for (let i = 0; i < stripes; i++) {
    const paint = i % 2 ? p.clothB : p.clothA
    const g = new THREE.PlaneGeometry(wide, 1, 2, 5)
    const { position } = g.attributes
    for (let k = 0; k < position.count; k++) {
      const x = position.getX(k) - a.half + (i + 0.5) * wide
      const v = 0.5 - position.getY(k)
      // it hangs through a little between its rafters
      const sag = 0.09 * Math.sin(PI * v) * (0.4 + 0.6 * Math.cos((x / a.half) * (PI / 2)) ** 2)
      position.setXYZ(k, x, height(v) - sag, a.back + v * deep)
    }
    g.computeVertexNormals()
    w.add(g, paint, [0, 0, 0], [0, 0, 0], lift)
    const x = -a.half + (i + 0.5) * wide
    const hem = new THREE.Shape([[-0.5, 0.02], [-0.5, -0.17], [0, -0.3], [0.5, -0.17], [0.5, 0.02]].map(([u, y]) => new THREE.Vector2(u * wide, y)))
    w.add(new THREE.ShapeGeometry(hem), paint, [x, a.low, a.front + 0.01], [0, 0, 0], flap)
  }
  w.box(a.half * 2 + 0.16, 0.07, 0.07, p.wood, 0, a.low - 0.03, a.front - 0.03).box(a.half * 2 + 0.16, 0.08, 0.08, p.wood, 0, a.high - 0.05, a.back)
  for (const s of [-1, 1]) {
    const x = s * a.half
    w.beam([x, a.high - 0.06, a.back], [x, a.low - 0.05, a.front - 0.03], 0.06, p.wood)
    // struts off the stall's front posts, and a stay from the end of its sign
    w.beam([s * 1.16 * scale, 2.06 * scale, 0.82 * scale], [x, a.high - 0.06, a.back], 0.06, p.wood)
    w.beam([s * 1.2 * scale, 3.5 * scale, -0.66 * scale], [x, a.low, a.front - 0.03], 0.022, p.iron)
    w.box(0.1, 0.12, 0.1, p.metal, x, a.low - 0.03, a.front - 0.03)
  }
}

const BUILD = { lantern, brazier, banner } as const

/** Everything that stands or hangs. Null at tier 1. */
export function worksGeometry(faction: FactionId, stands: readonly Stand[], stalls: readonly Stall[], p: Palette): THREE.BufferGeometry | null {
  const w = new Works()
  stands.forEach((s, i) => BUILD[s.kind](w.at(s.x, s.z, s.yaw, i * 1.7), faction, p))
  stalls.forEach((s, i) => awning(w.at(s.x, s.z, s.yaw, i * 2.3), s, p))
  return w.finish()
}

/** A card for each flame and each lantern's halo, laid out in the shader. Null where nothing burns. */
export function cardsGeometry(stands: readonly Stand[]): THREE.BufferGeometry | null {
  const lit = stands.filter((s) => s.kind !== 'banner')
  if (!lit.length) return null
  const position: number[] = []
  const card: number[] = []
  const index: number[] = []
  lit.forEach((s, i) => {
    const fire = s.kind === 'brazier'
    const at = position.length / 3
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(s.x, fire ? FLAME_Y : PANE_Y, s.z)
      card.push(u, v, fire ? 1 : 0, i * 3.1)
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4))
  g.setIndex(index)
  return g
}
