// Look plan Phase H (Steps 85-86): Kagami Caldera's layout as pure numbers and maths, no Three, no game imports.
// A crater bowl high in the mountains: a still lake in the middle with the Mirror Shrine's island, a shore ring, the
// four cities on terraces cut into the inner slopes, and the rim past the edge of play. The design is
// `docs/maps/kagami-caldera.md`; the plan picture is drawn from these numbers by `tools/maps/caldera-plan.ts`.
//
// Compass on this map: the sunrise (the `dawn` sky's sun, azimuth -115 deg) comes from -x, so east is -x and
// north is +z. Fire stands east (toward the sunrise), Water west, Air north, Earth south.

/** Every number of the caldera (metres). */
export const CALDERA = {
  /** Lake: radius, its surface below the shore, and the floor at the middle. */
  lake: { r: 42, surface: -1.5, floor: -4.5, shallow: 0.6 },
  /** The Mirror Shrine's island in the middle (a little above the shore). */
  island: { r: 12, top: 0.6 },
  /** The shore ring outside the lake. */
  shore: { r: 54 },
  /** City spots: distance from the centre, the terrace radius, its height and its ramp. */
  city: { dist: 132, plateau: 52, height: 8, ramp: 25 },
  /** The inner slope between the shore and the rim foot: height at the rim foot and how it rises (0 = straight, 1 = bowed). */
  slope: { top: 12, bow: 1 },
  /** Field edge and the drawn ground. */
  fieldLimit: 184,
  worldHalf: 280,
  /** The rim: where it starts and ends, how high it rises (highest at the north, lowest at the west notch). */
  rim: { from: 196, to: 270, low: 35, high: 55, notch: { width: 26, depth: 24 } },
  /** Causeways from the shore to the island along each city's line: half width and their top over the lake surface. */
  causeway: { half: 3.2, top: 0.5 },
  /** Gate posts stand this share of the way from the centre to each city (69 m). */
  postShare: 0.52,
  /** The steepest a path between a gate and the shore may be (degrees). */
  maxPathSlope: 25,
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
  const d = CALDERA.city.dist
  const out = {} as Record<'earth' | 'fire' | 'air' | 'water', { x: number; z: number }>
  for (const s of Object.values(SIDES)) out[s.element] = { x: s.x * d, z: s.z * d }
  return out
}

function smooth01(t: number): number {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

/** How high the rim rises at compass angle `a` (radians, atan2(x, z): 0 = north): high at the north, low at the west. */
export function rimRise(a: number): number {
  const { low, high } = CALDERA.rim
  // north (a = 0) high, south low-middle; a cosine plus a little second harmonic so it is not a plain tilt
  const k = 0.5 + 0.38 * Math.cos(a) + 0.12 * Math.cos(2 * a + 0.6)
  return low + (high - low) * Math.max(0, Math.min(1, k))
}

/** Share cut out of the rim by the west notch at angle `a` (1 in the notch's middle, 0 away from it). */
export function notchCut(a: number, r: number): number {
  const west = Math.PI / 2 // atan2(+1, 0): the +x side
  let da = Math.abs(a - west)
  if (da > Math.PI) da = 2 * Math.PI - da
  const half = CALDERA.rim.notch.width / 2 / Math.max(r, 1)
  return 1 - smooth01((da - half) / (half * 0.9))
}

/**
 * The bowl's height (m, the shore is 0) at distance `r` from the centre and compass angle `a`, before the city
 * terraces are cut in. Lake floor, shore, the bowed inner slope, then the rim.
 */
export function bowlHeight(r: number, a: number): number {
  const { lake, shore, slope, rim } = CALDERA
  if (r < lake.r) {
    // the lake's bed: deepest in the middle, rising to the surface at the edge
    const t = r / lake.r
    return lake.floor + (lake.surface - lake.floor) * smooth01(t * 1.15 - 0.15)
  }
  if (r < shore.r) {
    // the beach: from the waterline up to the shore height
    return lake.surface * (1 - smooth01((r - lake.r) / (shore.r - lake.r)))
  }
  const t = Math.min(1, (r - shore.r) / (rim.from - shore.r))
  // bowed: steeper near the shore, flatter by the rim foot (1 - (1 - t)^2 when bow = 1)
  const bowed = 1 - (1 - t) * (1 - t)
  let h = slope.top * (slope.bow * bowed + (1 - slope.bow) * t)
  if (r > rim.from) {
    const u = smooth01((r - rim.from) / (rim.to - rim.from))
    const rise = rimRise(a) * (1 - notchCut(a, r) * (rim.notch.depth / rim.high))
    h += rise * u
  }
  return h
}

/** The terrace a city stands on blends the bowl to `city.height`: 0 on the terrace, 1 past its ramp. */
export function terraceBlend(d: number): number {
  const { plateau, ramp } = CALDERA.city
  if (d <= plateau) return 0
  if (d >= plateau + ramp) return 1
  return smooth01((d - plateau) / ramp)
}

/** Ground height of the caldera at (x, z) with the terraces cut in (no causeways, no lake water). */
export function calderaHeight(x: number, z: number): number {
  const r = Math.hypot(x, z)
  let h = bowlHeight(r, Math.atan2(x, z))
  const H = CALDERA.city.height
  for (const b of Object.values(calderaBases())) h = H + (h - H) * terraceBlend(Math.hypot(x - b.x, z - b.z))
  return h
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
