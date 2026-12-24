// The outer ring: which district stands where round a walled city, at each tier. Pure.
//
// Two streets run past the city on every side and carry on to the ring's edge, so the plan is a grid of nine: the city in
// the middle, four sides, four corners. A district keeps its place for good; a higher tier only adds more.
import { FACTION_IDS, clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import type { Point, Rect } from '../../layout/index.ts'
import { DEFAULT_DENSITY, DISTRICT_DEPTH, DISTRICT_INFO, Planner, planDistrictStamp } from './plan.ts'
import { fullOffset, joinOffsets, rectArea, type Offset } from './place.ts'
import type { DistrictPlan, DistrictStampKind, GroundPatch, OuterTier, StampItem, StampOffset } from './types.ts'

export const RING = {
  /** Half the side of the city inside: the starter base's walls end 43 m out. */
  coreHalf: 46,
  leastCoreHalf: 44,
  road: 10,
  /** Footpath between two districts. */
  gap: 4,
  outerRoad: 8,
} as const

export interface OuterRingConfig {
  faction: FactionId
  seed: number
  tier: OuterTier
  /** Half the side of the square the city itself takes up, walls included. */
  coreHalf?: number
  density?: number
  /** The whole ring left for right; without it the seed mirrors single districts only. */
  mirror?: boolean
  offset?: StampOffset
}

export interface RingSlot {
  id: string
  kind: DistrictStampKind
  /** The tier it opens at. */
  unlock: OuterTier
  place: 'side' | 'flank' | 'corner'
  plan: DistrictPlan
}

export interface OuterRingPlan {
  faction: FactionId
  seed: number
  tier: OuterTier
  coreHalf: number
  /** Half the side of everything, outer road included. */
  outerHalf: number
  offset: Offset
  /** Every place in the ring, open or not. */
  slots: readonly RingSlot[]
  /** The ones open at this tier. */
  open: readonly RingSlot[]
  /** Streets and verges, in the ring's own frame, and what stands along them on each of the four sides. */
  patches: readonly GroundPatch[]
  street: readonly (readonly StampItem[])[]
}

interface Place {
  id: string
  kind: DistrictStampKind
  unlock: OuterTier
  place: RingSlot['place']
  offset: Offset
}

/** Sides: 0 front (+z), 1 right (+x), 2 back, 3 left. A district on side k looks back at the city. */
const sideYaw = (side: number): number => (side * Math.PI) / 2

function sidePoint(side: number, along: number, out: number): Point {
  const s = Math.round(Math.sin(sideYaw(side)))
  const c = Math.round(Math.cos(sideYaw(side)))
  return { x: along * c + out * s, z: out * c - along * s }
}

const FLANKS: readonly DistrictStampKind[] = ['residential-quarter', 'artisan-alley', 'canal-terrace']

function choosePlaces(rnd: Rng, coreHalf: number): Place[] {
  const { road, gap } = RING
  const mid = coreHalf + road + DISTRICT_DEPTH / 2
  const water = rnd() < 0.5 ? 1 : 3
  const centre = (side: number): DistrictStampKind =>
    side === 0 ? 'parade-ground' : side === 2 ? 'residential-quarter' : side === water ? 'canal-terrace' : 'monument-square'
  const out: Place[] = []
  const add = (id: string, kind: DistrictStampKind, unlock: number, place: Place['place'], p: Point, yaw: number): void => {
    out.push({ id, kind, unlock: Math.max(unlock, DISTRICT_INFO[kind].unlock) as OuterTier, place, offset: { x: p.x, y: 0, z: p.z, yaw } })
  }
  for (let side = 0; side < 4; side++) {
    const kind = centre(side)
    add(`side-${side}`, kind, 2, 'side', sidePoint(side, 0, mid), sideYaw(side) + Math.PI)
    // Flanks: as many as fit between the middle one and the street.
    for (const way of [-1, 1]) {
      let at = DISTRICT_INFO[kind].width / 2 + gap
      let before: DistrictStampKind = kind
      for (let n = 0; ; n++) {
        const room = coreHalf - at
        const fits = FLANKS.filter((k) => DISTRICT_INFO[k].width <= room)
        if (!fits.length) break
        const fresh = fits.filter((k) => k !== before)
        const list = fresh.length ? fresh : fits
        const next = list[Math.floor(rnd() * list.length)]
        const w = DISTRICT_INFO[next].width
        add(`flank-${side}-${way > 0 ? 'r' : 'l'}${n}`, next, 2 + ((n + side + (way > 0 ? 1 : 0)) % 4), 'flank', sidePoint(side, way * (at + w / 2), mid), sideYaw(side) + Math.PI)
        at += w + gap
        before = next
      }
    }
  }
  // Corners look at the street that runs past them, toward the front or back avenue.
  const corners: [DistrictStampKind, number][] = [['residential-quarter', 2], ['artisan-alley', 3], ['residential-quarter', 4], ['canal-terrace', 4]]
  for (let i = corners.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[corners[i], corners[j]] = [corners[j], corners[i]]
  }
  ;[[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([sx, sz], i) => {
    const inset = coreHalf + road
    // The district's width runs along z here, its front edge lies on the street.
    const wide = DISTRICT_INFO[corners[i][0]].width
    add(`corner-${i}`, corners[i][0], corners[i][1], 'corner', { x: sx * mid, z: sz * (inset + wide / 2) }, (-sx * Math.PI) / 2)
  })
  return out
}

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({ minX, maxX, minZ, maxZ })

/** Where every district of a ring stands at a tier. Same config, same ring; tier 1 has none. */
export function planOuterCityRing(config: OuterRingConfig): OuterRingPlan {
  const { faction, tier } = config
  if (!FACTION_IDS.includes(faction)) throw new Error(`no such faction: ${faction}`)
  const seed = Math.trunc(config.seed)
  const R = config.coreHalf ?? RING.coreHalf
  if (!(R >= RING.leastCoreHalf)) throw new Error(`coreHalf must be at least ${RING.leastCoreHalf}`)
  const density = config.density ?? DEFAULT_DENSITY
  const offset = fullOffset(config.offset)
  const rnd = makeRng(Math.imul(seed, 0x9e3779b1) + FACTION_IDS.indexOf(faction))
  const H = R + RING.road
  const edge = H + DISTRICT_DEPTH
  const outerHalf = edge + RING.outerRoad
  const flip = config.mirror ? -1 : 1

  const places = choosePlaces(rnd, R)
  const slots: RingSlot[] = places.map((s, i) => {
    const own: Offset = { x: s.offset.x * flip, y: 0, z: s.offset.z, yaw: s.offset.yaw * flip }
    const plan = planDistrictStamp(s.kind, {
      faction,
      seed: Math.imul(seed + 1, 7349) + i * 131,
      mirror: rnd() < 0.5,
      density: clamp(density + (rnd() - 0.5) * 0.2, 0, 1),
      offset: joinOffsets(offset, own),
    })
    return { id: s.id, kind: s.kind, unlock: s.unlock, place: s.place, plan }
  })

  // Streets. Later patches lie over earlier ones, districts are cut out of them all when they are drawn.
  const whole = (surface: GroundPatch['surface'], r: Rect): GroundPatch => ({ ...r, y: 0, surface })
  const patches: GroundPatch[] = [whole('cobble', rect(-outerHalf, outerHalf, -outerHalf, outerHalf))]
  for (const [a, b] of [[-edge, -H], [-R, R], [H, edge]]) for (const [c, d] of [[-edge, -H], [-R, R], [H, edge]]) patches.push(whole('lawn', rect(a, b, c, d)))
  for (const s of slots) {
    // A paved apron round every plot, so that footpaths join it to the streets.
    const area = rectArea({ ...localOffset(s, places, flip) }, rect(-s.plan.width / 2 - RING.gap / 2, s.plan.width / 2 + RING.gap / 2, -DISTRICT_DEPTH / 2, DISTRICT_DEPTH / 2))
    patches.push(whole('paving', bounds(area)))
  }
  for (const s of slots) {
    if (s.unlock <= tier) continue
    const area = rectArea(localOffset(s, places, flip), rect(-s.plan.width / 2 + 0.5, s.plan.width / 2 - 0.5, -DISTRICT_DEPTH / 2 + 0.5, DISTRICT_DEPTH / 2 - 0.5))
    patches.push(whole('lawn', bounds(area)))
  }

  // Lamps by the city, trees along the outer road, greenery wherever no district fits.
  const street = [0, 1, 2, 3].map((side) => {
    const p = new Planner(faction, rnd, rect(-outerHalf, outerHalf, -outerHalf, outerHalf))
    for (const s of slots) {
      // Laid out as if never mirrored; the whole street is flipped at the end.
      const own = localOffset(s, places, 1)
      p.clear(bounds(rectArea(own, rect(-s.plan.width / 2, s.plan.width / 2, -DISTRICT_DEPTH / 2, DISTRICT_DEPTH / 2))))
    }
    const put = (model: StampItem['model'], along: number, out: number, turn = 0): void => {
      const q = sidePoint(side, along, out)
      p.put(model, q.x, q.z, sideYaw(side) + turn)
    }
    for (let a = 13; a < R - 1; a += 15) for (const way of [-1, 1]) put('lantern', way * a, R + 0.9)
    for (let a = 7; a < outerHalf - 7.5; a += 14) for (const way of [-1, 1]) put('tallTree', way * a, outerHalf - 2.5)
    for (let a = 14; a < outerHalf - 6; a += 28) for (const way of [-1, 1]) put('bench', way * a, outerHalf - 1.4, Math.PI)
    // Verges: the last open strip on each half of the side.
    const taken = places.filter((s) => s.id === `side-${side}` || s.id.startsWith(`flank-${side}-`))
    for (const way of [-1, 1]) {
      const along = (s: Place): number => (side % 2 === 0 ? s.offset.x * Math.cos(sideYaw(side)) : -s.offset.z * Math.sin(sideYaw(side))) * way
      const from = Math.max(...taken.map((s) => along(s) + DISTRICT_INFO[s.kind].width / 2)) + RING.gap
      for (let a = from + 1.6; a < R - 1.6; a += 6.6) {
        for (let o = H + 4; o < edge - 3; o += 8.4) put(rnd() < 0.75 ? 'tree' : 'tallTree', way * (a + 1.6), o + (rnd() - 0.5) * 1.2)
      }
      put('bench', way * (from + 4), H + 0.9, Math.PI)
    }
    // What a corner district leaves of its plot.
    const corner = slots.find((s) => s.id === `corner-${side}`)!
    const at = localOffset(corner, places, 1)
    const from = Math.abs(at.z) + corner.plan.width / 2
    for (let x = H + 4; x < edge - 3; x += 8.4) {
      const model = rnd() < 0.7 ? 'tree' : 'tallTree'
      p.put(model, Math.sign(at.x) * x, Math.sign(at.z) * (from + (edge - from) / 2), 0)
    }
    return config.mirror ? p.items.map((i) => ({ ...i, x: -i.x, yaw: -i.yaw })) : p.items
  })

  return { faction, seed, tier, coreHalf: R, outerHalf, offset, slots, open: slots.filter((s) => s.unlock <= tier), patches, street }
}

/** A slot's place in the ring's own frame. */
function localOffset(s: RingSlot, places: readonly Place[], flip: number): Offset {
  const o = places.find((p) => p.id === s.id)!.offset
  return { x: o.x * flip, y: 0, z: o.z, yaw: o.yaw * flip }
}

function bounds(area: readonly Point[]): Rect {
  const xs = area.map((p) => p.x)
  const zs = area.map((p) => p.z)
  return rect(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs))
}
