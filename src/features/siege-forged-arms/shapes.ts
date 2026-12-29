// The weapons' shapes, made to the same grips, lengths and sizes as the plain ones they take the place of
// (`siege-soldier-arms/shapes.ts`): a thing for the hand has its grip at the origin, y along it, z the way it is turned.
import * as THREE from 'three'
import { SPEAR, type Thing } from '../siege-soldier-arms/rules.ts'

/** What a part is made of: its colour, how rough and how much of a metal, how strongly it is grained as wood, metal and hide. */
export interface Stuff { hex: number; rough: number; metal: number; grain: readonly [number, number, number]; /** takes the side's colour */ dye?: 1; /** wears the emblem */ face?: 1 }
const ASH: Stuff = { hex: 0x7d5a38, rough: 0.72, metal: 0, grain: [1.1, 0, 0.3] }
const OAK: Stuff = { hex: 0x5a3d26, rough: 0.8, metal: 0, grain: [1.2, 0, 0.4] }
const YEW: Stuff = { hex: 0x4a2c1a, rough: 0.5, metal: 0, grain: [0.9, 0, 0.2] }
const HIDE: Stuff = { hex: 0x3b281b, rough: 0.85, metal: 0, grain: [0, 0, 1.1] }
const STEEL: Stuff = { hex: 0xaab2ba, rough: 0.34, metal: 0.72, grain: [0, 0.55, 0] }
const IRON: Stuff = { hex: 0x5b5f65, rough: 0.55, metal: 0.6, grain: [0, 0.9, 0.3] }
const BRASS: Stuff = { hex: 0xa9854a, rough: 0.42, metal: 0.65, grain: [0, 0.6, 0.2] }
const PALE: Stuff = { hex: 0xd9cfb6, rough: 0.9, metal: 0, grain: [0.3, 0, 0.3] }
const HAIR: Stuff = { hex: 0xc8c8c8, rough: 0.95, metal: 0, grain: [1.3, 0, 0], dye: 1 }
const WRAP: Stuff = { hex: 0xb4b4b4, rough: 0.9, metal: 0, grain: [0, 0, 0.9], dye: 1 }
const PAINT: Stuff = { hex: 0xa6a6a6, rough: 0.58, metal: 0, grain: [0.35, 0, 0.6], dye: 1, face: 1 }

type V3 = readonly [number, number, number]
/** A ring of a shaft or a blade: how high, how far out along x and along z. */
type Ring = readonly [y: number, x: number, z: number]

/** Triangles gathered into one shape, each corner with its own stuff. */
class Smith {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly col: number[] = []
  private readonly surf: number[] = []
  private readonly grain: number[] = []
  private readonly tint = new THREE.Color()

  corner(p: V3, n: V3, u: number, v: number, s: Stuff, light = 1): void {
    const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1
    this.pos.push(p[0], p[1], p[2])
    this.nor.push(n[0] / l, n[1] / l, n[2] / l)
    this.uv.push(u, v)
    this.tint.setHex(s.hex).multiplyScalar(light)
    this.col.push(this.tint.r, this.tint.g, this.tint.b)
    this.surf.push(s.dye ?? 0, s.rough, s.metal)
    this.grain.push(s.grain[0], s.grain[1], s.grain[2], s.face ?? 0)
  }

  /** A flat face through its corners, seen from the side they go round to the left on. */
  flat(ring: readonly V3[], s: Stuff, light: readonly number[] = []): void {
    const [a, b, c] = ring
    const n: V3 = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ]
    if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-16) return
    for (let i = 1; i + 1 < ring.length; i++) for (const k of [0, i, i + 1]) this.corner(ring[k], n, ring[k][0] + ring[k][2], ring[k][1], s, light[k] ?? 1)
  }

  /** A round thing run up through its rings, `sides` round, `z` ahead of the grip; an end drawn in to nothing is a point, `lid`
   *  closes the others. */
  round(rings: readonly Ring[], sides: number, s: Stuff, lid = false, z = 0): void {
    const at = (r: Ring, i: number): V3 => {
      const a = (i / sides) * Math.PI * 2
      return [Math.sin(a) * r[1], r[0], Math.cos(a) * r[2] + z]
    }
    for (let j = 0; j + 1 < rings.length; j++) {
      const lo = rings[j]
      const hi = rings[j + 1]
      const slope = ((lo[1] - hi[1]) / (hi[0] - lo[0] || 1e-6))
      for (let i = 0; i < sides; i++) {
        const put = (r: Ring, k: number): void => {
          const a = (k / sides) * Math.PI * 2
          this.corner(at(r, k), [Math.sin(a), slope, Math.cos(a)], (k / sides) * Math.PI * 2 * Math.max(lo[1], hi[1]), r[0], s)
        }
        if (hi[1] > 0) { put(lo, i); put(hi, i + 1); put(hi, i) }
        if (lo[1] > 0) { put(lo, i); put(lo, i + 1); put(hi, i + 1) }
      }
    }
    if (!lid) return
    const top = rings[rings.length - 1]
    const foot = rings[0]
    if (top[1] > 0) this.flat(Array.from({ length: sides }, (_, i) => at(top, i)), s)
    if (foot[1] > 0) this.flat(Array.from({ length: sides }, (_, i) => at(foot, sides - i)), s)
  }

  /** A blade: broad along x, a ridge down both its faces, its edges honed brighter. `turn` lays the breadth along z. */
  blade(rings: readonly Ring[], s: Stuff, turn = false): void {
    const p = (x: number, y: number, z: number): V3 => (turn ? [-z, y, x] : [x, y, z])
    for (let j = 0; j + 1 < rings.length; j++) {
      const [y0, x0, z0] = rings[j]
      const [y1, x1, z1] = rings[j + 1]
      for (const e of [1, -1]) for (const f of [1, -1]) {
        const quad = [p(0, y0, z0 * f), p(x0 * e, y0, 0), p(x1 * e, y1, 0), p(0, y1, z1 * f)]
        const light = [0.72, 1.25, 1.25, 0.72]
        if (e * f < 0) { quad.reverse(); light.reverse() }
        // (the last ring is a point: three corners are left)
        if (x1 === 0) { const k = e * f < 0 ? 0 : 3; quad.splice(k, 1); light.splice(k, 1) }
        this.flat(quad, s, light)
      }
    }
  }

  /** A block between two corners. */
  block(a: V3, b: V3, s: Stuff): void {
    const [x0, y0, z0] = a
    const [x1, y1, z1] = b
    this.flat([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], s)
    this.flat([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], s)
    this.flat([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], s)
    this.flat([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], s)
    this.flat([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], s)
    this.flat([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], s)
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    const add = (name: string, list: number[], n: number): void => void g.setAttribute(name, new THREE.Float32BufferAttribute(list, n))
    add('position', this.pos, 3)
    add('normal', this.nor, 3)
    add('uv', this.uv, 2)
    add('color', this.col, 3)
    add('aSurf', this.surf, 3)
    add('aGrain', this.grain, 4)
    return g
  }
}
const ring = (y: number, r: number): Ring => [y, r, r]

/** Hair or cloth hanging from a ring, in points of uneven length. */
function fringe(k: Smith, y: number, r: number, long: number, out: number, n: number, s: Stuff): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const b = ((i + 1) / n) * Math.PI * 2
    const m = (a + b) / 2
    const l = long * (0.72 + 0.28 * Math.sin(i * 2.4 + 1))
    k.flat([[Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(m) * out, y - l, Math.cos(m) * out], [Math.sin(b) * r, y, Math.cos(b) * r]], s, [0.75, 1.15, 0.75])
    k.flat([[Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(b) * out, y - l * 0.8, Math.cos(b) * out], [Math.sin(m) * out, y - l, Math.cos(m) * out]], s, [0.6, 1, 1])
  }
}

function spear(): Smith {
  const k = new Smith()
  k.round([ring(SPEAR.foot, 0), ring(SPEAR.foot + 0.1, 0.017), ring(SPEAR.foot + 0.13, 0.021)], 6, IRON)
  k.round([ring(SPEAR.foot + 0.12, 0.0165), ring(0.2, 0.0175), ring(1.2, 0.0145)], 7, ASH)
  k.round([ring(-0.15, 0.018), ring(-0.14, 0.0205), ring(0.14, 0.0205), ring(0.15, 0.018)], 7, HIDE)
  k.round([ring(1.13, 0.017), ring(1.15, 0.026), ring(1.19, 0.026), ring(1.21, 0.0205)], 7, BRASS)
  fringe(k, 1.14, 0.022, 0.19, 0.07, 8, HAIR)
  k.round([ring(1.2, 0.0205), ring(1.31, 0.013)], 7, STEEL)
  k.blade([[1.27, 0.012, 0.012], [1.325, 0.043, 0.013], [1.4, 0.036, 0.011], [SPEAR.tip, 0, 0]], STEEL)
  return k
}

function sword(): Smith {
  const k = new Smith()
  k.round([ring(-0.125, 0.012), ring(-0.113, 0.026), ring(-0.092, 0.026), ring(-0.08, 0.014)], 7, BRASS, true)
  k.round([ring(-0.085, 0.0135), ring(0, 0.0165), ring(0.08, 0.0145)], 6, HIDE)
  // a guard that turns up at its ends
  for (const e of [1, -1]) k.flat(e > 0 ? [[-0.013, 0.078, 0], [0.013, 0.078, 0], [0.01, 0.112, 0.092], [-0.01, 0.112, 0.092]] : [[0.013, 0.078, 0], [-0.013, 0.078, 0], [-0.01, 0.112, -0.092], [0.01, 0.112, -0.092]], BRASS)
  k.block([-0.013, 0.078, -0.055], [0.013, 0.1, 0.055], BRASS)
  k.blade([[0.095, 0.03, 0.008], [0.4, 0.033, 0.007], [0.55, 0.03, 0.006], [0.69, 0, 0]], STEEL, true)
  return k
}

function maul(): Smith {
  const k = new Smith()
  k.round([ring(-0.34, 0.014), ring(-0.325, 0.025), ring(-0.3, 0.0215), ring(0.3, 0.0195), ring(0.72, 0.021)], 7, OAK, true)
  k.round([ring(-0.29, 0.0215), ring(-0.275, 0.026), ring(-0.07, 0.026), ring(-0.055, 0.0215)], 7, HIDE)
  k.round([ring(0.09, 0.0205), ring(0.105, 0.0245), ring(0.22, 0.0245), ring(0.235, 0.0205)], 7, WRAP)
  // straps up the haft hold the head
  for (const e of [1, -1]) k.block([e > 0 ? 0.014 : -0.026, 0.56, -0.012], [e > 0 ? 0.026 : -0.014, 0.74, 0.012], IRON)
  // the head lies across: a forged block with its corners off, drawn in at the waist, a broad face ahead and a beak behind
  const cut = (z: number, r: number): V3[] => Array.from({ length: 8 }, (_, i): V3 => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    return [Math.cos(a) * r, 0.8 + Math.sin(a) * r * 1.06, z]
  })
  const run: [number, number, Stuff][] = [[-0.085, 0.05, IRON], [-0.055, 0.078, IRON], [0.075, 0.066, IRON], [0.1, 0.092, IRON], [0.115, 0.097, STEEL], [0.165, 0.093, STEEL], [0.178, 0.08, STEEL]]
  for (let j = 0; j + 1 < run.length; j++) {
    const a = cut(run[j][0], run[j][1])
    const b = cut(run[j + 1][0], run[j + 1][1])
    for (let i = 0; i < 8; i++) k.flat([a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]], run[j + 1][2])
  }
  k.flat(cut(0.178, 0.08), STEEL)
  const back = cut(-0.085, 0.05)
  for (let i = 0; i < 8; i++) k.flat([back[(i + 1) % 8], back[i], [0, 0.765, -0.25]], STEEL)
  return k
}

function bow(): Smith {
  const k = new Smith()
  // [height, ahead, half as wide, half as deep]: two limbs that turn away again at their tips
  const half = [[0.09, 0.02, 0.016, 0.017], [0.3, -0.002, 0.021, 0.011], [0.52, -0.07, 0.018, 0.009], [0.68, -0.122, 0.013, 0.008], [0.76, -0.12, 0.009, 0.008], [0.81, -0.095, 0.005, 0.006]] as const
  const at = [...half].reverse().map(([y, z, w, d]) => [-y, z, w, d] as const).concat(half.map((h) => [...h] as const))
  for (let j = 0; j + 1 < at.length; j++) {
    const [y0, z0, w0, d0] = at[j]
    const [y1, z1, w1, d1] = at[j + 1]
    const s = Math.abs(y0 + y1) > 1.4 ? PALE : YEW
    const a: V3[] = [[w0, y0, z0 + d0], [w0, y0, z0 - d0], [-w0, y0, z0 - d0], [-w0, y0, z0 + d0]]
    const b: V3[] = [[w1, y1, z1 + d1], [w1, y1, z1 - d1], [-w1, y1, z1 - d1], [-w1, y1, z1 + d1]]
    for (let i = 0; i < 4; i++) k.flat([a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]], s)
  }
  k.round([[-0.085, 0.019, 0.02], [-0.07, 0.023, 0.024], [0.07, 0.023, 0.024], [0.085, 0.019, 0.02]].map(([y, x, z]): Ring => [y, x, z]), 6, HIDE, false, 0.02)
  for (const e of [1, -1]) k.round([ring(e * 0.105 - 0.018, 0.024), ring(e * 0.105 + 0.018, 0.024)], 6, WRAP, false, 0.018)
  // the string, from tip to tip
  const s = 0.0034
  const tip: V3 = [0, 0.77, -0.128]
  for (let i = 0; i < 3; i++) {
    const p = (n: number, y: number): V3 => [Math.sin((n / 3) * Math.PI * 2) * s, y, tip[2] + Math.cos((n / 3) * Math.PI * 2) * s]
    k.flat([p(i, -tip[1]), p(i + 1, -tip[1]), p(i + 1, tip[1]), p(i, tip[1])], PALE)
  }
  return k
}

/** The shield: half as wide as this at each height (m, from the grip), square above and drawn in to a point. */
export const BOARD = { rows: [0.52, 0.36, 0.16, -0.02, -0.16, -0.29, -0.4, -0.485, -0.54], half: 0.275 } as const
const across = (y: number): number => BOARD.half * (y > 0.1 ? 1 : Math.max(0, 1 - ((0.1 - y) / 0.64) ** 2.1) ** 0.82)
/** It is bowed round the arm: how far behind its middle a place beside it lies. */
const behind = (x: number): number => (Math.sqrt(0.25 - x * x) - 0.5) * 0.84

function shield(): Smith {
  const k = new Smith()
  const face = (y: number, s: number, deep: number): V3 => {
    const x = across(y) * s
    return [x, y, behind(x) - deep]
  }
  const facing = (x: number): V3 => [x * 1.7, 0, Math.sqrt(0.25 - x * x)]
  const sheet = (cols: number, rows: readonly number[], deep: number, s: Stuff, light: number): void => {
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < cols; i++) {
      const u0 = (i / cols) * 2 - 1
      const u1 = ((i + 1) / cols) * 2 - 1
      const quad = [[rows[j + 1], u0], [rows[j + 1], u1], [rows[j], u1], [rows[j], u0]] as const
      const put = (n: number): void => {
        const p = face(quad[n][0], quad[n][1], deep)
        const f = facing(p[0])
        // (the lower part turns a little to the ground, which gives the board a belly)
        const down = Math.min(0, p[1]) * 0.35
        k.corner(p, deep > 0 ? [-f[0], 0, -f[2]] : [f[0], down, f[2]], p[0], p[1], s, light)
      }
      const point = across(rows[j + 1]) < 1e-3
      for (const n of deep > 0 ? [0, 2, 1] : [0, 1, 2]) if (!point) put(n)
      for (const n of deep > 0 ? [0, 3, 2] : [0, 2, 3]) put(n)
    }
  }
  sheet(6, BOARD.rows, 0, PAINT, 1)
  sheet(4, BOARD.rows.filter((_, i) => i % 2 === 0), 0.024, OAK, 0.8)
  // a steel rim all the way round, proud of the board
  const edge: V3[] = []
  for (let i = 0; i <= 4; i++) edge.push(face(BOARD.rows[0], (i / 4) * 2 - 1, 0))
  for (const y of BOARD.rows.slice(1)) edge.push(face(y, 1, 0))
  for (const y of BOARD.rows.slice(1, -1).reverse()) edge.push(face(y, -1, 0))
  const lip = edge.map((p) => {
    const l = Math.sqrt(p[0] * p[0] + p[1] * p[1])
    const go = 0.03 / l
    const inX = p[0] * (1 - go)
    const inY = p[1] * (1 - go)
    return { in: [inX, inY, behind(inX) + 0.004] as V3, top: [p[0], p[1], p[2] + 0.013] as V3, back: [p[0] * 1.012, p[1] * 1.012, p[2] - 0.03] as V3 }
  })
  lip.forEach((a, i) => {
    const b = lip[(i + 1) % lip.length]
    k.flat([a.in, b.in, b.top, a.top], STEEL)
    k.flat([a.top, b.top, b.back, a.back], IRON)
  })
  // nails through the rim's corners and at its waist, a strap and a bar for the arm behind
  for (const [x, y] of [[0.236, 0.475], [-0.236, 0.475], [0.238, 0.02], [-0.238, 0.02], [0, -0.475]]) {
    const z = behind(x)
    const r = 0.014
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const b = ((i + 1) / 4) * Math.PI * 2
      k.flat([[x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.008], [x + Math.cos(b) * r, y + Math.sin(b) * r, z + 0.008], [x, y, z + 0.021]], BRASS)
    }
  }
  k.block([-0.17, 0.07, -0.085], [0.17, 0.125, -0.07], HIDE)
  k.block([-0.1, -0.13, -0.08], [-0.07, 0.03, -0.055], OAK)
  return k
}

function quiver(): Smith {
  const k = new Smith()
  k.round([ring(-0.25, 0.034), ring(-0.225, 0.049), ring(0.21, 0.061)], 8, HIDE, true)
  k.round([ring(0.13, 0.0605), ring(0.14, 0.0645), ring(0.205, 0.0665), ring(0.215, 0.062)], 8, WRAP)
  k.round([ring(-0.17, 0.052), ring(-0.165, 0.0555), ring(-0.14, 0.056), ring(-0.135, 0.053)], 8, BRASS)
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4
    const r = i % 2 ? 0.036 : 0.02
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const top = 0.4 + 0.035 * Math.sin(i * 2.7)
    const s = 0.0042
    for (let n = 0; n < 3; n++) {
      const p = (m: number, y: number): V3 => [x + Math.sin((m / 3) * Math.PI * 2) * s, y, z + Math.cos((m / 3) * Math.PI * 2) * s]
      k.flat([p(n, 0.2), p(n + 1, 0.2), p(n + 1, top), p(n, top)], ASH)
    }
    // two vanes across each other, seen from both sides
    for (const t of [0, Math.PI / 2]) {
      const dx = Math.cos(a + t) * 0.02
      const dz = Math.sin(a + t) * 0.02
      const vane: V3[] = [[x - dx, top - 0.1, z - dz], [x, top - 0.13, z], [x + dx, top - 0.1, z + dz], [x + dx, top - 0.02, z + dz], [x - dx, top - 0.02, z - dz]]
      k.flat(vane, PALE)
      k.flat(vane.slice().reverse(), PALE)
    }
  }
  return k
}

const MAKE: Readonly<Record<Thing, () => Smith>> = { spear, maul, sword, bow, shield, quiver }
export const forge = (t: Thing): THREE.BufferGeometry => MAKE[t]().done()
