// Where the small things stand: the same site, faction and seed always give the same dressing. Pure: no DOM, no Three.
//
// Why nobody gets shut in: nothing solid stands on a path, and every new thing (or group) keeps `SCATTER.gap` to all that
// is solid already, but for the one front it leans on. So it never closes the way between two of them.
import { clamp, FACTION_IDS, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import {
  boundsOf, distanceToPolygon, distanceToSegment, inPolygon, inRect, polygonsOverlap, rectPolygon,
  type BaseLayout, type Point, type Polygon,
} from '../../layout/index.ts'
import { FACTION_PROPS, HEAD_ROOM, MICRO_PROPS, SPAN_INNER, VARIANTS, type MicroPropInfo } from './catalog.ts'
import { COURTYARD_GROUPS, groupBox } from './courtyardDressing.ts'
import type {
  AreaKind, DressingArea, DressingPath, DressingSite, LocalBox, MicroPlacement, MicroPropId, MicroSolid, ScatterOptions, SiteOffset,
} from './types.ts'

export const SCATTER = {
  density: 0.7,
  /** Free ground between two solid things; a walker is 1 m across. */
  gap: 1.3,
  /** Between a path's edge and the first thing beside it. */
  verge: 0.12,
  /** Between two lamps, bollards or poles along a street. */
  markerStep: 7,
  fillStep: 3.6,
  /** A yard's edge is tried every so many metres. */
  edgeStep: 3.2,
  /** Square metres of paving to one flat thing at full density. */
  flatEvery: 60,
  /** Streets a span may stand over. */
  spanMin: 2.8,
  spanMax: 7,
} as const

const TAU = Math.PI * 2
const mm = (v: number): number => Math.round(v * 1000) / 1000

/** A box in a prop's frame, turned and put where the prop is. Yaw is the game's: a prop's +z looks along it. */
function placedBox(b: LocalBox, p: { x: number; z: number; yaw: number }, kx = 1, k = 1): Point[] {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const x0 = b.x * kx * k, z0 = b.z * k, hw = b.hw * kx * k, hd = b.hd * k
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([dx, dz]) => {
    const x = x0 + dx, z = z0 + dz
    return { x: p.x + x * c + z * s, z: p.z - x * s + z * c }
  })
}

function polygonGap(a: Polygon, b: Polygon): number {
  if (polygonsOverlap(a, b)) return 0
  let best = Infinity
  for (const p of a) best = Math.min(best, distanceToPolygon(b, p.x, p.z))
  for (const p of b) best = Math.min(best, distanceToPolygon(a, p.x, p.z))
  return best
}

function pathGap(poly: Polygon, path: DressingPath): number {
  if (polygonsOverlap(poly, [path.start, path.end])) return -path.width / 2
  let best = Math.min(distanceToPolygon(poly, path.start.x, path.start.z), distanceToPolygon(poly, path.end.x, path.end.z))
  for (const p of poly) best = Math.min(best, distanceToSegment(path.start, path.end, p.x, p.z))
  return best - path.width / 2
}

/** The way through a street given only as an area: a strip down its long side. */
function lanesOf(site: DressingSite): DressingPath[] {
  const lanes = [...(site.paths ?? [])]
  for (const a of site.areas) {
    if (a.kind !== 'street') continue
    if (lanes.some((p) => inPolygon(a.area, (p.start.x + p.end.x) / 2, (p.start.z + p.end.z) / 2))) continue
    // Along the longest side, so a street that lies at an angle works too.
    let from = a.area[0], to = a.area[1], len = 0
    for (let i = 0; i < a.area.length; i++) {
      const p = a.area[i], q = a.area[(i + 1) % a.area.length]
      const l = Math.hypot(q.x - p.x, q.z - p.z)
      if (l > len + 1e-6) { len = l; from = p; to = q }
    }
    const ux = (to.x - from.x) / len, uz = (to.z - from.z) / len
    const along = a.area.map((p) => p.x * ux + p.z * uz)
    const across = a.area.map((p) => -p.x * uz + p.z * ux)
    const s0 = Math.min(...along), s1 = Math.max(...along), t0 = Math.min(...across), t1 = Math.max(...across)
    const t = (t0 + t1) / 2, across1 = t1 - t0
    const at = (s: number): Point => ({ x: s * ux - t * uz, z: s * uz + t * ux })
    const width = Math.max(Math.min(across1, 2), Math.min(across1 * 0.6, across1 - 2.4))
    lanes.push({ start: at(s0), end: at(s1), width })
  }
  return lanes
}

interface Spot {
  x: number
  z: number
  yaw: number
}

class Scatter {
  readonly out: MicroPlacement[] = []
  private readonly solids: Polygon[]
  /** Everything a placed prop covers, and how high it is. */
  private readonly covers: { area: Polygon; height: number; group: number }[] = []
  private readonly recent: { prop: MicroPropId; x: number; z: number }[] = []
  private groups = 0
  /** How often each set piece has been used, so a district does not repeat one while it has others. */
  private readonly used = new Map<string, number>()
  readonly lanes: DressingPath[]
  readonly rng: Rng
  private readonly site: DressingSite
  readonly faction: FactionId

  constructor(site: DressingSite, faction: FactionId, seed: number) {
    this.site = site
    this.faction = faction
    this.rng = makeRng(Math.imul(seed | 0, 2654435761) + FACTION_IDS.indexOf(faction) * 7919 + 35)
    this.solids = (site.solids ?? []).map((s) => s.area)
    this.lanes = lanesOf(site)
  }

  inSquare(p: Point): boolean {
    return this.site.areas.some((a) => a.kind !== 'street' && inPolygon(a.area, p.x, p.z))
  }

  between(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rng()
  }

  /** One of the faction's props with these roles, by its weight in this kind of place. */
  pick(roles: readonly string[], kind: AreaKind, notNear?: Point, not?: MicroPropId): MicroPropInfo | null {
    const list = FACTION_PROPS[this.faction].filter(
      (p) => roles.includes(p.role) && p.weight[kind] > 0 && p.id !== not
        && !(notNear && this.recent.some((r) => r.prop === p.id && Math.hypot(r.x - notNear.x, r.z - notNear.z) < 4.5)),
    )
    let left = this.rng() * list.reduce((n, p) => n + p.weight[kind], 0)
    for (const p of list) if ((left -= p.weight[kind]) <= 0) return p
    return list[list.length - 1] ?? null
  }

  /** Whether solid boxes may stand here. `within`: they stay inside this area. `leaning`: the front they may touch. */
  private free(boxes: readonly Polygon[], within?: Polygon, leaning?: Polygon): boolean {
    const { bounds, keepClear = [] } = this.site
    return boxes.every((b) =>
      (!bounds || b.every((p) => inRect(bounds, p.x, p.z)))
      && (!within || b.every((p) => inPolygon(within, p.x, p.z)))
      && this.lanes.every((l) => pathGap(b, l) >= SCATTER.verge - 1e-6)
      && this.solids.every((s) => (s === leaning ? !polygonsOverlap(b, s) : polygonGap(b, s) >= SCATTER.gap))
      && keepClear.every((k) => distanceToPolygon(b, k.x, k.z) >= k.radius))
  }

  /** Whether what a prop covers is clear of what others cover; low things may stand under high ones. */
  private coversFree(area: Polygon, info: MicroPropInfo, group: number): boolean {
    const overhead = info.role === 'canopy' || info.role === 'span'
    return this.covers.every((c) =>
      c.group === group
      || (overhead && c.height < HEAD_ROOM)
      || !polygonsOverlap(area, c.area))
      // Nothing overhead goes into a house.
      && (this.site.solids ?? []).every((s) => !polygonsOverlap(area, s.area))
  }

  private coverOf(info: MicroPropInfo, at: Spot, stretch: number, scale: number): Point[] {
    return placedBox({ x: 0, z: 0, hw: info.reach.hw, hd: info.reach.hd, h: 0 }, at, stretch, scale)
  }

  private add(info: MicroPropInfo, at: Spot, stretch: number, scale: number, group: number): void {
    this.covers.push({ area: this.coverOf(info, at, stretch, scale), height: info.role === 'canopy' ? 0 : info.height * scale, group })
    this.recent.push({ prop: info.id, x: at.x, z: at.z })
    this.out.push({
      prop: info.id,
      variant: Math.floor(this.rng() * VARIANTS),
      x: at.x, y: this.site.heightAt?.(at.x, at.z) ?? 0, z: at.z,
      yaw: at.yaw, stretch, scale, tone: this.between(0.9, 1.08),
    })
  }

  put(info: MicroPropInfo, at: Spot, o: { within?: Polygon; leaning?: Polygon; stretch?: number; scale?: number } = {}): boolean {
    const stretch = o.stretch ?? 1, scale = o.scale ?? 1
    const boxes = info.solids.map((b) => placedBox(b, at, stretch, scale))
    if (!this.free(boxes, o.within, o.leaning)) return false
    if (!this.coversFree(this.coverOf(info, at, stretch, scale), info, -1)) return false
    this.solids.push(...boxes)
    this.add(info, at, stretch, scale, -1)
    return true
  }

  /** Flat things lie anywhere on the paving, on paths too, but not under anything solid nor on each other. */
  putFlat(info: MicroPropInfo, at: Spot, scale: number, within?: Polygon): boolean {
    const cover = this.coverOf(info, at, 1, scale)
    const { bounds } = this.site
    if (within && !cover.every((p) => inPolygon(within, p.x, p.z))) return false
    if (bounds && !cover.every((p) => inRect(bounds, p.x, p.z))) return false
    if (this.solids.some((s) => polygonsOverlap(cover, s))) return false
    if (this.covers.some((c) => c.height < HEAD_ROOM && polygonsOverlap(cover, c.area))) return false
    // Lying flat, it has to have level ground.
    const h = this.site.heightAt
    if (h) {
      const y = h(at.x, at.z)
      if (cover.some((p) => Math.abs(h(p.x, p.z) - y) > 0.03)) return false
    }
    this.add(info, at, 1, scale, -1)
    return true
  }

  putGroup(kind: AreaKind, at: Spot, within: Polygon): boolean {
    const list = COURTYARD_GROUPS[this.faction].filter((g) => g.where.includes(kind))
    if (!list.length) return false
    const order = list.map((group) => ({ group, k: (this.used.get(group.id) ?? 0) + this.rng() })).sort((a, b) => a.k - b.k)
    const c = Math.cos(at.yaw), s = Math.sin(at.yaw)
    for (const { group } of order) {
      const box = groupBox(group)
      // `at` is the middle of the group's back.
      const dz = box.hd - box.z
      const spot = { x: at.x + dz * s, z: at.z + dz * c, yaw: at.yaw }
      const whole = placedBox(box, spot)
      if (!this.free([whole], within)) continue
      const id = this.groups
      const members = group.members.map((m) => ({
        info: MICRO_PROPS[m.prop],
        scale: m.scale ?? 1,
        at: { x: spot.x + m.x * c + m.z * s, z: spot.z - m.x * s + m.z * c, yaw: at.yaw + (m.yaw ?? 0) },
      }))
      if (!members.every((m) => m.info.role === 'flat' || this.coversFree(this.coverOf(m.info, m.at, 1, m.scale), m.info, id))) continue
      this.groups++
      this.used.set(group.id, (this.used.get(group.id) ?? 0) + 1)
      this.solids.push(whole)
      for (const m of members) {
        if (m.info.role === 'flat') this.putFlat(m.info, m.at, m.scale, within)
        else this.add(m.info, m.at, 1, m.scale, id)
      }
      return true
    }
    return false
  }
}

/** Even pairs down both sides, then whatever fits between them. */
function dressLane(s: Scatter, lane: DressingPath, density: number): void {
  const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z
  const len = Math.hypot(dx, dz)
  if (len < 3) return
  const ux = dx / len, uz = dz / len
  const yaw = Math.atan2(ux, uz)
  // `side` 1 or -1; the prop looks back at the lane.
  const beside = (t: number, side: number, info: MicroPropInfo): Spot => {
    const off = lane.width / 2 + SCATTER.verge + 0.03 + Math.max(...info.solids.map((b) => Math.abs(b.z) + b.hd))
    return { x: lane.start.x + ux * t + uz * off * side, z: lane.start.z + uz * t - ux * off * side, yaw: yaw - (side * Math.PI) / 2 }
  }

  const span = FACTION_PROPS[s.faction].find((p) => p.role === 'span')
  if (span && lane.width >= SCATTER.spanMin && lane.width <= SCATTER.spanMax && len >= 9 && s.rng() < 0.35 + density * 0.6) {
    const stretch = (lane.width + 0.42) / SPAN_INNER
    const t = len * s.between(0.42, 0.62)
    for (const nudge of [0, 1.5, -1.5, 3, -3]) {
      const at = t + nudge
      if (at > 1 && at < len - 1 && s.put(span, { x: lane.start.x + ux * at, z: lane.start.z + uz * at, yaw }, { stretch })) break
    }
  }

  // One kind of marker for the whole street, a second taking turns with it on long ones.
  const first = s.pick(['marker'], 'street')
  const second = s.pick(['marker'], 'street', undefined, first?.id)
  const step = SCATTER.markerStep / (0.6 + 0.4 * density)
  const count = density > 0 ? Math.max(1, Math.floor((len - 2) / step) + 1) : 0
  for (let i = 0; i < count; i++) {
    const info = i % 2 === 1 && count > 3 ? second : first
    if (!info) break
    const t = count === 1 ? len / 2 : 1 + ((len - 2) * i) / (count - 1)
    for (const side of [1, -1]) s.put(info, beside(t, side, info))
  }
  for (const side of [1, -1]) {
    for (let t = 1.5 + s.rng() * 2; t < len - 1; t += SCATTER.fillStep * s.between(0.8, 1.3)) {
      if (s.rng() > density) continue
      const at = { x: lane.start.x + ux * t, z: lane.start.z + uz * t }
      // Where a way crosses a square its sides are open floor: only the lamps go on there.
      if (s.inSquare(at)) continue
      const info = s.pick(['edge', 'clutter'], 'street', at)
      if (info) s.put(info, beside(t, side, info))
    }
  }
}

/** Groups in the corners and along the edges, single things between them, all looking in. */
function dressArea(s: Scatter, a: DressingArea, density: number): void {
  const b = boundsOf(a.area)
  const mid = { x: 0, z: 0 }
  for (const p of a.area) { mid.x += p.x / a.area.length; mid.z += p.z / a.area.length }
  const small = Math.min(b.maxX - b.minX, b.maxZ - b.minZ)
  if (small < 3) return

  const canopy = FACTION_PROPS[s.faction].find((p) => p.role === 'canopy' && p.weight[a.kind] > 0)
  if (canopy && small > 7) {
    const tries = density > 0 ? 10 : 0
    const want = density > 0.5 && small > 14 ? 2 : 1
    let done = 0
    for (let i = 0; i < tries && done < want; i++) {
      const at = { x: s.between(b.minX + 2.6, b.maxX - 2.6), z: s.between(b.minZ + 2.6, b.maxZ - 2.6), yaw: s.rng() * TAU }
      if (s.put(canopy, at, { within: a.area })) done++
    }
  }

  // Spots along the edge, each with its back to it. The seed says where the round begins.
  const spots: (Spot & { corner: boolean })[] = []
  a.area.forEach((p, i) => {
    const q = a.area[(i + 1) % a.area.length]
    const len = Math.hypot(q.x - p.x, q.z - p.z)
    if (len < 2) return
    const ux = (q.x - p.x) / len, uz = (q.z - p.z) / len
    const inward = (mid.x - p.x) * -uz + (mid.z - p.z) * ux > 0 ? 1 : -1
    const nx = -uz * inward, nz = ux * inward
    const n = Math.max(1, Math.round((len - 1) / SCATTER.edgeStep))
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * len + s.between(-0.4, 0.4)
      spots.push({ x: p.x + ux * t + nx * 0.2, z: p.z + uz * t + nz * 0.2, yaw: Math.atan2(nx, nz), corner: k === 0 || k === n - 1 })
    }
  })
  const start = Math.floor(s.rng() * spots.length)
  const round = spots.map((_, i) => spots[(start + i) % spots.length])
  const grouped = new Set<Spot>()
  const most = Math.round(density * (2 + spots.length / 6))
  let groups = 0
  // Corners first: that is where things get left. Then an odd one along a side.
  for (const corner of [true, false]) {
    for (const spot of round) {
      if (groups >= most || spot.corner !== corner || s.rng() < 0.25) continue
      if (s.putGroup(a.kind, spot, a.area)) { groups++; grouped.add(spot) }
    }
  }
  for (const spot of round) {
    if (grouped.has(spot) || s.rng() > density * 0.75) continue
    const info = s.pick(['marker', 'edge', 'clutter', 'feature'], a.kind, spot)
    if (!info) continue
    const hd = Math.max(...info.solids.map((x) => Math.abs(x.z) + x.hd))
    s.put(info, { x: spot.x + Math.sin(spot.yaw) * hd, z: spot.z + Math.cos(spot.yaw) * hd, yaw: spot.yaw }, { within: a.area })
  }
}

/** Clutter with its back to the fronts that allow it. */
function dressFronts(s: Scatter, site: DressingSite, density: number): void {
  for (const solid of site.solids ?? []) {
    if (!solid.lean) continue
    const mid = { x: 0, z: 0 }
    for (const p of solid.area) { mid.x += p.x / solid.area.length; mid.z += p.z / solid.area.length }
    solid.area.forEach((p, i) => {
      const q = solid.area[(i + 1) % solid.area.length]
      const len = Math.hypot(q.x - p.x, q.z - p.z)
      if (len < 2.5) return
      const ux = (q.x - p.x) / len, uz = (q.z - p.z) / len
      const out = (mid.x - p.x) * -uz + (mid.z - p.z) * ux > 0 ? -1 : 1
      const nx = -uz * out, nz = ux * out
      for (let t = 1.2; t < len - 1; t += SCATTER.fillStep * s.between(0.8, 1.4)) {
        if (s.rng() > density) continue
        const at = { x: p.x + ux * t, z: p.z + uz * t }
        const area = site.areas.find((a) => inPolygon(a.area, at.x + nx, at.z + nz))
        const info = area && s.pick(['clutter', 'edge'], area.kind, at)
        if (!info) continue
        const off = 0.06 + Math.max(...info.solids.map((b) => Math.abs(b.z) + b.hd))
        s.put(info, { x: at.x + nx * off, z: at.z + nz * off, yaw: Math.atan2(nx, nz) }, { leaning: solid.area })
      }
    })
  }
}

function dressPaving(s: Scatter, site: DressingSite, density: number): void {
  for (const a of site.areas) {
    const info = s.pick(['flat'], a.kind)
    if (!info) continue
    const b = boundsOf(a.area)
    const n = Math.round((((b.maxX - b.minX) * (b.maxZ - b.minZ)) / SCATTER.flatEvery) * density)
    for (let i = 0; i < n; i++) {
      const at = { x: s.between(b.minX, b.maxX), z: s.between(b.minZ, b.maxZ), yaw: 0 }
      place(s, info, at, a.area)
    }
  }
  // Paths that run over open ground between the areas.
  for (const l of s.lanes) {
    const len = Math.hypot(l.end.x - l.start.x, l.end.z - l.start.z)
    const info = s.pick(['flat'], 'street')
    if (!info || len < 2 || l.width < 2) continue
    const ux = (l.end.x - l.start.x) / len, uz = (l.end.z - l.start.z) / len
    const strip = rectPolygon({ minX: -l.width / 2, maxX: l.width / 2, minZ: 0, maxZ: len })
      .map((p) => ({ x: l.start.x + ux * p.z + uz * p.x, z: l.start.z + uz * p.z - ux * p.x }))
    const n = Math.round(((l.width * len) / SCATTER.flatEvery) * density)
    for (let i = 0; i < n; i++) {
      const t = s.between(1, len - 1), w = s.between(-0.5, 0.5) * l.width
      place(s, info, { x: l.start.x + ux * t + uz * w, z: l.start.z + uz * t - ux * w, yaw: Math.atan2(ux, uz) }, strip)
    }
  }

  function place(sc: Scatter, info: MicroPropInfo, at: Spot, within: Polygon): void {
    // Ironwork is laid square to the paving; water lies as it likes.
    const yaw = info.id === 'iron-grate' ? at.yaw + (sc.rng() < 0.5 ? 0 : Math.PI / 2) : sc.rng() * TAU
    sc.putFlat(info, { x: at.x, z: at.z, yaw }, info.id === 'iron-grate' ? 1 : sc.between(0.65, 1.1), within)
  }
}

/** Where a point of a district is once the district is put at `offset`. */
export function offsetPoint(p: Point, o: SiteOffset = {}): Point {
  const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0)
  return { x: (o.x ?? 0) + p.x * c + p.z * s, z: (o.z ?? 0) - p.x * s + p.z * c }
}

/** Dress one district: streets, squares, yards, fronts and paving. */
export function scatterMicroDetails(site: DressingSite, options: ScatterOptions): MicroPlacement[] {
  const density = clamp(options.density ?? SCATTER.density, 0, 1)
  const s = new Scatter(site, options.faction, options.seed)
  if (density > 0) {
    for (const lane of s.lanes) dressLane(s, lane, density)
    for (const a of site.areas) if (a.kind !== 'street') dressArea(s, a, density)
    dressFronts(s, site, density)
    dressPaving(s, site, density)
  }
  const o = options.offset ?? {}
  return s.out.map((p) => {
    const at = offsetPoint(p, o)
    let yaw = (p.yaw + (o.yaw ?? 0)) % TAU
    if (yaw < 0) yaw += TAU
    return { ...p, x: mm(at.x), y: mm(p.y + (o.y ?? 0)), z: mm(at.z), yaw, stretch: mm(p.stretch), tone: mm(p.tone) }
  })
}

/** A seed for one of a city's districts: `index` is its place in the city, so copies of one stamp differ. */
export function districtSeed(citySeed: number, index: number): number {
  return (Math.imul(citySeed | 0, 73856093) ^ Math.imul(index + 1, 19349663)) >>> 0
}

export interface PlacedDistrict {
  site: DressingSite
  offset?: SiteOffset
  density?: number
}

/** Dress every district of a city in one go; one drawn set then holds them all. */
export function scatterDistricts(
  districts: readonly PlacedDistrict[], options: { faction: FactionId; seed: number; density?: number },
): MicroPlacement[] {
  return districts.flatMap((d, i) => scatterMicroDetails(d.site, {
    faction: options.faction, seed: districtSeed(options.seed, i), density: d.density ?? options.density, offset: d.offset,
  }))
}

/** What a walker bumps into, in the placements' own frame. */
export function microSolids(placements: readonly MicroPlacement[]): MicroSolid[] {
  return placements.flatMap((p, i) => MICRO_PROPS[p.prop].solids.map((b, k) => ({
    id: `micro-${i}-${k}`, area: placedBox(b, p, p.stretch, p.scale), height: mm(b.h * p.scale),
  })))
}

/** The starter base's plan, ready to dress. */
export function siteFromLayout(layout: BaseLayout): DressingSite {
  const kind = (id: string): AreaKind => (id === 'marketplace' ? 'market' : id === 'spawn-plaza' || id === 'war-gate' ? 'plaza' : 'courtyard')
  return {
    // The Arena keeps its ring clear, and the training ground is left to its soldiers.
    areas: layout.zones.filter((z) => z.id !== 'arena' && z.id !== 'training-ground').map((z) => ({ id: z.id, kind: kind(z.id), area: z.area })),
    paths: layout.paths,
    solids: [
      ...layout.solids.map((s) => ({ area: s.area, lean: s.id === 'smithy' || s.id === 'keep' })),
      ...layout.walls.segments.map((s) => ({ area: s.area })),
      // Zones that are not dressed: streets may be lined up to them, not into them.
      ...layout.zones.filter((z) => z.id === 'arena' || z.id === 'training-ground').map((z) => ({ area: z.area })),
    ],
    keepClear: [
      { x: layout.spawn.x, z: layout.spawn.z, radius: 3 },
      ...layout.npcs.map((n) => ({ x: n.x, z: n.z, radius: 1.2 })),
      ...layout.interactions.map((n) => ({ x: n.x, z: n.z, radius: 1.8 })),
    ],
    bounds: layout.walls.inner,
  }
}
