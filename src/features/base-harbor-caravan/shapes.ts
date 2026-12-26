// The skiff, its load and its landing as geometry: a planked hull with a crew of one, sails after the faction's own cut, a
// netted pallet of crates, a hewn pad between two banners. The wood, iron and cloth are the merchants' wagons' colours.
// Metres; the skiff's keel is at y = 0 and its bow to +z, the load's and the landing's foot at y = 0.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { CARAVAN_THEMES } from '../../bases/city-expansion/market-economy-live/theme.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { block, gem, prism, turned, type V3 } from '../faction-monuments/carving.ts'
import { BERTH, FACING, POLES } from './rules.ts'

const { PI, sin, cos, abs, min, max } = Math

interface Put { at?: V3; turn?: V3; smooth?: boolean; tone?: number }

/** Pieces painted in one colour each and joined to one mesh. */
class Joiner {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly rnd: () => number
  private readonly cloth: boolean

  constructor(seed: number, cloth = false) {
    this.rnd = makeRng(seed)
    this.cloth = cloth
  }

  put(shape: THREE.BufferGeometry, hex: number, { at = [0, 0, 0], turn = [0, 0, 0], smooth = false, tone = 1 }: Put = {}): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))
    if (!smooth) g.computeVertexNormals()
    const c = new THREE.Color(hex).multiplyScalar(tone * (0.92 + this.rnd() * 0.16))
    const n = g.getAttribute('position').count
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3))
    this.list.push(this.grained(g))
    return this
  }

  /** A skin over a net of points, each cell in its own colour. `loose`: how far the wind moves a corner of it (m). */
  sheet(nu: number, nv: number, at: (u: number, v: number) => V3, hex: (u: number, v: number) => number, loose?: (u: number, v: number) => number): this {
    const p: number[] = []
    const colors: number[] = []
    const free: number[] = []
    const index: number[] = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...at(i / nu, j / nv))
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i
      index.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1)
      const c = new THREE.Color(hex((i + 0.5) / nu, (j + 0.5) / nv))
      for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        colors.push(c.r, c.g, c.b)
        free.push(loose?.((i + du) / nu, (j + dv) / nv) ?? 0)
      }
    }
    const net = new THREE.BufferGeometry()
    net.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    net.setIndex(index)
    net.computeVertexNormals()
    const g = net.toNonIndexed()
    net.dispose()
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    if (this.cloth) g.setAttribute('aLoose', new THREE.Float32BufferAttribute(free, 1))
    this.list.push(this.grained(g))
    return this
  }

  /** The grain lies on in metres, whatever the shape. */
  private grained(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const { position: p, normal: n } = g.attributes
    const uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) {
      const [ax, ay, az] = [abs(n.getX(i)), abs(n.getY(i)), abs(n.getZ(i))]
      uv[i * 2] = (ay >= ax && ay >= az ? p.getX(i) : ax > az ? p.getZ(i) : p.getX(i)) / 1.7
      uv[i * 2 + 1] = (ay >= ax && ay >= az ? p.getZ(i) : p.getY(i)) / 1.7
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return g
  }

  /** One mesh's worth. (a triangle without area, once lit, is a white-hot square under the bloom: those are left out) */
  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list)
    if (!g) throw new Error('these shapes do not go together')
    for (const old of this.list) old.dispose()
    const p = g.getAttribute('position')
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const index: number[] = []
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i)
      b.fromBufferAttribute(p, i + 1).sub(a)
      c.fromBufferAttribute(p, i + 2).sub(a)
      if (b.cross(c).length() > 1e-7) index.push(i, i + 1, i + 2)
    }
    g.setIndex(index)
    return g
  }
}

const tube = (points: readonly V3[], r: number, sides = 6, steps = points.length * 3): THREE.BufferGeometry =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides)

// ---- the skiff

interface Cut {
  /** half its beam, half its length */
  beam: number
  long: number
  /** how far bow and stern stand over the middle */
  bow: number
  stern: number
  mast: number
}
const CUTS: Readonly<Record<FactionId, Cut>> = {
  stone: { beam: 1.42, long: 4, bow: 0.55, stern: 0.6, mast: 5 },
  tide: { beam: 1.2, long: 4.5, bow: 1.5, stern: 0.9, mast: 5.6 },
  flame: { beam: 1.15, long: 4.4, bow: 1.9, stern: 1.3, mast: 5 },
  gale: { beam: 0.95, long: 4.6, bow: 1, stern: 0.7, mast: 4.6 },
}

/** The hull's lines at `t`, -1 astern to 1 at the bow. */
const halfBeam = (c: Cut, t: number): number => c.beam * (t > 0 ? max(0, 1 - t ** 2.4) ** 0.8 : 1 - 0.5 * (-t) ** 2.2) + 0.035
const railAt = (c: Cut, t: number): number => 1.35 + (t > 0 ? c.bow : c.stern) * abs(t) ** 2.6
const keelAt = (c: Cut, t: number): number => (t > 0 ? (0.75 + c.bow * 0.8) * t ** 3 : 0.5 * (-t) ** 3)
function skin(c: Cut, t: number, v: number, side: number): V3 {
  const a = v * (PI / 2)
  const k = keelAt(c, t)
  return [side * halfBeam(c, t) * sin(a) ** 0.75, k + (railAt(c, t) - k) * (1 - cos(a)), t * c.long]
}

export interface SkiffParts { wood: THREE.BufferGeometry; cloth: THREE.BufferGeometry; glow: THREE.BufferGeometry }

export function skiff(f: FactionId): SkiffParts {
  const c = CUTS[f]
  const t = CARAVAN_THEMES[f]
  const w = new Joiner(11)
  const banner = parseInt(FACTION_TOKENS[f].details.banner.slice(1), 16)
  const L = c.long
  const N = 18
  const strakes = 7
  for (const s of [1, -1]) {
    // (wound so that both sides look outward)
    w.sheet(N, strakes, (u, v) => skin(c, (s > 0 ? 1 - u : u) * 2 - 1, v, s), (_, v) => (v > 1 - 1.2 / strakes ? banner : Math.floor(v * strakes) % 2 ? t.wood : t.woodDark))
    // the inside of the planking, over the deck
    w.sheet(N, 1, (u, v) => {
      const at = (s > 0 ? u : 1 - u) * 2 - 1
      return [s * halfBeam(c, at) * 0.97, railAt(c, at) - 0.34 * (1 - v), at * L]
    }, () => t.woodDark)
    w.put(tube(Array.from({ length: 13 }, (_, i): V3 => { const at = i / 6 - 1; return [s * halfBeam(c, at), railAt(c, at), at * L] }), 0.055, 6, 26), t.trim, { smooth: true })
  }
  w.sheet(4, N, (u, v) => {
    const at = v * 2 - 1
    return [(0.5 - u) * 2 * halfBeam(c, at) * -0.98, railAt(c, at) - 0.33, at * L]
  }, (u) => (Math.floor(u * 4) % 2 ? t.wood : t.woodDark))
  // astern it is square
  w.sheet(6, 4, (u, v) => {
    const p = skin(c, -1, v, 1)
    return [p[0] * (1 - 2 * u), p[1], p[2]]
  }, (_, v) => (v > 0.7 ? banner : t.wood))
  w.put(tube(Array.from({ length: 11 }, (_, i): V3 => { const at = i / 5 - 1; return [0, keelAt(c, at) - 0.02, at * L] }), 0.085, 6, 22), t.metal, { smooth: true })
  w.put(tube([[0, keelAt(c, 1), L], [0, railAt(c, 1), L + 0.02], [0, railAt(c, 1) + 0.35, L + 0.1], [0, railAt(c, 1) + 0.62, L - 0.06]], 0.075), t.bright, { smooth: true })

  const deck = 1.35 - 0.33
  const mastZ = 0.55
  w.put(prism(8, 0.1, 0.055, c.mast), t.wood, { at: [0, deck, mastZ], smooth: true })
  w.put(gem(0.11, 0.3, 6), t.bright, { at: [0, deck + c.mast + 0.12, mastZ] })
  for (const s of [1, -1]) for (const at of [-0.42, 0.5]) w.put(tube([[0, deck + c.mast * 0.93, mastZ], [s * halfBeam(c, at), railAt(c, at), at * L]], 0.014, 4, 2), 0x8d7650)
  // what it carries for other harbors
  for (const [x, z, h, turn] of [[-0.42, 2, 0.55, 0.1], [0.35, 1.85, 0.7, -0.15], [0.05, -0.75, 0.6, 0.3]] as const) crate(w, f, [x * c.beam, deck + h / 2, z], h, turn)
  w.put(turned([[0, 0], [0.2, 0], [0.26, 0.28], [0.2, 0.58], [0, 0.58]], 12), t.wood, { at: [-0.4 * c.beam, deck, -0.9], smooth: true })
  // somebody at the tiller, hooded against the wind
  const back = -0.62 * L
  const stand = railAt(c, -0.62) - 0.33
  w.put(turned([[0, 0], [0.27, 0], [0.24, 0.4], [0.19, 0.85], [0.24, 1.25], [0.15, 1.43], [0, 1.45]], 12), banner, { at: [0.12, stand, back], smooth: true, tone: 0.9 })
  w.put(turned([[0, 1.36], [0.15, 1.38], [0.175, 1.55], [0.12, 1.72], [0, 1.8]], 10), t.clothB, { at: [0.12, stand, back], smooth: true })
  w.put(new THREE.SphereGeometry(0.105, 10, 8), 0xb98c6a, { at: [0.12, stand + 1.56, back + 0.09], smooth: true })
  w.put(tube([[0.32, stand + 1.2, back], [0.36, stand + 0.98, back + 0.02], [0.14, stand + 0.95, back - 0.3]], 0.06), banner, { smooth: true, tone: 0.85 })
  w.put(tube([[0.16, stand + 0.96, back - 0.2], [0, stand + 0.9, back - 0.8], [0, railAt(c, -1) + 0.05, -L - 0.1]], 0.035), t.woodDark, { smooth: true })
  w.put(block(0.06, 1.5, 0.6, 0.02), t.wood, { at: [0, railAt(c, -1) - 0.75, -L - 0.22] })

  const cloth = new Joiner(12, true)
  sails(f, c, cloth, w, deck, mastZ, banner)
  // its pennon
  cloth.sheet(10, 3, (u, v) => [0.02, deck + c.mast + 0.02 - 0.34 * v * (1 - 0.8 * u) - 0.14 * u, mastZ - 0.06 - u * 1.5], (_, v) => (v > 0.34 && v < 0.67 ? t.clothA : banner), (u) => u * 0.2)

  // what holds it up: four lights of the faction's own under the hull, and a lamp at either end
  const glow = new Joiner(13)
  const light = parseInt(FACTION_TOKENS[f].materials.glow.emissive.slice(1), 16)
  for (const at of [-0.62, -0.2, 0.22, 0.6]) for (const s of [1, -1]) {
    const [x, y, z] = skin(c, at, 0.42, s)
    w.put(turned([[0.2, 0], [0.24, 0.06], [0.2, 0.12], [0.13, 0.12]], 10), t.metal, { at: [x, y - 0.1, z], smooth: true })
    glow.put(gem(0.15, 0.34, 6), light, { at: [x, y - 0.12, z] })
  }
  for (const [at, y, z] of [[1, 0.42, L - 0.05], [-1, 0.42, -L + 0.12]] as const) {
    w.put(prism(6, 0.1, 0.1, 0.03), t.metal, { at: [0, railAt(c, at) + y - 0.17, z] })
    w.put(prism(6, 0.13, 0.02, 0.1), t.metal, { at: [0, railAt(c, at) + y + 0.1, z] })
    w.put(prism(6, 0.03, 0.03, 0.4), t.metal, { at: [0, railAt(c, at) - 0.02, z] })
    glow.put(gem(0.08, 0.24, 6), t.lamp, { at: [0, railAt(c, at) + y - 0.03, z] })
  }
  return { wood: w.build(), cloth: cloth.build(), glow: glow.build() }
}

/** A sail between four corners (foot fore, foot aft, head aft, head fore), blown out along `out`. */
function sail(cloth: Joiner, [a, b, d, e]: readonly [V3, V3, V3, V3], out: V3, field: number, hem: number, sign: number, stripe = 0): void {
  const mix = (p: V3, q: V3, k: number): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]
  const full = (u: number, v: number): number => sin(u * PI) * sin(min(1, v * 0.9 + 0.1) * PI)
  cloth.sheet(22, 24, (u, v) => {
    const p = mix(mix(a, b, u), mix(e, d, u), v)
    const k = full(u, v)
    return [p[0] + out[0] * k, p[1] + out[1] * k, p[2] + out[2] * k]
  }, (u, v) => {
    if (u < 0.09 || u > 0.91 || v < 0.09 || v > 0.91) return hem
    // the sign in its middle: a ring of cloth about a lozenge
    const r = abs(u - 0.5) * 1.15 + abs(v - 0.46)
    if (r < 0.13 || (r > 0.2 && r < 0.27)) return sign
    return stripe && Math.floor(v * 12) % stripe === 0 ? hem : field
  }, (u, v) => 0.07 * full(u, v))
}

function sails(f: FactionId, c: Cut, cloth: Joiner, w: Joiner, deck: number, z: number, banner: number): void {
  const t = CARAVAN_THEMES[f]
  const top = deck + c.mast
  const spar = (p: V3, q: V3, r = 0.045): void => void w.put(tube([p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], q], r, 6, 4), t.woodDark, { smooth: true })
  // yards are braced round, so that the cloth is seen from astern and from the side
  const [s, k] = [sin(0.62), cos(0.62)]
  const across = (x: number, y: number, ahead = 0.14): V3 => [x * k + s * ahead, y, z - x * s + k * ahead]
  const blown: V3 = [s * 0.55, 0, k * 0.55]
  if (f === 'stone') {
    // two square sails, a broad one under a small one
    for (const [low, high, half] of [[deck + 1.25, deck + 3.3, 1.95], [deck + 3.45, deck + 4.55, 1.3]] as const) {
      sail(cloth, [across(-half, low), across(half, low), across(half * 0.92, high), across(-half * 0.92, high)], blown, t.clothA, t.trim, banner, 4)
      spar(across(-half, high + 0.03), across(half, high + 0.03))
      spar(across(-half * 1.05, low - 0.03), across(half * 1.05, low - 0.03), 0.035)
    }
  } else if (f === 'tide') {
    // one tall leaning sail on a long yard, and a jib
    spar(across(-1.5, deck + 1.5), across(1.25, top + 0.35))
    sail(cloth, [across(-1.45, deck + 1.45), across(1.75, deck + 1.35), across(1.3, top + 0.25), across(0.95, top)], blown, t.clothA, t.clothB, banner)
    sail(cloth, [[0.02, railAt(c, 0.93) + 0.1, L(c, 0.95)], [0.5, deck + 1.2, z + 1], [0.12, top - 0.75, z + 0.18], [0.02, top - 0.6, z + 0.24]], [0.35, 0, 0.1], t.clothB, t.trim, t.clothA)
  } else if (f === 'flame') {
    // two swallow-tailed sails that rake aft like tongues of fire
    for (const [x, low, high, rake] of [[1, deck + 1.2, top + 0.1, 1], [-1, deck + 1.5, top - 0.7, 1.25]] as const) {
      spar(across(x * 0.08, low), across(x * 1.9, low + 0.45), 0.035)
      sail(cloth, [across(x * 0.08, low), across(x * 1.95, low + 0.45), across(x * 1.15 * rake, high + 0.35), across(x * 0.08, high - 0.35)], blown, t.clothA, t.trim, banner, 5)
    }
  } else {
    // wings: two sails spread from the rails, and a small one aloft
    for (const x of [1, -1]) {
      const root = halfBeam(c, 0.1)
      spar([x * root, 1.4, z + 0.45], [x * 3.1, 3.35, z - 0.2])
      spar([x * root, 1.35, z - 0.7], [x * 2.75, 2.75, z - 1.9], 0.03)
      sail(cloth, [[x * root, 1.42, z + 0.45], [x * root, 1.37, z - 1.7], [x * 2.75, 2.8, z - 2], [x * 3.1, 3.4, z - 0.2]], [0, 0.4, 0], t.clothA, t.clothB, banner)
    }
    sail(cloth, [across(-1.1, deck + 2.5), across(1.1, deck + 2.5), across(0.7, top - 0.2), across(-0.7, top - 0.2)], blown, t.clothA, t.clothB, banner)
    spar(across(-0.75, top - 0.18), across(0.75, top - 0.18), 0.035)
    spar(across(-1.15, deck + 2.47), across(1.15, deck + 2.47), 0.03)
  }
}
const L = (c: Cut, at: number): number => c.long * at

// ---- what it lets down

function crate(w: Joiner, f: FactionId, [x, y, z]: V3, h: number, turn: number): void {
  const t = CARAVAN_THEMES[f]
  w.put(block(h * 0.94, h * 0.94, h * 0.94, 0.01), t.wood, { at: [x, y, z], turn: [0, turn, 0] })
  const put = (px: number, py: number, pz: number, bx: number, by: number, bz: number): void =>
    void w.put(new THREE.BoxGeometry(bx, by, bz), t.woodDark, { at: [x + px * cos(turn) + pz * sin(turn), y + py, z - px * sin(turn) + pz * cos(turn)], turn: [0, turn, 0] })
  const e = h * 0.46
  for (const a of [1, -1]) for (const b of [1, -1]) {
    put(a * e, 0, b * e, h * 0.12, h, h * 0.12)
    put(0, a * e, b * e, h, h * 0.12, h * 0.12)
    put(a * e, b * e, 0, h * 0.12, h * 0.12, h)
  }
}

/** Crates, a barrel, sacks and a bolt of the faction's cloth on a pallet, its slings drawn together over them. */
export const LOAD_TOP = 1.78
export function load(f: FactionId): THREE.BufferGeometry {
  const t = CARAVAN_THEMES[f]
  const w = new Joiner(17)
  const banner = parseInt(FACTION_TOKENS[f].details.banner.slice(1), 16)
  for (const x of [-0.75, 0, 0.75]) w.put(block(0.14, 0.1, 1.7, 0.01), t.woodDark, { at: [x, 0.05, 0] })
  for (let i = 0; i < 6; i++) w.put(block(1.7, 0.05, 0.25, 0.01), t.wood, { at: [0, 0.125, -0.71 + i * 0.284] })
  crate(w, f, [-0.4, 0.52, -0.38], 0.72, 0.05)
  crate(w, f, [0.42, 0.49, -0.34], 0.66, -0.08)
  crate(w, f, [-0.42, 0.45, 0.42], 0.58, 0.12)
  crate(w, f, [-0.1, 1.14, -0.3], 0.52, 0.35)
  w.put(turned([[0, 0], [0.24, 0], [0.3, 0.33], [0.24, 0.68], [0, 0.68]], 14), t.wood, { at: [0.42, 0.15, 0.42], smooth: true })
  for (const y of [0.24, 0.62]) w.put(turned([[0.275, y], [0.297, y], [0.3, y + 0.05], [0.28, y + 0.05]], 14), t.metal, { at: [0.42, 0.15, 0.42], smooth: true })
  for (const [x, y, z] of [[-0.42, 0.74, 0.42], [0.45, 0.83, -0.42]] as const) w.put(turned([[0, 0], [0.2, 0.02], [0.23, 0.14], [0.15, 0.27], [0.04, 0.33], [0.07, 0.4], [0, 0.4]], 10), 0xa8946c, { at: [x, y, z], smooth: true })
  w.put(prism(10, 0.12, 0.12, 0.95), banner, { at: [0.48, 0.95, 0.42], turn: [0, 0, PI / 2], smooth: true })
  for (const a of [1, -1]) for (const b of [1, -1]) w.put(tube([[a * 0.84, 0.05, b * 0.84], [a * 0.78, 0.75, b * 0.78], [a * 0.3, 1.45, b * 0.3], [0, LOAD_TOP - 0.05, 0]], 0.018, 5, 8), 0x8d7650, { smooth: true })
  w.put(new THREE.TorusGeometry(0.07, 0.018, 6, 12), t.metal, { at: [0, LOAD_TOP - 0.05, 0], smooth: true })
  return w.build()
}

// ---- where it lets it down

/** The pad with its bollards and the two banner poles, where they stand in the base. */
export function landing(f: FactionId): { wood: THREE.BufferGeometry; cloth: THREE.BufferGeometry } {
  const t = CARAVAN_THEMES[f]
  const { primaryStone, trim } = FACTION_TOKENS[f].materials
  const hex = (h: string): number => parseInt(h.slice(1), 16)
  const banner = hex(FACTION_TOKENS[f].details.banner)
  const w = new Joiner(23)
  const { x, z, foot, top } = BERTH
  w.put(prism(8, foot, foot - 0.08, top - 0.1), hex(primaryStone.albedo), { at: [x, 0, z] })
  w.put(prism(8, foot - 0.12, foot - 0.16, 0.1), hex(trim.albedo), { at: [x, top - 0.1, z], tone: 0.9 })
  w.put(prism(8, foot - 0.5, foot - 0.52, 0.02), hex(primaryStone.albedo), { at: [x, top - 0.005, z], tone: 0.8 })
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2
    w.put(turned([[0.11, 0], [0.08, 0.2], [0.13, 0.27], [0.08, 0.33], [0, 0.34]], 10), t.metal, { at: [x + sin(a) * (foot - 0.24), top, z + cos(a) * (foot - 0.24)], smooth: true })
  }
  const cloth = new Joiner(24, true)
  const [s, c] = [sin(FACING), cos(FACING)]
  for (const [i, p] of POLES.entries()) {
    const inward = i ? 1 : -1
    // (beside the pole along the way the two stand apart, and before it toward the gate)
    const by = (along: number, y: number, before = 0): V3 => [p.x + along * inward * c + before * s, y, p.z - along * inward * s + before * c]
    w.put(prism(8, p.r, p.r * 0.8, 0.4), hex(primaryStone.albedo), { at: [p.x, 0, p.z] })
    w.put(prism(8, 0.06, 0.04, 4), t.wood, { at: [p.x, 0.3, p.z], smooth: true })
    w.put(gem(0.09, 0.3, 6), t.bright, { at: [p.x, 4.42, p.z] })
    w.put(tube([by(-0.12, 4.1), by(0.45, 4.12), by(1, 4.1)], 0.03), t.woodDark, { smooth: true })
    const flag = (u: number, v: number): V3 => by(0.08 + u * 0.84, 4.06 - v * (2.3 - (0.35 * abs(u - 0.5) * 2)), 0.03)
    cloth.sheet(18, 40, (u, v) => flag(inward > 0 ? u : 1 - u, v), (u, v) => {
      if (u < 0.17 || u > 0.83 || v < 0.08) return t.trim
      const r = abs(u - 0.5) * 0.9 + abs(v - 0.36)
      return r < 0.19 ? t.clothA : v > 0.7 && v < 0.78 ? t.clothA : banner
    }, (_, v) => 0.09 * v)
  }
  return { wood: w.build(), cloth: cloth.build() }
}
