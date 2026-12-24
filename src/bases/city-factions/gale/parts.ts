// The city's buildings, one function a piece. Each writes into a `Parts`: one mesher per material.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import { Mesher, noise3, type RGB, type Tint } from './mesh.ts'
import { bridgeAt, frontAt, GALE, houseRidge, roofTop, type Bridge, type GalePlan, type House, type Pavilion, type Stack, type Stair, type Terrace, type Vec3 } from './plan.ts'
import { SURFACE_TILE, type GaleSurface } from './textures.ts'
import type { GaleDetail } from './theme.ts'

export type Solid = Exclude<GaleSurface, 'cloth'>
export type Parts = Record<Solid, Mesher>

export const newParts = (detail: GaleDetail): Parts => {
  const m = (): Mesher => new Mesher(detail !== 'low')
  return { stone: m(), cliff: m(), paving: m(), cedar: m(), shingle: m(), brass: m() }
}

export const at = (x: number, y: number, z: number, yaw = 0, s = 1): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z)

const T = SURFACE_TILE
const DARK: RGB = [0.05, 0.045, 0.045]
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]

/** Weather on cut stone: darker at the foot, streaked under ledges, lichen where it faces up. */
export function weathered(foot: number, top: number, amount: number, base: RGB = [1, 1, 1]): Tint {
  return (x, y, z, _nx, ny) => {
    const h = Math.min(1, Math.max(0, (y - foot) / Math.max(0.1, top - foot)))
    const patch = noise3(x * 0.23, y * 0.31, z * 0.23) - 0.5
    const streak = noise3(x * 1.1, y * 0.12, z * 1.1)
    const damp = (1 - h) ** 3 * 0.3 + Math.max(0, streak - 0.55) * 0.5
    const k = 1 + patch * 0.22 * amount - damp * amount
    const moss = Math.max(0, ny) * Math.max(0, noise3(x * 0.6 + 9, y, z * 0.6) - 0.5) * amount
    return [base[0] * k * (1 - moss * 0.5), base[1] * k * (1 - moss * 0.16), base[2] * k * (1 - moss * 0.75)]
  }
}

/** How far living rock stands out at a place (m): ledges that run level, and slow swells. */
function rock(x: number, y: number, z: number, seed: number): number {
  const warp = noise3(x * 0.12 + seed, y * 0.1, z * 0.12) * 2.4
  const bed = noise3(seed * 0.7, (y + warp) * 0.62, 4.5)
  const ledge = Math.min(1, Math.max(0, (bed - 0.3) * 2.6))
  return ledge * 0.85 + (noise3(x * 0.3, y * 0.13 + seed, z * 0.3) - 0.5) * 2 + (noise3(x * 0.95, y * 0.5, z * 0.95) - 0.5) * 0.7
}

const rockTint = (amount: number): Tint => (x, y, z, _nx, ny) => {
  const k = 0.93 + (noise3(x * 0.16, y * 0.4, z * 0.16) - 0.5) * 0.34
  // thin turf and lichen hold on wherever the rock lies flat enough
  const green = Math.min(1, Math.max(0, (ny - 0.45) * 2.2)) * Math.max(0, noise3(x * 0.5, y * 0.5, z * 0.5) - 0.3) * 1.3 * (0.4 + amount * 0.6)
  const under = ny < -0.1 ? 0.78 : 1
  return [k * under * (1 - green * 0.52), k * under * (1 - green * 0.3), k * under * (1 - green * 0.68)]
}

// ---------------------------------------------------------------- terraces

/** Stretches of a terrace's edge, with the stair's opening left out. */
export function edgeRuns(plan: GalePlan, t: Terrace): Vec3[][] {
  const stair = plan.stairs.find((s) => s.level === t.level)
  const runs: Vec3[][] = [[]]
  const point = (x: number): Vec3 => ({ x, y: t.y, z: frontAt(t, x) })
  const cut = stair ? [stair.x - GALE.stairHalf, stair.x + GALE.stairHalf] : null
  for (const p of t.front) {
    if (cut && p.x > cut[0] - 0.2 && p.x < cut[1] + 0.2) {
      if (runs.length === 1) {
        runs[0].push(point(cut[0]))
        runs.push([point(cut[1])])
      }
      continue
    }
    runs[runs.length - 1].push(point(p.x))
  }
  return runs.filter((r) => r.length > 1)
}

export const BALUSTER: readonly (readonly [number, number])[] = [
  [0.1, 0], [0.1, 0.07], [0.055, 0.1], [0.05, 0.16], [0.105, 0.3], [0.095, 0.4], [0.05, 0.56], [0.075, 0.6], [0.09, 0.66],
]
const COPING = [[-0.17, 0], [0.17, 0], [0.19, 0.05], [0.19, 0.11], [0.12, 0.16], [-0.12, 0.16], [-0.19, 0.11], [-0.19, 0.05], [-0.17, 0]] as const
const CURB = [[0.16, 0], [0.16, 0.16], [0.12, 0.2], [-0.12, 0.2], [-0.16, 0.16], [-0.16, 0]] as const

export function buildTerrace(parts: Parts, plan: GalePlan, t: Terrace, weathering: number, balusters: Vec3[]): void {
  const foot = t.level ? t.y - GALE.rise : -GALE.footing
  const path = t.front.map((p) => ({ x: p.x, y: t.y, z: p.z }))
  const H = t.y - foot
  // the wall leans back into the hill; a plinth at its foot, a ledge at its top
  parts.stone.place(null, weathered(foot, t.y, weathering))
  parts.stone.sweep(path, [
    [0.62, -H], [0.62, -H + 0.5], [0.5, -H + 0.62], [0.36, -H * 0.66], [0.24, -H * 0.4], [0.14, -0.62],
    [0.2, -0.56], [0.34, -0.42], [0.36, -0.24], [0.44, -0.2], [0.44, -0.02], [0.4, 0.02], [-0.5, 0.02],
  ], T.stone)

  // the floor. The next terrace stands on it, so it only has to reach under that one's edge
  parts.paving.place(null, (x, _y, z) => {
    const k = 0.94 + (noise3(x * 0.18, 3, z * 0.18) - 0.5) * 0.24
    const green = Math.max(0, noise3(x * 0.33 + 5, 8, z * 0.33) - 0.6) * weathering
    return [k * (1 - green * 0.5), k * (1 - green * 0.12), k * (1 - green * 0.9)]
  })
  const next = plan.terraces[t.level + 1]
  const cols = 24
  const rows = 6
  parts.paving.sheet(rows, cols, (r, c) => {
    const x = -t.halfWidth + (2 * t.halfWidth * c) / cols
    const z0 = frontAt(t, x)
    const z1 = next && Math.abs(x) < next.halfWidth ? Math.min(frontAt(next, x) - 1, z0 - 4) : t.back
    // columns next to a corner of the terrace above run all the way back
    return { x, y: t.y, z: z0 + (z1 - z0) * (r / rows) }
  }, (_r, _c, p) => [p.x / T.paving, p.z / T.paving], () => [0, 1, 0])
  if (next) {
    // the ledges beside the terrace above
    for (const s of [-1, 1]) {
      const a = s * (next.halfWidth - 3.2)
      const b = s * t.halfWidth
      parts.paving.sheet(8, 2, (r, c) => ({ x: a + ((b - a) * c) / 2, y: t.y - 0.012, z: frontAt(t, b) + (t.back - frontAt(t, b)) * (r / 8) }),
        (_r, _c, p) => [p.x / T.paving, p.z / T.paving], () => [0, 1, 0])
    }
  }

  // piers up the wall and through the balustrade, corner piers a size up
  parts.stone.place(null, weathered(foot, t.y + 1.2, weathering, [1.03, 1.03, 1.03]))
  const stair = plan.stairs.find((s) => s.level === t.level)
  for (const s of [-1, 1]) {
    const x = s * t.halfWidth
    const z = frontAt(t, x)
    parts.stone.box(x - s * 0.3, (foot + t.y + 1.1) / 2, z - 0.2, 2, t.y + 1.1 - foot, 2, T.stone, 'y', 0.06)
    parts.stone.box(x - s * 0.3, t.y + 1.2, z - 0.2, 2.3, 0.24, 2.3, T.stone, 'y', 0.05)
    parts.stone.box(x - s * 0.3, t.y + 1.44, z - 0.2, 1.5, 0.26, 1.5, T.stone, 'y', 0.1)
  }
  if (t.level === 0) return
  for (const run of edgeRuns(plan, t)) {
    parts.stone.place(null, weathered(t.y, t.y + 1.1, weathering, [1.04, 1.04, 1.04]))
    parts.stone.sweep(run, CURB, T.stone, true)
    parts.stone.sweep(run.map((p) => ({ ...p, y: p.y + 0.86 })), COPING, T.stone, true)
    let length = 0
    let nextPier = 0
    let nextPost = 0.45
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1]
      const b = run[i]
      const l = Math.hypot(b.x - a.x, b.z - a.z)
      while (Math.min(nextPier, nextPost) <= length + l) {
        const d = Math.min(nextPier, nextPost)
        const k = (d - length) / l
        const x = a.x + (b.x - a.x) * k
        const z = a.z + (b.z - a.z) * k
        if (d === nextPier) {
          parts.stone.box(x, t.y + 0.53, z, 0.46, 1.06, 0.46, T.stone, 'y', 0.03)
          parts.stone.box(x, t.y + 1.11, z, 0.58, 0.12, 0.58, T.stone, 'y', 0.03)
          nextPost = nextPier + 0.48
          nextPier += 4.32
        } else {
          balusters.push({ x, y: t.y + 0.2, z })
          nextPost += 0.42
          if (nextPost > nextPier - 0.3) nextPost = Infinity
        }
      }
      length += l
    }
  }
  if (stair) for (const s of [-1, 1]) newel(parts, stair.x + s * (GALE.stairHalf + 0.12), t.y, stair.top + 0.05)
}

/** A stout post with a turned stone finial. */
function newel(parts: Parts, x: number, y: number, z: number): void {
  parts.stone.box(x, y + 0.65, z, 0.66, 1.3, 0.66, T.stone, 'y', 0.04)
  parts.stone.box(x, y + 1.36, z, 0.82, 0.14, 0.82, T.stone, 'y', 0.04)
  parts.stone.lathe(x, y + 1.43, z, [[0.2, 0], [0.13, 0.06], [0.12, 0.1], [0.25, 0.24], [0.27, 0.36], [0.2, 0.5], [0.08, 0.6], [0.03, 0.72], [0.0, 0.74]], 10, T.stone)
}

export function buildStair(parts: Parts, plan: GalePlan, s: Stair, weathering: number): void {
  const top = plan.terraces[s.level].y
  const low = top - GALE.rise
  const rise = GALE.rise / GALE.steps
  parts.stone.place(null, (x, y, z, _nx, ny) => {
    // the middle of each tread is worn pale
    const worn = ny > 0.5 ? 1.08 - Math.abs(x - s.x) * 0.05 : 0.84
    const k = worn + (noise3(x * 0.8, y, z * 0.8) - 0.5) * 0.2 * weathering
    return [k, k * 0.99, k * 0.97]
  })
  const half = GALE.stairHalf - 0.3
  for (let i = 0; i < GALE.steps; i++) {
    const y = top - i * rise
    const z = s.top + i * GALE.tread
    const slip = i * 0.37
    const lip = 0.025
    // tread with a small nose, then the riser under it
    parts.stone.face([[s.x - half, y, z - 0.01], [s.x + half, y, z - 0.01], [s.x + half, y, z + GALE.tread + lip], [s.x - half, y, z + GALE.tread + lip]], [0, 1, 0], T.stone, [Math.cos(slip), 0, Math.sin(slip) * 0.02])
    const zr = z + GALE.tread
    parts.stone.face([[s.x - half, y - 0.05, zr + lip], [s.x + half, y - 0.05, zr + lip], [s.x + half, y, zr + lip], [s.x - half, y, zr + lip]], [0, 0, 1], T.stone)
    parts.stone.face([[s.x - half, y - rise, zr], [s.x + half, y - rise, zr], [s.x + half, y - 0.05, zr], [s.x - half, y - 0.05, zr]], [0, 0, 1], T.stone)
  }
  parts.stone.place(null, weathered(low, top + 1, weathering))
  for (const side of [-1, 1]) {
    const x0 = s.x + side * half
    const x1 = s.x + side * (GALE.stairHalf + 0.3)
    const end = s.foot + 0.35
    const over = 0.55
    const pts = (x: number): [number, number, number][] => [[x, low, s.top - 0.6], [x, low, end], [x, low + over, end], [x, top + over, s.top], [x, top + over, s.top - 0.6]]
    parts.stone.face(pts(x0), [-side, 0, 0], T.stone)
    parts.stone.face(pts(x1), [side, 0, 0], T.stone)
    parts.stone.face([[x0, low, end], [x1, low, end], [x1, low + over, end], [x0, low + over, end]], [0, 0, 1], T.stone)
    // the sloping coping
    const mid = (x0 + x1) / 2
    parts.stone.sweep([{ x: mid, y: low + over, z: end + 0.06 }, { x: mid, y: top + over, z: s.top }, { x: mid, y: top + over, z: s.top - 0.6 }],
      [[0.36, -0.03], [0.4, 0.06], [0.33, 0.13], [-0.33, 0.13], [-0.4, 0.06], [-0.36, -0.03]], T.stone, true)
    newel(parts, mid, low, end + 0.3)
  }
}

/** The cliff at the city's sides and back, one skirt a terrace. */
export function buildCliff(parts: Parts, plan: GalePlan, t: Terrace, weathering: number, detail: GaleDetail): void {
  const foot = t.level ? t.y - GALE.rise - 0.4 : -GALE.footing
  const w = t.halfWidth
  const front = frontAt(t, w)
  const step = detail === 'low' ? 1.5 : 1
  const line: { x: number; z: number; ox: number; oz: number }[] = []
  const add = (x0: number, z0: number, x1: number, z1: number, ox: number, oz: number): void => {
    const k = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step)
    for (let i = 0; i <= k; i++) line.push({ x: x0 + ((x1 - x0) * i) / k, z: z0 + ((z1 - z0) * i) / k, ox, oz })
  }
  const fl = frontAt(t, -w)
  add(-w, fl - 0.8, -w, t.back + 2, -1, 0)
  add(-w + 0.6, t.back + 0.6, -w + 2, t.back, -0.7, -0.7)
  add(-w + 3, t.back, w - 3, t.back, 0, -1)
  add(w - 2, t.back, w - 0.6, t.back + 0.6, 0.7, -0.7)
  add(w, t.back + 2, w, front - 0.8, 1, 0)
  const rows = Math.max(5, Math.round((t.y - foot) / (step * 0.75)))
  let run = 0
  const along = line.map((p, i) => (run += i ? Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0))
  parts.cliff.place(null, rockTint(weathering))
  // two rows more than the face: the lip, and its fold back over the paving
  parts.cliff.sheet(rows + 2, line.length - 1, (r, c) => {
    const p = line[c]
    const k = Math.min(1, r / rows)
    let y = foot + (t.y + 0.05 - foot) * k
    let out = 0.35 + Math.max(-0.2, rock(p.x, y, p.z, plan.seed % 97)) * (1 - k ** 6 * 0.5) + (1 - k) * 0.7
    if (r === rows + 1) { out *= 0.45; y += 0.16 + noise3(p.x * 0.7, 2, p.z * 0.7) * 0.3 }
    if (r === rows + 2) { out = -0.75 - noise3(p.x * 0.9, 5, p.z * 0.9) * 0.7; y -= 0.12 }
    return { x: p.x + p.ox * out, y, z: p.z + p.oz * out }
  }, (_r, c, p) => [along[c] / T.cliff, p.y / T.cliff], (p) => {
    const nearest = Math.abs(p.z - t.back) < 2 ? [0, 0.4, -1] : [Math.sign(p.x), 0.4, 0]
    return [nearest[0], nearest[1], nearest[2]]
  })
}

/** One standing pinnacle, 1 m in radius at its foot and 1 m high: copies are stretched. Bands stay level. */
export function buildPinnacle(m: Mesher, shape: number, detail: GaleDetail): void {
  const rows = detail === 'low' ? 22 : 40
  const cols = detail === 'low' ? 18 : 34
  const seed = 11 + shape * 23
  // ledges are worked out as if it were 4 m in radius and 20 m high
  const R = 4
  const H = 20
  m.place(null, rockTint(0.7))
  m.sheet(rows, cols, (r, c) => {
    const k = r / rows
    const a = ((c % cols) / cols) * Math.PI * 2
    // split by upright clefts into buttresses, each of which gives out at its own height
    const cleft = Math.abs(Math.sin(a * 1.5 + shape * 1.9)) ** 0.6 * 0.6 + Math.abs(Math.sin(a * 2.5 + shape * 0.7 + k * 0.5)) ** 0.6 * 0.4
    const ends = 0.6 + 0.36 * noise3(Math.sin(a) * 1.6 + 7, shape * 5.3, Math.cos(a) * 1.6 + 7)
    const past = Math.max(0, k - ends) / (1 - ends)
    const taper = (1 - k * 0.38) * (0.74 + cleft * 0.34) * (past > 0 ? Math.max(0, 1 - past ** 2.4) ** 0.8 : 1)
    const x = Math.sin(a) * R
    const z = Math.cos(a) * R
    const y = k * H
    const lean = Math.sin(shape * 2 + 1) * k * 0.9
    const out = (R + rock(x * 1.4, y, z * 1.4, seed) * 1.1 - 0.4) * taper
    // the tops meet in the middle at one height
    const up = k - Math.max(0, k - ends) * 0.5
    return { x: (Math.sin(a) * out + lean) / R, y: up + (0.86 - up) * past ** 3, z: (Math.cos(a) * out) / R }
  }, (r, c) => [(c / cols) * 2, (r / rows) * (H / T.cliff)], (p) => [p.x, 0.25, p.z])
}

export function buildStack(parts: Parts, s: Stack, seed: number, weathering: number, detail: GaleDetail): void {
  const foot = -GALE.footing
  const rows = Math.round((s.y - foot) / (detail === 'low' ? 1.3 : 0.85)) + 2
  const cols = detail === 'low' ? 26 : 40
  parts.cliff.place(null, rockTint(weathering))
  parts.cliff.sheet(rows + 2, cols, (r, c) => {
    const a = ((c % cols) / cols) * Math.PI * 2
    const k = Math.min(1, r / rows)
    let y = foot + (s.y - 0.1 - foot) * k
    const x = Math.sin(a) * s.radius
    const z = Math.cos(a) * s.radius
    // waisted under a spreading top
    const waist = 1 - 0.24 * Math.sin(k * Math.PI) ** 2 + (1 - k) * 0.12
    let out = s.radius * waist + rock(x * 1.2 + s.x, y, z * 1.2 + s.z, seed % 89) * (1 - k * 0.45) + 0.25
    if (r > rows) { out = r === rows + 1 ? s.radius - 0.15 : s.radius - 1; y = r === rows + 1 ? s.y + 0.12 + noise3(x, 4, z) * 0.2 : s.y - 0.1 }
    return { x: s.x + Math.sin(a) * out, y, z: s.z + Math.cos(a) * out }
  }, (_r, c, p) => [(c / cols) * 4, p.y / T.cliff], (p) => [p.x - s.x, 0.3, p.z - s.z])
  parts.paving.place(null, (x, _y, z) => {
    const k = 0.94 + (noise3(x * 0.4, 1, z * 0.4) - 0.5) * 0.24
    return [k, k, k]
  })
  const ring = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2
    return [s.x + Math.sin(a) * (s.radius - 0.5), s.y, s.z + Math.cos(a) * (s.radius - 0.5)] as const
  })
  parts.paving.face(ring, [0, 1, 0], T.paving)
}

/** A low wall round a stack's top, open where the bridge comes in. */
export function buildStackWall(parts: Parts, s: Stack, b: Bridge, weathering: number): void {
  const way = Math.atan2(b.from.x - s.x, b.from.z - s.z)
  const gap = Math.asin((GALE.bridgeHalf + 0.25) / (s.radius - 0.6))
  const ring: Vec3[] = []
  const n = 26
  for (let i = 0; i <= n; i++) {
    // against the clock, so that "out" of the sweep is out of the ring
    const a = way + gap + ((Math.PI * 2 - gap * 2) * i) / n
    ring.push({ x: s.x + Math.sin(a) * (s.radius - 0.6), y: s.y, z: s.z + Math.cos(a) * (s.radius - 0.6) })
  }
  parts.stone.place(null, weathered(s.y, s.y + 1, weathering, [1.03, 1.03, 1.03]))
  parts.stone.sweep(ring, [[0.16, 0], [0.16, 0.72], [-0.16, 0.72], [-0.16, 0]], T.stone, true)
  parts.stone.sweep(ring.map((p) => ({ ...p, y: p.y + 0.72 })), COPING, T.stone, true)
}

// ---------------------------------------------------------------- bridges

export function buildBridge(parts: Parts, b: Bridge, weathering: number, detail: GaleDetail): void {
  const n = detail === 'low' ? 24 : 40
  const half = GALE.bridgeHalf
  const rows = 5
  const mid: Vec3[] = []
  // from inside the terrace to inside the stack
  for (let i = 0; i <= n; i++) mid.push(bridgeAt(b, -0.03 + (1.1 * i) / n))
  const path = b.side > 0 ? mid : [...mid].reverse()
  const shareOf = (p: Vec3): number => (p.x - b.from.x) / (b.to.x - b.from.x)
  // underside: one great half-round arch, thin at the crown
  const under = (t: number): number => {
    const e = Math.min(1, Math.max(0, (t - 0.02) / 0.96)) * 2 - 1
    return 0.62 + 6.4 * (1 - Math.sqrt(Math.max(0, 1 - e * e)))
  }
  const outs = path.map((_, i) => {
    const a = path[Math.max(0, i - 1)]
    const c = path[Math.min(n, i + 1)]
    const l = Math.hypot(c.x - a.x, c.z - a.z)
    return [-(c.z - a.z) / l, (c.x - a.x) / l] as const
  })
  const along = [0]
  for (let i = 1; i <= n; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z))
  const low = Math.min(b.from.y, b.to.y) - 7
  parts.stone.place(null, weathered(low, b.from.y + 1.5, weathering))
  for (const s of [1, -1]) {
    // the flank, and the ring of arch stones standing a little proud of it
    parts.stone.sheet(rows, n, (r, c) => {
      const p = path[c]
      const d = under(shareOf(p))
      return { x: p.x + outs[c][0] * half * s, y: p.y - d * (1 - r / rows), z: p.z + outs[c][1] * half * s }
    }, (_r, c, p) => [along[c] / T.stone, p.y / T.stone], () => [outs[n >> 1][0] * s, 0, outs[n >> 1][1] * s])
    for (const [o0, o1, d0, d1] of [[0.1, 0.1, 0, 0.42], [0, 0.1, 0.42, 0.42], [0.1, -0.05, 0, 0]] as const) {
      parts.stone.sheet(1, n, (r, c) => {
        const p = path[c]
        const o = (half + (r ? o1 : o0)) * s
        return { x: p.x + outs[c][0] * o, y: p.y - under(shareOf(p)) - 0.03 + (r ? d1 : d0), z: p.z + outs[c][1] * o }
      }, (r, c) => [along[c] / 1.6, r * 0.111], () => (d0 !== d1 ? [outs[n >> 1][0] * s, 0, outs[n >> 1][1] * s] : [0, d0 ? 1 : -1, 0]))
    }
    // a string course under the parapet, the parapet, its coping
    const sidePath = path.map((p, i) => ({ x: p.x + outs[i][0] * (half - 0.16) * s, y: p.y, z: p.z + outs[i][1] * (half - 0.16) * s }))
    const face = s > 0 ? sidePath : [...sidePath].reverse()
    parts.stone.sweep(face, [[0.16, -0.24], [0.28, -0.16], [0.28, -0.04], [0.16, 0], [0.16, 0.78], [-0.16, 0.78], [-0.16, 0]], T.stone, true)
    parts.stone.sweep(face.map((p) => ({ ...p, y: p.y + 0.78 })), COPING, T.stone, true)
  }
  parts.stone.sheet(2, n, (r, c) => {
    const p = path[c]
    const o = half * (r - 1)
    return { x: p.x + outs[c][0] * o, y: p.y - under(shareOf(p)), z: p.z + outs[c][1] * o }
  }, (r, c) => [along[c] / T.stone, (r * half) / T.stone], () => [0, -1, 0])
  parts.paving.place(null)
  parts.paving.sheet(2, n, (r, c) => {
    const p = path[c]
    const o = (half - 0.2) * (r - 1)
    return { x: p.x + outs[c][0] * o, y: p.y + (r === 1 ? 0.03 : 0), z: p.z + outs[c][1] * o }
  }, (r, c) => [along[c] / T.paving, (r * half) / T.paving], () => [0, 1, 0])
  // cedar lamp-arches that carry the chimes
  for (const t of [0.22, 0.78]) {
    const p = bridgeAt(b, t)
    const q = bridgeAt(b, t + 0.02)
    parts.cedar.place(at(p.x, p.y, p.z, Math.atan2(q.x - p.x, q.z - p.z)))
    for (const s of [-1, 1]) {
      parts.cedar.box(s * (half - 0.16), 1.55, 0, 0.17, 3.1, 0.17, T.cedar, 'y', 0.02)
      parts.cedar.bar({ x: s * (half - 0.16), y: 2.3, z: 0 }, { x: s * (half - 0.85), y: 3.02, z: 0 }, 0.05, 5, T.cedar)
    }
    parts.cedar.box(0, 3.14, 0, half * 2 + 0.7, 0.2, 0.2, T.cedar, 'x', 0.03)
  }
}

export const LAMP_ARCHES = [0.22, 0.78] as const

// ---------------------------------------------------------------- roofs

/**
 * An eight-sided roof with a hollow curve, turned-up corners and deep eaves. Radii and heights from the peak ring to
 * the eaves; corners at (i + 0.5) / 8 of a turn.
 */
function windRoof(parts: Parts, y0: number, rTop: number, rEave: number, rise: number, detail: GaleDetail, tint: RGB = [1, 1, 1]): void {
  const rows = detail === 'low' ? 5 : 8
  const seg = detail === 'low' ? 4 : 6
  const sides = 8
  const lift = rEave * 0.075
  const corner = (i: number): readonly [number, number] => {
    const a = ((i + 0.5) / sides) * Math.PI * 2
    return [Math.sin(a), Math.cos(a)]
  }
  const curve = (k: number): number => rise * (0.42 * (1 - k) + 0.58 * (1 - k) ** 2.1)
  const point = (i: number, u: number, k: number, drop: number): Vec3 => {
    const [ax, az] = corner(i)
    const [bx, bz] = corner(i + 1)
    const e = Math.abs(u * 2 - 1)
    // corners reach out a little further as they lift
    const r = rTop + (rEave * (1 + e ** 4 * k * k * 0.035) - rTop) * k
    return { x: (ax + (bx - ax) * u) * r, y: y0 + curve(k) + lift * e ** 3 * k ** 3 - drop, z: (az + (bz - az) * u) * r }
  }
  const slope = Math.hypot(rEave - rTop, rise)
  const wide = 2 * rEave * Math.sin(Math.PI / sides)
  for (let i = 0; i < sides; i++) {
    const [mx, mz] = [Math.sin(((i + 1) / sides) * Math.PI * 2), Math.cos(((i + 1) / sides) * Math.PI * 2)]
    parts.shingle.sheet(rows, seg, (r, c) => point(i, c / seg, r / rows, 0),
      (r, c) => {
        const k = r / rows
        return [((c / seg - 0.5) * wide * (rTop + (rEave - rTop) * k)) / rEave / T.shingle + i * 0.31, (1 - k) * slope / T.shingle]
      }, () => [mx, 1, mz])
    // the boarded underside, the eave's edge and the fascia under it
    parts.cedar.sheet(rows, seg, (r, c) => point(i, c / seg, r / rows, 0.13), (r, c) => [(c / seg) * wide / T.cedar, (r / rows) * slope / T.cedar], () => [-mx * 0.2, -1, -mz * 0.2])
    parts.cedar.sheet(1, seg, (r, c) => {
      const p = point(i, c / seg, 1, 0.02 + 0.17 * r)
      return p
    }, (r, c) => [r * 0.11, (c / seg) * wide / T.cedar], () => [mx, 0, mz])
    // hip: a half-round ridge down each corner
    const ridge = Array.from({ length: rows + 1 }, (_, r) => point(i, 0, r / rows, -0.03))
    parts.shingle.place(null, mul(tint, 0.8))
    for (let r = 0; r < rows; r++) parts.shingle.bar(ridge[r], ridge[r + 1], 0.095, 5, T.shingle)
    parts.shingle.place(null, tint)
  }
}

/** The same boards and rafters seen from below, at a pavilion's corners. */
function rafters(m: Mesher, y: number, rIn: number, rOut: number, count: number, drop: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    m.bar({ x: Math.sin(a) * rIn, y: y + drop, z: Math.cos(a) * rIn }, { x: Math.sin(a) * rOut, y, z: Math.cos(a) * rOut }, 0.05, 4, T.cedar)
  }
}

export interface ChimeHook extends Vec3 {
  scale: number
}

/** An open-air pavilion on its own feet at the origin. Returns where chimes hang. */
export function buildPavilion(parts: Parts, p: Pick<Pavilion, 'radius' | 'great'>, detail: GaleDetail): ChimeHook[] {
  const R = p.radius
  const post = p.great ? 4.6 : 3
  const base = p.great ? 0.75 : 0.45
  const oct = (r: number, y: number): [number, number, number][] => Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    return [Math.sin(a) * r, y, Math.cos(a) * r]
  })
  const stoneTint = weathered(0, base + 0.2, 0.6)
  parts.stone.place(null, stoneTint)
  // a stepped plinth
  const steps = p.great ? 5 : 3
  for (let s = 0; s < steps; s++) {
    const y1 = (base * (s + 1)) / steps
    const y0 = (base * s) / steps
    const r = R + 0.36 * (steps - 1 - s)
    const lo = oct(r, y0 - (s ? 0 : 0.3))
    const hi = oct(r, y1)
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      const a = ((i + 1) / 8) * Math.PI * 2
      parts.stone.face([lo[i], lo[j], hi[j], hi[i]], [Math.sin(a), 0, Math.cos(a)], T.stone)
    }
    if (s < steps - 1) parts.stone.face(hi, [0, 1, 0], T.stone)
    else parts.paving.place(null).face(hi, [0, 1, 0], T.paving)
  }
  const ring = R * 0.86
  const w = p.great ? 0.34 : 0.21
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    const M = at(Math.sin(a) * ring, base, Math.cos(a) * ring, a)
    parts.stone.place(M, [1, 1, 1])
    parts.stone.box(0, 0.12, 0, w * 2.1, 0.24, w * 2.1, T.stone, 'y', 0.03)
    parts.cedar.place(M)
    // a tapering round post, bound with brass, with carved arms under the beam
    parts.cedar.lathe(0, 0.2, 0, [[w * 0.62, 0], [w * 0.6, post * 0.4], [w * 0.5, post - 0.2]], detail === 'low' ? 8 : 12, T.cedar)
    parts.brass.place(M)
    parts.brass.lathe(0, 0.24, 0, [[w * 0.62, 0], [w * 0.7, 0.02], [w * 0.7, 0.13], [w * 0.62, 0.15]], 10, T.brass)
    parts.brass.lathe(0, post - 0.42, 0, [[w * 0.5, 0], [w * 0.6, 0.02], [w * 0.6, 0.09], [w * 0.5, 0.11]], 10, T.brass)
    for (const [len, y, d] of [[1.05, 0.02, 0.17], [1.5, 0.2, 0.17]] as const) {
      const k = p.great ? 1.5 : 1
      parts.cedar.box(0, post - 0.02 + y * k, 0, 0.15 * k, d * k, len * k, T.cedar, 'z', 0.02)
    }
    // beam to the next post
    const b = ((i + 1.5) / 8) * Math.PI * 2
    const m = (a + b) / 2
    const span = 2 * ring * Math.sin(Math.PI / 8)
    parts.cedar.place(at(Math.sin(m) * ring * Math.cos(Math.PI / 8), base, Math.cos(m) * ring * Math.cos(Math.PI / 8), m))
    const k = p.great ? 1.5 : 1
    parts.cedar.box(0, post + 0.05 * k, 0, span + 0.5, 0.24 * k, 0.17 * k, T.cedar, 'x', 0.02)
    parts.cedar.box(0, post + 0.36 * k, 0, span + 0.3, 0.17 * k, 0.21 * k, T.cedar, 'x', 0.02)
    // a pierced frieze under the beam
    parts.cedar.box(0, post - 0.42 * k, 0, span - w, 0.06, 0.06, T.cedar, 'x')
    const slats = p.great ? 9 : 6
    for (let s = 1; s < slats; s++) parts.cedar.box(((s / slats) - 0.5) * (span - w), post - 0.23 * k, 0, 0.045, 0.34 * k, 0.045, T.cedar, 'y')
    // seat and back rail on every side but the front and back ways in
    if (i % 4 !== 3 && i % 4 !== 1 || (p.great && i % 4 === 1)) {
      parts.cedar.box(0, 0.46, -0.12, span - w, 0.07, 0.42, T.cedar, 'x', 0.015)
      parts.cedar.box(0, 0.95, 0.06, span - w, 0.09, 0.09, T.cedar, 'x', 0.02)
      for (let s = 0; s <= 5; s++) parts.cedar.box((s / 5 - 0.5) * (span - w - 0.2), 0.5, 0.06, 0.055, 0.9, 0.055, T.cedar, 'y')
    }
  }
  const hooks: ChimeHook[] = []
  const eaveOf = (r: number, y: number, scale: number, every: number): void => {
    for (let i = 0; i < 8; i += every) {
      const a = ((i + 0.5) / 8) * Math.PI * 2
      hooks.push({ x: Math.sin(a) * r, y, z: Math.cos(a) * r, scale })
    }
  }
  parts.shingle.place(null)
  parts.cedar.place(null)
  if (!p.great) {
    const eave = R * 1.36
    const y = base + post - 0.02
    const top = roofTop(p)
    windRoof(parts, y, 0.16, eave, top - 0.25 - y, detail)
    parts.cedar.place(null)
    rafters(parts.cedar, y - 0.02, R * 0.8, eave * 0.9, detail === 'low' ? 16 : 32, 0.5)
    finial(parts, top - 0.4, 0.8)
    eaveOf(eave * 0.94, y + 0.16, 0.8, 2)
  } else {
    // two roofs, with a lantern storey between them
    const y = base + post + 0.2
    const eave = R * 1.32
    windRoof(parts, y, R * 0.5, eave, 2.4, detail)
    parts.cedar.place(null)
    rafters(parts.cedar, y - 0.02, R * 0.8, eave * 0.92, detail === 'low' ? 24 : 40, 0.6)
    const r2 = R * 0.52
    const y2 = y + 2.2
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2
      parts.cedar.place(at(Math.sin(a) * r2, y2, Math.cos(a) * r2, a))
      parts.cedar.box(0, 0.75, 0, 0.24, 1.5, 0.24, T.cedar, 'y', 0.02)
      const m = ((i + 1) / 8) * Math.PI * 2
      const span = 2 * r2 * Math.sin(Math.PI / 8)
      parts.cedar.place(at(Math.sin(m) * r2 * 0.924, y2, Math.cos(m) * r2 * 0.924, m))
      parts.cedar.box(0, 0.3, 0, span, 0.6, 0.1, T.cedar, 'x')
      parts.cedar.box(0, 1.42, 0, span + 0.3, 0.2, 0.2, T.cedar, 'x', 0.02)
      for (let s = 1; s < 7; s++) parts.cedar.box((s / 7 - 0.5) * span, 0.95, 0, 0.05, 0.8, 0.05, T.cedar, 'y')
    }
    parts.cedar.place(null)
    parts.shingle.place(null)
    const y3 = y2 + 1.5
    windRoof(parts, y3, 0.2, r2 * 1.62, roofTop(p) - 0.3 - y3, detail)
    parts.cedar.place(null)
    rafters(parts.cedar, y3 - 0.02, r2 * 0.85, r2 * 1.46, detail === 'low' ? 16 : 24, 0.5)
    finial(parts, roofTop(p) - 0.45, 1.3)
    eaveOf(eave * 0.94, y + 0.3, 1.25, 1)
    eaveOf(r2 * 1.52, y3 + 0.2, 0.9, 2)
  }
  return hooks
}

function finial(parts: Parts, y: number, s: number): void {
  parts.brass.place(at(0, y, 0, 0, s))
  parts.brass.lathe(0, 0, 0, [[0.34, 0], [0.3, 0.12], [0.13, 0.22], [0.1, 0.3], [0.2, 0.44], [0.2, 0.52], [0.07, 0.68], [0.04, 0.74]], 12, T.brass)
}

// ---------------------------------------------------------------- houses

/** Old paint on cedar: how much of it is left on a house's doors and shutters (0: bare wood). */
const PAINTED = [1, 0.8, 0.55, 0] as const
const painted = (paint: RGB, k: number): RGB => [1 + (paint[0] - 1) * k, 1 + (paint[1] - 1) * k, 1 + (paint[2] - 1) * k]

export function buildHouse(parts: Parts, h: House, seed: number, weathering: number, paint: RGB): void {
  const rng = makeRng(seed)
  const M = at(h.x, h.y, h.z)
  const w = h.width / 2
  const d = h.depth / 2
  const tone = 0.97 + h.hue * 0.1
  const wall: RGB = [tone, tone * (0.99 - h.hue * 0.02), tone * (0.97 - h.hue * 0.07)]
  parts.stone.place(M, weathered(h.y, h.y + h.height, weathering * 0.9, wall))
  const rise = houseRidge(h) - h.height
  const eave = d + 0.75
  const over = 0.6
  /** the roof's line from the ridge (0) to the eave (1): out, up */
  const prof = (k: number): [number, number] => [eave * k, h.height + rise * (1 - k) ** 1.35 - 0.12 * k]
  const plate = prof(d / eave)[1]
  parts.stone.box(0, plate / 2, 0, w * 2, plate, d * 2, T.stone, 'y')
  parts.stone.box(0, 0.2, 0, w * 2 + 0.24, 0.4, d * 2 + 0.24, T.stone, 'y', 0.05)
  // squared stones at the corners
  for (const s of [-1, 1]) for (let i = 0; i < h.height / 0.44 - 1; i++) {
    const long = i % 2 ? 0.62 : 0.4
    parts.stone.box(s * (w - long / 2 + 0.05), 0.62 + i * 0.44, d + 0.02, long, 0.41, 0.09, T.stone, 'y', 0.02)
  }
  // gables
  for (const s of [-1, 1]) {
    const line: [number, number, number][] = [[s * w, plate, 0]]
    for (let i = -6; i <= 6; i++) {
      const [z, y] = prof((Math.abs(i) / 6) * (d / eave))
      line.push([s * w, y, z * Math.sign(i)])
    }
    parts.stone.face(line, [s, 0, 0], T.stone)
  }
  if (h.height > 4) parts.stone.box(0, 3, 0, w * 2 + 0.14, 0.16, d * 2 + 0.14, T.stone, 'y', 0.04)

  // two hollow-curved roof slopes with deep eaves
  parts.shingle.place(M, [0.92 + h.hue * 0.14, 0.94 + h.hue * 0.08, 0.96])
  for (const s of [-1, 1]) {
    parts.shingle.sheet(6, 2, (r, c) => {
      const [z, y] = prof(r / 6)
      return { x: (c - 1) * (w + over), y: y + 0.1, z: z * s }
    }, (r, c) => [((c - 1) * (w + over)) / T.shingle, ((1 - r / 6) * Math.hypot(eave, rise)) / T.shingle], () => [0, 1, s * 0.6])
    parts.cedar.place(M)
    parts.cedar.sheet(3, 2, (r, c) => {
      const [z, y] = prof(0.4 + 0.2 * r)
      return { x: (c - 1) * (w + over), y, z: z * s }
    }, (r, c) => [r * 0.3, c], () => [0, -1, 0])
    const [ez, ey] = prof(1)
    parts.cedar.box(0, ey + 0.03, ez * s, (w + over) * 2, 0.15, 0.06, T.cedar, 'x')
    for (const g of [-1, 1]) {
      // barge boards follow the curve
      parts.cedar.sheet(1, 6, (r, c) => {
        const [z, y] = prof(c / 6)
        return { x: g * (w + over + 0.02), y: y + 0.14 - r * 0.24, z: z * s }
      }, (r, c) => [r * 0.15, c * 0.35], () => [g, 0, 0])
    }
    parts.shingle.place(M, [0.92 + h.hue * 0.14, 0.94 + h.hue * 0.08, 0.96])
  }
  parts.shingle.place(M, [0.76, 0.78, 0.8])
  parts.shingle.bar({ x: -w - over - 0.05, y: h.height + rise + 0.09, z: 0 }, { x: w + over + 0.05, y: h.height + rise + 0.09, z: 0 }, 0.13, 7, T.shingle)
  parts.cedar.place(M)
  for (let x = -w + 0.2; x <= w; x += 0.62) parts.cedar.box(x, h.height - 0.2, d + 0.3, 0.09, 0.13, 0.7, T.cedar, 'z')

  // the front: a door to one side, windows with shutters, a balcony on the tall ones
  const shut = painted(paint, PAINTED[Math.floor(rng() * PAINTED.length)])
  const side = rng() < 0.5 ? -1 : 1
  const doorX = side * (w - 1.3)
  door(parts, M, doorX, 0.05, d, shut)
  const window = (x: number, y: number): void => {
    parts.stone.place(M, [1.06, 1.05, 1.03])
    parts.stone.box(x, y - 0.66, d + 0.09, 1.12, 0.12, 0.3, T.stone, 'y', 0.03)
    parts.stone.box(x, y + 0.68, d + 0.05, 1.12, 0.2, 0.16, T.stone, 'y', 0.03)
    parts.cedar.place(M, DARK)
    parts.cedar.box(x, y, d + 0.005, 0.78, 1.2, 0.03, T.cedar)
    parts.cedar.place(M)
    for (const s of [-1, 1]) parts.cedar.box(x + s * 0.41, y, d + 0.05, 0.08, 1.24, 0.12, T.cedar)
    for (const o of [-0.13, 0.13]) parts.cedar.box(x + o, y, d + 0.03, 0.04, 1.2, 0.05, T.cedar)
    for (const o of [-0.3, 0, 0.3]) parts.cedar.box(x, y + o, d + 0.03, 0.78, 0.04, 0.04, T.cedar, 'x')
    parts.cedar.place(M, shut)
    for (const s of [-1, 1]) {
      parts.cedar.box(x + s * 0.7, y, d + 0.07, 0.42, 1.24, 0.05, T.cedar, 'y', 0.01)
      for (const o of [-0.42, 0.42]) parts.cedar.box(x + s * 0.7, y + o, d + 0.11, 0.4, 0.09, 0.03, T.cedar, 'x')
    }
  }
  const room = w * 2 - 2.6
  const many = Math.max(1, Math.floor(room / 1.95))
  for (let i = 0; i < many; i++) window(-side * (w - 1.15 - i * 1.95), 1.75)
  if (h.height > 4) {
    const up = Math.max(2, Math.floor((w * 2 - 0.6) / 2.1))
    for (let i = 0; i < up; i++) window((i - (up - 1) / 2) * 2.1, 4.55)
    parts.cedar.place(M)
    parts.cedar.box(0, 3.12, d + 0.5, w * 2 - 0.3, 0.1, 1, T.cedar, 'x', 0.01)
    parts.cedar.box(0, 4.02, d + 0.95, w * 2 - 0.3, 0.08, 0.08, T.cedar, 'x', 0.02)
    for (let x = -w + 0.2; x <= w - 0.15; x += 0.3) parts.cedar.box(x, 3.58, d + 0.95, 0.045, 0.86, 0.045, T.cedar)
    for (let x = -w + 0.4; x <= w; x += (w * 2 - 0.8) / 3) parts.cedar.bar({ x, y: 2.35, z: d }, { x, y: 3.06, z: d + 0.82 }, 0.06, 5, T.cedar)
  }
}

/** A plank door in a frame, standing on the wall z = `z`. */
function door(parts: Parts, M: THREE.Matrix4, x: number, y: number, z: number, tint: RGB): void {
  parts.stone.place(M, [1.05, 1.04, 1.02])
  parts.stone.box(x, y + 0.02, z + 0.3, 1.5, 0.18, 0.7, T.stone, 'y', 0.03)
  for (const s of [-1, 1]) parts.stone.box(x + s * 0.64, y + 1.15, z + 0.06, 0.24, 2.2, 0.2, T.stone, 'y', 0.03)
  parts.stone.box(x, y + 2.36, z + 0.08, 1.62, 0.28, 0.26, T.stone, 'y', 0.04)
  parts.cedar.place(M, mul(tint, 0.85))
  parts.cedar.box(x, y + 1.15, z + 0.02, 1.06, 2.2, 0.06, T.cedar)
  for (const o of [0.45, 1.9]) parts.cedar.box(x, y + o, z + 0.07, 1.02, 0.12, 0.05, T.cedar, 'x')
  parts.brass.place(M)
  parts.brass.lathe(x + 0.38, y + 1.06, z + 0.1, [[0, -0.05], [0.045, -0.02], [0.045, 0.02], [0, 0.05]], 6, T.brass)
}

/** An arched doorway into the hill: stone ring, deep reveal, two cedar leaves with brass straps. At the origin, facing +z. */
export function buildPortal(parts: Parts, detail: GaleDetail, paint: RGB): void {
  const n = detail === 'low' ? 8 : 14
  const rIn = 0.92
  const rOut = 1.32
  const spring = 1.75
  // the wall's foot stands out 0.62 m: the leaves lie just in front of it
  const zf = 1.08
  const zb = 0.64
  const arc = (r: number, i: number): [number, number] => {
    const a = Math.PI * (i / n)
    return [Math.cos(a) * r, spring + Math.sin(a) * r]
  }
  parts.stone.place(null, [1.06, 1.05, 1.02])
  for (let i = 0; i < n; i++) {
    const [a, b] = [arc(rIn, i), arc(rIn, i + 1)]
    const [c, e] = [arc(rOut, i), arc(rOut, i + 1)]
    const m = Math.PI * ((i + 0.5) / n)
    // each arch stone a little proud or shy of the next
    const z = zf + (i % 2 ? 0.035 : 0)
    parts.stone.place(null, i % 2 ? [1.1, 1.09, 1.05] : [0.98, 0.96, 0.92])
    parts.stone.face([[a[0], a[1], z], [c[0], c[1], z], [e[0], e[1], z], [b[0], b[1], z]], [0, 0, 1], T.stone, [Math.cos(m), Math.sin(m), 0])
    parts.stone.face([[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], zb], [a[0], a[1], zb]], [-Math.cos(m), -Math.sin(m), 0], T.stone, [0, 0, 1])
    parts.stone.face([[c[0], c[1], z], [e[0], e[1], z], [e[0], e[1], 0], [c[0], c[1], 0]], [Math.cos(m), Math.sin(m), 0], T.stone, [0, 0, 1])
  }
  parts.stone.place(null, [1.03, 1.02, 0.99])
  for (const s of [-1, 1]) {
    const x = s * (rIn + rOut) / 2
    parts.stone.box(x, spring / 2, zf / 2, rOut - rIn, spring, zf, T.stone, 'y', 0.02)
    parts.stone.box(x, spring, zf / 2 + 0.03, rOut - rIn + 0.12, 0.16, zf + 0.06, T.stone, 'y', 0.03)
    parts.stone.box(x, 0.16, zf / 2 + 0.04, rOut - rIn + 0.14, 0.32, zf + 0.08, T.stone, 'y', 0.03)
  }
  parts.stone.box(0, 0.06, 1, 2.1, 0.12, 0.9, T.stone, 'y', 0.03)
  // the leaves
  const leaf: [number, number, number][] = [[rIn, 0.1, zb], [rIn, spring, zb]]
  for (let i = 1; i <= n; i++) leaf.push([...arc(rIn, i), zb])
  leaf.push([-rIn, 0.1, zb])
  parts.cedar.place(null, painted(paint, 0.85))
  parts.cedar.face(leaf, [0, 0, 1], T.cedar)
  parts.cedar.box(0, 1.35, zb + 0.03, 0.1, 2.5, 0.07, T.cedar)
  parts.cedar.place(null)
  for (const s of [-1, 1]) for (const y of [0.5, 1.7]) parts.cedar.box(s * 0.46, y, zb + 0.025, 0.78, 0.13, 0.05, T.cedar, 'x')
  parts.brass.place(null)
  for (const s of [-1, 1]) {
    parts.brass.lathe(s * 0.17, 1.12, zb + 0.07, [[0, -0.09], [0.07, -0.05], [0.085, 0], [0.07, 0.05], [0, 0.09]], 8, T.brass)
    if (detail !== 'low') for (const y of [0.5, 1.7]) for (const o of [0.2, 0.5, 0.76]) parts.brass.lathe(s * o, y, zb + 0.05, [[0, -0.03], [0.03, 0], [0, 0.03]], 5, T.brass)
  }
}

// ---------------------------------------------------------------- things that move

/** The still part of a vane: a spindle 1 m high. */
export function buildVanePole(m: Mesher): void {
  m.lathe(0, 0, 0, [[0.06, 0], [0.035, 0.12], [0.03, 0.4], [0.06, 0.44], [0.06, 0.48], [0.026, 0.52], [0.022, 1]], 8, 1)
}

/** The arrow: a pierced tail and a pointed head, pointing along +z, 1.5 m long, thin as sheet brass. */
export function buildVaneArrow(m: Mesher): void {
  m.bar({ x: 0, y: 0, z: -0.62 }, { x: 0, y: 0, z: 0.62 }, 0.022, 6, 1)
  const plate = (pts: [number, number][]): void => {
    for (const s of [1, -1]) m.face(pts.map(([z, y]) => [s * 0.012, y, z] as const), [s, 0, 0], 1)
  }
  plate([[0.86, 0], [0.56, 0.15], [0.62, 0], [0.56, -0.15]])
  // a swept wing of three feathers
  for (let i = 0; i < 3; i++) {
    const z = -0.34 - i * 0.13
    plate([[z, 0], [z - 0.24, 0.2 + i * 0.07], [z - 0.35, 0.21 + i * 0.07], [z - 0.12, 0]])
    plate([[z, 0], [z - 0.24, -0.13 - i * 0.03], [z - 0.35, -0.14 - i * 0.03], [z - 0.12, 0]])
  }
}

/** The cups: four half-shells on arms, turning about y. */
export function buildVaneCups(m: Mesher, detail: GaleDetail): void {
  const n = detail === 'low' ? 6 : 9
  m.lathe(0, 0, 0, [[0, -0.06], [0.055, -0.04], [0.055, 0.04], [0, 0.09]], 8, 1)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    const c = { x: Math.sin(a) * 0.42, y: 0, z: Math.cos(a) * 0.42 }
    m.bar({ x: 0, y: 0, z: 0 }, c, 0.013, 5, 1)
    const M = new THREE.Matrix4().makeRotationZ(Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationY(a)).setPosition(c.x, c.y, c.z)
    m.place(M)
    const half: [number, number][] = Array.from({ length: 5 }, (_, k) => [Math.sin((k / 4) * Math.PI * 0.5) * 0.12, -Math.cos((k / 4) * Math.PI * 0.5) * 0.12])
    m.lathe(0, 0, 0, half, n, 1)
    m.lathe(0, 0, 0, half.map(([r, y]) => [r * 0.93, y * 0.93] as [number, number]).reverse(), n, 1)
    m.place(null)
  }
}

/** A wind chime hanging from the origin: hood, ring, six tubes, clapper and sail. `aHang`: metres free, own beat. */
export function buildChime(detail: GaleDetail): THREE.BufferGeometry {
  const m = new Mesher(detail !== 'low')
  const marks: number[] = []
  const mark = (add: () => void, top: number, beat: number): void => {
    const before = m.corners
    add()
    for (let i = before; i < m.corners; i++) marks.push(Math.max(0, top - m.heightOf(i)), beat)
  }
  const sides = detail === 'low' ? 5 : 7
  mark(() => {
    m.bar({ x: 0, y: 0, z: 0 }, { x: 0, y: -0.24, z: 0 }, 0.007, 4, 1)
    m.lathe(0, -0.36, 0, [[0.17, 0], [0.175, 0.03], [0.1, 0.08], [0.03, 0.13], [0, 0.14]], 10, 1)
    m.lathe(0, -0.36, 0, [[0, -0.005], [0.17, 0]], 10, 1)
  }, -10, 0)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const x = Math.sin(a) * 0.125
    const z = Math.cos(a) * 0.125
    const long = 0.42 + i * 0.065
    mark(() => {
      m.bar({ x, y: -0.36, z }, { x, y: -0.45, z }, 0.004, 3, 1)
      m.bar({ x, y: -0.45, z }, { x, y: -0.45 - long, z }, 0.02, sides, 1)
    }, -0.36, i * 0.35)
  }
  mark(() => {
    m.bar({ x: 0, y: -0.36, z: 0 }, { x: 0, y: -1.12, z: 0 }, 0.004, 3, 1)
    m.lathe(0, -0.66, 0, [[0, -0.02], [0.06, -0.015], [0.06, 0.015], [0, 0.02]], 8, 1)
    for (const s of [1, -1]) m.face([[0, -1.1, s * 0.006], [0.1, -1.24, s * 0.006], [0, -1.46, s * 0.006], [-0.1, -1.24, s * 0.006]], [0, 0, s], 1)
  }, -0.36, 2.6)
  const g = m.build()
  g.deleteAttribute('color')
  g.setAttribute('aHang', new THREE.Float32BufferAttribute(marks, 2))
  return g
}

/**
 * Cloth pinned along one edge. 'flag' hangs from y = 0 (0.5 m wide, 0.62 m long, a notch at its foot); 'streamer'
 * flies along +x from x = 0 (3.4 m long, 0.62 m deep, two tails).
 */
export function buildCloth(kind: 'flag' | 'streamer', detail: GaleDetail): THREE.BufferGeometry {
  const flag = kind === 'flag'
  const long = flag ? 0.62 : 3.4
  const wide = flag ? 0.5 : 0.62
  const nl = flag ? (detail === 'low' ? 4 : 6) : detail === 'low' ? 14 : 22
  const nw = flag ? 2 : 4
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const sway: number[] = []
  const fall: number[] = []
  const idx: number[] = []
  for (let l = 0; l <= nl; l++) {
    for (let w = 0; w <= nw; w++) {
      const across = w / nw - 0.5
      // the notch: the middle ends sooner than the sides
      const notch = 1 - (1 - Math.abs(across) * 2) * (flag ? 0.2 : 0.17)
      const k = (l / nl) * notch
      if (flag) {
        pos.push(across * wide, -k * long, 0)
        sway.push(k, 0.24, 0.045)
        fall.push(0, -1 / long)
        uv.push(w / nw, 1 - k)
      } else {
        const taper = 1 - k * 0.3
        // its own weight pulls the far end down
        pos.push(k * long, across * wide * taper - k * k * 0.75, 0)
        sway.push(k, 0.12, 0.2)
        fall.push(1 / long, 0)
        uv.push(k * 3, w / nw)
      }
      nor.push(0, 0, 1)
    }
  }
  for (let l = 0; l < nl; l++) for (let w = 0; w < nw; w++) {
    const a = l * (nw + 1) + w
    if (flag) idx.push(a, a + nw + 1, a + 1, a + 1, a + nw + 1, a + nw + 2)
    else idx.push(a, a + nw + 1, a + nw + 2, a, a + nw + 2, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 3))
  g.setAttribute('aFall', new THREE.Float32BufferAttribute(fall, 2))
  g.setIndex(idx)
  return g
}
