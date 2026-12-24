// The built-in city: the starter base, then rings of plots further out at every tier. Pure.
//
// It stands in for the real buildings until a host passes its own sites, blocks and channels.
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { boundsOf, starterBaseLayout, zoneOf, type Point, type Rect } from '../../layout/index.ts'
import { ROAD_THEMES } from './theme.ts'
import type { CityGap, CityRoadInput, PlazaSpec, RoadBlock, RoadClass, RoadSite, RoadTier, RoadTrunk } from './types.ts'

const cm = (v: number): number => Math.round(v * 100) / 100

/** Half the side of each ring road, and of the two channels: a moat round the starter walls and one in the outer city. */
export const RINGS = { 2: 75, 3: 109, 4: 160, 5: 194 } as const
export const CHANNELS = { moat: 54, outer: 135 } as const
/** Half the side of everything at a tier: the plots outside its last ring included. */
export const CITY_HALF: Readonly<Record<RoadTier, number>> = { 1: 43, 2: 92, 3: 124, 4: 177, 5: 212 }

/** A point `out` from the middle on one side, `along` it: 0 front (+z), 1 right (+x), 2 back, 3 left. */
function sidePoint(side: number, along: number, out: number): Point {
  const s = [0, 1, 0, -1][side]
  const c = [1, 0, -1, 0][side]
  return { x: cm(along * c + out * s), z: cm(out * c - along * s) }
}

const SIDE_YAW = [0, Math.PI / 2, Math.PI, -Math.PI / 2]

const between = (a: Point, b: Point): Rect => ({
  minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z),
})

/** Every site, wall, road and channel of all five tiers. */
export function builtInCity(faction: FactionId, seed: number): Required<CityRoadInput> {
  const rnd = makeRng(Math.imul(seed, 0x9e3779b1) + FACTION_IDS.indexOf(faction) + 1)
  const pick = (lo: number, hi: number): number => cm(lo + (hi - lo) * rnd())
  const base = starterBaseLayout(faction, seed)
  const sites: RoadSite[] = []
  const blocks: RoadBlock[] = []
  const trunks: RoadTrunk[] = []
  const gaps: CityGap[] = []
  const plazas: PlazaSpec[] = []

  // Tier 1: the starter base as it is laid out.
  for (const p of base.paths) {
    trunks.push({ id: p.id, kind: p.width > 5 ? 'avenue' : 'street', half: p.width / 2, start: p.start, end: p.end, since: 1 })
  }
  for (const s of base.solids) blocks.push({ id: s.id, since: 1, ...boundsOf(s.area) })
  for (const s of base.walls.segments) blocks.push({ id: `wall-${s.id}`, since: 1, ...boundsOf(s.area) })
  for (const i of base.interactions) {
    if (i.kind === 'door' || i.kind === 'counter' || i.kind === 'gate') sites.push({ id: i.id, x: i.x, z: i.z, yaw: i.yaw + Math.PI, since: 1 })
  }
  for (const id of ['training-ground', 'arena'] as const) {
    const c = zoneOf(base, id).centre
    const side = Math.sign(c.x)
    sites.push({ id, x: cm(side * 17.5), z: cm(c.z), yaw: (-side * Math.PI) / 2, since: 1 })
  }
  const spawn = zoneOf(base, 'spawn-plaza')
  plazas.push({ id: 'spawn-plaza', x: spawn.centre.x, z: spawn.centre.z, radius: cm(spawn.bounds.maxX - spawn.centre.x), lift: 0.45, since: 1 })

  const trunk = (id: string, kind: RoadClass, start: Point, end: Point, since: RoadTier): void => {
    trunks.push({ id, kind, start, end, since })
  }
  trunks.push({ id: 'front-gate', kind: 'avenue', half: 3, start: { x: 0, z: 28 }, end: { x: 0, z: 43 }, since: 1 })
  trunk('front-moat', 'avenue', { x: 0, z: 43 }, { x: 0, z: RINGS[2] }, 2)

  // Ring roads, and an avenue out through each side.
  for (const t of [2, 3, 4, 5] as const) {
    const r = RINGS[t]
    for (let side = 0; side < 4; side++) trunk(`ring-${t}-${side}`, t === 3 || t === 5 ? 'avenue' : 'street', sidePoint(side, -r, r), sidePoint(side, r, r), t)
    if (t > 2) for (let side = 0; side < 4; side++) trunk(`avenue-${t}-${side}`, 'avenue', sidePoint(side, 0, RINGS[(t - 1) as 2 | 3 | 4]), sidePoint(side, 0, r), t)
  }

  // Back streets between two rings, each on its own side of the avenue; those of tier 4 cross the channel on foot.
  const alleys: Record<number, number[][]> = {}
  for (const t of [3, 4, 5] as const) {
    alleys[t] = [0, 1, 2, 3].map((side) => {
      const inner = RINGS[(t - 1) as 2 | 3 | 4]
      const ways = t === 3 ? [rnd() < 0.5 ? -1 : 1] : [-1, 1]
      return ways.map((way) => {
        const along = way * pick(0.42, 0.66) * inner
        trunk(`alley-${t}-${side}-${way > 0 ? 'r' : 'l'}`, t === 4 ? 'lane' : 'street', sidePoint(side, along, inner), sidePoint(side, along, RINGS[t]), t)
        return cm(along)
      })
    })
  }

  // Raised squares where the avenues meet the third ring, and at two or three of the outer crossings.
  const square = (id: string, side: number, r: number, radius: number, lift: number, since: RoadTier): void => {
    plazas.push({ id, ...sidePoint(side, 0, r), radius, lift, since })
  }
  square('market-square', 0, RINGS[3], 10.5, 0.6, 3)
  const skip = 1 + Math.floor(rnd() * 3)
  for (const side of [1, 2, 3]) if (side !== skip) square(`outer-square-${side}`, side, RINGS[4], 10, 0.6, 4)
  square('grand-square', 0, RINGS[5], 12, 0.75, 5)
  // Plots: a row outside every ring, and one inside the third and fifth where there is room behind it.
  const row = (t: 2 | 3 | 4 | 5, out: boolean): void => {
    const r = RINGS[t]
    const [near, far] = out ? [r + 6, r + 16] : [r - 6, r - 15.5]
    // The back streets that run through this row.
    const through = alleys[out ? t + 1 : t]
    for (let side = 0; side < 4; side++) {
      const middle = sidePoint(side, 0, r)
      const square = plazas.find((p) => p.x === middle.x && p.z === middle.z)
      const ways = [[0, square ? square.radius + 4 : 5.5], ...(through?.[side] ?? []).map((a) => [a, 5.5])].sort((a, b) => a[0] - b[0])
      const edge = out ? r - 4 : far - 8
      const stops = [-edge, ...ways.flatMap(([a, room]) => [a - room, a + room]), edge]
      for (let i = 0; i < stops.length; i += 2) {
        let a = stops[i]
        for (;;) {
          const width = pick(17, 30)
          if (a + width > stops[i + 1]) break
          const id = `plot-${t}-${out ? 'o' : 'i'}-${side}-${sites.length}`
          const p = sidePoint(side, cm(a), near)
          const q = sidePoint(side, cm(a + width), far)
          const door = sidePoint(side, cm(a + width * pick(0.4, 0.6)), near)
          blocks.push({ id, since: t, ...between(p, q) })
          sites.push({ id, ...door, yaw: SIDE_YAW[side] + (out ? Math.PI : 0), since: t })
          a += width + pick(3, 8)
        }
      }
    }
  }
  row(2, true)
  row(3, false)
  row(3, true)
  row(4, true)
  row(5, false)
  row(5, true)

  const { half } = ROAD_THEMES[faction].gap
  const channel = (id: string, r: number, since: RoadTier): void => {
    for (let side = 0; side < 4; side++) gaps.push({ id: `${id}-${side}`, start: sidePoint(side, -r - half, r), end: sidePoint(side, r + half, r), half, since })
  }
  channel('moat', CHANNELS.moat, 2)
  channel('outer', CHANNELS.outer, 4)

  return { sites, blocks, trunks, gaps, plazas }
}
