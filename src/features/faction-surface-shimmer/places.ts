// Where cards rise and drift: pure, seeded, as plain numbers. The order is mixed, so that any first part of a list has
// something of everything (that is how fewer are drawn).
import { basePlacements } from '../../bases/city-details/banners-emblems-water/index.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { starterBaseLayout, zoneOf } from '../../bases/layout/index.ts'
import type { Card } from './looks.ts'

export interface Spot {
  card: Card
  x: number
  /** the ground there, or for what flies how high it does */
  y: number
  z: number
  /** half its height and half its length (m) */
  wide: number
  long: number
  /** only in the Giant City: what it belongs to is not there in the outpost */
  giant: boolean
}

type Rng = () => number

function mixed<T>(list: T[], rnd: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

const between = (rnd: Rng, a: number, b: number): number => a + (b - a) * rnd()

/** The plaza's three inlaid rings as courtyard.ts lays them. */
export const RINGS = { x: 0, z: 2, r: [4.72, 11.22, 13.62] } as const

/** The faces of the city's walls (m from its middle), and how far out the terraces' mist lies. */
const WALL = { x: 42, z: 45, out: 9 } as const

export function citySpots(faction: FactionId, seed: number, most: number): Spot[] {
  const rnd = makeRng(seed * 977 + 41)
  const layout = starterBaseLayout(faction, seed)
  const spots: Spot[] = []
  const put = (card: Card, x: number, y: number, z: number, wide: number, long: number, giant = false): void =>
    void spots.push({ card, x, y, z, wide, long, giant })
  /** somewhere on a street */
  const street = (): [number, number] => {
    const p = layout.paths[Math.floor(rnd() * layout.paths.length)]
    const k = rnd()
    const off = (rnd() - 0.5) * p.width * 0.8
    const dx = p.end.x - p.start.x
    const dz = p.end.z - p.start.z
    const l = Math.hypot(dx, dz) || 1
    return [p.start.x + dx * k - (dz / l) * off, p.start.z + dz * k + (dx / l) * off]
  }
  const yard = zoneOf(layout, 'training-ground').centre
  for (let i = 0; i < most; i++) {
    const a = rnd() * Math.PI * 2
    const share = i / most
    if (faction === 'flame') {
      const haze = i % 6 === 0
      const card = haze ? 'haze' : 'ember'
      const size = haze ? between(rnd, 0.7, 1.1) : between(rnd, 0.022, 0.05)
      if (share < 0.45) {
        const r = RINGS.r[i % RINGS.r.length]
        put(card, RINGS.x + Math.sin(a) * r, 0, RINGS.z + Math.cos(a) * r, size, size, true)
      } else if (share < 0.7) put(card, yard.x + Math.sin(a) * 9.95, 0, yard.z + Math.cos(a) * 8.29, size, size)
      else put(card, street()[0], 0, street()[1], size, size)
    } else if (faction === 'tide') {
      const basin = basePlacements(layout).centerpiece
      if (basin && share < 0.4) put('spray', basin.x + Math.sin(a) * between(rnd, 1.2, 3.4), 0.3, basin.z + Math.cos(a) * between(rnd, 1.2, 3.4), between(rnd, 0.4, 0.7), between(rnd, 0.9, 1.5), true)
      else {
        const [x, z] = street()
        put('spray', x, 0, z, between(rnd, 0.35, 0.6), between(rnd, 1.6, 2.8))
      }
    } else if (faction === 'stone') {
      const open = rnd() < 0.6
      const [x, z] = open ? [between(rnd, -29, 29), between(rnd, -29, 33)] : street()
      put('dust', x, between(rnd, 0.05, 0.5), z, between(rnd, 0.07, 0.17), between(rnd, 1.6, 3.4))
    } else if (share < 0.62) {
      // most of it beyond the walls, where the terraces fall away, coming up over their crest; the rest lies at their foot
      const side = i % 3
      const low = rnd() < 0.3
      const out = low ? -between(rnd, 5, 8) : between(rnd, 1, WALL.out)
      const along = between(rnd, -1, 1)
      const [x, z] = side === 2 ? [along * WALL.x, -WALL.z - out] : [(side ? 1 : -1) * (WALL.x + out), along * WALL.z]
      put('mist', x, low ? 0.1 : between(rnd, 5, 10), z, low ? between(rnd, 0.6, 1) : between(rnd, 1.5, 2.6), between(rnd, 5, 9))
    } else put('stream', between(rnd, -27, 27), between(rnd, 2.6, 9), between(rnd, -30, 32), between(rnd, 0.035, 0.08), between(rnd, 2.2, 4.6))
  }
  return mixed(spots, rnd)
}

/** What a match's map has of it, as the game's own tables say. */
export interface Field {
  hazards: readonly { x: number; z: number; r: number; kind: 'lava' | 'ice' }[]
  /** the moat round Tide's city: its inner and outer shore; r 0: none */
  moat: { x: number; z: number; r: number; dry: number }
  /** middle and radius of the paving that is dusty, if any */
  court: { x: number; z: number; r: number } | null
  /** Gale's city on its plateau, if there is one */
  heights: { x: number; z: number; r: number } | null
  ground(x: number, z: number): number
}

export function fieldSpots(f: Field, seed: number, most: number): Spot[] {
  const rnd = makeRng(seed * 389 + 7)
  const spots: Spot[] = []
  type Make = (rnd: Rng) => Omit<Spot, 'giant'>
  const kinds: Make[] = []
  const at = (x: number, z: number, r: number, from = 0): [number, number] => {
    const a = rnd() * Math.PI * 2
    const d = r * Math.sqrt(between(rnd, from * from, 1))
    return [x + Math.sin(a) * d, z + Math.cos(a) * d]
  }
  for (const h of f.hazards) kinds.push(() => {
    const [x, z] = at(h.x, h.z, h.r * 0.85)
    const y = f.ground(x, z)
    if (h.kind === 'ice') return { card: 'spray', x, y, z, wide: between(rnd, 0.35, 0.6), long: between(rnd, 1.2, 2) }
    const haze = rnd() < 0.2
    const size = haze ? between(rnd, 0.9, 1.5) : between(rnd, 0.03, 0.07)
    return { card: haze ? 'haze' : 'ember', x, y, z, wide: size, long: size }
  })
  const { moat, court, heights } = f
  if (moat.r > 0) kinds.push(() => {
    const [x, z] = at(moat.x, moat.z, moat.r - 0.5, moat.dry / moat.r)
    return { card: 'spray', x, y: f.ground(x, z), z, wide: between(rnd, 0.5, 0.9), long: between(rnd, 2, 3.6) }
  })
  if (court) kinds.push(() => {
    const [x, z] = at(court.x, court.z, court.r)
    return { card: 'dust', x, y: f.ground(x, z) + between(rnd, 0.05, 0.5), z, wide: between(rnd, 0.07, 0.17), long: between(rnd, 1.6, 3.4) }
  })
  if (heights) {
    kinds.push(() => {
      const [x, z] = at(heights.x, heights.z, heights.r, 0.86)
      return { card: 'mist', x, y: f.ground(x, z) + between(rnd, 0.6, 2.4), z, wide: between(rnd, 1.2, 2), long: between(rnd, 5, 9) }
    }, () => {
      const [x, z] = at(heights.x, heights.z, heights.r)
      return { card: 'stream', x, y: f.ground(x, z) + between(rnd, 2.6, 9), z, wide: between(rnd, 0.04, 0.09), long: between(rnd, 2.4, 5) }
    })
  }
  if (!kinds.length) return spots
  for (let i = 0; i < most; i++) spots.push({ ...kinds[i % kinds.length](rnd), giant: false })
  return mixed(spots, rnd)
}
