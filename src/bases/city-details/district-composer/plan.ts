// From a blueprint to where everything stands in the world: plots, road strips, props and what blocks the way.
// Pure: no DOM, no Three.
import { makeRng, type FactionId } from '../../core/index.ts'
import { boundsOf, distanceToPolygon, distanceToSegment, octagon, polygonsOverlap, type Point, type Polygon } from '../../layout/index.ts'
import { tweakDistricts } from './duplicate.ts'
import { themeFor } from './theme.ts'
import type {
  CityBlueprint,
  DensityTier,
  DistrictBlueprint,
  DistrictKind,
  PlotKind,
  PropKind,
  RoadBlueprint,
  ThemeConfig,
} from './types.ts'

export const PLAN = {
  /** Share of a district's props that stand at each tier. */
  propShare: { low: 0.4, medium: 0.7, high: 1 } satisfies Record<DensityTier, number>,
  /** Room left between two things a walker could go between. */
  gap: 1.2,
  /** Room between a prop and the wall it stands against. */
  wallGap: 0.12,
  /** Clear ground in front of a door. */
  doorWidth: 2.4,
  doorDepth: 2.2,
  roadStep: 1,
  /** How far a lantern stands off its road. */
  verge: 0.55,
  /** Height of the slices an odd-shaped footprint is cut into for its boxes. */
  colliderSlice: 0.75,
} as const

interface PlotRule {
  /** Whether it stops a walker. */
  solid: boolean
  /** From the footprint in to the walls: eaves and steps hang over this strip. */
  inset: number
  door: boolean
}

export const PLOT_RULES: Readonly<Record<PlotKind, PlotRule>> = {
  court: { solid: false, inset: 0, door: false },
  yard: { solid: false, inset: 0, door: false },
  monument: { solid: true, inset: 0, door: false },
  hall: { solid: true, inset: 0.7, door: true },
  stall: { solid: true, inset: 0.35, door: true },
  furnace: { solid: true, inset: 0.2, door: true },
  store: { solid: true, inset: 0.5, door: true },
  longhouse: { solid: true, inset: 0.7, door: true },
  house: { solid: true, inset: 0.6, door: true },
  gateTower: { solid: true, inset: 0.3, door: false },
  gateArch: { solid: false, inset: 0, door: false },
  rampart: { solid: true, inset: 0.25, door: false },
  arena: { solid: true, inset: 0.3, door: true },
  pavilion: { solid: true, inset: 0.45, door: true },
}

export const PROP_RADIUS: Readonly<Record<PropKind, number>> = {
  lantern: 0.36,
  brazier: 0.45,
  crate: 0.6,
  barrel: 0.4,
  planter: 0.65,
  banner: 0.3,
  bench: 0.85,
  weaponRack: 0.95,
}

export const PROP_HEIGHT: Readonly<Record<PropKind, number>> = {
  lantern: 2.1,
  brazier: 1.4,
  crate: 0.95,
  barrel: 1,
  planter: 1.3,
  banner: 4.2,
  bench: 0.55,
  weaponRack: 1.9,
}

export interface PlannedPlot {
  /** `district/plot`: no two in a city are the same. */
  id: string
  districtId: string
  district: DistrictKind
  kind: PlotKind
  x: number
  y: number
  z: number
  yaw: number
  /** The whole footprint. */
  width: number
  depth: number
  height: number
  footprint: Polygon
  /** The walls: what is solid. */
  body: Polygon
  solid: boolean
  /** Ground kept clear in front of the door; null for a plot without one. */
  doorway: Polygon | null
  /** Its own number, from the city's seed and its id. */
  seed: number
}

export interface PlannedDistrict {
  id: string
  kind: DistrictKind
  x: number
  z: number
  yaw: number
  width: number
  depth: number
  area: Polygon
  plots: PlannedPlot[]
}

export interface PlannedRoad {
  id: string
  width: number
  /** The middle line, a point about every metre. */
  line: Point[]
  left: Point[]
  right: Point[]
  length: number
}

export interface PlannedProp {
  kind: PropKind
  /** The district it stands in, or the road it lights. */
  owner: string
  x: number
  y: number
  z: number
  yaw: number
  scale: number
  radius: number
}

/** An upright box in the world. */
export interface Aabb {
  id: string
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

export interface CityPlan {
  blueprintId: string
  name: string
  faction: FactionId
  seed: number
  density: DensityTier
  theme: ThemeConfig
  origin: CityBlueprint['origin']
  ground: Polygon
  districts: PlannedDistrict[]
  roads: PlannedRoad[]
  props: PlannedProp[]
}

/** A whole number from a seed and a name: adding a plot never changes what the others got. */
export function seedOf(seed: number, name: string): number {
  let h = (2166136261 ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return (h ^ (h >>> 13)) >>> 0
}

interface Frame {
  x: number
  z: number
  yaw: number
}

function toWorld(f: Frame, p: Point): Point {
  const c = Math.cos(f.yaw)
  const s = Math.sin(f.yaw)
  return { x: f.x + p.x * c + p.z * s, z: f.z - p.x * s + p.z * c }
}

const within = (outer: Frame, inner: Frame): Frame => ({ ...toWorld(outer, inner), yaw: outer.yaw + inner.yaw })

const rect = (f: Frame, w: number, d: number, z = 0): Point[] =>
  [
    { x: -w / 2, z: z - d / 2 },
    { x: w / 2, z: z - d / 2 },
    { x: w / 2, z: z + d / 2 },
    { x: -w / 2, z: z + d / 2 },
  ].map((p) => toWorld(f, p))

function planDistrict(city: Frame, y: number, seed: number, d: DistrictBlueprint): PlannedDistrict {
  const frame = within(city, d)
  const plots = d.plots.map((p): PlannedPlot => {
    const f = within(frame, p)
    const rule = PLOT_RULES[p.kind]
    const w = p.width - rule.inset * 2
    const depth = p.depth - rule.inset * 2
    const id = `${d.id}/${p.id}`
    return {
      id,
      districtId: d.id,
      district: d.kind,
      kind: p.kind,
      ...f,
      y,
      width: p.width,
      depth: p.depth,
      height: p.height,
      footprint: rect(f, p.width, p.depth),
      body: p.kind === 'arena' ? octagon(0, 0, Math.min(w, depth) / 2).map((q) => toWorld(f, q)) : rect(f, w, depth),
      solid: rule.solid,
      doorway: rule.door ? rect(f, PLAN.doorWidth, PLAN.doorDepth, p.depth / 2 + PLAN.doorDepth / 2) : null,
      seed: seedOf(seed, id),
    }
  })
  // What stands on a paved court stands on its paving.
  for (const c of plots.filter((p) => p.kind === 'court')) {
    for (const p of plots) if (p.solid && distanceToPolygon(c.footprint, p.x, p.z) === 0) p.y += c.height
  }
  return { id: d.id, kind: d.kind, ...frame, width: d.width, depth: d.depth, area: rect(frame, d.width, d.depth), plots }
}

/** A point on the curve through b and c (Catmull-Rom), `t` of the way. */
function curve(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const at = (p: number, q: number, r: number, s: number): number =>
    0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t)
  return { x: at(a.x, b.x, c.x, d.x), z: at(a.z, b.z, c.z, d.z) }
}

function planRoad(city: Frame, r: RoadBlueprint): PlannedRoad {
  const pts = r.points
  const line: Point[] = []
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / PLAN.roadStep))
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const t = k / n
      line.push(
        r.kind === 'spline'
          ? curve(pts[i - 1] ?? a, a, b, pts[i + 2] ?? b, t)
          : { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
      )
    }
  }
  const left: Point[] = []
  const right: Point[] = []
  let length = 0
  const dir = (a: Point, b: Point): Point => {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
  }
  line.forEach((p, i) => {
    if (i > 0) length += Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z)
    const into = i > 0 ? dir(line[i - 1], p) : dir(p, line[1] ?? p)
    const out = i + 1 < line.length ? dir(p, line[i + 1]) : into
    // The mitre: along the corner's own line, longer the sharper it is (held at 2.5 half widths).
    const m = { x: into.z + out.z, z: -into.x - out.x }
    const ml = Math.hypot(m.x, m.z) || 1
    const cos = Math.max(0.4, (m.x * into.z - m.z * into.x) / ml)
    const k = r.width / 2 / cos / ml
    left.push({ x: p.x + m.x * k, z: p.z + m.z * k })
    right.push({ x: p.x - m.x * k, z: p.z - m.z * k })
  })
  const world = (list: Point[]): Point[] => list.map((p) => toWorld(city, p))
  return { id: r.id, width: r.width, line: world(line), left: world(left), right: world(right), length }
}

/** How far a point is from a road's surface; 0 on it. */
export function distanceToRoad(r: PlannedRoad, x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i + 1 < r.line.length; i++) best = Math.min(best, distanceToSegment(r.line[i], r.line[i + 1], x, z))
  return Math.max(0, best - r.width / 2)
}

function planProps(b: CityBlueprint, districts: PlannedDistrict[], roads: PlannedRoad[]): PlannedProp[] {
  const swap = b.factionOverrides[b.faction]?.propSwap ?? {}
  const plots = districts.flatMap((d) => d.plots)
  const solids = plots.filter((p) => p.solid)
  const doors = plots.flatMap((p) => (p.doorway ? [p.doorway] : []))
  const flats = plots.filter((p) => PLOT_RULES[p.kind].solid === false && p.kind !== 'gateArch')
  // Everything is laid out as for `high`, and each tier keeps the first of each list: a lower tier only takes away.
  const all: { prop: PlannedProp; keep: boolean }[] = []

  const free = (x: number, z: number, r: number, host: PlannedPlot | null, road: PlannedRoad | null): boolean =>
    solids.every((p) => distanceToPolygon(p.body, x, z) >= r + (p === host ? PLAN.wallGap * 0.9 : PLAN.gap)) &&
    doors.every((d) => distanceToPolygon(d, x, z) >= r) &&
    roads.every((o) => distanceToRoad(o, x, z) >= r + (o === road ? 0 : 0.25)) &&
    all.every(({ prop: q }) => Math.hypot(q.x - x, q.z - z) >= r + q.radius + PLAN.gap)

  const put = (kind: PropKind, owner: string, p: Point, yaw: number, scale: number, keep: boolean): void => {
    const floor = flats.find((f) => distanceToPolygon(f.footprint, p.x, p.z) === 0)
    const y = b.origin.y + (floor ? floor.height : 0)
    all.push({ keep, prop: { kind, owner, x: p.x, y, z: p.z, yaw, scale, radius: PROP_RADIUS[kind] * scale } })
  }

  // Road lanterns first: they have the fewest places to stand. Every second one goes at `low`.
  for (const road of roads) {
    const every = b.roads.find((r) => r.id === road.id)?.lanternEvery ?? 0
    if (every <= 0) continue
    const r = PROP_RADIUS.lantern
    let n = 0
    for (let at = every / 2; at < road.length; at += every, n++) {
      const i = Math.min(road.line.length - 2, Math.round((at / road.length) * (road.line.length - 1)))
      const side = n % 2 === 0 ? road.left : road.right
      const mid = road.line[i]
      const k = 1 + (PLAN.verge * 2) / road.width
      const p = { x: mid.x + (side[i].x - mid.x) * k, z: mid.z + (side[i].z - mid.z) * k }
      if (free(p.x, p.z, r, null, road)) {
        put('lantern', road.id, p, Math.atan2(mid.x - p.x, mid.z - p.z), 1, b.density !== 'low' || n % 4 < 2)
      }
    }
  }

  for (const d of districts) {
    const mixes = b.districts.find((x) => x.id === d.id)?.props ?? []
    mixes.forEach((mix, m) => {
      const kind = swap[mix.kind] ?? mix.kind
      const rnd = makeRng(seedOf(b.seed, `${d.id}#${m}`))
      const hosts = d.plots.filter((p) => p.solid && p.kind !== 'arena' && p.kind !== 'monument')
      const keep = Math.ceil(mix.count * PLAN.propShare[b.density])
      let placed = 0
      for (let tries = 0; placed < mix.count && tries < mix.count * 40; tries++) {
        const scale = 0.92 + rnd() * 0.16
        const r = PROP_RADIUS[kind] * scale
        const [u, v, w, turn] = [rnd(), rnd(), rnd(), rnd()]
        let p: Point
        let yaw: number
        let host: PlannedPlot | null = null
        if (mix.place === 'wall' && hosts.length > 0) {
          // Along one of the host's walls, looking away from it.
          host = hosts[Math.floor(u * hosts.length)]
          const inset = PLOT_RULES[host.kind].inset
          const quarter = Math.floor(v * 4)
          const across = quarter % 2 === 0
          const out = (across ? host.depth : host.width) / 2 - inset + r + PLAN.wallGap
          const run = Math.max(0, (across ? host.width : host.depth) / 2 - inset - r)
          const f = { x: host.x, z: host.z, yaw: host.yaw + (quarter * Math.PI) / 2 }
          p = toWorld(f, { x: (w * 2 - 1) * run, z: out })
          yaw = f.yaw + (kind === 'crate' || kind === 'barrel' ? (turn - 0.5) * 0.5 : 0)
        } else {
          const hw = d.width / 2 - r - 0.4
          const hd = d.depth / 2 - r - 0.4
          if (mix.place === 'edge') {
            const quarter = Math.floor(u * 4)
            const across = quarter % 2 === 0
            const f = { x: d.x, z: d.z, yaw: d.yaw + (quarter * Math.PI) / 2 }
            p = toWorld(f, { x: (v * 2 - 1) * (across ? hw : hd), z: (across ? hd : hw) - w * 1.2 })
            yaw = f.yaw + Math.PI
          } else {
            p = toWorld(d, { x: (u * 2 - 1) * hw, z: (v * 2 - 1) * hd })
            yaw = turn * Math.PI * 2
          }
        }
        if (distanceToPolygon(d.area, p.x, p.z) > 0 || !free(p.x, p.z, r, host, null)) continue
        put(kind, d.id, p, yaw, scale, placed < keep)
        placed++
      }
    })
  }
  return all.filter((a) => a.keep).map((a) => a.prop)
}

/** The blueprint as its faction builds it: the faction's own slot laid over it. */
export function resolveBlueprint(b: CityBlueprint): CityBlueprint {
  return { ...b, districts: tweakDistricts(b.districts, b.factionOverrides[b.faction]?.districts) }
}

export function planCity(blueprint: CityBlueprint): CityPlan {
  const b = resolveBlueprint(blueprint)
  const city: Frame = b.origin
  const districts = b.districts.map((d) => planDistrict(city, b.origin.y, b.seed, d))
  const roads = b.roads.map((r) => planRoad(city, r))
  return {
    blueprintId: b.id,
    name: b.name,
    faction: b.faction,
    seed: b.seed,
    density: b.density,
    theme: themeFor(b.faction, b.factionOverrides[b.faction]?.theme),
    origin: { ...b.origin },
    ground: rect(city, b.ground.halfWidth * 2, b.ground.halfDepth * 2),
    districts,
    roads,
    props: planProps(b, districts, roads),
  }
}

/** Every reason this blueprint cannot be built, in plain words; an empty list if it can. */
export function validateBlueprint(blueprint: CityBlueprint): string[] {
  const b = resolveBlueprint(blueprint)
  const problems: string[] = []
  const say = (s: string): void => void problems.push(s)
  const ids = (what: string, list: readonly { id: string }[]): void => {
    const seen = new Set<string>()
    for (const { id } of list) {
      if (seen.has(id)) say(`two ${what} are called "${id}"`)
      seen.add(id)
    }
  }
  if (!Number.isInteger(b.seed)) say(`seed ${b.seed} is not a whole number`)
  ids('districts', b.districts)
  ids('roads', b.roads)
  const sound = (what: string, sizes: number[], places: number[]): void => {
    if (!sizes.every((n) => Number.isFinite(n) && n > 0)) say(`${what} needs sizes above 0`)
    if (!places.every(Number.isFinite)) say(`${what} has a place that is not a number`)
  }
  sound('the city', [b.ground.halfWidth, b.ground.halfDepth], [b.origin.x, b.origin.y, b.origin.z, b.origin.yaw])
  for (const d of b.districts) {
    ids(`plots in ${d.id}`, d.plots)
    sound(d.id, [d.width, d.depth], [d.x, d.z, d.yaw])
    for (const m of d.props) if (!Number.isInteger(m.count) || m.count < 0) say(`${d.id} asks for ${m.count} of ${m.kind}`)
    for (const p of d.plots) {
      const inset = PLOT_RULES[p.kind].inset
      sound(`${d.id}/${p.id}`, [p.width - inset * 2, p.depth - inset * 2, p.height], [p.x, p.z, p.yaw])
    }
  }
  for (const r of b.roads) {
    sound(r.id, [r.width], r.points.flatMap((p) => [p.x, p.z]))
    if (r.points.length < 2) say(`${r.id} needs two points or more`)
    if (r.points.some((p, i) => i > 0 && p.x === r.points[i - 1].x && p.z === r.points[i - 1].z)) say(`${r.id} has the same point twice in a row`)
    if (!Number.isFinite(r.lanternEvery) || (r.lanternEvery !== 0 && r.lanternEvery < 1)) say(`${r.id} has lanterns less than a metre apart`)
  }
  // Nothing below makes sense with a hole in the numbers.
  if (problems.length > 0) return problems

  // Judged where it was drawn, so that where the city stands on its map cannot round a touch into an overlap.
  const home: Frame = { x: 0, z: 0, yaw: 0 }
  const ground = rect(home, b.ground.halfWidth * 2, b.ground.halfDepth * 2)
  const districts = b.districts.map((d) => planDistrict(home, 0, b.seed, d))
  const roads = b.roads.map((r) => planRoad(home, r))
  const inside = (area: Polygon, poly: Polygon): boolean => poly.every((p) => distanceToPolygon(area, p.x, p.z) < 1e-6)
  districts.forEach((d, i) => {
    if (!inside(ground, d.area)) say(`${d.id} is not on the city's ground`)
    for (const o of districts.slice(i + 1)) if (polygonsOverlap(d.area, o.area)) say(`${d.id} overlaps ${o.id}`)
    for (const p of d.plots) if (!inside(d.area, p.footprint)) say(`${p.id} is not inside its district`)
  })
  const solids = districts.flatMap((d) => d.plots).filter((p) => p.solid)
  const others = districts.flatMap((d) => d.plots).filter((p) => !p.solid)
  solids.forEach((p, i) => {
    for (const o of solids.slice(i + 1)) if (polygonsOverlap(p.footprint, o.footprint)) say(`${p.id} overlaps ${o.id}`)
  })
  // A court may lie under a monument, but nothing else shares flat ground.
  others.forEach((p, i) => {
    for (const o of others.slice(i + 1)) if (polygonsOverlap(p.footprint, o.footprint)) say(`${p.id} overlaps ${o.id}`)
    if (p.kind === 'court') return
    for (const o of solids) if (polygonsOverlap(p.footprint, o.footprint)) say(`${p.id} overlaps ${o.id}`)
  })
  for (const r of roads) {
    if (!inside(ground, [...r.left, ...r.right])) say(`${r.id} leaves the city's ground`)
    for (const p of solids) if (roadCrosses(r, p.footprint)) say(`${r.id} runs through ${p.id}`)
  }
  return problems
}

function roadCrosses(r: PlannedRoad, poly: Polygon): boolean {
  for (let i = 0; i + 1 < r.line.length; i++) {
    if (polygonsOverlap([r.left[i], r.left[i + 1], r.right[i + 1], r.right[i]], poly)) return true
  }
  return false
}

/** A convex shape as upright boxes: one if it is square to the axes, else a stack of slices that hugs it. */
export function boxesFor(poly: Polygon): { minX: number; maxX: number; minZ: number; maxZ: number }[] {
  const b = boundsOf(poly)
  const square = poly.every(
    (p) =>
      (Math.abs(p.x - b.minX) < 1e-6 || Math.abs(p.x - b.maxX) < 1e-6) &&
      (Math.abs(p.z - b.minZ) < 1e-6 || Math.abs(p.z - b.maxZ) < 1e-6),
  )
  if (square) return [b]
  const n = Math.max(1, Math.ceil((b.maxZ - b.minZ) / PLAN.colliderSlice))
  const step = (b.maxZ - b.minZ) / n
  const out: { minX: number; maxX: number; minZ: number; maxZ: number }[] = []
  for (let i = 0; i < n; i++) {
    const lo = b.minZ + i * step
    const hi = lo + step
    const xs: number[] = []
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length]
      if (p.z >= lo && p.z <= hi) xs.push(p.x)
      for (const z of [lo, hi]) if (p.z < z !== q.z < z) xs.push(p.x + ((q.x - p.x) * (z - p.z)) / (q.z - p.z))
    })
    if (xs.length === 0) continue
    const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: lo, maxZ: hi }
    const last = out.at(-1)
    if (last && Math.abs(last.minX - box.minX) < 1e-6 && Math.abs(last.maxX - box.maxX) < 1e-6) last.maxZ = hi
    else out.push(box)
  }
  return out
}

/** What stops a walker, as world boxes. `skip` leaves out plots that bring their own. */
export function collectColliders(plan: CityPlan, skip?: ReadonlySet<string>): Aabb[] {
  const out: Aabb[] = []
  for (const p of plan.districts.flatMap((d) => d.plots)) {
    if (!p.solid || skip?.has(p.id)) continue
    for (const b of boxesFor(p.body)) out.push({ id: p.id, ...b, minY: p.y, maxY: p.y + p.height })
  }
  plan.props.forEach((p, i) => {
    out.push({
      id: `${p.owner}/${p.kind}-${i}`,
      minX: p.x - p.radius,
      maxX: p.x + p.radius,
      minY: p.y,
      maxY: p.y + PROP_HEIGHT[p.kind] * p.scale,
      minZ: p.z - p.radius,
      maxZ: p.z + p.radius,
    })
  })
  return out
}
