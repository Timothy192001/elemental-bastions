// Look plan Step 73: lived-in dressing for the four cities (pure placement; drawn by `city-dressing.ts`).
// Props stand only where nothing walks: in the empty yards between houses, tight against a house's side wall
// and at the foot of the city wall. No colliders: the layout (and the layout snapshot) stays as it was.
import type { ElementId } from './elements.ts'
import { CITY, cityLots, cityYards, hugSpots, type Lot } from './base-plan.ts'

export type PropKind = 'barrel' | 'crate' | 'cart' | 'rack' | 'stall' | 'fence' | 'laundry' | 'scaffold'
export const PROP_KINDS: PropKind[] = ['barrel', 'crate', 'cart', 'rack', 'stall', 'fence', 'laundry', 'scaffold']

/** What each city keeps where (picked in turn by a seeded hash), and how many houses get a prop at the side. */
export const PROP_MIX: Record<ElementId, { yard: PropKind[]; side: PropKind[]; wall: PropKind[]; sideShare: number; wallShare: number }> = {
  // Stoneward: a farming town: carts, barrels, bamboo fences, training racks
  earth: { yard: ['cart', 'stall', 'rack', 'fence'], side: ['barrel', 'crate', 'fence'], wall: ['crate', 'barrel', 'rack'], sideShare: 0.45, wallShare: 0.5 },
  // Ashmark: the forge town: racks of practice weapons, crates of ore, barrels
  fire: { yard: ['rack', 'cart', 'stall'], side: ['crate', 'barrel'], wall: ['rack', 'crate', 'barrel'], sideShare: 0.4, wallShare: 0.6 },
  // Galehorn: the monks' washing on the lines, market stalls, a few crates
  air: { yard: ['laundry', 'stall', 'laundry'], side: ['crate', 'laundry'], wall: ['crate', 'fence'], sideShare: 0.3, wallShare: 0.3 },
  // Tidecrest: a harbour: barrels and crates, stalls, washing
  water: { yard: ['stall', 'laundry', 'cart'], side: ['barrel', 'crate', 'barrel'], wall: ['barrel', 'crate'], sideShare: 0.45, wallShare: 0.45 },
}

/** Placement numbers (m): the gap kept from a house wall, how far down its side, and the wall foot. */
export const PROP_PLACE = { sideGap: 0.5, backIn: 0.7, wallIn: 2.3, scaffoldIn: 2.6 }

export interface PropSpot {
  kind: PropKind
  /** base frame (the city's centre is 0, 0) */
  x: number
  z: number
  /** yaw (radians) */
  a: number
  /** 0..1, for small variety (size, turn) */
  v: number
}

const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** A point in a lot's frame (x along the ring, z outward) to the base frame. */
export function lotPoint(l: { x: number; z: number; a: number }, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(l.a)
  const s = Math.sin(l.a)
  return { x: l.x + c * lx + s * lz, z: l.z - s * lx + c * lz }
}

/** Every prop in one city (base frame), in a fixed order. */
export function propSpots(id: ElementId, yaw: number): PropSpot[] {
  const mix = PROP_MIX[id]
  const salt = id.charCodeAt(0) * 7 + id.length
  const out: PropSpot[] = []
  // yards: one bigger piece in the middle of each empty lot
  cityYards(id, yaw).forEach((l: Lot, i) => {
    const v = hash(i, salt)
    out.push({ kind: mix.yard[i % mix.yard.length], ...lotPoint(l, 0, 0), a: l.a + (v - 0.5) * 0.5, v })
  })
  // house sides: a small piece by the back corner of some houses
  cityLots(id, yaw).forEach((l, i) => {
    const h = hash(i + 50, salt)
    if (h > mix.sideShare) return
    const side = hash(i + 90, salt) < 0.5 ? -1 : 1
    const v = hash(i + 130, salt)
    const kind = mix.side[i % mix.side.length]
    const lx = side * (l.w / 2 + PROP_PLACE.sideGap)
    const lz = l.d / 2 - PROP_PLACE.backIn
    out.push({ kind, ...lotPoint(l, lx, lz), a: l.a + (kind === 'fence' || kind === 'laundry' ? Math.PI / 2 : v * 3), v })
  })
  // the wall foot: the spots not taken by Fire's braziers (even) or Water's lanterns (odd)
  const free = hugSpots(yaw, CITY.wallR - PROP_PLACE.wallIn).filter((_, i) => (id === 'fire' ? i % 2 === 1 : id === 'water' ? i % 2 === 0 : i % 2 === 0))
  free.forEach((s, i) => {
    const h = hash(i + 200, salt)
    if (h > mix.wallShare) return
    const v = hash(i + 240, salt)
    const kind = mix.wall[i % mix.wall.length]
    // along the wall: the wall's tangent
    out.push({ kind, x: s.x, z: s.z, a: s.a + Math.PI / 2, v })
  })
  // one stretch of scaffolding against the inside of the wall, across from the gate
  const back = hugSpots(yaw, CITY.wallR - PROP_PLACE.scaffoldIn)
  const sc = back[Math.floor(back.length / 2)]
  if (sc) out.push({ kind: 'scaffold', x: sc.x, z: sc.z, a: sc.a + Math.PI / 2, v: 0.5 })
  return out
}

/** Look plan Step 74.5: lanterns round each core plaza (m from the core; degrees from the gate), clear of the avenue. */
export const PLAZA_LANTERNS = { r: 11.2, angles: [62, 104, 146, 214, 256, 298] }

export function plazaLanterns(yaw: number): { x: number; z: number; yaw: number }[] {
  return PLAZA_LANTERNS.angles.map((deg) => {
    const a = yaw + (deg * Math.PI) / 180
    return { x: Math.sin(a) * PLAZA_LANTERNS.r, z: Math.cos(a) * PLAZA_LANTERNS.r, yaw: a + Math.PI }
  })
}

/** Look plan Steps 74.1 / 77.2: kitchen smoke from some houses' roofs (share, plume height, foot radius, opacity). */
export const CITY_SMOKE: Record<ElementId, { share: number; h: number; r: number; alpha: number }> = {
  earth: { share: 0.12, h: 16, r: 0.7, alpha: 0.28 },
  fire: { share: 0.1, h: 18, r: 0.8, alpha: 0.32 },
  air: { share: 0.04, h: 12, r: 0.55, alpha: 0.2 },
  water: { share: 0.08, h: 14, r: 0.6, alpha: 0.24 },
}

/** Chimney tops (base frame): x, z and the height the smoke starts at. */
export function chimneySpots(id: ElementId, yaw: number): { x: number; z: number; y: number }[] {
  const salt = id.charCodeAt(0) * 13 + 5
  const out: { x: number; z: number; y: number }[] = []
  cityLots(id, yaw).forEach((l, i) => {
    if (hash(i + 300, salt) > CITY_SMOKE[id].share) return
    const p = lotPoint(l, l.w * 0.2, l.d * 0.2)
    out.push({ ...p, y: 5.2 + l.seed * 1.1 + (l.seed > 0.55 ? 3.2 : 0) })
  })
  return out
}
