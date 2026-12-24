// Where a squad can stand and walk in a base (pure): free ground, the way from place to place, muster grounds by the
// barracks and posts along the foot of the walls. Metres; yaw is the game's (0 looks along +z, `atan2(x, z)`).
import { distanceToPolygon, zoneOf, type BaseLayout, type Polygon } from '../../layout/index.ts'

export interface Point {
  x: number
  z: number
}

/** Whether a circle of `radius` round (x, z) is clear of everything solid. */
export type OpenGround = (x: number, z: number, radius: number) => boolean

export interface March {
  /** The way of the column's middle. Its first and last stretches are straight and as long as the column. */
  way: Point[]
  /** Which way the squad turns to look out at its post. */
  watch: number
  /** The wall it ends at. */
  wall: string
}

/** The room is known up to this far (m), at points this far apart. */
const FAR = 3, NODE = 0.25

/** What stands in a base as free ground. `solids`: outlines beside the walls (`planCityDetails().taken`); left out: the layout's own. */
export function openGroundOf(layout: BaseLayout, solids?: readonly Polygon[]): OpenGround {
  const { inner } = layout.walls
  const list = (solids ?? layout.solids.map((s) => s.area)).map((area) => {
    const xs = area.map((p) => p.x), zs = area.map((p) => p.z)
    return { area, x0: Math.min(...xs) - FAR, x1: Math.max(...xs) + FAR, z0: Math.min(...zs) - FAR, z1: Math.max(...zs) + FAR }
  })
  const w = Math.ceil((inner.maxX - inner.minX) / NODE) + 2, h = Math.ceil((inner.maxZ - inner.minZ) / NODE) + 2
  // worked out once per point, when somebody first asks
  const known = new Float32Array(w * h).fill(-1)
  const room = (i: number, j: number): number => {
    const at = j * w + i
    if (known[at] >= 0) return known[at]
    const x = inner.minX + i * NODE, z = inner.minZ + j * NODE
    let best = FAR
    for (const s of list) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) best = Math.min(best, distanceToPolygon(s.area, x, z))
    return (known[at] = best)
  }
  return (x, z, r) => {
    if (x < inner.minX + r || x > inner.maxX - r || z < inner.minZ + r || z > inner.maxZ - r) return false
    const u = (x - inner.minX) / NODE, v = (z - inner.minZ) / NODE, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
    return (room(i, j) * (1 - a) + room(i + 1, j) * a) * (1 - b) + (room(i, j + 1) * (1 - a) + room(i + 1, j + 1) * a) * b >= r
  }
}

/** A column's middle line, from end to end, with its direction and length worked out. */
interface Strip {
  a: Point
  b: Point
  dx: number
  dz: number
  long: number
}

function strip(a: Point, b: Point): Strip {
  const long = Math.hypot(b.x - a.x, b.z - a.z)
  return { a, b, long, dx: (b.x - a.x) / (long || 1), dz: (b.z - a.z) / (long || 1) }
}
const along = (s: Strip, k: number): Point => ({ x: s.a.x + s.dx * s.long * k, z: s.a.z + s.dz * s.long * k })

function stripOpen(open: OpenGround, s: Strip, half: number): boolean {
  const n = Math.ceil(s.long / 0.5)
  for (let i = 0; i <= n; i++) {
    const p = along(s, i / n)
    if (!open(p.x, p.z, half)) return false
  }
  return true
}

/** How far a point is from a strip's line. */
function stripGap(x: number, z: number, s: Strip): number {
  const px = x - s.a.x, pz = z - s.a.z
  const t = Math.max(0, Math.min(s.long, px * s.dx + pz * s.dz)), ex = px - s.dx * t, ez = pz - s.dz * t
  return Math.sqrt(ex * ex + ez * ez)
}
const stripsApart = (a: Strip, b: Strip, gap: number): boolean => {
  const n = Math.ceil(a.long / 0.5)
  for (let i = 0; i <= n; i++) {
    const p = along(a, i / n)
    if (stripGap(p.x, p.z, b) < gap) return false
  }
  return true
}

const CELL = 0.5
const ROUND = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** The shortest ways from one place to anywhere, keeping `half` clear on both sides (and liking a little more). */
export function waysFrom(open: OpenGround, from: Point, half: number, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }): (to: Point) => Point[] | null {
  const w = Math.ceil((bounds.maxX - bounds.minX) / CELL) + 1, h = Math.ceil((bounds.maxZ - bounds.minZ) / CELL) + 1
  const px = (i: number): number => bounds.minX + (i % w) * CELL, pz = (i: number): number => bounds.minZ + Math.floor(i / w) * CELL
  const cell = (p: Point): number => Math.round((p.z - bounds.minZ) / CELL) * w + Math.round((p.x - bounds.minX) / CELL)
  const start = cell(from)
  // 0 not looked at, 1 shut, 2 tight, 3 roomy
  const room = new Uint8Array(w * h)
  const roomAt = (i: number): number => (room[i] ||= !open(px(i), pz(i), half) ? 1 : open(px(i), pz(i), half + 0.7) ? 3 : 2)
  const cost = new Float32Array(w * h).fill(Infinity), came = new Int32Array(w * h).fill(-1), shut = new Uint8Array(w * h)
  const heap: [number, number][] = [[0, start]]
  const push = (f: number, i: number): void => {
    let c = heap.push([f, i]) - 1
    while (c > 0) {
      const p = (c - 1) >> 1
      if (heap[p][0] <= heap[c][0]) break
      ;[heap[p], heap[c]] = [heap[c], heap[p]]
      c = p
    }
  }
  const pop = (): number => {
    const top = heap[0][1], last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      for (let p = 0; ; ) {
        let s = p
        for (const c of [p * 2 + 1, p * 2 + 2]) if (c < heap.length && heap[c][0] < heap[s][0]) s = c
        if (s === p) break
        ;[heap[p], heap[s]] = [heap[s], heap[p]]
        p = s
      }
    }
    return top
  }
  cost[start] = 0
  while (heap.length) {
    const i = pop()
    if (shut[i]) continue
    shut[i] = 1
    const cx = i % w, cz = Math.floor(i / w)
    for (const [dx, dz] of ROUND) {
      const x = cx + dx, z = cz + dz
      if (x < 0 || z < 0 || x >= w || z >= h) continue
      const j = z * w + x
      if (shut[j]) continue
      const r = roomAt(j)
      if (r === 1) continue
      const c = cost[i] + Math.hypot(dx, dz) * (r === 2 ? 1.8 : 1)
      if (c >= cost[j]) continue
      cost[j] = c
      came[j] = i
      push(c, j)
    }
  }
  return (to) => {
    const goal = cell(to)
    if (goal !== start && came[goal] < 0) return null
    const cells: Point[] = [to]
    for (let i = came[goal]; i >= 0 && i !== start; i = came[i]) cells.push({ x: px(i), z: pz(i) })
    cells.push(from)
    cells.reverse()
    // pulled straight: from each corner to the furthest cell in a clear line, with elbow room while there is some
    const clear = (a: Point, b: Point): boolean => stripOpen(open, strip(a, b), half + 0.25) || (Math.hypot(a.x - b.x, a.z - b.z) < 3 && stripOpen(open, strip(a, b), half))
    const out = [from]
    for (let i = 0; i < cells.length - 1; ) {
      let j = i + 1
      for (let k = j; k < cells.length && clear(cells[i], cells[k]); k = k === cells.length - 1 ? cells.length : Math.min(k + 6, cells.length - 1)) j = k
      out.push(cells[j])
      i = j
    }
    return out
  }
}

/** A way drawn taut like a band: small even steps, no corner sharper than what stands there makes it. Its ends stay. */
export function smoothWay(open: OpenGround, way: readonly Point[], half: number): Point[] {
  const p: Point[] = [{ ...way[0] }]
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1], b = way[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 0.6))
    for (let k = 1; k <= n; k++) p.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })
  }
  // (the first and last few points keep the direction they leave in)
  const at = (i: number): Point => p[Math.max(0, Math.min(p.length - 1, i))]
  for (let round = 0; round < 90; round++) for (let i = 2; i < p.length - 2; i++) {
    // each point towards the curve through its neighbours: this evens out the bend, not only the length
    const [a, b, c, d] = [at(i - 2), at(i - 1), at(i + 1), at(i + 2)], k = round < 40 ? 0.5 : 0
    const x = ((b.x + c.x) / 2) * k + ((4 * (b.x + c.x) - a.x - d.x) / 6) * (1 - k), z = ((b.z + c.z) / 2) * k + ((4 * (b.z + c.z) - a.z - d.z) / 6) * (1 - k)
    // (what has come to rest is not asked about again)
    if (Math.abs(x - p[i].x) + Math.abs(z - p[i].z) > 2e-3 && open(x, z, half)) p[i] = { x, z }
  }
  return p
}

/** The tightest bend of a finely drawn way: its radius, metres. */
export function tightest(p: readonly Point[]): number {
  let r = Infinity
  for (let i = 2; i < p.length - 2; i++) {
    const turn = bendAt(p[i - 2], p[i], p[i + 2]), long = (Math.hypot(p[i].x - p[i - 2].x, p[i].z - p[i - 2].z) + Math.hypot(p[i + 2].x - p[i].x, p[i + 2].z - p[i].z)) / 2
    if (turn > 1e-3) r = Math.min(r, long / turn)
  }
  return r
}

/** Straight road a column needs before its post and after its muster ground, to wheel in and out (m). */
const RUN_IN = 3

export interface MarchPlanOptions {
  /** Most marches wanted; fewer come back where there is no room. */
  count: number
  /** How long and how wide a column is, shoulders included. */
  length: number
  width: number
  open?: OpenGround
  /** Places to leave free: people who stand there, doors. */
  keepClear?: readonly (Point & { radius: number })[]
}

/**
 * Marches from the barracks (the Training Ground and the free ground round it) to the foot of the walls. No way leads over
 * another squad's muster ground or post, so standing squads are never walked into.
 */
export function planMarches(layout: BaseLayout, o: MarchPlanOptions): March[] {
  const steps = planning(layout, o)
  for (;;) {
    const s = steps.next()
    if (s.done) return s.value
  }
}

/** The same, a few milliseconds at a time: the page stays alive while the city loads. */
export async function planMarchesGently(layout: BaseLayout, o: MarchPlanOptions, rest: () => Promise<void>): Promise<March[]> {
  const steps = planning(layout, o)
  for (;;) {
    const s = steps.next()
    if (s.done) return s.value
    await rest()
  }
}

function* planning(layout: BaseLayout, o: MarchPlanOptions): Generator<void, March[]> {
  const solid = o.open ?? openGroundOf(layout)
  const keep = o.keepClear ?? []
  const open: OpenGround = (x, z, r) => solid(x, z, r) && keep.every((k) => Math.hypot(x - k.x, z - k.z) >= k.radius + r)
  const half = o.width / 2, { inner } = layout.walls
  const taken: Strip[] = []

  // posts: alongside a wall, the ranks' faces to it; the ones nearest the War Gate first
  const posts: { strip: Strip; watch: number; wall: string; far: number }[] = []
  const gate = { x: 0, z: inner.maxZ }
  const off = half + 0.35, L = o.length
  const post = (wall: string, watch: number, a: Point, b: Point): void => {
    const s = strip(a, b), mid = along(s, 0.5)
    // (nobody forms up in the gateway)
    if (stripGap(gate.x, gate.z, s) > 11 && stripOpen(open, s, half)) posts.push({ strip: s, watch, wall, far: Math.hypot(mid.x - gate.x, mid.z - gate.z) })
  }
  for (let z = inner.minZ + L / 2 + 0.5; z <= inner.maxZ - L / 2 - 0.5; z += 1) for (const s of [-1, 1]) {
    const x = s < 0 ? inner.minX + off : inner.maxX - off
    post(s < 0 ? 'left' : 'right', (s * Math.PI) / 2, { x, z: z - L / 2 }, { x, z: z + L / 2 })
  }
  for (let x = inner.minX + L / 2 + 0.5; x <= inner.maxX - L / 2 - 0.5; x += 1) {
    post('front', 0, { x: x - L / 2, z: inner.maxZ - off }, { x: x + L / 2, z: inner.maxZ - off })
    post('back', Math.PI, { x: x - L / 2, z: inner.minZ + off }, { x: x + L / 2, z: inner.minZ + off })
  }
  posts.sort((a, b) => a.far - b.far)

  const yard = zoneOf(layout, 'training-ground')
  const musters: { strip: Strip; far: number }[] = []
  for (let x = Math.ceil(yard.bounds.minX - 6); x <= yard.bounds.maxX + 4; x++) for (let z = Math.ceil(yard.bounds.minZ - 8); z <= yard.bounds.maxZ + 14; z++) {
    for (const [dx, dz] of [[0, L / 2], [L / 2, 0]]) {
      const s = strip({ x: x - dx, z: z - dz }, { x: x + dx, z: z + dz })
      if (stripOpen(open, s, half)) musters.push({ strip: s, far: Math.hypot(x - yard.centre.x, z - yard.centre.z) })
    }
  }
  musters.sort((a, b) => a.far - b.far)

  const past = (a: Point, b: Point, far: number): Point => {
    const l = Math.hypot(b.x - a.x, b.z - a.z)
    return { x: b.x + ((b.x - a.x) / l) * far, z: b.z + ((b.z - a.z) / l) * far }
  }
  /** The ends of a strip that have straight road beyond them: [far end, near end, that road's end]. */
  const doors = (s: Strip): [Point, Point, Point][] => [[s.a, s.b], [s.b, s.a]].map(([a, b]): [Point, Point, Point] => [a, b, past(a, b, RUN_IN)]).filter(([, b, e]) => stripOpen(open, strip(b, e), half))
  const starts = musters.map((m) => ({ ...m, doors: doors(m.strip) })).filter((m) => m.doors.length)
  const ends = posts.map((q) => ({ ...q, doors: doors(q.strip) })).filter((q) => q.doors.length)

  const out: March[] = []
  const walls = new Map<string, number>()
  /** Clear of the squads that stand somewhere, and of the ways that others walk. */
  const room = (s: Strip): boolean => taken.every((t) => stripsApart(s, t, o.width + 0.5)) && out.every((m) => m.way.every((q, i) => i % 3 > 0 || stripGap(q.x, q.z, s) > o.width + 0.4))
  const side = Math.sign(yard.centre.x)
  const grounds = starts.map((m) => ({ ...m, tried: false }))
  while (out.length < o.count) {
    const m = grounds.find((q) => !q.tried && room(q.strip))
    if (!m) break
    m.tried = true
    yield
    const clear: OpenGround = (x, z, r) => open(x, z, r) && taken.every((t) => stripGap(x, z, t) >= r + half + 0.2)
    const ways = m.doors.map(([a, b, go]) => ({ a, b, to: waysFrom(clear, go, half, inner) }))
    // a wall with fewer squads comes first, then the side away from the barracks, then what is near the gate
    const wanted = ends.filter((q) => room(q.strip) && stripsApart(q.strip, m.strip, o.width + 0.5))
      .sort((a, b) => (walls.get(a.wall) ?? 0) - (walls.get(b.wall) ?? 0) || (Math.sign(a.strip.a.x) === side ? 1 : 0) - (Math.sign(b.strip.a.x) === side ? 1 : 0) || a.far - b.far)
    const failed: Point[] = []
    for (const p of wanted) {
      yield
      const mid = along(p.strip, 0.5)
      if (failed.length > 5) break
      if (failed.some((f) => Math.hypot(f.x - mid.x, f.z - mid.z) < 4)) continue
      // the shortest of the ways in and out that a column can walk
      const found = ways.flatMap((from) => p.doors.map(([d, c, come]) => ({ from, c, d, mid: from.to(come) })))
        .flatMap((w) => (w.mid ? [{ ...w, line: [w.from.b, ...w.mid, w.c], long: w.mid.reduce((n, q, i) => (i ? n + Math.hypot(q.x - w.mid![i - 1].x, q.z - w.mid![i - 1].z) : 0), 0) }] : []))
        .sort((a, b) => a.long - b.long)
      let best: Point[] | null = null
      for (const w of found) {
        const way = [w.from.a, ...smoothWay(clear, w.line, half), w.d]
        // (ranks wheel round a corner; they cannot turn inside out in one)
        if (tightest(way) < half + 0.35) continue
        best = way
        break
      }
      if (!best) {
        failed.push(mid)
        continue
      }
      taken.push(p.strip, m.strip)
      walls.set(p.wall, (walls.get(p.wall) ?? 0) + 1)
      out.push({ way: best, watch: p.watch, wall: p.wall })
      break
    }
    // the next squad stands well clear of ground that led nowhere
    if (!taken.includes(m.strip)) for (const q of grounds) if (!stripsApart(q.strip, m.strip, 1.5)) q.tried = true
  }
  return out
}

/** How far a way turns at `b`, radians: 0 straight on. */
export function bendAt(a: Point, b: Point, c: Point): number {
  const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z
  const l = Math.hypot(ux, uz) * Math.hypot(vx, vz)
  return l < 1e-9 ? 0 : Math.acos(Math.max(-1, Math.min(1, (ux * vx + uz * vz) / l)))
}
