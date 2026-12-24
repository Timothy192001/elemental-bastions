// The models: trees, canes, ivy, shrubs, planters and rocks. One of each kind; the system stands copies of them about.
import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { type Rng } from '../../core/index.ts'
import { growTree, type Limb, type TreeShape, type V3 } from './growth.ts'
import { CELL, COLS, ROWS, type CellId } from './surfaces.ts'
import type { Accent, FloraTheme, PlanterStyle, TreeHabit } from './theme.ts'

const TAU = Math.PI * 2
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const ramp = (lo: number, hi: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

/** What the wind moves, per corner: metres it leans in a full wind, metres it flutters (on wood: how much it glows), and when. */
export const SWAY = 'aSway'

/** Collects corners and triangles into one geometry. */
class Mesher {
  private readonly pos: number[] = []
  private readonly nor: number[] = []
  private readonly uv: number[] = []
  private readonly col: number[] = []
  private readonly sway: number[] = []
  private readonly index: number[] = []

  get count(): number {
    return this.pos.length / 3
  }

  corner(p: V3, n: V3, u: number, v: number, c: THREE.Color, k: number, lean: number, flutter: number, phase: number): number {
    this.pos.push(p.x, p.y, p.z)
    this.nor.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.col.push(c.r * k, c.g * k, c.b * k)
    this.sway.push(lean, flutter, phase)
    return this.count - 1
  }

  tri(a: number, b: number, c: number): void {
    this.index.push(a, b, c)
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute(SWAY, new THREE.Float32BufferAttribute(this.sway, 3))
    g.setIndex(this.index)
    g.computeBoundingSphere()
    return g
  }
}

// ---- Wood -----------------------------------------------------------------------------------------------------------

/** How far a point of a plant leans in a full wind: nothing at the foot, `most` at the top. */
const leanAt = (y: number, height: number, most: number): number => most * Math.pow(Math.min(1.2, Math.max(0, y / height)), 1.8)

interface Tube {
  sides: number
  tone: THREE.Color
  lean: (p: V3) => number
  /** Roots: how far the foot spreads into lobes. */
  flare?: number
  glow?: (p: V3) => number
  /** Rings of a cane, one every so many points. */
  nodes?: boolean
}

/** A tapered tube along a branch, its picture running with the grain. */
function tube(m: Mesher, limb: Limb, o: Tube): void {
  const { points, radii } = limb
  const last = points.length - 1
  const around = Math.max(1, Math.round((radii[0] * TAU) / 0.9))
  let along = 0
  const t = new THREE.Vector3()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  // One side axis carried along, so the tube never twists.
  t.set(points[1].x - points[0].x, points[1].y - points[0].y, points[1].z - points[0].z).normalize()
  a.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0).cross(t).normalize()
  const lobes = 5
  let before = -1
  for (let i = 0; i <= last; i++) {
    const p = points[i]
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[Math.min(last, i + 1)]
    if (i > 0) along += Math.hypot(p.x - p0.x, p.y - p0.y, p.z - p0.z)
    t.set(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z).normalize()
    a.addScaledVector(t, -a.dot(t)).normalize()
    b.crossVectors(t, a)
    const foot = o.flare ? o.flare * Math.pow(1 - i / last, 7) : 0
    const first = m.count
    const dark = o.flare ? 0.62 + 0.38 * ramp(0, 0.9, p.y) : 1
    for (let s = 0; s <= o.sides; s++) {
      const q = (s / o.sides) * TAU
      const lobe = foot > 0 ? foot * Math.pow(0.5 + 0.5 * Math.cos(q * lobes + 1), 2) : 0
      const r = radii[i] * (1 + lobe) * (o.nodes && i % 2 === 1 ? 1.16 : 1)
      const nx = a.x * Math.cos(q) + b.x * Math.sin(q)
      const ny = a.y * Math.cos(q) + b.y * Math.sin(q)
      const nz = a.z * Math.cos(q) + b.z * Math.sin(q)
      const at = { x: p.x + nx * r, y: p.y + ny * r, z: p.z + nz * r }
      const tone = dark * (o.nodes && i % 2 === 1 ? 1.25 : 1) * (0.9 + 0.1 * ny)
      m.corner(at, { x: nx, y: ny, z: nz }, (s / o.sides) * around, along / 0.95, o.tone, tone, o.lean(p), o.glow ? o.glow(p) : 0, 0)
      if (before >= 0 && s < o.sides) {
        m.tri(before + s, before + s + 1, first + s)
        m.tri(before + s + 1, first + s + 1, first + s)
      }
    }
    before = first
  }
}

// ---- Leaves ---------------------------------------------------------------------------------------------------------

interface Card {
  at: V3
  /** The way its face looks, and the way its light falls (a crown is lit as one round thing, not as cards). */
  face: THREE.Vector3
  light: V3
  size: number
  high?: number
  cell: CellId
  spin: number
  tone: THREE.Color
  shade: number
  lean: number
  flutter: number
  phase: number
}

const F = new THREE.Vector3()
const U = new THREE.Vector3()
const V = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

function cellUv(cell: CellId, u: number, v: number): [number, number] {
  // (kept off the cell's edge: its smaller copies would show the next one)
  const e = 0.012
  return [((cell % COLS) + e + u * (1 - 2 * e)) / COLS, (Math.floor(cell / COLS) + e + v * (1 - 2 * e)) / ROWS]
}

/** A cut-out card, folded down its middle so it has some body from every side. */
function card(m: Mesher, c: Card): void {
  F.copy(c.face).normalize()
  U.crossVectors(Math.abs(F.y) > 0.95 ? V.set(1, 0, 0) : UP, F).normalize()
  V.crossVectors(F, U)
  const cs = Math.cos(c.spin)
  const sn = Math.sin(c.spin)
  const ux = U.x * cs + V.x * sn
  const uy = U.y * cs + V.y * sn
  const uz = U.z * cs + V.z * sn
  const vx = V.x * cs - U.x * sn
  const vy = V.y * cs - U.y * sn
  const vz = V.z * cs - U.z * sn
  const w = c.size / 2
  const h = (c.high ?? c.size) / 2
  const first = m.count
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * w
      const y = (j * 2 - 1) * h
      const fold = i === 1 ? c.size * 0.13 : -c.size * 0.07
      const p = { x: c.at.x + ux * x + vx * y + F.x * fold, y: c.at.y + uy * x + vy * y + F.y * fold, z: c.at.z + uz * x + vz * y + F.z * fold }
      const [u, v] = cellUv(c.cell, i / 2, j)
      const n = V3n({ x: c.light.x + ux * (i - 1) * 0.3, y: c.light.y + uy * (i - 1) * 0.3, z: c.light.z + uz * (i - 1) * 0.3 })
      m.corner(p, n, u, v, c.tone, c.shade, c.lean, c.flutter, c.phase)
    }
  }
  for (let i = 0; i < 2; i++) {
    m.tri(first + i, first + i + 1, first + i + 3)
    m.tri(first + i + 1, first + i + 4, first + i + 3)
  }
}

function V3n(v: V3): V3 {
  const l = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / l, y: v.y / l, z: v.z / l }
}

const WHITE = new THREE.Color(1, 1, 1)

/** A strand of leaves that hangs: a tall card of several pieces, its end the loosest. */
function strand(m: Mesher, x: number, y: number, z: number, yaw: number, wide: number, long: number, light: V3, shade: number, lean: number, flutter: number, phase: number, out: number): void {
  const cx = Math.cos(yaw)
  const cz = -Math.sin(yaw)
  const parts = 3
  const first = m.count
  for (let j = 0; j <= parts; j++) {
    const t = j / parts
    // Out over the limb first, then straight down.
    const bow = out * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5)
    for (let i = 0; i < 2; i++) {
      const s = (i - 0.5) * wide
      const p = { x: x + cx * s + Math.sin(yaw) * bow, y: y - long * t, z: z + cz * s + Math.cos(yaw) * bow }
      const [u, v] = cellUv(CELL.hang, i, 1 - t)
      m.corner(p, light, u, v, WHITE, shade * lerp(0.8, 1.08, t), lean * (1 + t * 0.7), flutter * t * t, phase - t * 1.3)
    }
  }
  for (let j = 0; j < parts; j++) {
    const a = first + j * 2
    m.tri(a, a + 2, a + 1)
    m.tri(a + 1, a + 2, a + 3)
  }
}

export interface PlantModel {
  wood: THREE.BufferGeometry
  leaves: THREE.BufferGeometry
  height: number
  spread: number
}

/** A crown: every mass of leaves a flattened ball of cards, dark inside and bright on top. */
function crown(m: Mesher, tree: TreeShape, h: TreeHabit, rnd: Rng, share: number, lean: (p: V3) => number): void {
  const n = Math.round(h.cards * share)
  const bigger = 1 / Math.sqrt(share)
  const all = tree.pads.reduce((sum, p) => sum + p.wide * p.wide, 0)
  let mid = 0
  for (const p of tree.pads) mid += p.y / tree.pads.length
  mid -= h.padHigh
  const face = new THREE.Vector3()
  for (const p of tree.pads) {
    const k = Math.max(2, Math.round((n * p.wide * p.wide) / all))
    for (let i = 0; i < k; i++) {
      // Even over the ball, most of them near its skin and few on its underside.
      const y = lerp(-0.45, 1, (i + rnd()) / k)
      const a = i * 2.39996 + rnd() * 0.9
      const deep = Math.pow(rnd(), 0.4)
      const flat = Math.sqrt(Math.max(0, 1 - y * y))
      const dx = Math.cos(a) * flat
      const dz = Math.sin(a) * flat
      const at = { x: p.x + dx * p.wide * 0.78 * deep, y: p.y + y * p.high * 0.85 * deep, z: p.z + dz * p.wide * 0.78 * deep }
      face.set(dx + (rnd() - 0.5) * 1.1, y * 0.7 + 0.25 + (rnd() - 0.5) * 0.9, dz + (rnd() - 0.5) * 1.1)
      const big = V3n({ x: at.x, y: (at.y - mid) * 1.25, z: at.z })
      const light = V3n({ x: big.x * 0.6 + dx * 0.6, y: big.y * 0.6 + y * 0.6 + 0.25, z: big.z * 0.6 + dz * 0.6 })
      const shade = lerp(0.5, 1, deep) * lerp(0.66, 1.08, (y + 0.45) / 1.45)
      card(m, {
        at, face, light, size: h.card * bigger * (0.78 + rnd() * 0.42), cell: rnd() < 0.7 ? CELL.canopy : CELL.canopyB,
        spin: rnd() * TAU, tone: WHITE, shade, lean: lean(at), flutter: 0.035, phase: rnd() * TAU,
      })
    }
  }
}

export function treeModel(theme: FloraTheme, rnd: Rng, share: number, sides: number): PlantModel {
  const h = theme.tree
  const tree = growTree(h, rnd)
  const wood = new Mesher()
  const leaves = new Mesher()
  const lean = (p: V3): number => leanAt(p.y, tree.height, 0.34)
  const tone = new THREE.Color(theme.colors.bark).multiplyScalar(1.45)
  // Bent wood, old and thick at the foot; the finest branches keep three or four sides.
  for (const limb of tree.limbs) {
    tube(wood, limb, {
      sides: limb.depth === 0 ? sides : limb.depth === 1 ? Math.max(4, sides - 4) : sides > 7 ? 4 : 3,
      tone, lean, flare: limb.depth === 0 ? 0.9 : 0,
      glow: theme.ember > 0 ? (p) => theme.ember * (limb.depth === 0 ? 1 : limb.depth === 1 ? 0.45 : 0) * (1 - ramp(1.2, h.trunk + 1.5, p.y) * 0.8) : undefined,
    })
  }
  crown(leaves, tree, h, rnd, share, lean)
  const hung = Math.round(tree.strands.length * Math.max(0.6, share))
  for (let i = 0; i < hung; i++) {
    const s = tree.strands[i]
    if (s.length < 0.7) continue
    const light = V3n({ x: s.x, y: 0.75, z: s.z })
    strand(leaves, s.x, s.y, s.z, s.yaw, 0.72 / Math.sqrt(Math.max(0.6, share)), s.length, light, 0.72 + rnd() * 0.3, lean(s), 0.2, rnd() * TAU, 0.3)
  }
  return { wood: wood.build(), leaves: leaves.build(), height: tree.height, spread: tree.spread }
}

/** Bamboo, or reeds: thin ringed canes from one root, bowing outward, long leaves near their tops. */
function canesModel(a: Extract<Accent, { kind: 'canes' }>, rnd: Rng, share: number): PlantModel {
  const wood = new Mesher()
  const leaves = new Mesher()
  const lean = (p: V3): number => leanAt(p.y, a.high, 0.12 * a.high)
  const face = new THREE.Vector3()
  for (let i = 0; i < a.canes; i++) {
    const turn = i * 2.39996 + rnd() * 0.5
    const out = a.spread * Math.sqrt((i + 0.4) / a.canes)
    const high = a.high * (0.62 + rnd() * 0.42)
    const bow = (0.06 + rnd() * 0.12) * high
    const points: V3[] = []
    const radii: number[] = []
    const n = 9
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const d = out + bow * t * t
      points.push({ x: Math.sin(turn) * d, y: t * high - (k === 0 ? 0.1 : 0), z: Math.cos(turn) * d })
      radii.push(a.thick * (1 - t * 0.72) * (0.8 + rnd() * 0.2))
    }
    const cane: Limb = { points, radii, depth: 0 }
    tube(wood, cane, { sides: share < 0.6 ? 4 : 5, tone: new THREE.Color(a.tone).multiplyScalar(1.15 + rnd() * 0.35), lean, nodes: true })
    const sprays = Math.max(1, Math.round(a.sprays * Math.max(0.6, share)))
    for (let k = 0; k < sprays; k++) {
      const at = points[Math.min(n, Math.round(lerp(n * 0.42, n, (k + 1) / sprays)))]
      const way = turn + (rnd() - 0.5) * 4
      const s = a.spray * (0.75 + rnd() * 0.5)
      face.set(Math.sin(way), 0.35 + rnd() * 0.3, Math.cos(way))
      card(leaves, {
        at: { x: at.x + Math.sin(way) * s * 0.2, y: at.y - s * 0.22, z: at.z + Math.cos(way) * s * 0.2 }, face,
        light: V3n({ x: Math.sin(turn), y: 1, z: Math.cos(turn) }), size: s, cell: CELL.hang, spin: (rnd() - 0.5) * 0.9, tone: WHITE,
        shade: 0.75 + 0.3 * (at.y / a.high), lean: lean(at), flutter: 0.07, phase: rnd() * TAU,
      })
    }
  }
  return { wood: wood.build(), leaves: leaves.build(), height: a.high, spread: a.spread + a.high * 0.18 }
}

export function accentModel(theme: FloraTheme, rnd: Rng, share: number, sides: number): PlantModel {
  const a = theme.accent
  if (a.kind === 'canes') return canesModel(a, rnd, share)
  const h = theme.tree
  const k = a.scale
  // Shorter all over but not thinner in proportion: an old small tree, not a far-off big one.
  const dwarf: TreeHabit = {
    ...h, trunk: h.trunk * k, radius: h.radius * k * 1.25, gnarl: h.gnarl * 1.3, limbs: Math.max(3, h.limbs - 2), limb: h.limb * k * 1.05, subs: 1, sub: h.sub * k,
    pad: h.pad * k * 1.2, padHigh: h.padHigh * k * 1.25, card: h.card * k * 1.35, cards: Math.round(h.cards * 0.36), strands: 0,
  }
  return treeModel({ ...theme, tree: dwarf }, rnd, share, Math.max(6, sides - 3))
}

/** Ivy on a wall, 1 x 1 m, its top at y = 0 and the wall behind it at z = 0: stems, then leaves that thin out downward. */
export function ivyModel(theme: FloraTheme, rnd: Rng, share: number): Omit<PlantModel, 'height' | 'spread'> {
  const wood = new Mesher()
  const leaves = new Mesher()
  const tone = new THREE.Color(theme.colors.bark).lerp(new THREE.Color(0x6a5640), 0.6)
  const face = new THREE.Vector3()
  const vines = 7
  for (let i = 0; i < vines; i++) {
    let x = lerp(-0.42, 0.42, (i + 0.5) / vines) + (rnd() - 0.5) * 0.06
    const long = lerp(0.45, 1, rnd()) * (1 - Math.abs(x) * 0.7)
    const points: V3[] = [{ x, y: 0.03, z: -0.02 }]
    const radii = [0.006]
    const n = 5
    for (let k = 1; k <= n; k++) {
      x = Math.min(0.48, Math.max(-0.48, x + (rnd() - 0.5) * 0.09))
      points.push({ x, y: (-long * k) / n, z: 0.012 + rnd() * 0.014 })
      radii.push(0.006 * (1 - (k / n) * 0.75))
    }
    tube(wood, { points, radii, depth: 2 }, { sides: 3, tone, lean: () => 0 })
    const cards = Math.max(4, Math.round(13 * share))
    for (let k = 0; k < cards; k++) {
      const t = Math.pow((k + rnd()) / cards, 1.15)
      const at = points[Math.min(n, Math.round(t * n))]
      const size = lerp(0.27, 0.13, t) * (0.8 + rnd() * 0.4) / Math.sqrt(share)
      const off = 0.03 + rnd() * 0.05 * (1.4 - t)
      face.set((rnd() - 0.5) * 0.9, 0.15 + rnd() * 0.45, 1)
      card(leaves, {
        at: { x: at.x + (rnd() - 0.5) * 0.11, y: at.y - size * 0.25, z: off }, face, light: V3n({ x: (rnd() - 0.5) * 0.7, y: 0.45, z: 1 }),
        size, cell: rnd() < 0.72 ? CELL.ivy : CELL.ivyB, spin: (rnd() - 0.5) * 0.8, tone: WHITE, shade: 0.62 + rnd() * 0.4 + (1 - t) * 0.08,
        lean: 0.012 + 0.03 * t, flutter: 0.012 + 0.03 * t, phase: rnd() * TAU,
      })
    }
  }
  // It has come over the top of the wall: a mat of leaves on the crest.
  for (let i = 0, n = Math.round(12 * share); i < n; i++) {
    face.set((rnd() - 0.5) * 0.6, 1, 0.35 + rnd() * 0.5)
    card(leaves, {
      at: { x: lerp(-0.4, 0.4, (i + rnd()) / n), y: 0.012 + rnd() * 0.02, z: -0.02 + (rnd() - 0.5) * 0.07 }, face, light: { x: 0, y: 1, z: 0 },
      size: (0.2 + rnd() * 0.09) / Math.sqrt(share), cell: CELL.ivy, spin: rnd() * TAU, tone: WHITE, shade: 0.85 + rnd() * 0.2, lean: 0, flutter: 0.012, phase: rnd() * TAU,
    })
  }
  return { wood: wood.build(), leaves: leaves.build() }
}

/** A round bush about 1 m across, standing on y = 0. */
export function shrubModel(rnd: Rng, share: number): THREE.BufferGeometry {
  const m = new Mesher()
  const face = new THREE.Vector3()
  const n = Math.round(30 * share)
  for (let i = 0; i < n; i++) {
    const y = lerp(0, 1, (i + rnd()) / n)
    const a = i * 2.39996 + rnd() * 0.6
    const flat = Math.sqrt(1 - y * y * 0.92)
    // (lumps, not a clipped ball)
    const deep = lerp(0.6, 1.05, rnd()) * (0.86 + 0.26 * Math.sin(a * 2 + 0.8) * Math.cos(y * 4))
    const at = { x: Math.cos(a) * flat * 0.33 * deep, y: 0.14 + y * 0.44 * deep, z: Math.sin(a) * flat * 0.33 * deep }
    face.set(Math.cos(a) * flat + (rnd() - 0.5) * 0.7, y + (rnd() - 0.5) * 0.6, Math.sin(a) * flat + (rnd() - 0.5) * 0.7)
    card(m, {
      at, face, light: V3n({ x: at.x * 2, y: at.y * 1.6 + 0.2, z: at.z * 2 }), size: (0.46 + rnd() * 0.14) / Math.sqrt(share), cell: CELL.shrub, spin: rnd() * TAU,
      tone: WHITE, shade: lerp(0.5, 1.08, y) * lerp(0.75, 1, deep), lean: 0.05 * y, flutter: 0.018, phase: rnd() * TAU,
    })
  }
  return m.build()
}

/** A tuft of grass, about 0.45 m high. */
export function tuftModel(): THREE.BufferGeometry {
  const m = new Mesher()
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + 0.3
    const cx = Math.cos(a)
    const cz = Math.sin(a)
    const first = m.count
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < 2; k++) {
        const s = (k - 0.5) * 0.52
        const [u, v] = cellUv(CELL.tuft, k, j)
        m.corner({ x: cx * s, y: j * 0.44 - 0.02, z: cz * s }, { x: 0, y: 1, z: 0 }, u, v, WHITE, lerp(0.55, 1.05, j), j * 0.09, j * 0.02, i * 2)
      }
    }
    m.tri(first, first + 1, first + 2)
    m.tri(first + 1, first + 3, first + 2)
  }
  return m.build()
}

/** One loose leaf, curled a little, lying flat round its middle. 1 m long: scaled to a leaf's size where it is used. */
export function looseLeafModel(): THREE.BufferGeometry {
  const m = new Mesher()
  const first = m.count
  for (let j = 0; j < 3; j++) {
    for (let k = 0; k < 2; k++) {
      const [u, v] = cellUv(CELL.single, k, j / 2)
      m.corner({ x: k - 0.5, y: j === 1 ? 0 : 0.16, z: j / 2 - 0.5 }, { x: 0, y: 1, z: 0 }, u, v, WHITE, 1, 0, 0, 0)
    }
  }
  for (let j = 0; j < 2; j++) {
    const a = first + j * 2
    m.tri(a, a + 2, a + 1)
    m.tri(a + 1, a + 2, a + 3)
  }
  return m.build()
}

// ---- Stone ----------------------------------------------------------------------------------------------------------

/** Paints a picture onto a model from the side each triangle faces, so carved stone never shows a stretched grain. */
function boxUv(g: THREE.BufferGeometry, metres: number): void {
  const p = g.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1).sub(a)
    c.fromBufferAttribute(p, i + 2).sub(a)
    b.cross(c)
    const x = Math.abs(b.x)
    const y = Math.abs(b.y)
    const z = Math.abs(b.z)
    for (let k = 0; k < 3; k++) {
      a.fromBufferAttribute(p, i + k)
      uv[(i + k) * 2] = (y >= x && y >= z ? a.x : x > z ? a.z : a.x) / metres
      uv[(i + k) * 2 + 1] = (y >= x && y >= z ? a.z : a.y) / metres
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

interface Outline { x: number; z: number; nx: number; nz: number; /** 0..1 along its side, and all the way round. */ e: number; round: number; long: number }

/** The planter from above: every side cut into pieces, corners taken off. */
function outline(style: PlanterStyle, piece: number): Outline[] {
  const out: Outline[] = []
  if (style === 'basin' || style === 'urn') {
    const n = Math.round(3.4 / piece)
    const r = style === 'basin' ? 0.74 : 0.6
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      out.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, nx: Math.sin(a), nz: Math.cos(a), e: 0.5, round: i / n, long: 9 })
    }
    return out
  }
  const poly: [number, number][] = []
  if (style === 'trough') {
    const w = 0.84
    const d = 0.46
    const c = 0.05
    poly.push([-w + c, d], [w - c, d], [w, d - c], [w, -d + c], [w - c, -d], [-w + c, -d], [-w, -d + c], [-w, d - c])
  } else for (let i = 0; i < 8; i++) poly.push([Math.sin(((i - 0.5) / 8) * TAU) * 0.76, Math.cos(((i - 0.5) / 8) * TAU) * 0.76])
  poly.forEach(([ax, az], i) => {
    const [bx, bz] = poly[(i + 1) % poly.length]
    const long = Math.hypot(bx - ax, bz - az)
    const n = Math.max(1, Math.round(long / piece))
    for (let k = 0; k < n; k++) {
      const e = k / n
      out.push({ x: lerp(ax, bx, e), z: lerp(az, bz, e), nx: -(bz - az) / long, nz: (bx - ax) / long, e, round: (i + e) / poly.length, long })
    }
  })
  return out
}

/** How deep the carver went (m), `y` 0..1 up the body. */
function carved(style: PlanterStyle, o: Outline, y: number): number {
  if (y <= 0.02 || y >= 0.98) return 0
  if (style === 'urn') return 0.045 * Math.pow(0.5 + 0.5 * Math.sin((o.round * 9 + y * 1.1) * TAU), 2)
  if (style === 'basin') {
    // Two bands of rolling waves.
    const w = 0.5 + 0.17 * Math.sin(o.round * TAU * 8)
    return 0.05 * (1 - ramp(0.06, 0.2, Math.abs(y - w + 0.08))) + 0.03 * (1 - ramp(0.03, 0.12, Math.abs(y - w - 0.27)))
  }
  if (o.long < 0.2) return 0
  const side = Math.min(o.e, 1 - o.e) * o.long
  if (style === 'brazier') {
    // A tongue of flame on every side.
    const w = 0.36 * Math.pow(1 - y, 0.7) * (1 - 0.35 * Math.sin(y * 5)) + 0.02
    return 0.05 * (1 - ramp(w - 0.05, w + 0.04, Math.abs(o.e - 0.5)))
  }
  // A sunk panel with a raised square key inside it.
  const edge = Math.min(side / 0.3, y / 0.55, (1 - y) / 0.55)
  return 0.045 * ramp(0.22, 0.32, edge) * (1 - ramp(0.55, 0.68, edge) * 0.9)
}

export interface StoneTones { planter: number; moss: number; soil: number; mossy: number }

/** A carved street planter, about 0.7 m high, filled with earth. `SOIL` is where its shrub grows. */
export const SOIL = 0.6

export function planterModel(style: PlanterStyle, tones: StoneTones, rnd: Rng, fine = true): THREE.BufferGeometry {
  // (a round one drawn with few corners has none to spare for its carving: it stays a plain moulded bowl)
  const round = style === 'urn' || style === 'basin'
  const ring = outline(style, fine ? 0.072 : round ? 0.13 : 0.16)
  const flare = style === 'urn' ? 0.12 : style === 'brazier' ? 0.1 : style === 'basin' ? 0.07 : 0.02
  // Bottom to top: a stepped foot, a waist, the carved body, a moulded lip, then down to the earth inside.
  const rows: { off: number; y: number; body?: number; in?: boolean }[] = [
    { off: 0.05, y: -0.12 }, { off: 0.05, y: 0.07 }, { off: 0.035, y: 0.085 }, { off: 0.03, y: 0.12 }, { off: -0.02 - flare, y: 0.145 },
  ]
  const body = fine ? 10 : 4
  for (let i = 0; i <= body; i++) {
    const t = i / body
    const belly = style === 'basin' ? 0.07 * Math.sin(t * Math.PI) : style === 'urn' ? 0.09 * Math.sin(Math.pow(t, 0.8) * Math.PI) : 0
    rows.push({ off: -flare * (1 - t) + belly, y: lerp(0.16, 0.52, t), body: t })
  }
  rows.push({ off: 0.0, y: 0.535 }, { off: 0.05, y: 0.555 }, { off: 0.066, y: 0.57 }, { off: 0.066, y: 0.63 }, { off: 0.05, y: 0.648 }, { off: -0.05, y: 0.648 }, { off: -0.066, y: 0.632, in: true }, { off: -0.075, y: SOIL - 0.03, in: true })
  const n = ring.length
  const pos: number[] = []
  const col: number[] = []
  const index: number[] = []
  const stone = new THREE.Color(tones.planter).multiplyScalar(1.25)
  const moss = new THREE.Color(tones.moss).multiplyScalar(1.1)
  const soil = new THREE.Color(tones.soil)
  const c = new THREE.Color()
  const phase = rnd() * TAU
  for (const row of rows) {
    ring.forEach((o, i) => {
      const deep = row.body === undefined || (round && !fine) ? 0 : carved(style, o, row.body)
      // Hand cut and long in the rain: never quite true.
      const worn = 0.004 * Math.sin(i * 2.7 + row.y * 31 + phase)
      const off = row.off - deep + worn
      pos.push(o.x + o.nx * off, row.y + worn * 0.6, o.z + o.nz * off)
      const patch = 0.5 + 0.5 * Math.sin(o.round * TAU * 3 + phase + Math.sin(row.y * 9))
      const damp = Math.max(1 - ramp(0.02, 0.26, row.y), ramp(0.62, 0.65, row.y) * 0.55) * patch * tones.mossy
      c.copy(stone).multiplyScalar((1 - deep * 13) * (row.in ? 0.5 : 1) * (0.72 + 0.28 * ramp(-0.05, 0.3, row.y))).lerp(moss, Math.min(0.8, damp))
      col.push(c.r, c.g, c.b)
    })
  }
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * n + i
      const b = j * n + ((i + 1) % n)
      index.push(a, b, a + n, b, b + n, a + n)
    }
  }
  // The earth: a low mound, darker where it meets the stone.
  const last = (rows.length - 1) * n
  const inner = pos.length / 3
  for (let i = 0; i < n; i++) {
    const o = ring[i]
    pos.push(o.x * 0.5, SOIL + 0.025 + 0.012 * Math.sin(i * 1.9 + phase), o.z * 0.5)
    col.push(soil.r * 1.5, soil.g * 1.5, soil.b * 1.5)
  }
  const middle = pos.length / 3
  pos.push(0, SOIL + 0.045, 0)
  col.push(soil.r * 1.7, soil.g * 1.7, soil.b * 1.7)
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n
    index.push(last + i, last + k, inner + i, last + k, inner + k, inner + i, inner + i, inner + k, middle)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(index)
  const cut = toCreasedNormals(g, 0.55)
  boxUv(cut, 1.1)
  cut.computeBoundingSphere()
  return cut
}

/** A weathered rock about 1 m across its middle: lumps, split faces, a flat foot in the ground, moss where rain lies. */
export function rockModel(rock: number, moss: number, mossy: number, rnd: Rng, detail: number, crease = 0.5): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, detail)
  const p = ball.getAttribute('position')
  const waves = Array.from({ length: 5 }, (_, i) => ({
    d: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(1.6 + i * 1.5), at: rnd() * TAU, k: 0.15 / (1 + i * 0.8),
  }))
  const cuts = Array.from({ length: 7 }, (_, i) => ({
    n: new THREE.Vector3(Math.sin(i * 2.4 + rnd()), rnd() * 1.1 - 0.25, Math.cos(i * 2.4 + rnd())).normalize(), at: 0.62 + rnd() * 0.24,
  }))
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    // (rounded, so the copies of a corner stay one corner)
    v.set(Math.round(v.x * 1e4) / 1e4, Math.round(v.y * 1e4) / 1e4, Math.round(v.z * 1e4) / 1e4)
    let r = 1
    for (const w of waves) r += Math.sin(v.dot(w.d) + w.at) * w.k
    v.multiplyScalar(r)
    for (const c of cuts) {
      const over = v.dot(c.n) - c.at
      if (over > 0) v.addScaledVector(c.n, -over * 0.86)
    }
    v.y = Math.max(-0.4, v.y * 0.82)
    p.setXYZ(i, v.x * 0.6, v.y * 0.6 + 0.12, v.z * 0.6)
  }
  const g = toCreasedNormals(ball, crease)
  const q = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const col = new Float32Array(q.count * 3)
  const stone = new THREE.Color(rock).multiplyScalar(1.3)
  const green = new THREE.Color(moss).multiplyScalar(1.15)
  const c = new THREE.Color()
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i)
    const y = q.getY(i)
    const z = q.getZ(i)
    const patch = 0.5 + 0.5 * Math.sin(x * 9 + waves[0].at) * Math.cos(z * 8 + waves[1].at)
    const wet = ramp(0.35, 0.85, nor.getY(i) + (patch - 0.5) * 0.7) * mossy
    const foot = (1 - ramp(0, 0.18, y)) * 0.5 * mossy
    c.copy(stone).multiplyScalar((0.55 + 0.45 * ramp(-0.05, 0.3, y)) * (0.9 + 0.2 * patch)).lerp(green, Math.min(0.92, wet + foot * patch))
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  boxUv(g, 1)
  g.computeBoundingSphere()
  if (g !== ball) ball.dispose()
  return g
}
