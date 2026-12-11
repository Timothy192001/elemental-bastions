// Where things go in each bastion city (MASTER_PLAN 8.2, was 3.5). Pure numbers, no three.js, so the
// layout can be tested. Each bastion is now a walled city about four times the old base's size:
//  - a ring wall (radius CITY.wallR) in the element's stone, with wall towers spaced round it,
//  - one gate facing the middle of the field: two gatehouse towers and a door that must be broken
//    down (game.ts makes it a 'gate' Structure; it opens for its own side),
//  - an avenue from the gate to the core plaza, a cross street, and rings of house lots between,
//  - the palace behind the core, and each element's landmark (forge, bamboo, pagoda, waterfall).
// Frame: offsets from the base centre, angle a around it: x = sin(a) * r, z = cos(a) * r (the
// same convention as the layout yaw, so the gate is at a = yaw).
import type { ElementId } from './elements.ts'

export interface Circle {
  x: number
  z: number
  r: number
}

export const CITY = {
  /** Wall centre line. The old ring was 11 m; the city is four times that across. */
  wallR: 44,
  /** Wall thickness (m) and the collider circles that stand in for it. */
  wallThick: 3.4,
  wallColR: 2.0,
  wallColStep: 2.4,
  /** Wall height per element (m): Ba Sing Se's walls are the tallest. Raised half again on 10 Dec (Tim:
   *  "make the walls higher"; was 11.5 / 9.5 / 8.5 / 9.5): towers, gatehouses, the span over the gate
   *  and the banners all follow this. */
  wallH: { earth: 17, fire: 14, air: 13, water: 14 } as Record<ElementId, number>,
  /** Half the gate opening (m) and the gatehouse towers either side of it. */
  gateHalf: 5,
  gateHouse: 5.4,
  gateHouseColR: 2.9,
  /** Wall towers round the ring (the gate takes one of the slots). */
  towers: 10,
  towerSize: 6.2,
  towerColR: 3.7,
  /** The door: hit points, how close an ally must be to open it, and how close a foe keeps it shut. */
  gateHp: 1600,
  gateHpEarth: 2200,
  openAlly: 10,
  shutFoe: 8,
  /** Route points just outside and just inside the gate (m from the gate line). */
  routeOut: 7,
  routeIn: 7,
  /** Where fighters spawn inside the city (m in front of the core, toward the gate). */
  spawnR: 30,
  /** The core plaza kept free of buildings. */
  plazaR: 13,
  /** The avenue from gate to plaza (half width) and the cross street (half width). */
  avenueHalf: 6.5,
  crossHalf: 3.6,
  /** House rings (m from the core) and the gap between houses along a ring. */
  rings: [17.6, 24.6, 31.6, 38.4],
  lotGap: 2.6,
  /** The palace behind the core. */
  palace: { r: 27.5, w: 17, d: 11.5 },
}

/** Offset from the base centre for an angle and distance (base frame -> world x, z). */
export function at(a: number, r: number): { x: number; z: number } {
  return { x: Math.sin(a) * r, z: Math.cos(a) * r }
}

/** Signed angle from b to a, in -PI..PI. */
export function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

/** The angle the gate opening spans either side of the gate's own angle. */
export function gateSpan(): number {
  return (CITY.gateHalf + CITY.gateHouse) / CITY.wallR
}

/** Wall towers round the ring (not counting the gatehouses): angles. */
export function wallTowerAngles(yaw: number): number[] {
  const out: number[] = []
  for (let k = 1; k < CITY.towers; k++) out.push(yaw + (k / CITY.towers) * Math.PI * 2)
  return out
}

/** The gatehouse towers' centres (base frame). */
export function gateHouses(yaw: number): { x: number; z: number; a: number }[] {
  const off = (CITY.gateHalf + CITY.gateHouse / 2) / CITY.wallR
  return [-1, 1].map((s) => ({ a: yaw + s * off, ...at(yaw + s * off, CITY.wallR) }))
}

/** Wall pieces between the towers: from angle a0 to a1 (radians, a0 < a1), skipping the gate. */
export function wallRuns(yaw: number): { a0: number; a1: number }[] {
  const g = gateSpan()
  const start = yaw + g
  const end = yaw + Math.PI * 2 - g
  return [{ a0: start, a1: end }]
}

/** Collider circles for the wall ring, the wall towers and the gatehouses (base frame). */
export function wallColliders(yaw: number): Circle[] {
  const out: Circle[] = []
  const R = CITY.wallR
  for (const run of wallRuns(yaw)) {
    const len = (run.a1 - run.a0) * R
    const n = Math.ceil(len / CITY.wallColStep)
    for (let i = 0; i <= n; i++) {
      const a = run.a0 + ((run.a1 - run.a0) * i) / n
      out.push({ ...at(a, R), r: CITY.wallColR })
    }
  }
  for (const a of wallTowerAngles(yaw)) out.push({ ...at(a, R), r: CITY.towerColR })
  for (const h of gateHouses(yaw)) out.push({ x: h.x, z: h.z, r: CITY.gateHouseColR })
  return out
}

/** The gate: its centre on the wall line, which way it faces, and the circles that fill it while shut. */
export interface GateSpot {
  x: number
  z: number
  yaw: number
  /** the route points just outside and inside */
  out: { x: number; z: number }
  in: { x: number; z: number }
  /** circles across the opening (base frame) while the door is shut */
  shut: Circle[]
}

export function gateSpot(yaw: number): GateSpot {
  const R = CITY.wallR
  const c = at(yaw, R)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  const shut: Circle[] = []
  for (const l of [-3.75, -1.25, 1.25, 3.75]) shut.push({ x: c.x + rx * l, z: c.z + rz * l, r: 1.55 })
  return { x: c.x, z: c.z, yaw, out: at(yaw, R + CITY.routeOut), in: at(yaw, R - CITY.routeIn), shut }
}

/** A city on the map (world frame), for routing. */
export interface CitySpot {
  x: number
  z: number
  yaw: number
}

/** Inside the wall ring (r < wall centre). */
export function insideCity(x: number, z: number, c: CitySpot): boolean {
  return Math.hypot(x - c.x, z - c.z) < CITY.wallR
}

/**
 * Where to walk next to reach (tx, tz) from (x, z) without walking into a city wall: through the gate.
 * A fighter on the other side of a wall from its target heads for the route point in front of the gate
 * (outside or inside), and once lined up in the gateway walks straight through. Otherwise the target.
 */
export function routeTo(x: number, z: number, tx: number, tz: number, cities: readonly CitySpot[]): { x: number; z: number } {
  const R = CITY.wallR
  for (const c of cities) {
    const meIn = Math.hypot(x - c.x, z - c.z) < R
    const toIn = Math.hypot(tx - c.x, tz - c.z) < R - 1
    if (!meIn && !toIn) {
      // both outside: if the straight line cuts through the city, walk round it
      if (!cutsCircle(x - c.x, z - c.z, tx - c.x, tz - c.z, R + 2)) continue
      const am = Math.atan2(x - c.x, z - c.z)
      const off = angleDiff(Math.atan2(tx - c.x, tz - c.z), am)
      const ra = am + Math.sign(off) * Math.min(0.45, Math.abs(off))
      const rr = Math.max(Math.hypot(x - c.x, z - c.z), R + 10) + 2.5
      return { x: c.x + Math.sin(ra) * rr, z: c.z + Math.cos(ra) * rr }
    }
    // otherwise only when the wall is between: one side in, the other out (a target on the wall line counts as out)
    if (meIn === toIn) continue
    const fx = Math.sin(c.yaw)
    const fz = Math.cos(c.yaw)
    const ox = x - c.x
    const oz = z - c.z
    const along = ox * fx + oz * fz
    const lat = ox * Math.cos(c.yaw) - oz * Math.sin(c.yaw)
    const inLane = Math.abs(lat) < CITY.gateHalf - 1
    if (meIn) {
      // inside: to the point behind the gate, then straight out once lined up with it
      if (inLane && along > R - CITY.routeIn - 1) return { x: c.x + fx * (R + CITY.routeOut + 2), z: c.z + fz * (R + CITY.routeOut + 2) }
      return { x: c.x + fx * (R - CITY.routeIn), z: c.z + fz * (R - CITY.routeIn) }
    }
    // outside: round the wall (never straight at it) to the point in front of the gate, then straight in
    const am = Math.atan2(ox, oz)
    const off = angleDiff(c.yaw, am)
    if (Math.abs(off) > 0.75) {
      const ra = am + Math.sign(off) * 0.45
      const rr = Math.max(Math.hypot(ox, oz), R + 10) + 2.5
      return { x: c.x + Math.sin(ra) * rr, z: c.z + Math.cos(ra) * rr }
    }
    if (inLane && along < R + CITY.routeOut + 1 && along > R - CITY.routeIn - 3) return { x: c.x + fx * (R - CITY.routeIn - 2), z: c.z + fz * (R - CITY.routeIn - 2) }
    return { x: c.x + fx * (R + CITY.routeOut), z: c.z + fz * (R + CITY.routeOut) }
  }
  return { x: tx, z: tz }
}

/** Does the segment from a to b pass within r of the origin? */
function cutsCircle(ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const dx = bx - ax
  const dz = bz - az
  const L = dx * dx + dz * dz || 1e-9
  const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / L))
  return Math.hypot(ax + dx * t, az + dz * t) < r
}

/** Is a closed door between (x, z) and (tx, tz)? Returns the city, if so. */
export function doorBetween(x: number, z: number, tx: number, tz: number, cities: readonly CitySpot[]): number {
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i]
    const meIn = Math.hypot(x - c.x, z - c.z) < CITY.wallR
    const toIn = Math.hypot(tx - c.x, tz - c.z) < CITY.wallR - 1
    if (meIn !== toIn) return i
  }
  return -1
}

/** Should the door stand open? Allies near and no foe close. A broken door stays open. */
export function doorOpen(allyNear: number, foeNear: number): boolean {
  return allyNear < CITY.openAlly && foeNear > CITY.shutFoe
}

// ---------- the palace, landmarks and house lots ----------

/** The palace behind the core: centre, facing (toward the core) and colliders. */
export function palaceSpot(yaw: number): { x: number; z: number; a: number; colliders: Circle[] } {
  const back = yaw + Math.PI
  const p = at(back, CITY.palace.r)
  const rx = Math.cos(back)
  const rz = -Math.sin(back)
  const cols: Circle[] = []
  for (const l of [-5.2, 0, 5.2]) cols.push({ x: p.x + rx * l, z: p.z + rz * l, r: 5.6 })
  return { x: p.x, z: p.z, a: back, colliders: cols }
}

/** Big landmarks inside each city and the colliders they add (offsets from the base centre). */
export interface Landmark {
  kind: 'bamboo' | 'pagoda' | 'falls' | 'forge'
  x: number
  z: number
  /** facing back toward the core */
  a: number
  colliders: Circle[]
}

export function landmarks(id: ElementId, yaw: number): Landmark[] {
  const back = yaw + Math.PI
  const one = (kind: Landmark['kind'], da: number, r: number, cr: number[]): Landmark => {
    const p = at(back + da, r)
    // colliders along the landmark's width (across the line to the core)
    const cols = cr.map((c, i) => {
      const off = (i - (cr.length - 1) / 2) * 2.2
      const q = at(back + da + off / r, r)
      return { x: q.x, z: q.z, r: c }
    })
    return { kind, x: p.x, z: p.z, a: back + da, colliders: cols }
  }
  switch (id) {
    case 'earth':
      // bamboo gardens either side of the palace
      return [one('bamboo', -1.02, 33, [1.3]), one('bamboo', 1.02, 33, [1.3]), one('bamboo', -1.32, 21.5, [1.3])]
    case 'fire':
      // the great forge beside the palace
      return [one('forge', 1.05, 33, [1.6, 1.6])]
    case 'air':
      // the old temple pagoda beside the palace
      return [one('pagoda', -1.05, 33, [3.1])]
    case 'water':
      // the waterfall pours off a cliff behind the city into the moat
      return [one('falls', 0, 56, [1.8, 2.2, 1.8])]
  }
}

/** One house lot (base frame): centre, footprint, facing (toward the core), and a 0..1 seed. */
export interface Lot {
  x: number
  z: number
  w: number
  d: number
  /** angle round the core (the house faces the core: its front is toward -r) */
  a: number
  ring: number
  seed: number
}

function hash(i: number, j: number): number {
  let h = Math.imul(i * 374761393 + j * 668265263, 1274126177) ^ 0x9e3779b9
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}

/** The house lots for a city: rings of houses, kept off the avenue, the cross street, the plaza, the
 *  palace and the landmarks. Deterministic. */
export function cityLots(id: ElementId, yaw: number): Lot[] {
  return lotsAndYards(id, yaw).lots
}

/** Look plan Step 73: the lots left empty (small yards and gardens), where the city's carts and stalls stand. */
export function cityYards(id: ElementId, yaw: number): Lot[] {
  return lotsAndYards(id, yaw).yards
}

function lotsAndYards(id: ElementId, yaw: number): { lots: Lot[]; yards: Lot[] } {
  const out: Lot[] = []
  const yards: Lot[] = []
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  const keepOff: Circle[] = [...palaceSpot(yaw).colliders, ...landmarks(id, yaw).flatMap((l) => l.colliders)]
  const salt = id.length * 31 + id.charCodeAt(0)
  CITY.rings.forEach((r, ring) => {
    const d = ring === CITY.rings.length - 1 ? 4.0 : 5.0
    const wBase = ring === 0 ? 5.4 : 6.4
    const step = (wBase + CITY.lotGap) / r
    const n = Math.floor((Math.PI * 2) / step)
    const off = hash(ring, salt) * step
    for (let i = 0; i < n; i++) {
      const a = yaw + off + (i / n) * Math.PI * 2
      const p = at(a, r)
      const along = p.x * fx + p.z * fz
      const lat = p.x * rx + p.z * rz
      const seed = hash(i + ring * 97, salt)
      const w = wBase * (0.85 + hash(i, ring + salt) * 0.25)
      const half = Math.max(w, d) / 2
      if (along > -2 && Math.abs(lat) < CITY.avenueHalf + half) continue
      if (Math.abs(along) < CITY.crossHalf + half) continue
      if (r - d / 2 < CITY.plazaR) continue
      if (keepOff.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r + half + 1.4)) continue
      // a few lots stay empty: small yards and gardens
      if (seed < 0.1) {
        yards.push({ x: p.x, z: p.z, w, d, a, ring, seed })
        continue
      }
      out.push({ x: p.x, z: p.z, w, d, a, ring, seed })
    }
  })
  return { lots: out, yards }
}

/** A house's collider: a circle about the house's depth, so the streets between the rings stay open. */
export function lotCollider(l: Lot): Circle {
  return { x: l.x, z: l.z, r: Math.min(l.w, l.d) * 0.5 + 0.5 }
}

/** Every collider in a city (base frame): wall, towers, gatehouses, houses, palace, landmarks. */
export function cityColliders(id: ElementId, yaw: number): Circle[] {
  return [
    ...wallColliders(yaw),
    ...cityLots(id, yaw).map(lotCollider),
    ...palaceSpot(yaw).colliders,
    ...landmarks(id, yaw).flatMap((l) => l.colliders),
  ]
}

/** Spots along the inside of the wall for props (braziers, lanterns), clear of the gate and towers. */
export function hugSpots(yaw: number, r = CITY.wallR - 2.6, every = 3): { a: number; x: number; z: number }[] {
  const out: { a: number; x: number; z: number }[] = []
  const towers = wallTowerAngles(yaw)
  const n = CITY.towers * every
  for (let k = 0; k < n; k++) {
    const a = yaw + ((k + 0.5) / n) * Math.PI * 2
    if (Math.abs(angleDiff(a, yaw)) < gateSpan() + 0.08) continue
    if (towers.some((t) => Math.abs(angleDiff(a, t)) < 0.07)) continue
    out.push({ a, ...at(a, r) })
  }
  return out
}

/** Stone looks for each bastion's walls (also used by the walls and towers the player builds). */
export const STONE_LOOK: Record<ElementId, { color: number; cap: number; rough: number; moss: number }> = {
  // massive grey granite, moss on the tops
  earth: { color: 0xb3b0a4, cap: 0x7f7c70, rough: 0.92, moss: 0.75 },
  // dark basalt
  fire: { color: 0x4a4140, cap: 0x2c2524, rough: 0.82, moss: 0 },
  // pale limestone
  air: { color: 0xf1eee6, cap: 0xffffff, rough: 0.6, moss: 0 },
  // wet blue-grey stone (low roughness = a damp sheen)
  water: { color: 0x7d8f98, cap: 0x5e717c, rough: 0.38, moss: 0.25 },
}

/** The old name for the wall ring numbers (footsteps and ambience read the radius). */
export const RING = { radius: CITY.wallR }
