// Where everything lies and how high it is, as plain numbers. Pure: no DOM, no Three. Metres; yaw 0 looks along +z.
import { clamp, type FactionId } from '../../core/index.ts'
import { boundsOf, starterBaseLayout, type BaseLayout, type Polygon } from '../../layout/index.ts'
import { mix } from './noise.ts'
import type { ChannelKind } from './theme.ts'

/** Something here that stops a walker (same shape as the layout's `Solid`, without its zone). */
export interface GroundSolid {
  id: string
  area: Polygon
  height: number
}

// ---------- road ----------

export const ROAD = {
  curb: 0.24,
  curbTop: 0.13,
  gutter: 0.36,
  gutterY: 0.016,
  shoulder: 0.045,
  /** how much the middle stands over the edges, per metre of half width */
  camber: 0.022,
  grateEvery: 8,
} as const

export interface RoadGap {
  side: -1 | 1
  from: number
  to: number
}

/** The road's surface `x` from its middle; `width` counts both curbs. */
export function roadHeight(x: number, width: number): number {
  const half = width / 2
  const ax = Math.abs(x)
  if (ax > half) return 0
  const inner = half - ROAD.curb
  if (ax >= inner) return ROAD.curbTop
  const lane = inner - ROAD.gutter
  if (ax >= lane) return ROAD.gutterY
  const t = ax / lane
  return ROAD.shoulder + ROAD.camber * lane * (1 - t * t)
}

// ---------- plaza ----------

export const PLAZA = { rise: 0.14, tread: 0.36, rail: 0.72, railWidth: 0.34, flightLeast: 0.18 } as const

/** A flight of steps: the way it looks (yaw) and half the angle it takes. */
export interface PlazaOpening {
  yaw: number
  half: number
}

export interface PlazaPlan {
  /** to the foot of the steps */
  radius: number
  /** of the raised floor */
  floor: number
  medallion: number
  steps: number
  openings: readonly PlazaOpening[]
  balustrade: boolean
}

export function plazaPlan(o: { radius?: number; steps?: number; medallion?: number; openings?: readonly PlazaOpening[]; balustrade?: boolean } = {}): PlazaPlan {
  const radius = Math.max(4, o.radius ?? 9.5)
  const steps = clamp(Math.round(o.steps ?? 3), 0, 6)
  const floor = radius - Math.max(0, steps - 1) * PLAZA.tread
  const openings = o.openings ?? [0, 1, 2, 3].map((i) => ({ yaw: (i * Math.PI) / 2, half: 0.36 }))
  return { radius, floor, steps, openings, medallion: Math.min(o.medallion ?? floor * 0.47, floor - 1.6), balustrade: o.balustrade ?? true }
}

export const angleOff = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b))

/** The plaza's height at a spot from its middle; the steps count as a slope, so nobody hops. */
export function plazaHeight(p: PlazaPlan, x: number, z: number): number {
  const r = Math.hypot(x, z)
  const top = p.steps * PLAZA.rise
  if (r <= p.floor) return top
  if (r >= p.radius || p.steps === 0) return 0
  const yaw = Math.atan2(x, z)
  if (!p.openings.some((o) => Math.abs(angleOff(yaw, o.yaw)) <= o.half)) return 0
  return top * (1 - (r - p.floor) / (p.radius - p.floor))
}

/** Flights that touch, or leave less than `least` radians of edge between them, made into one. */
export function joinOpenings(openings: readonly PlazaOpening[], least: number): PlazaOpening[] {
  const out = openings.map((o) => ({ ...o }))
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i]
      const b = out[j]
      const off = angleOff(b.yaw, a.yaw)
      if (Math.abs(off) - a.half - b.half >= least) continue
      const from = Math.min(-a.half, off - b.half)
      const to = Math.max(a.half, off + b.half)
      out[i] = { yaw: a.yaw + (from + to) / 2, half: Math.min(Math.PI, (to - from) / 2) }
      out.splice(j, 1)
      // it is wider now: look at all of them again
      i = -1
      break
    }
  }
  return out
}

/** The stretches of the edge between the flights, as [from, to] yaws with to > from. */
export function plazaRuns(p: PlazaPlan): [number, number][] {
  if (p.openings.length === 0) return [[0, Math.PI * 2]]
  const cuts = p.openings
    .map((o) => [o.yaw - o.half, o.yaw + o.half] as [number, number])
    .map(([a, b]) => {
      const k = Math.floor(a / (Math.PI * 2)) * Math.PI * 2
      return [a - k, b - k] as [number, number]
    })
    .sort((a, b) => a[0] - b[0])
  const runs: [number, number][] = []
  let end = cuts[0][1]
  for (let i = 1; i <= cuts.length; i++) {
    const next = i < cuts.length ? cuts[i] : ([cuts[0][0] + Math.PI * 2, 0] as [number, number])
    if (next[0] - end > 0.04) runs.push([end, next[0]])
    if (i < cuts.length) end = Math.max(end, next[1])
  }
  return runs
}

export function plazaSolids(p: PlazaPlan): GroundSolid[] {
  if (!p.balustrade) return []
  const out: GroundSolid[] = []
  const r0 = p.floor - PLAZA.railWidth - 0.06
  const r1 = p.floor
  plazaRuns(p).forEach(([a, b], n) => {
    const parts = Math.max(1, Math.ceil((b - a) / 0.25))
    for (let i = 0; i < parts; i++) {
      const a0 = mix(a, b, i / parts)
      const a1 = mix(a, b, (i + 1) / parts)
      const at = (r: number, q: number): { x: number; z: number } => ({ x: Math.sin(q) * r, z: Math.cos(q) * r })
      out.push({ id: `balustrade-${n + 1}-${i + 1}`, area: [at(r0, a0), at(r1, a0), at(r1, a1), at(r0, a1)], height: p.steps * PLAZA.rise + PLAZA.rail })
    }
  })
  return out
}

// ---------- canal ----------

export const CANAL = { width: 2, depth: 0.85, coping: 0.5, copingTop: 0.16 } as const

export interface CanalPlan {
  kind: ChannelKind
  length: number
  /** of the channel itself, between its walls */
  width: number
  depth: number
  /** level stretches it falls through, from -z to +z, and how much each is lower than the last */
  terraces: number
  drop: number
}

export function canalPlan(kind: ChannelKind, o: { length?: number; width?: number; depth?: number } = {}): CanalPlan {
  const length = Math.max(2, o.length ?? 16)
  const depth = o.depth ?? CANAL.depth
  const every = kind === 'stream' ? 8 : kind === 'mist' ? 5 : 1e9
  const terraces = Math.max(1, Math.round(length / every))
  return { kind, length, width: o.width ?? CANAL.width, depth, terraces, drop: terraces > 1 ? Math.min(0.14, (depth * 0.45) / (terraces - 1)) : 0 }
}

/** The whole canal's width with its copings. */
export const canalSpan = (width: number = CANAL.width): number => width + CANAL.coping * 2

export const canalTerrace = (p: CanalPlan, z: number): number => clamp(Math.floor(((z + p.length / 2) / p.length) * p.terraces), 0, p.terraces - 1)
export const canalBed = (p: CanalPlan, terrace: number): number => -p.depth + (p.terraces - 1 - terrace) * p.drop

/** How high the channel's surface lies over its bed. */
export const FILL: Readonly<Record<ChannelKind, number>> = { water: 0.5, stream: 0.26, magma: 0.36, mist: 0.3 }

export function canalHeight(p: CanalPlan, x: number, z: number): number {
  const ax = Math.abs(x)
  if (Math.abs(z) > p.length / 2 || ax > canalSpan(p.width) / 2) return 0
  return ax >= p.width / 2 ? CANAL.copingTop : canalBed(p, canalTerrace(p, z))
}

// ---------- bridge ----------

export const BRIDGE = { run: 0.55, rise: 0.5, parapet: 0.5, parapetWidth: 0.26 } as const

/** Runs along z over a canal that lies along x; `width` is across the deck, parapets included. */
export interface BridgePlan {
  span: number
  width: number
  rise: number
  /** the opening under it */
  water: number
}

export function bridgePlan(o: { water?: number; width?: number; rise?: number } = {}): BridgePlan {
  const water = o.water ?? CANAL.width
  return { water, width: o.width ?? 4, rise: o.rise ?? BRIDGE.rise, span: canalSpan(water) + BRIDGE.run * 2 }
}

const FOOT = 0.05
export function bridgeHeight(p: BridgePlan, x: number, z: number): number {
  const t = (2 * z) / p.span
  if (Math.abs(t) > 1 || Math.abs(x) > p.width / 2) return 0
  return FOOT + (p.rise - FOOT) * (1 - t * t)
}

export function bridgeSolids(p: BridgePlan): GroundSolid[] {
  return ([-1, 1] as const).map((s) => {
    const a = s * (p.width / 2 - BRIDGE.parapetWidth)
    const b = (s * p.width) / 2
    const z = p.span / 2
    return { id: s < 0 ? 'parapet-left' : 'parapet-right', height: p.rise + BRIDGE.parapet, area: [{ x: a, z: -z }, { x: b, z: -z }, { x: b, z }, { x: a, z }] }
  })
}

// ---------- the whole city ----------

/** Where a piece stands: its own frame turned by `yaw`, then moved. */
export interface Place {
  x: number
  z: number
  yaw: number
}

export interface CityRoad extends Place {
  id: string
  length: number
  width: number
  gaps: RoadGap[]
}

export interface CityGroundPlan {
  half: { x: number; z: number }
  plaza: PlazaPlan & Place
  roads: CityRoad[]
  canals: (CanalPlan & Place & { clear: [number, number][] })[]
  bridges: (BridgePlan & Place)[]
}

export interface CityPlanOptions {
  /** the base to dress; the faction's own starter base for the seed if left out */
  layout?: BaseLayout
  /** how high the plaza stands (steps of 14 cm); 0 keeps it level with the ground */
  plazaSteps?: number
  /** x of the canals, which run the city's length; [] for none. The default lies between the plaza and the side zones. */
  canalsAt?: readonly number[]
}

/** A spot of the city in a piece's own frame. */
export function toLocal(p: Place, x: number, z: number): [number, number] {
  const dx = x - p.x
  const dz = z - p.z
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  return [dx * c - dz * s, dx * s + dz * c]
}

export function toWorld(p: Place, x: number, z: number): [number, number] {
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  return [p.x + x * c + z * s, p.z - x * s + z * c]
}

/**
 * Roads on the layout's paths, the plaza on its spawn plaza, and two canals bridged where streets cross. The avenue runs
 * on to the gate and the Citadel's door.
 */
export function cityGroundPlan(faction: FactionId, seed: number, channel: ChannelKind, o: CityPlanOptions = {}): CityGroundPlan {
  const base = o.layout ?? starterBaseLayout(faction, seed)
  const { inner } = base.walls
  const spawn = base.zones.find((z) => z.id === 'spawn-plaza')
  if (!spawn) throw new Error('The layout has no spawn plaza')
  const { x: px, z: pz } = spawn.centre
  const radius = ((spawn.bounds.maxX - spawn.bounds.minX) / 2) * 0.95

  const zoneEdge = (id: string): { minX: number; maxX: number } | undefined => base.zones.find((z) => z.id === id)?.bounds
  const sides = ['marketplace', 'workshop', 'training-ground', 'arena'].map(zoneEdge).filter((b) => b !== undefined)
  const near = Math.min(...sides.map((b) => (b.minX > 0 ? b.minX : -b.maxX)))
  const room = near - (radius + Math.abs(px))
  const mid = radius + Math.abs(px) + room / 2
  // a narrow city gets a narrower channel, a cramped one none
  const width = Math.min(CANAL.width, room - CANAL.coping * 2 - 0.5)
  const canalsAt = o.canalsAt ?? (width >= 1 ? [-mid, mid] : [])
  const channelWidth = Math.max(1, Number.isFinite(width) ? width : CANAL.width)
  const canals: CityGroundPlan['canals'] = canalsAt.map((x) => ({
    ...canalPlan(channel, { length: inner.maxZ - inner.minZ - 2, width: channelWidth }),
    x,
    z: (inner.minZ + inner.maxZ) / 2,
    yaw: 0,
    clear: [],
  }))

  const roads: CityRoad[] = []
  const bridges: CityGroundPlan['bridges'] = []
  const openings: PlazaOpening[] = []
  const avenue = base.paths.filter((p) => Math.abs(p.start.x - p.end.x) < 0.01)
  const streets = base.paths.filter((p) => Math.abs(p.start.z - p.end.z) < 0.01)
  const avenueWidth = Math.max(0, ...avenue.map((p) => p.width))

  /** The flight a road needs that meets the plaza `at` off its middle, going along `dir`. */
  const open = (dir: number, at: number, w: number): void => {
    // a road that comes in aslant takes another slice of the rail than of the lowest step: leave both open
    const rail = plazaPlan({ radius, steps: o.plazaSteps }).floor - PLAZA.railWidth - 0.1
    const reach = (d: number, r: number): number => Math.asin(clamp(d / r, -0.98, 0.98))
    const a = dir + Math.min(reach(at - w / 2, radius), reach(at - w / 2, rail))
    const b = dir + Math.max(reach(at + w / 2, radius), reach(at + w / 2, rail))
    openings.push({ yaw: (a + b) / 2, half: Math.max(PLAZA.flightLeast, (b - a) / 2 + 0.04) })
  }

  for (const p of avenue) {
    const way = Math.sign(p.end.z - p.start.z) || 1
    let end = p.end.z
    if (p.to === 'war-gate') end = inner.maxZ
    const door = base.interactions.find((q) => q.id === 'citadel-door')
    if (p.to === 'citadel' && door) end = door.z - 0.6
    // it starts a little way in, under the plaza's edge
    const from = pz + way * (radius - 0.8)
    open(way > 0 ? 0 : Math.PI, 0, p.width)
    const road: CityRoad = { id: p.id, x: p.start.x, z: (from + end) / 2, yaw: 0, length: Math.abs(end - from), width: p.width, gaps: [] }
    for (const s of streets) {
      const at = s.start.z - road.z
      if (Math.abs(at) < road.length / 2) road.gaps.push({ side: s.end.x > s.start.x ? 1 : -1, from: at - s.width / 2 + ROAD.curb, to: at + s.width / 2 - ROAD.curb })
    }
    roads.push(road)
  }

  for (const s of streets) {
    const side = Math.sign(s.end.x - s.start.x) || 1
    const off = s.start.z - pz
    const meets = Math.abs(off) - s.width / 2 < radius
    let from = avenueWidth / 2 - ROAD.curb
    if (meets) {
      // where the road's inner corner is still under the plaza
      from = Math.max(from, Math.sqrt(Math.max(0, radius * radius - (Math.abs(off) + s.width / 2) ** 2)) - 0.5)
      open((side * Math.PI) / 2, -side * off, s.width)
    }
    const end = Math.abs(s.end.x)
    let start = from
    const stretch = (a: number, b: number, part: number): void => {
      if (b - a < 0.3) return
      roads.push({ id: `${s.id}-${part}`, x: side * ((a + b) / 2), z: s.start.z, yaw: Math.PI / 2, length: b - a, width: s.width, gaps: [] })
    }
    let part = 1
    for (const c of [...canals].filter((c) => Math.sign(c.x) === side && Math.abs(c.x) < end).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))) {
      const b = bridgePlan({ water: c.width, width: s.width })
      bridges.push({ ...b, x: c.x, z: s.start.z, yaw: Math.PI / 2 })
      c.clear.push([s.start.z - c.z - s.width / 2 - 0.3, s.start.z - c.z + s.width / 2 + 0.3])
      stretch(start, Math.abs(c.x) - b.span / 2, part++)
      start = Math.abs(c.x) + b.span / 2
    }
    stretch(start, end, part)
  }

  return {
    half: { x: (inner.maxX - inner.minX) / 2, z: (inner.maxZ - inner.minZ) / 2 },
    plaza: { ...plazaPlan({ radius, steps: o.plazaSteps, openings: joinOpenings(openings, 0.9 / radius) }), x: px, z: pz, yaw: 0 },
    roads,
    canals,
    bridges,
  }
}

/** The ground's height anywhere in the city: what a walker stands on. */
export function cityHeight(p: CityGroundPlan, x: number, z: number): number {
  for (const b of p.bridges) {
    const h = bridgeHeight(b, ...toLocal(b, x, z))
    if (h > 0) return h
  }
  const plaza = plazaHeight(p.plaza, x - p.plaza.x, z - p.plaza.z)
  if (plaza > 0) return plaza
  for (const c of p.canals) {
    const h = canalHeight(c, ...toLocal(c, x, z))
    if (h !== 0) return h
  }
  let best = 0
  for (const r of p.roads) {
    const [lx, lz] = toLocal(r, x, z)
    if (Math.abs(lz) > r.length / 2) continue
    // a side street's mouth is a gap in the curb
    if (r.gaps.some((g) => Math.sign(lx) === g.side && lz > g.from && lz < g.to) && Math.abs(lx) > r.width / 2 - ROAD.curb) continue
    best = Math.max(best, roadHeight(lx, r.width))
  }
  return best
}

const moved = (p: Place, id: string, s: GroundSolid): GroundSolid => ({
  id: `${id}-${s.id}`,
  height: s.height,
  area: s.area.map((q) => {
    const [x, z] = toWorld(p, q.x, q.z)
    return { x, z }
  }),
})

/** Everything in the city's ground a walker cannot cross: balustrades, parapets, and the canals but for their bridges. */
export function citySolids(p: CityGroundPlan): GroundSolid[] {
  const out = plazaSolids(p.plaza).map((s) => moved(p.plaza, 'plaza', s))
  p.bridges.forEach((b, i) => out.push(...bridgeSolids(b).map((s) => moved(b, `bridge-${i + 1}`, s))))
  p.canals.forEach((c, i) => {
    const half = canalSpan(c.width) / 2
    // the banks stop at each deck's own edge
    const cuts = c.clear.map(([a, b]) => [a + 0.3, b - 0.3]).sort((a, b) => a[0] - b[0])
    let z = -c.length / 2
    ;[...cuts, [c.length / 2, 0]].forEach(([a, b], k) => {
      if (a - z > 0.05) out.push(moved(c, `canal-${i + 1}`, { id: `bank-${k + 1}`, height: CANAL.copingTop, area: [{ x: -half, z }, { x: half, z }, { x: half, z: a }, { x: -half, z: a }] }))
      z = b
    })
  })
  return out
}

/** The box round a solid. */
export const solidBounds = (s: GroundSolid): ReturnType<typeof boundsOf> => boundsOf(s.area)
