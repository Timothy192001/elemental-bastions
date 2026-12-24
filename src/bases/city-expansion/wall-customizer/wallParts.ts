// The walls, battlements and war gate: every shape that a masonry, a battlement or a gate choice makes.
import { CylinderGeometry, SphereGeometry, type BufferGeometry } from 'three'
import { makeRng } from '../../core/index.ts'
import { FORT, clearStretches, type FortPlan, type GatePlan, type Spot, type WallRun } from './fortPlan.ts'
import { cut, turned, type Mason } from './mason.ts'
import { masonryOf, threadOf, type BattlementId, type WallStyle } from './wallStylePresets.ts'

/** Vertex tints on the painted stone. */
export const PLAIN = 0xffffff
export const DRESSED = 0xf4efe6
const SHADE = 0x2a2624
export const IRON = 0x4a4c52
export const OAK = 0x7b5535
const CEDAR = 0xb07a4c
const ICE = 0xbfe9ff

export const PARAPET = { thick: 0.5, high: 0.8 } as const
export const MERLON = { wide: 1.15, high: 1, step: 2.05 } as const

export function buildWalls(m: Mason, plan: FortPlan, style: WallStyle): void {
  const { dress } = masonryOf(style)
  const rnd = makeRng(71)
  for (const run of plan.runs) {
    const { length: L, thickness: T, height: H } = run
    m.at(run.x, 0, run.z, run.yaw)
    m.box('stone', L, H, T, PLAIN, 0, H / 2, 0)
    // a battered foot, a dressed course under the walk, the parapet and a low kerb on the inside
    m.put('stone', slope(L, 1.5, FORT.foot), PLAIN, 0, 0, T / 2)
    m.box('stone', L, 0.26, 0.26, DRESSED, 0, H - 0.72, T / 2 + 0.1)
    m.box('stone', L, PARAPET.high, PARAPET.thick, PLAIN, 0, H + PARAPET.high / 2, T / 2 - PARAPET.thick / 2 + 0.12)
    m.box('stone', L, 0.12, PARAPET.thick + 0.16, DRESSED, 0, H + PARAPET.high + 0.06, T / 2 - PARAPET.thick / 2 + 0.12)
    m.box('stone', L, 0.34, 0.3, DRESSED, 0, H + 0.17, -T / 2 + 0.15)
    for (const [a, b] of clearStretches(run, plan.towers, 0.4)) {
      for (const x of spread(a, b, 4.2)) {
        // (a banner hangs in the middle of each stretch)
        if (Math.abs(x - (a + b) / 2) < 1) continue
        m.box('stone', 0.2, 1.25, 0.06, SHADE, x, 3.9, T / 2 + 0.01)
        m.box('stone', 0.62, 0.2, 0.16, DRESSED, x, 4.62, T / 2 + 0.06)
        m.box('stone', 0.62, 0.16, 0.16, DRESSED, x, 3.2, T / 2 + 0.06)
      }
      dressWall(m, run, a, b, dress, rnd, style)
    }
  }
}

/** Evenly spaced places between a and b, about `step` apart, half a step in from the ends. */
export function spread(a: number, b: number, step: number): number[] {
  const n = Math.floor((b - a) / step)
  return Array.from({ length: Math.max(0, n) }, (_, i) => a + ((b - a) * (i + 0.5)) / n)
}

/** A wedge against the wall: `out` deep at the ground, nothing at the top. */
function slope(length: number, high: number, out: number): BufferGeometry {
  return cut([[0, 0], [out, 0], [0.06, high], [0, high]], length).rotateY(-Math.PI / 2).translate(length / 2, 0, 0)
}

function dressWall(m: Mason, run: WallRun, a: number, b: number, dress: ReturnType<typeof masonryOf>['dress'], rnd: () => number, style: WallStyle): void {
  const { thickness: T, height: H } = run
  const face = T / 2
  // clear of the arrow slits, which stand every 4.2 m
  const between = spread(a, b, 4.2).slice(1).map((x, _, all) => x - (all.length ? (b - a) / (all.length + 1) / 2 : 0))
  if (dress === 'icicles') {
    for (const x of spread(a, b, 0.42)) {
      if (rnd() < 0.3) continue
      const long = 0.18 + rnd() ** 2 * 0.75
      m.put('gem', new CylinderGeometry(0.03 + long * 0.06, 0, long, 5, 1, true), ICE, x, H - 0.85 - long / 2, face + 0.14)
    }
  } else if (dress === 'crystals') {
    for (const x of between) crystals(m, x, face + 0.3, 1.15, rnd, ICE)
  } else if (dress === 'buttresses') {
    // against each tower and between the slits, but not where the banner hangs
    for (const x of [a + 0.7, ...between.filter((k) => Math.abs(k - (a + b) / 2) > 1.5), b - 0.7]) {
      const side: [number, number][] = [[0, 0], [1.25, 0], [1.05, 2.3], [0.72, 2.6], [0.55, 4.7], [0, 5.5]]
      m.put('stone', cut(side, 1.3).rotateY(-Math.PI / 2).translate(0.65, 0, 0), PLAIN, x, 0, face)
      m.box('stone', 1.42, 0.16, 0.5, DRESSED, x, 2.52, face + 0.82, { x: 0.7 })
    }
  } else if (dress === 'ribs') {
    const { color } = threadOf(style)
    // one on either side of each slit, and so of the banner too
    for (const x of spread(a, b, 4.2).flatMap((s) => [s - 1.05, s + 1.05])) {
      m.box('metal', 0.34, H - 0.8, 0.2, IRON, x, (H - 0.8) / 2, face + 0.08)
      m.put('metal', slope(0.5, 2, 0.6), 0x3a3b40, x, 0, face)
      for (let y = 2.4; y < H - 1; y += 0.62) m.put('metal', new SphereGeometry(0.075, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), color, x, y, face + 0.18, { x: Math.PI / 2 })
    }
    for (const y of [2.25, 5.3]) m.box('metal', b - a, 0.2, 0.12, IRON, (a + b) / 2, y, face + 0.05)
  } else if (dress === 'walkway') {
    const L = b - a, mid = (a + b) / 2, back = -T / 2
    // a cedar gallery carried out over the yard, with a rail and a shingled lean-to every other bay
    m.box('wood', L, 0.12, 1.3, CEDAR, mid, H + 0.06, back - 0.55)
    m.box('wood', L, 0.14, 0.12, CEDAR, mid, H + 1.05, back - 1.12)
    m.box('wood', L, 0.09, 0.07, CEDAR, mid, H + 0.6, back - 1.12)
    const posts = spread(a, b, 2.1)
    posts.forEach((x, i) => {
      const tall = i % 4 < 2
      m.box('wood', 0.15, tall ? 2.6 : 1.1, 0.15, CEDAR, x, H + (tall ? 1.3 : 0.55), back - 1.12)
      m.box('wood', 0.16, 1.7, 0.16, CEDAR, x, H - 0.62, back - 0.52, { x: -0.72 })
      if (!tall || i % 4 !== 0 || i + 1 >= posts.length) return
      const w = posts[i + 1] - x + 0.9
      const c = (x + posts[i + 1]) / 2
      m.put('roof', turnedRoof(w), CEDAR, c, H + 2.52, back - 0.62)
      for (const px of [x, posts[i + 1]]) m.box('wood', 0.14, 2.9, 0.14, CEDAR, px, H + 1.45, back + 0.1)
    })
    // boards along the outside, under the dressed course
    m.box('wood', L, 0.95, 0.1, CEDAR, mid, H - 1.4, face + 0.12)
    for (const x of posts) m.box('wood', 0.13, 1.15, 0.13, CEDAR, x, H - 1.4, face + 0.2)
  }
}

/** A lean-to's tiled slab, falling away from the wall. */
const turnedRoof = (w: number): BufferGeometry => cut([[-w / 2, -0.95], [w / 2, -0.95], [w / 2, 0.95], [-w / 2, 0.95]], 0.1).rotateX(-Math.PI / 2 - 0.3)

export function crystals(m: Mason, x: number, z: number, size: number, rnd: () => number, color: number): void {
  for (let i = 0; i < 5; i++) {
    const h = size * (0.6 + rnd() * 1.1) * (i ? 0.75 : 1.25)
    const lean = i ? 0.25 + rnd() * 0.35 : 0.05
    const r = h * 0.15
    m.put('gem', turned([[r * 0.85, -0.2], [r, h * 0.72], [0, h]], 6, 'gem'), color, x + (i ? (rnd() - 0.5) * size : 0), 0, z + (i ? rnd() * 0.25 : 0), { x: lean * rnd(), z: (rnd() - 0.5) * lean * 2.4 })
  }
}

// ---- battlements ----------------------------------------------------------------------------------------------------

const arc = (r: number, y: number, from: number, to: number, n: number): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [Math.cos(a) * r, y + Math.sin(a) * r] })

/** One tooth of a battlement, standing on y = 0 with its middle on z = 0. */
export function buildMerlon(m: Mason, id: BattlementId): void {
  const w = MERLON.wide / 2, h = MERLON.high, d = PARAPET.thick
  const put = (points: [number, number][]): void => void m.put('stone', cut(points, d, 0.035), PLAIN, 0, 0, -d / 2)
  if (id === 'square') {
    put([[-w, 0], [w, 0], [w, h], [-w, h]])
    m.box('stone', w * 2 + 0.16, 0.12, d + 0.16, DRESSED, 0, h + 0.05, 0)
  } else if (id === 'forked') {
    put([[-w, 0], [w, 0], [w, h * 1.3], [w * 0.62, h * 1.24], [w * 0.2, h * 0.92], [0, h * 0.68], [-w * 0.2, h * 0.92], [-w * 0.62, h * 1.24], [-w, h * 1.3]])
  } else if (id === 'rounded') {
    put([[-w, 0], [w, 0], ...arc(w, h * 0.62, 0, Math.PI, 12)])
  } else {
    put([[-w, 0], [w, 0], [w, h * 0.72], [0, h * 1.45], [-w, h * 0.72]])
    m.box('stone', w * 2 + 0.12, 0.09, d + 0.12, DRESSED, 0, h * 0.7, 0)
  }
}

/** Where the teeth stand along the walls and over the gate, leaving room for each cannon. */
export function merlonSpots(plan: FortPlan): Spot[] {
  const out: Spot[] = []
  const y = PARAPET.high + 0.12
  for (const run of plan.runs) {
    const s = Math.sin(run.yaw), c = Math.cos(run.yaw)
    const off = run.thickness / 2 - PARAPET.thick / 2 + 0.12
    for (const [a, b] of clearStretches(run, plan.towers, 0.15)) {
      for (const x of spread(a, b, MERLON.step)) {
        const spot = { x: run.x + c * x + s * off, y: run.height + y, z: run.z - s * x + c * off, yaw: run.yaw }
        if (plan.cannons.every((k) => Math.hypot(k.x - spot.x, k.z - spot.z) > MERLON.wide / 2 + 0.95)) out.push(spot)
      }
    }
  }
  const g = plan.gate
  for (const x of spread(-g.width / 2 - 0.2, g.width / 2 + 0.2, MERLON.step)) out.push({ x: g.x + x, y: g.height + y, z: g.z + g.depth / 2 + 0.17, yaw: 0 })
  return out
}

// ---- the war gate ---------------------------------------------------------------------------------------------------

/** The opening's outline from its foot on the right, over the crown, to its foot on the left. */
export function archLine(g: GatePlan, grow = 0): [number, number][] {
  const w = g.width / 2 + grow, spring = g.arch * 0.42
  const top: [number, number][] = Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * Math.PI; return [Math.cos(a) * w, spring + Math.sin(a) * (g.arch + grow - spring)] })
  return [[w, 0], ...top, [-w, 0]]
}

export function buildGatehouse(m: Mason, plan: FortPlan, style: WallStyle): void {
  const g = plan.gate
  const w = g.width / 2 + 0.7
  const front = g.depth / 2
  m.at(g.x, 0, g.z, g.yaw)
  m.put('stone', cut([[-w, 0], [-w, g.height], [w, g.height], [w, 0], ...archLine(g)], g.depth), PLAIN, 0, 0, -front)
  // the arch's own stones, larger and paler, on both faces
  const line = archLine(g, 0.32).slice(1, -1)
  for (const side of [1, -1]) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [x0, y0] = line[i], [x1, y1] = line[i + 1]
      const key = i === 9 || i === 10
      m.box('stone', 0.62 + (key ? 0.2 : 0), Math.hypot(x1 - x0, y1 - y0) * 0.95, 0.24, DRESSED, (x0 + x1) / 2, (y0 + y1) / 2, side * (front + (key ? 0.06 : 0)), { z: Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2 })
    }
  }
  // corbels under an overhanging parapet
  for (const x of spread(-w + 0.4, w - 0.4, 1)) {
    m.put('stone', cut([[0, 0], [0.32, 0.45], [0.32, 0.7], [0, 0.7]], 0.36).rotateY(-Math.PI / 2).translate(0.18, 0, 0), DRESSED, x, g.height - 0.7, front)
  }
  m.box('stone', w * 2, PARAPET.high, PARAPET.thick, PLAIN, 0, g.height + PARAPET.high / 2, front + 0.17)
  m.box('stone', w * 2, 0.12, PARAPET.thick + 0.16, DRESSED, 0, g.height + PARAPET.high + 0.06, front + 0.17)
  m.box('stone', w * 2, 0.5, 0.3, DRESSED, 0, g.height + 0.25, -front + 0.15)
  const { dress } = masonryOf(style)
  if (dress === 'ribs') for (const s of [-1, 1]) m.box('metal', 0.3, g.height - g.arch - 1.3, 0.18, IRON, s * 2.4, (g.height + g.arch) / 2 + 0.1, front + 0.08)
  if (dress === 'crystals') for (const t of plan.turrets) crystals(m, (t.area.minX + t.area.maxX) / 2 - g.x, t.area.minZ - g.z - 0.3, 0.8, makeRng(5), ICE)

  for (const t of plan.turrets) {
    const tw = t.area.maxX - t.area.minX, td = t.area.maxZ - t.area.minZ
    m.at((t.area.minX + t.area.maxX) / 2, 0, (t.area.minZ + t.area.maxZ) / 2, 0)
    m.box('stone', tw - 0.2, t.height, td - 0.2, PLAIN, 0, t.height / 2, 0)
    m.box('stone', tw, 0.9, td, DRESSED, 0, 0.45, 0)
    m.box('stone', tw, 0.3, td, DRESSED, 0, t.height - 1.3, 0)
    m.box('stone', tw + 0.2, 0.3, td + 0.2, DRESSED, 0, t.height + 0.15, 0)
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.box('stone', 0.7, 0.75, 0.7, PLAIN, x * (tw / 2 - 0.25), t.height + 0.65, z * (td / 2 - 0.25))
    for (const s of [-1, 1]) m.box('stone', 0.22, 1.3, 0.06, SHADE, 0, 5, s * (td / 2 - 0.09))
  }
}

/** One of the two doors, its hinge at x = 0 and its free edge at +x, standing on the ground; or, for a lattice, half of it. */
export function buildDoor(m: Mason, g: GatePlan, style: WallStyle): void {
  const half = g.width / 2
  // the left half of the arch, moved so that the hinge is at 0
  const line = archLine(g, -0.05).filter(([x]) => x <= 1e-6).map(([x, y]) => [x + half, y] as [number, number])
  const leaf: [number, number][] = [...line, [half, 0]]
  const topAt = (x: number): number => {
    const spring = g.arch * 0.42
    return spring + Math.sqrt(Math.max(0, 1 - ((half - x) / half) ** 2)) * (g.arch - spring) - 0.12
  }
  const { gate } = style
  const { color: trim } = threadOf(style)
  const stud = (x: number, y: number, z: number, r = 0.075, color = trim): void => void m.put('metal', new SphereGeometry(r, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), color, x, y, z, { x: Math.PI / 2 })
  if (gate === 'lattice') {
    for (let x = 0.3; x < half; x += 0.52) {
      const h = topAt(x)
      m.box('metal', 0.13, h, 0.13, IRON, x, h / 2 + 0.05, 0)
    }
    for (let y = 0.6; y < g.arch - 0.5; y += 0.62) {
      let x0 = 0.05
      while (topAt(x0) < y && x0 < half) x0 += 0.05
      m.box('metal', half - x0, 0.11, 0.17, IRON, (half + x0) / 2, y, 0)
      for (let x = 0.3; x < half; x += 0.52) if (x > x0) stud(x, y, 0.085, 0.06)
    }
    return
  }
  if (gate === 'plated') {
    m.put('metal', cut(leaf, 0.22), 0x54565c, 0, 0, -0.11)
    for (let y = 0.12; y < g.arch; y += 1.02) {
      for (let x = 0.12; x < half - 0.2; x += 1.2) {
        const w = Math.min(1.12, half - 0.08 - x)
        const h = Math.min(0.94, topAt(x) - y - 0.05, topAt(x + w) - y - 0.05)
        if (h < 0.3) continue
        m.box('metal', w, h, 0.07, 0x6c6e74, x + w / 2, y + h / 2, 0.13)
        for (const sx of [0.1, w - 0.1]) for (const sy of [0.1, h - 0.1]) stud(x + sx, y + sy, 0.165, 0.045)
      }
    }
  } else {
    m.put('wood', cut(leaf, 0.24), OAK, 0, 0, -0.12)
    for (const y of [0.75, 2.35, 3.95]) {
      let x0 = 0.02
      while (topAt(x0) < y + 0.2 && x0 < half) x0 += 0.05
      m.box('metal', half - x0 - 0.06, 0.26, 0.08, IRON, (half + x0) / 2, y, 0.14)
      for (let x = x0 + 0.25; x < half - 0.2; x += 0.55) stud(x, y, 0.18)
    }
    if (gate === 'crested') {
      // a great boss across both doors, half on each
      const boss = 1.35, y = 3.15
      m.put('metal', cut([...arc(boss, 0, Math.PI / 2, Math.PI * 1.5, 18)], 0.12), trim, half, y, 0.17)
      m.put('metal', cut([...arc(boss * 0.84, 0, Math.PI / 2, Math.PI * 1.5, 18)], 0.06), IRON, half, y, 0.27)
      for (let i = 0; i < 9; i++) {
        const a = Math.PI / 2 + ((i + 0.5) / 9) * Math.PI
        stud(half + Math.cos(a) * boss * 0.92, y + Math.sin(a) * boss * 0.92, 0.28, 0.06, IRON)
      }
    }
  }
  m.box('metal', 0.09, topAt(half) - 0.1, 0.1, IRON, half - 0.05, topAt(half) / 2, 0.14)
  m.put('metal', turned([[0.2, -0.03], [0.23, 0], [0.2, 0.03], [0.17, 0], [0.2, -0.03]], 16, 'metal'), trim, half - 0.38, 1.5, 0.2, { x: Math.PI / 2 })
}
