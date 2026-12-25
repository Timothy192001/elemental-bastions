// The things themselves: wood, stone and iron in the city's own colours, merged so that all that stands still is two meshes
// (rough and metal) however many things there are.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { architectureTheme } from '../../bases/integration/city-details/faction-architecture.ts'
import { BELL, BENCH, BRAZIERS, PERCH, SIZE, type Spot } from './places.ts'

export type V3 = readonly [number, number, number]

export interface Colours { stone: number; dark: number; timber: number; roof: number; cloth: number; accent: number; iron: number; bronze: number; fire: string }
export function coloursOf(faction: FactionId): Colours {
  const p = architectureTheme(faction, 1).palette
  const t = FACTION_TOKENS[faction]
  return {
    stone: p.stone, dark: p.stoneAlt, timber: p.timber, roof: p.roof, cloth: p.cloth, accent: p.clothAccent,
    iron: 0x4a474a, bronze: { flame: 0xa8693a, tide: 0x9db4c2, stone: 0xb88746, gale: 0xe0b765 }[faction],
    fire: t.materials.glow.emissive,
  }
}

const M = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)

/** Pieces painted and laid in place, then merged to one. */
export class Pile {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly rnd = makeRng(29)
  private readonly at = new THREE.Matrix4()

  /** What follows is put where this spot is. */
  spot(s: Spot): this {
    this.at.makeRotationY(s.yaw).setPosition(s.x, 0, s.z)
    return this
  }

  /** `round`: keeps its soft light, else every face its own. `foot`: how much darker it is down at the ground. */
  put(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, o: { at?: V3; turn?: V3; round?: boolean; foot?: number } = {}): this {
    const made = g.index ? g.toNonIndexed() : g
    if (made !== g) g.dispose()
    const { at = [0, 0, 0], turn = [0, 0, 0] } = o
    made.applyMatrix4(M.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))
    if (!o.round) made.computeVertexNormals()
    const { position: p, normal: n, uv } = made.attributes
    const c = new THREE.Color(color).multiplyScalar(0.92 + this.rnd() * 0.16)
    const colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const shade = 1 - (o.foot ?? 0.25) * (1 - Math.min(1, Math.max(0, p.getY(i)) / 0.6))
      colors.set([c.r * shade, c.g * shade, c.b * shade], i * 3)
      const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
      if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i), p.getZ(i))
      else uv.setXY(i, ax > az ? p.getZ(i) : p.getX(i), p.getY(i))
    }
    made.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    made.applyMatrix4(this.at)
    this.list.push(made)
    return this
  }

  /** A squared timber (or bar) from one place to another; `top`: as wide at its end. */
  beam(from: V3, to: V3, wide: number, color: THREE.ColorRepresentation, top = wide): this {
    const a = new THREE.Vector3(...from)
    const way = new THREE.Vector3(...to).sub(a)
    const long = way.length()
    const g = new THREE.CylinderGeometry(top * Math.SQRT1_2, wide * Math.SQRT1_2, long, 4, 1).rotateY(Math.PI / 4)
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()))
    return this.put(g, color, { at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], turn: [e.x, e.y, e.z] })
  }

  finish(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list)
    if (!g) throw new Error('these shapes do not go together')
    for (const old of this.list) old.dispose()
    this.list.length = 0
    g.computeBoundingSphere()
    return g
  }
}

const block = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d)
const lathe = (profile: readonly (readonly [number, number])[], sides: number): THREE.BufferGeometry =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides)

/** Where the bell hangs from, in its tower's own metres, and how long its rope is. */
export const HANG = { y: 3.86, ropeTop: 3.72, ropeEnd: 0.95 } as const

function tower(wood: Pile, iron: Pile, c: Colours): void {
  wood.spot(BELL)
  iron.spot(BELL)
  const foot = 0.68
  const top = 0.56
  const eaves = 4.02
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    wood.put(block(0.42, 0.34, 0.42), c.stone, { at: [x * foot, 0.17, z * foot] })
    wood.beam([x * foot, 0.3, z * foot], [x * top, eaves, z * top], 0.19, c.timber, 0.15)
    iron.put(block(0.225, 0.09, 0.225), c.iron, { at: [x * (foot - 0.012), 0.6, z * (foot - 0.012)] })
    // the rail's corners
    wood.beam([x * 0.84, 2.4, z * 0.84], [x * 0.84, 3.06, z * 0.84], 0.09, c.timber)
  }
  // braces on the three sides nobody goes in by, a lintel over the fourth
  for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [-1, -1, -1, 1], [1, -1, 1, 1]] as const) {
    wood.beam([ax * 0.66, 0.55, az * 0.66], [bx * 0.6, 2.25, bz * 0.6], 0.09, c.timber)
    wood.beam([bx * 0.66, 0.55, bz * 0.66], [ax * 0.6, 2.25, az * 0.6], 0.09, c.timber)
  }
  for (const s of [-1, 1]) {
    wood.beam([-0.9, 2.26, s * 0.62], [0.9, 2.26, s * 0.62], 0.13, c.timber)
    wood.beam([-0.66, eaves, s * 0.56], [0.66, eaves, s * 0.56], 0.14, c.timber)
    wood.beam([s * 0.56, eaves, -0.66], [s * 0.56, eaves, 0.66], 0.14, c.timber)
    wood.beam([s * 0.84, 3.06, -0.88], [s * 0.84, 3.06, 0.88], 0.08, c.timber)
    wood.beam([-0.88, 3.06, s * 0.84], [0.88, 3.06, s * 0.84], 0.08, c.timber)
    wood.beam([s * 0.84, 2.74, -0.84], [s * 0.84, 2.74, 0.84], 0.055, c.timber)
  }
  // the lookout's floor
  for (let i = 0; i < 7; i++) wood.put(block(0.238, 0.07, 1.82), c.timber, { at: [-0.735 + i * 0.245, 2.37, 0] })
  // its ladder, up the back
  for (const s of [-1, 1]) wood.beam([s * 0.2, 0, -1.12], [s * 0.2, 2.75, -0.92], 0.06, c.timber)
  for (let i = 0; i < 8; i++) wood.beam([-0.2, 0.3 + i * 0.3, -1.1 + i * 0.022], [0.2, 0.3 + i * 0.3, -1.1 + i * 0.022], 0.04, c.timber)
  // the roof, hollow in its slope, and the shade under it
  const quarter: V3 = [0, Math.PI / 4, 0]
  wood.put(lathe([[1.36, 3.98], [1.4, 4.06], [0.86, 4.36], [0.45, 4.76], [0.1, 5.3], [0, 5.32]], 4), c.roof, { turn: quarter, foot: 0 })
  wood.put(lathe([[0, 4.12], [1.36, 3.98]], 4), c.dark, { turn: quarter, foot: 0 })
  iron.put(new THREE.SphereGeometry(0.1, 10, 8), c.bronze, { at: [0, 5.38, 0], round: true })
  iron.put(new THREE.ConeGeometry(0.045, 0.34, 8), c.bronze, { at: [0, 5.6, 0], round: true })
  // the beam the bell hangs on
  wood.beam([-0.62, HANG.y, 0], [0.62, HANG.y, 0], 0.13, c.dark)
  // the city's cloth over the rail
  wood.put(block(0.62, 0.72, 0.02), c.cloth, { at: [0, 2.72, 0.9], foot: 0 })
  wood.put(block(0.62, 0.07, 0.03), c.accent, { at: [0, 2.42, 0.9], foot: 0 })
  wood.put(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 4), c.accent, { at: [0, 2.76, 0.9], turn: [Math.PI / 2, 0, 0], foot: 0 })
}

function bench(wood: Pile, iron: Pile, c: Colours): void {
  wood.spot(BENCH)
  iron.spot(BENCH)
  const { seat, half } = SIZE.bench
  for (const s of [-1, 1]) {
    const x = s * (half - 0.22)
    wood.put(block(0.2, seat - 0.1, 0.46), c.stone, { at: [x, (seat - 0.1) / 2, -0.03] })
    wood.put(block(0.26, 0.08, 0.54), c.dark, { at: [x, 0.04, -0.03] })
    wood.put(block(0.24, 0.05, 0.52), c.dark, { at: [x, seat - 0.075, -0.03] })
    wood.beam([x, seat - 0.1, -0.27], [x, 0.98, -0.37], 0.085, c.timber, 0.07)
    iron.put(new THREE.SphereGeometry(0.045, 8, 6), c.bronze, { at: [x, 1, -0.372], round: true })
    // rests for the arms
    wood.beam([s * (half - 0.05), 0.72, -0.3], [s * (half - 0.05), 0.72, 0.2], 0.075, c.timber)
    wood.beam([s * (half - 0.05), seat - 0.04, 0.17], [s * (half - 0.05), 0.72, 0.17], 0.06, c.timber)
  }
  for (let i = 0; i < 4; i++) wood.put(block(half * 2, 0.05, 0.122), c.timber, { at: [0, seat - 0.025, -0.21 + i * 0.137], foot: 0 })
  for (let i = 0; i < 2; i++) wood.put(block(half * 2 - 0.1, 0.13, 0.04), c.timber, { at: [0, 0.68 + i * 0.19, -0.285 - i * 0.037], turn: [-0.19, 0, 0], foot: 0 })
  // a runner of the city's cloth
  wood.put(block(0.5, 0.012, 0.56), c.cloth, { at: [-0.62, seat + 0.007, -0.005], foot: 0 })
  wood.put(block(0.5, 0.14, 0.012), c.cloth, { at: [-0.62, seat - 0.06, 0.275], foot: 0 })
  wood.put(block(0.5, 0.025, 0.014), c.accent, { at: [-0.62, seat - 0.12, 0.276], foot: 0 })
}

function perch(wood: Pile, iron: Pile, c: Colours): void {
  wood.spot(PERCH)
  iron.spot(PERCH)
  const { y } = SIZE.perch
  wood.put(lathe([[0.27, 0], [0.27, 0.1], [0.2, 0.16], [0.13, 0.2], [0, 0.2]], 8), c.stone)
  wood.put(new THREE.CylinderGeometry(0.055, 0.075, y - 0.2, 8), c.timber, { at: [0, 0.1 + y / 2, 0] })
  iron.put(new THREE.CylinderGeometry(0.075, 0.075, 0.045, 10), c.bronze, { at: [0, 0.32, 0], round: true })
  iron.put(new THREE.CylinderGeometry(0.066, 0.066, 0.04, 10), c.bronze, { at: [0, y - 0.1, 0], round: true })
  wood.put(new THREE.CylinderGeometry(0.036, 0.036, 0.5, 8), c.timber, { at: [0, y - 0.036, 0], turn: [0, 0, Math.PI / 2] })
  for (const s of [-1, 1]) iron.put(new THREE.SphereGeometry(0.045, 8, 6), c.bronze, { at: [s * 0.25, y - 0.036, 0], round: true })
  // a little dish of seed on a bracket
  iron.beam([0, y - 0.3, 0.05], [0, y - 0.24, 0.17], 0.025, c.iron)
  iron.put(lathe([[0, 0], [0.07, 0.01], [0.09, 0.05]], 12), c.bronze, { at: [0, y - 0.24, 0.2], round: true })
  wood.put(new THREE.CylinderGeometry(0.075, 0.06, 0.02, 10), 0xd9b562, { at: [0, y - 0.21, 0.2], foot: 0 })
}

function brazier(wood: Pile, iron: Pile, c: Colours, at: Spot): void {
  wood.spot(at)
  iron.spot(at)
  const { r, y } = SIZE.bowl
  const rim = r - 0.04
  wood.put(lathe([[r - 0.03, 0], [r - 0.03, 0.07], [r - 0.1, 0.12], [0, 0.12]], 8), c.stone)
  // (out, over the rim and down again: both sides of the bowl show)
  iron.put(lathe([[0.02, y - 0.3], [0.2, y - 0.27], [rim - 0.05, y - 0.12], [rim, y], [rim - 0.03, y + 0.015], [rim - 0.09, y - 0.1], [0, y - 0.12]], 18), c.iron, { round: true })
  iron.put(new THREE.TorusGeometry(rim, 0.022, 6, 20).rotateX(Math.PI / 2), c.bronze, { at: [0, y, 0], round: true })
  iron.put(new THREE.TorusGeometry(0.13, 0.016, 5, 14).rotateX(Math.PI / 2), c.iron, { at: [0, 0.42, 0], round: true })
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    const [s, k] = [Math.sin(a), Math.cos(a)]
    iron.beam([s * 0.3, 0.1, k * 0.3], [s * 0.13, 0.42, k * 0.13], 0.045, c.iron)
    iron.beam([s * 0.13, 0.42, k * 0.13], [s * 0.25, y - 0.22, k * 0.25], 0.045, c.iron)
  }
  // laid ready: charcoal, and split wood on it
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4
    const d = 0.08 + (i / 9) * 0.17
    wood.put(new THREE.IcosahedronGeometry(0.07, 0), 0x211d1b, { at: [Math.sin(a) * d, y - 0.08, Math.cos(a) * d], turn: [a, a * 2, 0], foot: 0 })
  }
  for (let i = 0; i < 4; i++) {
    const a = 0.5 + (i / 4) * Math.PI * 2
    wood.beam([Math.sin(a) * 0.22, y - 0.07, Math.cos(a) * 0.22], [Math.sin(a + 2.7) * 0.04, y + 0.17, Math.cos(a + 2.7) * 0.04], 0.05, 0x6b4a2e, 0.035)
  }
}

/** Everything that stands still. */
export function buildStill(faction: FactionId): { rough: THREE.BufferGeometry; metal: THREE.BufferGeometry } {
  const c = coloursOf(faction)
  const wood = new Pile()
  const iron = new Pile()
  tower(wood, iron, c)
  bench(wood, iron, c)
  perch(wood, iron, c)
  for (const b of BRAZIERS) brazier(wood, iron, c, b)
  return { rough: wood.finish(), metal: iron.finish() }
}

/** The bell, hanging from its origin, and its clapper. */
export function bellShape(c: Colours): { bell: THREE.BufferGeometry; clapper: THREE.BufferGeometry } {
  const bell = new Pile()
  bell.put(lathe([[0, -0.1], [0.1, -0.11], [0.17, -0.17], [0.2, -0.3], [0.225, -0.46], [0.275, -0.6], [0.345, -0.7], [0.352, -0.735], [0.31, -0.735], [0.24, -0.6], [0.19, -0.42], [0.15, -0.2], [0, -0.16]], 24), c.bronze, { round: true, foot: 0 })
  for (const [r, y] of [[0.214, -0.36], [0.3, -0.64]] as const) bell.put(new THREE.TorusGeometry(r, 0.012, 5, 24).rotateX(Math.PI / 2), c.bronze, { at: [0, y, 0], round: true, foot: 0 })
  bell.put(new THREE.TorusGeometry(0.075, 0.022, 6, 14), c.iron, { at: [0, -0.06, 0], round: true, foot: 0 })
  // the arm its rope is tied to: a pull on it tips the bell
  bell.beam([0, -0.02, 0], [0, HANG.ropeTop - HANG.y, SIZE.rope], 0.05, c.iron)
  const clapper = new Pile()
  clapper.put(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 6), c.iron, { at: [0, -0.25, 0], round: true, foot: 0 })
  clapper.put(new THREE.SphereGeometry(0.06, 10, 8), c.iron, { at: [0, -0.54, 0], round: true, foot: 0 })
  return { bell: bell.finish(), clapper: clapper.finish() }
}

/** The rope, its top at the origin: a knot to hold and a tassel in the city's colours. */
export function ropeShape(c: Colours): THREE.BufferGeometry {
  const long = HANG.ropeTop - HANG.ropeEnd
  const hemp = 0xc2a878
  const p = new Pile()
  p.put(new THREE.CylinderGeometry(0.017, 0.017, long, 6), hemp, { at: [0, -long / 2, 0], round: true, foot: 0 })
  for (const y of [1.62, 1.3]) p.put(new THREE.SphereGeometry(0.036, 8, 6), hemp, { at: [0, y - HANG.ropeTop, 0], round: true, foot: 0 })
  p.put(new THREE.SphereGeometry(0.045, 8, 6), c.accent, { at: [0, -long, 0], round: true, foot: 0 })
  p.put(new THREE.ConeGeometry(0.062, 0.2, 10), c.cloth, { at: [0, -long - 0.12, 0], round: true, foot: 0 })
  return p.finish()
}

/** Grain and wear for all of it: one small picture that repeats, streaked along the wood. */
export function grain(): THREE.DataTexture {
  const N = 64
  const rnd = makeRng(53)
  const v = new Float32Array(N * N)
  for (const [across, along, k] of [[32, 4, 0.34], [16, 8, 0.3], [64, 64, 0.16], [6, 6, 0.2]] as const) {
    const grid = Array.from({ length: across * along }, rnd)
    const ease = (t: number): number => t * t * (3 - 2 * t)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * across
      const w = (y / N) * along
      const [i, j] = [Math.floor(u), Math.floor(w)]
      const at = (a: number, b: number): number => grid[((j + b) % along) * across + ((i + a) % across)]
      const [f, g] = [ease(u - i), ease(w - j)]
      v[y * N + x] += k * ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g)
    }
  }
  const px = new Uint8Array(N * N * 4)
  v.forEach((a, i) => px.fill(Math.round(255 * Math.min(1, 0.5 + a * 0.8)), i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4))
  const t = new THREE.DataTexture(px, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
