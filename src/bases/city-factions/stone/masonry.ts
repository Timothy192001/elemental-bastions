// The shapes a Stone city is cut from: hewn blocks with worn edges, turned and squared shafts, arches, planks and
// leaves. Every geometry carries position, normal, uv (metres over its material's tile), color (wear and shade) and
// aMoss, so any of them can be merged with any other.
import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp, makeRng } from '../../core/index.ts'
import { tileOf, type StoneMaterialId } from './materials.ts'

/** Noise in space, -1..1. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const ease = (t: number): number => t * t * (3 - 2 * t)
  const fx = ease(x - xi)
  const fy = ease(y - yi)
  const fz = ease(z - zi)
  let sum = 0
  for (let i = 0; i < 8; i++) {
    const a = i & 1
    const b = (i >> 1) & 1
    const c = i >> 2
    let h = Math.imul(xi + a, 374761393) ^ Math.imul(yi + b, 668265263) ^ Math.imul(zi + c, 1440662683) ^ Math.imul(seed, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1103515245)
    h ^= h >>> 16
    sum += ((h >>> 0) / 4294967295) * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz)
  }
  return sum * 2 - 1
}

/** Uvs in metres, each face seen square on; `turn` runs the texture's u up the longest way (planks, beams). */
export function boxUv(g: THREE.BufferGeometry, tile: number, turn: 'x' | 'y' | 'z' | null = null, shift = 0): void {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  let ax = 0
  let ay = 0
  let az = 0
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < p.count; i++) {
    if (g.index) {
      ax = Math.abs(n.getX(i))
      ay = Math.abs(n.getY(i))
      az = Math.abs(n.getZ(i))
    } else if (i % 3 === 0) {
      // The triangle as a whole picks its side: smoothed corners would each pick their own, and smear it.
      a.fromBufferAttribute(p, i)
      b.fromBufferAttribute(p, i + 1).sub(a)
      c.fromBufferAttribute(p, i + 2).sub(a)
      b.cross(c)
      ax = Math.abs(b.x)
      ay = Math.abs(b.y)
      az = Math.abs(b.z)
    }
    let u: number
    let v: number
    if (ay > ax && ay > az) {
      u = p.getX(i)
      v = p.getZ(i)
      if (turn === 'z') [u, v] = [v, u]
    } else {
      u = ax > az ? p.getZ(i) : p.getX(i)
      v = p.getY(i)
      if (turn === 'y') [u, v] = [v, u]
    }
    uv[i * 2] = u / tile + shift
    uv[i * 2 + 1] = v / tile + shift
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** Fills in whatever of color and aMoss a geometry lacks. */
function complete(g: THREE.BufferGeometry, shade = 1, moss = 0): THREE.BufferGeometry {
  const n = g.getAttribute('position').count
  if (!g.getAttribute('color')) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(shade), 3))
  if (!g.getAttribute('aMoss')) g.setAttribute('aMoss', new THREE.BufferAttribute(new Float32Array(n).fill(moss), 1))
  return g
}

export interface Hewn {
  material: StoneMaterialId
  /** How far the edges are worn round, metres. */
  bevel?: number
  /** How uneven the faces are, metres. */
  rough?: number
  /** How far each side leans in by the top, metres. */
  batter?: number
  /** Metres between the points of a face. Without it the stone is a plain chamfered block of 44 triangles. */
  grid?: number
  moss?: number
  shade?: number
  seed?: number
  turn?: 'x' | 'y' | 'z'
}

/** A squared stone (or plank), its middle at the origin: rounded, chipped edges, faces never quite flat. */
export function hewn(w: number, h: number, d: number, o: Hewn): THREE.BufferGeometry {
  const g = o.grid ? roundedBlock(w, h, d, o, o.grid) : chamferedBlock(w, h, d, o)
  // Neighbouring faces of a chamfer are 45 degrees apart: they shade as one worn edge.
  const out = toCreasedNormals(g, 1.1)
  if (out !== g) g.dispose()
  // A carved figure sits in the middle of its stone.
  boxUv(out, tileOf(o.material), o.turn ?? null, o.material === 'carved' ? 0.5 : 0)
  return out
}

/** Worn edges are paler than the face, which has kept its skin. */
const WORN = 1.16

const bevelOf = (w: number, h: number, d: number, o: Hewn): number => Math.min(o.bevel ?? 0.05, w * 0.3, h * 0.3, d * 0.3)

/** Moves a point the way the stone is uneven, and in as far as its sides lean. */
function settle(at: number[], w: number, h: number, d: number, o: Hewn): void {
  const rough = o.rough ?? 0
  if (rough > 0) {
    const f = 1.9
    const [x, y, z] = at
    for (let a = 0; a < 3; a++) at[a] += noise3(x * f + a * 17, y * f, z * f, o.seed ?? 1) * rough
  }
  const lean = (o.batter ?? 0) * clamp(at[1] / h + 0.5, 0, 1)
  at[0] *= 1 - lean / (w / 2)
  at[2] *= 1 - lean / (d / 2)
}

/** Six faces, twelve chamfers, eight corners. */
function chamferedBlock(w: number, h: number, d: number, o: Hewn): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2]
  const b = bevelOf(w, h, d, o)
  const pos: number[] = []
  const color: number[] = []
  /** The point of corner (sx, sy, sz) that lies on the face across `axis`. */
  const corner = (axis: number, s: readonly number[]): number[] => {
    const at = half.map((v, a) => s[a] * (a === axis ? v : v - b))
    settle(at, w, h, d, o)
    return at
  }
  const poly = (pts: number[][], k: number): void => {
    // Outward is away from the middle: wind it that way.
    const [p, q, r] = pts
    const u = q.map((v, i) => v - p[i])
    const v = r.map((x, i) => x - p[i])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const mid = [0, 1, 2].map((a) => pts.reduce((sum, x) => sum + x[a], 0))
    if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0) pts.reverse()
    for (let i = 1; i + 1 < pts.length; i++) {
      pos.push(...pts[0], ...pts[i], ...pts[i + 1])
      for (let c = 0; c < 9; c++) color.push(k)
    }
  }
  const shade = o.shade ?? 1
  const sign = (axis: number, s: number, e: number, t: number, f: number, u: number): number[] => {
    const out = [0, 0, 0]
    out[axis] = s
    out[e] = t
    out[f] = u
    return out
  }
  for (let a = 0; a < 3; a++) {
    const e = (a + 1) % 3
    const f = (a + 2) % 3
    for (const s of [-1, 1]) {
      poly([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([t, u]) => corner(a, sign(a, s, e, t, f, u))), shade)
      for (const t of [-1, 1]) {
        const lo = sign(a, s, e, t, f, -1)
        const hi = sign(a, s, e, t, f, 1)
        poly([corner(a, lo), corner(a, hi), corner(e, hi), corner(e, lo)], shade * WORN)
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) poly([0, 1, 2].map((a) => corner(a, [x, y, z])), shade * WORN)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setAttribute('aMoss', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(o.moss ?? 0), 1))
  return g
}

/** Rounded edges and a point every `grid` metres of face, each a little out of true. */
function roundedBlock(w: number, h: number, d: number, o: Hewn, grid: number): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2]
  const b = bevelOf(w, h, d, o)
  const cuts = half.map((s) => Math.max(1, Math.round((s * 2) / grid)) + 2)
  const g = new THREE.BoxGeometry(w, h, d, cuts[0], cuts[1], cuts[2])
  const p = g.getAttribute('position')
  const color = new Float32Array(p.count * 3)
  const moss = new Float32Array(p.count)
  const at = [0, 0, 0]
  const core = [0, 0, 0]
  for (let i = 0; i < p.count; i++) {
    let edges = 0
    let len = 0
    for (let a = 0; a < 3; a++) {
      const n = cuts[a]
      const k = Math.round((p.getComponent(i, a) / (half[a] * 2) + 0.5) * n)
      const inside = half[a] - b
      at[a] = k === 0 ? -half[a] : k === n ? half[a] : -inside + ((k - 1) / (n - 2)) * inside * 2
      core[a] = clamp(at[a], -inside, inside)
      if (k === 0 || k === n) edges++
      len += (at[a] - core[a]) ** 2
    }
    len = Math.sqrt(len)
    if (len > 0) for (let a = 0; a < 3; a++) at[a] = core[a] + ((at[a] - core[a]) / len) * b
    settle(at, w, h, d, o)
    p.setXYZ(i, at[0], at[1], at[2])
    const k = (o.shade ?? 1) * (edges > 1 ? WORN : 1)
    color.fill(k, i * 3, i * 3 + 3)
    moss[i] = o.moss ?? 0
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.setAttribute('aMoss', new THREE.BufferAttribute(moss, 1))
  return g
}

/** One ring of a shaft: how high, half how wide, and optionally its shade. */
export type Ring = readonly [y: number, radius: number, shade?: number]

/**
 * A shaft turned (or squared) from rings, open at both ends unless a ring has radius 0. `square` runs from 0, round, to
 * 1, nearly square with rounded corners.
 */
export function shaft(rings: readonly Ring[], o: { material: StoneMaterialId; sides?: number; square?: number; rough?: number; moss?: number; seed?: number }): THREE.BufferGeometry {
  const sides = o.sides ?? 20
  const power = 2 + (o.square ?? 0) * 10
  const tile = tileOf(o.material)
  const pos: number[] = []
  const uv: number[] = []
  const color: number[] = []
  const ringAt = (r: Ring, s: number): [number, number, number] => {
    const a = (((s % sides) + 0.5) / sides) * Math.PI * 2
    const c = Math.cos(a)
    const n = Math.sin(a)
    const k = r[1] / (Math.abs(c) ** power + Math.abs(n) ** power) ** (1 / power)
    const rough = o.rough ? 1 + (noise3(c * 2.2, r[0] * 1.7, n * 2.2, o.seed ?? 1) * o.rough) / Math.max(r[1], 0.3) : 1
    return [c * k * rough, r[0], n * k * rough]
  }
  let run = 0
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i]
    const b = rings[i + 1]
    const around = Math.max(1, Math.round((Math.PI * 2 * Math.max(a[1], b[1])) / tile))
    const next = run + Math.hypot(b[0] - a[0], b[1] - a[1]) / tile
    for (let s = 0; s < sides; s++) {
      const quad: [Ring, number, number][] = [[a, s, run], [b, s, next], [b, s + 1, next], [a, s, run], [b, s + 1, next], [a, s + 1, run]]
      // A quad that closes on a point is one triangle.
      for (const tri of [quad.slice(0, 3), quad.slice(3)]) {
        const pts = tri.map(([r, k]) => ringAt(r, k))
        if (tri[0][0][1] === 0 && tri[2][0][1] === 0) continue
        if (tri[1][0][1] === 0 && tri[2][0][1] === 0) continue
        tri.forEach(([r, k, v], j) => {
          pos.push(...pts[j])
          uv.push((-k / sides) * around, v)
          const c = r[2] ?? 1
          color.push(c, c, c)
        })
      }
    }
    run = next
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  return complete(toCreasedNormals(g, 0.7), 1, o.moss ?? 0)
}

/** The stones of a round arch: it spans x, springs at `spring`, and goes through along z. */
export function archRing(half: number, spring: number, thick: number, deep: number, stones: number, o: Hewn): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const rnd = makeRng(o.seed ?? 1)
  const wedge = Math.PI / stones
  const mid = half + thick / 2
  for (let i = 0; i < stones; i++) {
    const key = i === (stones - 1) / 2
    const t = thick * (key ? 1.3 : 0.96 + rnd() * 0.08)
    const g = hewn(1, t, deep * (key ? 1.08 : 0.97 + rnd() * 0.05), { ...o, seed: (o.seed ?? 1) + i })
    // Cut to the wedge: as wide at each height as the circle is there, less a hair's joint.
    const p = g.getAttribute('position')
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) * 2 * Math.tan(wedge / 2) * (half + t / 2 + p.getY(k)) * 0.985)
    const a = Math.PI - (i + 0.5) * wedge
    g.applyMatrix4(new THREE.Matrix4().makeRotationZ(a - Math.PI / 2).setPosition(Math.cos(a) * (mid + (t - thick) / 2), spring + Math.sin(a) * (mid + (t - thick) / 2), 0))
    toCreasedNormals(g, 1.1)
    boxUv(g, tileOf(o.material))
    parts.push(g)
  }
  return fuse(parts)
}

/** A flat plate cut from an outline (x, y), `deep` along z, its middle on z = 0. */
export function plate(shape: THREE.Shape, deep: number, material: StoneMaterialId, moss = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 14 })
  g.translate(0, 0, -deep / 2)
  boxUv(g, tileOf(material))
  return complete(g, 1, moss)
}

/** A flat floor (x, z) at height y. */
export function floor(area: readonly { x: number; z: number }[], y: number, material: StoneMaterialId, moss = 0): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(area.map((p) => new THREE.Vector2(p.x, -p.z)))).toNonIndexed()
  g.rotateX(-Math.PI / 2)
  g.translate(0, y, 0)
  boxUv(g, tileOf(material))
  return complete(g, 1, moss)
}

/** Earth in a bed: a sheet that heaves by up to `heave`, its middle at the origin, facing up. */
export function mound(w: number, d: number, grid: number, heave: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / grid)), Math.max(2, Math.round(d / grid))).rotateX(-Math.PI / 2)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setY(i, noise3(p.getX(i) * 0.8, seed, p.getZ(i) * 0.8, seed) * heave)
  g.computeVertexNormals()
  boxUv(g, tileOf('soil'))
  return complete(g, 1, 0.35)
}

/** Leaf cards round a low dome, lit as the dome is so that the bush reads as one body. Root at the origin. */
export function bush(cards: number, radius: number, height: number, card: number, seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const parts: THREE.BufferGeometry[] = []
  const up = new THREE.Vector3(0, 0, 1)
  for (let i = 0; i < cards; i++) {
    const t = (i + 0.5) / cards
    const a = i * 2.39996 + rnd() * 0.5
    const lift = 1 - t * 0.92
    const ring = Math.sqrt(1 - lift * lift)
    const dir = new THREE.Vector3(Math.cos(a) * ring, lift, Math.sin(a) * ring).normalize()
    const s = card * (0.8 + rnd() * 0.4)
    const g = new THREE.PlaneGeometry(s, s).toNonIndexed()
    const lean = dir.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(up, lean).multiply(new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6.28))
    g.applyQuaternion(q)
    g.translate(dir.x * radius * 0.72, height * 0.28 + dir.y * height * 0.55, dir.z * radius * 0.72)
    parts.push(leafy(g, height, (x, y, z) => dir.clone().multiplyScalar(0.8).add(new THREE.Vector3(x, y, z).multiplyScalar(0.3))))
  }
  return fuse(parts, true)
}

/** A curtain of leaves hanging `drop` down a wall that faces +z, from the origin. */
export function hanging(wide: number, drop: number, seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 11; i++) {
    const t = i / 10
    const s = 0.75 - t * 0.3 + rnd() * 0.12
    const g = new THREE.PlaneGeometry(s, s).toNonIndexed()
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.45 + rnd() * 0.4, (rnd() - 0.5) * 0.9, rnd() * 6.28)))
    g.translate((rnd() - 0.5) * wide * (1 - t * 0.55), 0.08 - t * drop, 0.1 + rnd() * 0.14)
    parts.push(leafy(g, 4, () => new THREE.Vector3(0, 0.45, 1)))
  }
  return fuse(parts, true)
}

function leafy(g: THREE.BufferGeometry, height: number, facing: (x: number, y: number, z: number) => THREE.Vector3): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const color = new Float32Array(p.count * 3)
  const sway = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const f = facing(p.getX(i), p.getY(i), p.getZ(i)).normalize()
    n.setXYZ(i, f.x, f.y, f.z)
    const k = clamp(p.getY(i) / height, 0, 1)
    color.fill(0.55 + 0.55 * k, i * 3, i * 3 + 3)
    sway[i] = height > 3 ? 0.35 : k
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1))
  return g
}

/** Merges parts into one geometry and frees them. */
export function fuse(parts: THREE.BufferGeometry[], leaves = false): THREE.BufferGeometry {
  const flat = parts.map((g) => {
    const f = g.index ? g.toNonIndexed() : g
    if (f !== g) g.dispose()
    return leaves ? f : complete(f)
  })
  const g = mergeGeometries(flat)
  for (const f of flat) f.dispose()
  return g
}

/** Puts a shape in its place: turned about y, then moved. */
export function put(g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0): THREE.BufferGeometry {
  if (yaw) g.rotateY(yaw)
  g.translate(x, y, z)
  return g
}

/** Damp and dirt creep up from the ground: darker and mossier toward height `foot`. */
export function weatherFoot(g: THREE.BufferGeometry, foot = 0): void {
  const p = g.getAttribute('position')
  const color = g.getAttribute('color')
  const moss = g.getAttribute('aMoss')
  for (let i = 0; i < p.count; i++) {
    const near = Math.exp(-Math.max(0, p.getY(i) - foot) / 0.9)
    const k = 1 - near * 0.3
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k)
    moss.setX(i, Math.max(moss.getX(i), near * 0.62))
  }
}
