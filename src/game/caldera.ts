// Look plan Phase H (Steps 85-86): the crater bowl and lake maths, pure (no Three, no game state). The numbers are
// Kagami Caldera's (`map-defs.ts` `KAGAMI_CALDERA`: `terrain.bowl`, `lake`); `terrain.ts` calls `bowlHeight` and
// `lakeGround` for any map with a bowl / lake. The design is `docs/maps/kagami-caldera.md`; the plan picture is
// drawn by `tools/maps/caldera-plan.ts`.
//
// Compass on the caldera: the sunrise (the `dawn` sky's sun, azimuth -115 deg) comes from -x, so east is -x and
// north is +z. Fire stands east, Water west, Air north, Earth south.
import { KAGAMI_CALDERA, type Bowl, type MapDef } from './map-defs.ts'

type Lake = NonNullable<MapDef['lake']>

const K = KAGAMI_CALDERA
const KB = K.terrain.bowl as Bowl
const KL = K.lake as Lake

/** Kagami Caldera's numbers in one place (from the map's data), plus the design rules. */
export const CALDERA = {
  lake: { r: KL.r, surface: KL.surface, floor: KB.floor, shallow: KL.shallow },
  island: { r: KL.island, top: KL.islandTop },
  shore: { r: KB.shore },
  city: { dist: Math.hypot(K.bases.air.x, K.bases.air.z), plateau: K.terrain.plateauRadius, height: K.terrain.plateauHeight, ramp: K.terrain.plateauRamp },
  slope: { top: KB.top, bow: KB.bow },
  fieldLimit: K.fieldLimit,
  worldHalf: K.worldHalf,
  rim: { from: KB.rimFrom, to: KB.rimTo, low: KB.rimLow, high: KB.rimHigh, notch: KB.notch ?? { angle: 0, width: 0, depth: 0 } },
  causeway: KL.causeway,
  postShare: K.postShare ?? 0.52,
  /** The steepest a path between a gate and the shore may be (degrees). */
  maxPathSlope: 25,
  /** The round field edge: colliders of this radius every `step` m, their centres `out` m past `fieldLimit`. */
  edge: { r: 5, step: 6, out: 5 },
}

export type Side = 'north' | 'east' | 'south' | 'west'

/** Each side's city and direction (unit vector from the centre). */
export const SIDES: Record<Side, { element: 'air' | 'fire' | 'earth' | 'water'; x: number; z: number }> = {
  north: { element: 'air', x: 0, z: 1 },
  east: { element: 'fire', x: -1, z: 0 },
  south: { element: 'earth', x: 0, z: -1 },
  west: { element: 'water', x: 1, z: 0 },
}

/** The four city spots (x, z) by element. */
export function calderaBases(): Record<'earth' | 'fire' | 'air' | 'water', { x: number; z: number }> {
  return K.bases
}

function smooth01(t: number): number {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

/** How high the rim rises at compass angle `a` (radians, atan2(x, z): 0 = north): high at the north. */
export function rimRise(b: Bowl, a: number): number {
  const k = 0.5 + 0.38 * Math.cos(a) + 0.12 * Math.cos(2 * a + 0.6)
  return b.rimLow + (b.rimHigh - b.rimLow) * Math.max(0, Math.min(1, k))
}

/** Share cut out of the rim by the notch at angle `a`, `r` m out (1 in the notch's middle, 0 away from it). */
export function notchCut(b: Bowl, a: number, r: number): number {
  if (!b.notch) return 0
  let da = Math.abs(a - b.notch.angle)
  if (da > Math.PI) da = 2 * Math.PI - da
  const half = b.notch.width / 2 / Math.max(r, 1)
  return 1 - smooth01((da - half) / (half * 0.9))
}

/** The bowl's height (m, the shore is 0) `r` m from the centre at compass angle `a`: lake bed, beach, slope, rim. */
export function bowlHeight(b: Bowl, r: number, a: number): number {
  if (r < b.lake) {
    const t = r / b.lake
    return b.floor + (b.surface - b.floor) * smooth01(t * 1.15 - 0.15)
  }
  if (r < b.shore) return b.surface * (1 - smooth01((r - b.lake) / (b.shore - b.lake)))
  const t = Math.min(1, (r - b.shore) / (b.rimFrom - b.shore))
  const bowed = 1 - (1 - t) * (1 - t)
  let h = b.top * (b.bow * bowed + (1 - b.bow) * t)
  if (r > b.rimFrom) {
    const u = smooth01((r - b.rimFrom) / (b.rimTo - b.rimFrom))
    const cut = b.notch ? notchCut(b, a, r) * (b.notch.depth / b.rimHigh) : 0
    h += rimRise(b, a) * (1 - cut) * u
  }
  return h
}

/** How much of the way a terrace's ramp is at distance `d` from its city: 0 on the terrace, 1 past the ramp. */
export function terraceBlend(d: number, plateau = CALDERA.city.plateau, ramp = CALDERA.city.ramp): number {
  if (d <= plateau) return 0
  if (d >= plateau + ramp) return 1
  return smooth01((d - plateau) / ramp)
}

/**
 * The lake's raised ground over a height `h`: the island in the middle (flat at `islandTop`, a beach round it) and
 * the causeways along each city's line from the island to the shore (flat at the surface + `top`, sloped sides).
 */
export function lakeGround(l: Lake, bases: Record<string, { x: number; z: number }>, x: number, z: number, h: number): number {
  const r = Math.hypot(x, z)
  if (r > l.r + 14) return h
  // the island: flat top, a 6 m beach down to the bed
  const isl = l.islandTop - Math.max(0, r - l.island) * 0.5
  if (isl > h) h = isl + (h - isl) * smooth01((r - l.island) / 6)
  if (r < l.island - 1) return h
  // causeways: along each city's line, from the island out to the shore
  for (const [id, b] of Object.entries(bases)) {
    const top = l.surface + (id === l.causeway.wade ? l.causeway.wadeTop ?? l.causeway.top : l.causeway.top)
    const d = Math.hypot(b.x, b.z)
    const ux = b.x / d
    const uz = b.z / d
    const along = x * ux + z * uz
    if (along < l.island - 2 || along > l.r + 14) continue
    const side = Math.abs(x * uz - z * ux)
    if (side > l.causeway.half + 3) continue
    // 1 on the deck, 0 past its sloped side
    const k = 1 - smooth01((side - l.causeway.half) / 3)
    if (top > h) h = h + (top - h) * k
  }
  return h
}

/** Is (x, z) in water deeper than fighters may wade (ground under the surface by more than `shallow`)? */
export function tooDeep(l: Lake, ground: number): boolean {
  return ground < l.surface - l.shallow
}

/** Kagami Caldera's ground at (x, z) without the small hills: bowl, terraces, island and causeways. */
export function calderaHeight(x: number, z: number): number {
  const r = Math.hypot(x, z)
  let h = bowlHeight(KB, r, Math.atan2(x, z))
  const H = CALDERA.city.height
  for (const b of Object.values(K.bases)) h = H + (h - H) * terraceBlend(Math.hypot(x - b.x, z - b.z))
  return lakeGround(KL, K.bases, x, z, h)
}

/** The round field edge's colliders (circles just outside `fieldLimit`), for a map with a bowl. */
export function edgeColliders(fieldLimit: number): { x: number; z: number; r: number }[] {
  const { r, step, out } = CALDERA.edge
  const R = fieldLimit + out
  const n = Math.ceil((2 * Math.PI * R) / step)
  const list: { x: number; z: number; r: number }[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    list.push({ x: Math.sin(a) * R, z: Math.cos(a) * R, r })
  }
  return list
}

/**
 * The steepest slope (degrees) met walking straight from a city's gate (wall radius `wallR` in from the city
 * toward the centre) down to the shore, sampled every `step` metres.
 */
export function gateToShoreSlope(side: Side, wallR = 44, step = 1): number {
  const s = SIDES[side]
  let worst = 0
  let prev = calderaHeight(s.x * (CALDERA.city.dist - wallR), s.z * (CALDERA.city.dist - wallR))
  for (let r = CALDERA.city.dist - wallR - step; r >= CALDERA.shore.r; r -= step) {
    const h = calderaHeight(s.x * r, s.z * r)
    worst = Math.max(worst, (Math.atan(Math.abs(h - prev) / step) * 180) / Math.PI)
    prev = h
  }
  return worst
}

/** Look plan Step 87.4: the morning mist on the lake, 1 at the start of a match, thinning to `floor` over `time` s. */
export const LAKE_MIST_TIME = { time: 240, floor: 0.12 }

export function lakeMist(matchTime: number): number {
  const t = Math.max(0, Math.min(1, matchTime / LAKE_MIST_TIME.time))
  return 1 - (1 - LAKE_MIST_TIME.floor) * smooth01(t)
}

type Steps = NonNullable<MapDef['steps']>[number]

/** Step 91: where (x, z) is in a stepped terrace: its band (0 = lowest) and how far into the sector (0 at a side, 1 well inside), or null. */
export function stepAt(t: Steps, x: number, z: number): { band: number; inside: number } | null {
  const r = Math.hypot(x, z)
  if (r < t.r0 - 4 || r > t.r1 + 4) return null
  let da = Math.abs(Math.atan2(x, z) - t.angle)
  if (da > Math.PI) da = 2 * Math.PI - da
  const side = (t.half - da) * r
  if (side < -5) return null
  const band = Math.max(0, Math.min(Math.floor((t.r1 - t.r0) / t.band) - 1, Math.floor((r - t.r0) / t.band)))
  const inside = smooth01(Math.min(side + 5, Math.min(r - t.r0 + 4, t.r1 + 4 - r)) / 5)
  return { band, inside }
}

/** Step 91: the ground over a height `h` with the stepped terraces cut in (flat bands rising outward, blended at the sides). */
export function stepsGround(list: readonly Steps[], x: number, z: number, h: number, base: (r: number, a: number) => number): number {
  for (const t of list) {
    const s = stepAt(t, x, z)
    if (!s) continue
    const flat = base(t.r0, t.angle) + s.band * t.rise
    h = h + (flat - h) * s.inside
  }
  return h
}

/** Look plan Step 95: how bots get round the lake. `LAKE_WAY.ring` m past the waterline they walk round it;
 *  `step` degrees a waypoint ahead on that ring; `onDeck` m either side of a causeway's middle counts as on it. */
export const LAKE_WAY = { ring: 6, step: 22, onDeck: 0.6, sample: 2 }

type Pt = { x: number; z: number }

/** Is (x, z) open lake water (between the island and the shore, off every causeway)? Geometry only. */
export function inOpenLake(l: Lake, bases: Record<string, Pt>, x: number, z: number): boolean {
  const r = Math.hypot(x, z)
  if (r <= l.island + 0.5 || r >= l.r - 0.5) return false
  for (const b of Object.values(bases)) {
    const d = Math.hypot(b.x, b.z) || 1
    if (x * b.x + z * b.z <= 0) continue
    if (Math.abs((x * b.z - z * b.x) / d) < l.causeway.half + LAKE_WAY.onDeck) return false
  }
  return true
}

/** Does the straight walk from a to b cross open lake water? */
export function crossesLake(l: Lake, bases: Record<string, Pt>, ax: number, az: number, bx: number, bz: number): boolean {
  const len = Math.hypot(bx - ax, bz - az)
  const n = Math.max(1, Math.ceil(len / LAKE_WAY.sample))
  for (let i = 1; i < n; i++) {
    const t = i / n
    if (inOpenLake(l, bases, ax + (bx - ax) * t, az + (bz - az) * t)) return true
  }
  return false
}

/**
 * Where a walker at (x, z) heading for (tx, tz) should go next so it never walks into the open lake: straight if
 * the way is dry; otherwise along a causeway (to its island end or its shore end) or round the shore.
 */
export function lakeWay(l: Lake, bases: Record<string, Pt>, x: number, z: number, tx: number, tz: number): Pt {
  if (!crossesLake(l, bases, x, z, tx, tz)) return { x: tx, z: tz }
  const r = Math.hypot(x, z)
  const tr = Math.hypot(tx, tz)
  const targetIn = tr < l.r
  // the causeway whose line points most toward a direction
  const best = (dx: number, dz: number) => {
    let id = ''
    let top = -Infinity
    for (const [k, b] of Object.entries(bases)) {
      const d = Math.hypot(b.x, b.z) || 1
      const c = (b.x * dx + b.z * dz) / d
      if (c > top) { top = c; id = k }
    }
    const b = bases[id]
    const d = Math.hypot(b.x, b.z) || 1
    return { ux: b.x / d, uz: b.z / d }
  }
  const shoreEnd = (u: { ux: number; uz: number }) => ({ x: u.ux * (l.r + 2), z: u.uz * (l.r + 2) })
  const islandEnd = (u: { ux: number; uz: number }) => ({ x: u.ux * (l.island - 1), z: u.uz * (l.island - 1) })
  // round the shore toward a point: a waypoint `step` degrees on along the ring
  const around = (gx: number, gz: number): Pt => {
    const a = Math.atan2(x, z)
    let da = Math.atan2(gx, gz) - a
    while (da > Math.PI) da -= Math.PI * 2
    while (da < -Math.PI) da += Math.PI * 2
    const step = (LAKE_WAY.step * Math.PI) / 180
    const na = a + Math.sign(da) * Math.min(Math.abs(da), step)
    const rr = l.r + LAKE_WAY.ring
    return { x: Math.sin(na) * rr, z: Math.cos(na) * rr }
  }
  if (r < l.island + 0.5) {
    // on the island, going out: to the island end of the causeway facing the goal, then along it
    const u = best(tx, tz)
    const e = islandEnd(u)
    return Math.hypot(e.x - x, e.z - z) < 1.5 ? shoreEnd(u) : e
  }
  if (r < l.r) {
    // on a causeway (or wading): along it, in to the island or out to the shore
    const u = best(x, z)
    return targetIn ? islandEnd(u) : shoreEnd(u)
  }
  // on the shore: a goal on the island (or across it) goes by the causeway nearest the walker, round the shore to it
  const u = targetIn ? best(x, z) : best(tx, tz)
  const end = shoreEnd(u)
  if (!targetIn && !crossesLake(l, bases, x, z, tx, tz)) return { x: tx, z: tz }
  if (!targetIn) return around(tx, tz)
  if (Math.hypot(end.x - x, end.z - z) < 1.5) return islandEnd(u)
  return crossesLake(l, bases, x, z, end.x, end.z) ? around(end.x, end.z) : end
}
