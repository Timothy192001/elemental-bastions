// The walkable city as plain numbers (pure: no DOM, nothing drawn). Ten modules dress the same starter layout and none
// of them knows the others, so this is where they are kept out of each other's way: every step takes what stands
// already (streets, canals, people, houses, banners) and only fills what is left.
import { FACTION_IDS, FACTION_NAMES, makeRng, type FactionId } from '../../core/index.ts'
import { basePlacements, CENTERPIECE, type LandmarkPlacements } from '../../city-details/banners-emblems-water/index.ts'
import { FACTION_CITY_BLUEPRINTS, duplicateBlueprintWithOverrides, type CityBlueprint, type DensityTier } from '../../city-details/district-composer/index.ts'
import { siteFromLayout, type FloraSite } from '../../city-details/flora-foliage/index.ts'
import { cityGroundPlan, citySolids, groundTheme, type CityGroundPlan } from '../../city-details/ground-cobbles-paths/index.ts'
import { cityPlaces, type CityPlaces } from '../../city-details/lighting-atmosphere/index.ts'
import { SMITH, starterCitizenWaypoints, type CitizenWaypoint } from '../../city-details/living-citizens/index.ts'
import type { DistrictLot, PrefabId } from '../../city-details/modular-buildings/index.ts'
import { propFootprint, type PropKind, type PropPlacement } from '../../city-details/street-props/index.ts'
import { buildingPoints } from '../../hub/index.ts'
import {
  BASE_THEMES, distanceToPolygon, distanceToSegment, polygonsOverlap, starterBaseLayout, zoneOf,
  type BaseLayout, type Point, type Solid,
} from '../../layout/index.ts'
import type { InteractionPoint } from '../../walker/index.ts'

/** Everybody's city is laid out from this seed until bases have one of their own. */
export const CITY_SEED = 1

export type CityQuality = 'low' | 'medium' | 'high'

/** What each quality pays for. `low` is for phones: no sun shadows, the light versions of every module. */
export const CITY_QUALITY: Readonly<Record<CityQuality, {
  people: number; shadows: boolean; pixels: number; kit: number; walls: number; props: number; ranges: readonly [number, number]
}>> = {
  low: { people: 10, shadows: false, pixels: 1.25, kit: 128, walls: 256, props: 512, ranges: [11, 30] },
  medium: { people: 14, shadows: true, pixels: 1.5, kit: 256, walls: 512, props: 1024, ranges: [18, 45] },
  high: { people: 18, shadows: true, pixels: 2, kit: 512, walls: 512, props: 1024, ranges: [24, 60] },
}

/** The ground a building covers at scale 1, eaves and front steps included: x and z from its middle, front to +z. The
 *  same for every faction and variant (held to by the test). */
export const FOOTPRINT: Readonly<Record<PrefabId, readonly [x0: number, x1: number, z0: number, z1: number]>> = {
  'merchant-house': [-5.6, 5.6, -5.8, 6.6],
  // (its workshop wing apart: WING)
  'craftsman-guildhall': [-7.9, 7.9, -5.6, 6.1],
  'barracks-lodge': [-9.2, 9.2, -5.2, 5.9],
  'watch-gate-annex': [-10.3, 10.3, -4.1, 5.3],
  'tavern-hall': [-6.7, 6.7, -5.4, 8.7],
  'courtyard-shrine': [-7.1, 7.1, -7.1, 8.2],
}

/** The guildhall's workshop reaches forward on one side: -x, and +x where it is mirrored (variant 1). */
export const WING = { from: 0.8, to: 7.9, front: 8.9 } as const

/** The ground a lot takes: one box, or two for the guildhall. */
export function lotFootprint(l: DistrictLot): Point[][] {
  const [x0, x1, z0, z1] = FOOTPRINT[l.prefab]
  const box = (a: number, b: number, c: number, d: number): Point[] => corners(l.x, l.z, l.yaw ?? 0, a, b, c, d, l.scale ?? 1)
  if (l.prefab !== 'craftsman-guildhall') return [box(x0, x1, z0, z1)]
  const [a, b] = l.variant === 1 ? [WING.from, WING.to] : [-WING.to, -WING.from]
  return [box(x0, x1, z0, z1), box(a, b, z1, WING.front)]
}

function corners(x: number, z: number, yaw: number, x0: number, x1: number, z0: number, z1: number, k = 1): Point[] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).map(([a, b]) => ({ x: x + (a * c + b * s) * k, z: z + (b * c - a * s) * k }))
}

const ring = (x: number, z: number, r: number, n = 8): Point[] =>
  Array.from({ length: n }, (_, i) => ({ x: x + Math.sin(((i + 0.5) / n) * Math.PI * 2) * r, z: z + Math.cos(((i + 0.5) / n) * Math.PI * 2) * r }))

/** Which side of the avenue (-1 or 1 along x) a zone lies on. */
export const sideOf = (layout: BaseLayout, zone: Parameters<typeof zoneOf>[1]): 1 | -1 => (zoneOf(layout, zone).centre.x < 0 ? -1 : 1)

/** The buildings inside the walls: the Citadel's tower, the smiths' guildhall, homes behind, lodge and tavern in front. */
export function cityLots(layout: BaseLayout): DistrictLot[] {
  const forge = sideOf(layout, 'workshop')
  const smithy = layout.solids.find((s) => s.id === 'smithy')
  const mid = smithy ? (smithy.area[0].z + smithy.area[2].z) / 2 : zoneOf(layout, 'workshop').centre.z
  const inward = (side: number): number => (-side * Math.PI) / 2
  const lots: DistrictLot[] = [
    { prefab: 'watch-gate-annex', x: 0, z: -34, yaw: 0, floors: 5 },
    // mirrored on the far side, so its workshop wing always lies away from the anvil
    { prefab: 'craftsman-guildhall', x: forge * 31, z: mid, yaw: inward(forge), variant: forge < 0 ? 1 : 0, floors: 3 },
  ]
  for (const side of [-1, 1]) {
    lots.push(
      { prefab: 'merchant-house', x: side * 19.9, z: -32.9, yaw: 0, scale: 0.9, variant: side < 0 ? 0 : 1 },
      { prefab: 'merchant-house', x: side * 30.4, z: -32.9, yaw: 0, scale: 0.9, variant: 0 },
    )
  }
  lots.push(
    { prefab: 'barracks-lodge', x: sideOf(layout, 'training-ground') * 25, z: 33.6, yaw: Math.PI },
    { prefab: 'tavern-hall', x: -sideOf(layout, 'training-ground') * 27, z: 33.4, yaw: Math.PI, scale: 0.95 },
  )
  return lots
}

/** Takes places as they are asked for, as long as nothing else is there. */
export class Taken {
  readonly shapes: Point[][] = []
  private readonly layout: BaseLayout

  constructor(layout: BaseLayout) {
    this.layout = layout
  }

  /** Clear of the streets, of everybody who stands somewhere, and of what is there already. */
  free(area: Point[], room = 0.15): boolean {
    const { inner } = this.layout.walls
    const people = [...this.layout.npcs, ...this.layout.interactions, this.layout.spawn]
    const middle = { x: area.reduce((n, p) => n + p.x, 0) / area.length, z: area.reduce((n, p) => n + p.z, 0) / area.length }
    return area.every((p) => p.x > inner.minX + 0.6 && p.x < inner.maxX - 0.6 && p.z > inner.minZ + 0.6 && p.z < inner.maxZ - 0.6) &&
      this.layout.paths.every((w) => [...area, middle].every((p) => distanceToSegment(w.start, w.end, p.x, p.z) >= w.width / 2 + room)) &&
      people.every((p) => distanceToPolygon(area, p.x, p.z) >= 0.75) &&
      !this.shapes.some((s) => polygonsOverlap(s, area))
  }

  add(area: Point[]): void {
    this.shapes.push(area)
  }
}

/** Stalls, the smith's yard, racks, benches and a well: what the layout asks for first, then goods wherever there is room. */
export function cityProps(layout: BaseLayout, taken: Taken, seed: number, groundAt: (x: number, z: number) => number): PropPlacement[] {
  const rng = makeRng(seed * 7307 + 5)
  const out: PropPlacement[] = []
  const put = (kind: PropKind, x: number, z: number, yaw = 0, variant = 0, must = false): boolean => {
    const p: PropPlacement = { kind, x, z, yaw, variant, y: groundAt(x, z) }
    const area = propFootprint(p, 0.05)
    if (!must && !taken.free(area)) return false
    taken.add(area)
    out.push(p)
    return true
  }
  const m = sideOf(layout, 'marketplace')
  const f = sideOf(layout, 'workshop')
  const t = sideOf(layout, 'training-ground')
  const face = (side: number): number => (-side * Math.PI) / 2

  const stalls = layout.solids.filter((s) => s.id.startsWith('stall')).map(middleOf)
  stalls.forEach((p, i) => put('market-stall', p.x, p.z, face(m), i, true))
  const market = zoneOf(layout, 'marketplace')
  // a row by the street's end, looking across the square
  for (const k of [-1, 1]) put('market-stall', m * 21.5, market.centre.z + k * ((market.bounds.maxZ - market.bounds.minZ) / 2 - 1.2), k > 0 ? Math.PI : 0, k > 0 ? 2 : 1)
  for (const p of stalls) {
    put('produce', m * 28.4, p.z + 2.5, face(m) + 0.2, 0)
    put('barrel', m * 29.5, p.z + 2.5, 0, 1)
    put('crates', m * 31.9, p.z + 1.6, face(m), 1)
    put('pottery', m * 28.4, p.z - 2.4, face(m) - 0.2, 1)
  }

  const anvil = middleOf(layout.solids.find((s) => s.id === 'anvil')!)
  put('anvil', anvil.x, anvil.z, (f * Math.PI) / 2, 0, true)
  put('barrel', f * 22.05, anvil.z + 1.9, 0, 1) // open water barrel beside the quenching stone
  put('quench-trough', f * 20.6, anvil.z + 1.9, 0)
  put('weapon-rack', f * 17.2, anvil.z + 2.6, Math.PI)
  put('armor-rack', f * 24.2, anvil.z + 2.2, Math.PI)
  put('armor-rack', f * 23.2, anvil.z + 2.4, Math.PI)
  for (let i = 0; i < 5; i++) put(i % 2 ? 'crates' : 'barrel', f * (17 + i * 1.5), anvil.z - 10.2 + rng() * 0.5, rng() - 0.5, i)

  const yard = zoneOf(layout, 'training-ground')
  put('weapon-rack', t * 26, yard.bounds.maxZ - 1.1, Math.PI, 1)
  put('weapon-rack', t * 29, yard.bounds.maxZ - 1.1, Math.PI, 0)
  put('armor-rack', t * 31.4, yard.bounds.maxZ - 1.2, Math.PI)
  put('bench', t * 21.5, yard.bounds.minZ + 0.9, 0, 1)
  put('bench', t * 25.5, yard.bounds.minZ + 0.9, 0, 0)

  // a well and seats on the green before the tavern, a post where the avenue meets the back street
  const green = -t * 24
  if (put('well', green, 21.4, 0.2)) {
    put('bench', green - 3.3, 21.4, Math.PI / 2)
    put('bench', green + 3.3, 21.4, -Math.PI / 2, 1)
    put('bench', green, 18.4, 0, 1)
  }
  put('signpost', 4.1, layout.paths.find((p) => p.id === 'street-arena')!.start.z + 3.2, 0.3)
  put('signpost', -4.1, 24.4, -0.3, 1)
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) put(i % 2 ? 'crates' : 'barrel', side * (15.4 + i * 1.3), 27.2 + rng() * 0.6, rng(), i)
  return out
}

function middleOf(s: Solid): Point {
  return { x: s.area.reduce((n, p) => n + p.x, 0) / s.area.length, z: s.area.reduce((n, p) => n + p.z, 0) / s.area.length }
}

/** The citizens' places. The layout's crossing lies under the plaza's centrepiece: people go round it on their own side. */
export function cityWaypoints(layout: BaseLayout): CitizenWaypoint[] {
  const anvil = middleOf(layout.solids.find((s) => s.id === 'anvil')!)
  const f = sideOf(layout, 'workshop')
  const round = CENTERPIECE.reach + 1.6
  return starterCitizenWaypoints(layout).flatMap((w): CitizenWaypoint[] => {
    if (w.id === 'cross-front') return [-1, 1].map((s) => ({ ...w, id: `cross-front${s}`, x: s * round }))
    // the smith works at the anvil of the street props
    if (w.role === 'smith') return [{ ...w, x: anvil.x + f * SMITH.bar[2], z: anvil.z, prop: false }]
    const links = w.links?.flatMap((l) => (l !== 'cross-front' ? [l] : w.id === 'cross-back' ? ['cross-front-1', 'cross-front1'] : [`cross-front${w.x < 0 ? -1 : 1}`]))
    return [links ? { ...w, links } : w]
  })
}

/** Homes beyond the War Gate: the faction's own city plan copied, everything but its homes taken out, ramparts round it. */
export function outerQuarter(faction: FactionId, seed: number, density: DensityTier): CityBlueprint {
  const from = FACTION_CITY_BLUEPRINTS[faction]
  const none = <T extends { id: string }>(list: readonly T[], keep?: string): Record<string, null> =>
    Object.fromEntries(list.filter((x) => x.id !== keep).map((x) => [x.id, null]))
  const rampart = (id: string, x: number, z: number, yaw: number, width: number): CityBlueprint['districts'][number] => ({
    id, kind: 'warGate', x, z, yaw, width, depth: 4, props: [],
    plots: [{ id: 'run', kind: 'rampart', x: 0, z: 0, yaw: 0, width, depth: 4, height: 5 }],
  })
  return duplicateBlueprintWithOverrides(from, {
    id: `${from.id}-outer`,
    name: `${from.name}, outside the gate`,
    seed: from.seed + seed,
    density,
    origin: { x: 0, y: 0, z: OUTER.z, yaw: 0 },
    ground: { halfWidth: OUTER.halfWidth, halfDepth: OUTER.halfDepth },
    districts: { ...none(from.districts, 'residential'), residential: { x: 0, z: 5, width: 60, plots: { 'house-south-4': null } } },
    addDistricts: [
      rampart('far', 0, OUTER.halfDepth - 2, 0, OUTER.halfWidth * 2),
      rampart('west', 2 - OUTER.halfWidth, -2, Math.PI / 2, OUTER.halfDepth * 2 - 4),
      rampart('east', OUTER.halfWidth - 2, -2, Math.PI / 2, OUTER.halfDepth * 2 - 4),
    ],
    roads: none(from.roads),
    addRoads: [
      { id: 'gate-road', kind: 'grid', points: [{ x: 0, z: -OUTER.halfDepth }, { x: 0, z: 5 }], width: 6, lanternEvery: 8 },
      { id: 'lane', kind: 'grid', points: [{ x: -28, z: 5 }, { x: 28, z: 5 }], width: 4, lanternEvery: 11 },
    ],
  })
}

/** The outer quarter's ground starts under the gate's arch. */
export const OUTER = { z: 63, halfWidth: 40, halfDepth: 23 } as const

export interface CityPlanFull {
  faction: FactionId
  seed: number
  name: string
  layout: BaseLayout
  ground: CityGroundPlan
  heightAt: (x: number, z: number) => number
  lots: DistrictLot[]
  props: PropPlacement[]
  landmarks: LandmarkPlacements
  places: CityPlaces
  site: FloraSite
  waypoints: CitizenWaypoint[]
  points: InteractionPoint[]
  /** Everything planned so far as solids (houses, canals, props): for checks. */
  taken: readonly Point[][]
}

export const isFaction = (v: unknown): v is FactionId => (FACTION_IDS as readonly unknown[]).includes(v)

export function planCityDetails(faction: FactionId, seed: number = CITY_SEED): CityPlanFull {
  const layout = starterBaseLayout(faction, seed)
  const ground = cityGroundPlan(faction, seed, groundTheme(faction).channel, { layout, canalsAt: [], plazaSteps: 0 })
  ground.roads = []
  ground.plaza.balustrade = false
  const heightAt = (): number => 0
  const taken = new Taken(layout)

  const lots = cityLots(layout)
  for (const a of lots.flatMap(lotFootprint)) taken.add(a)
  for (const s of citySolids(ground)) taken.add([...s.area])
  const stays = layout.solids.filter((s) => !['keep', 'smithy', 'anvil'].includes(s.id) && !s.id.startsWith('stall'))
  for (const s of stays) taken.add([...s.area])

  // the hearth stands before the guildhall's front, beside its door and behind the smith
  const f = sideOf(layout, 'workshop')
  const anvil = middleOf(layout.solids.find((s) => s.id === 'anvil')!)
  const hearth = { x: f * 23.7, z: anvil.z }
  taken.add(ring(hearth.x, hearth.z, 1.3))

  /** The layout as the next module should see it: with all that stands by now. */
  const seen = (): BaseLayout => ({ ...layout, solids: [...stays, ...taken.shapes.map((area, i): Solid => ({ id: `taken-${i}`, zone: 'spawn-plaza', area, height: 2 }))] })

  // Reserve the archery lanes and forge canopy supports before scattering props and trees.
  const yard = zoneOf(layout, 'training-ground').centre
  taken.add(corners(Math.sign(yard.x) * 33.8, yard.z, 0, -1, 1, -5, 5))
  for (const u of [-1, 1]) for (const v of [-1, 1]) {
    taken.add(ring(hearth.x - f * 1.95 + u * 3.1, hearth.z + v * 3.25, 0.38))
  }
  const landmarks = basePlacements(seen())
  if (landmarks.centerpiece) taken.add(ring(landmarks.centerpiece.x, landmarks.centerpiece.z, CENTERPIECE.reach))
  for (const p of landmarks.guardians) taken.add(ring(p.x, p.z, 1.1))
  for (const p of [...landmarks.war, ...landmarks.pennants]) taken.add(ring(p.x, p.z, 0.35, 6))

  const props = cityProps(layout, taken, seed, heightAt)

  const own = cityPlaces(seen(), seed)
  // Keep trees off the plaza.
  taken.add(ring(0, 2, 14.5, 24))
  const places: CityPlaces = {
    ...own,
    fires: [
      ...own.fires,
      { id: 'forge-hearth', kind: 'hearth', x: hearth.x, y: 0, z: hearth.z, yaw: (-f * Math.PI) / 2, scale: 1, phase: 3 },
    ],
    vents: [{ x: hearth.x + f * 0.32, y: 5.7, z: hearth.z, scale: 1 }],
  }
  for (const p of places.fires) if (p.kind === 'lantern') taken.add(ring(p.x, p.z, 0.4, 6))

  return {
    faction, seed, layout, ground, heightAt, lots, props, landmarks, places,
    name: BASE_THEMES[faction].baseName || `${FACTION_NAMES[faction]} city`,
    site: siteFromLayout(seen()),
    waypoints: cityWaypoints(layout),
    points: [
      ...buildingPoints(layout),
      ...layout.interactions.filter((p) => p.id === 'citadel-door').map((p) => ({ zoneId: 'citadel', label: 'Citadel: your base', x: p.x, z: p.z })),
    ],
    taken: taken.shapes,
  }
}

/** The markets have different counters. Keep the workers and the crossing routes with their stalls. */
export function outpostWaypoints(plan: CityPlanFull): CitizenWaypoint[] {
  let vendor = 0
  const points = plan.waypoints.map((w) => {
    if (w.role === 'merchant') {
      const i = vendor++
      return { ...w, x: i % 2 ? 3.6 : -3.6, z: i < 2 ? 1.38 : -1.38, yaw: i < 2 ? 0 : Math.PI }
    }
    if (w.id.startsWith('cross-front')) return { ...w, x: Math.sign(w.x) * 9 }
    // Two extra corners carry the route past the far side of the stalls.
    if (w.id === 'cross-back') return { ...w, links: ['market-west', 'market-east'] }
    if (w.id.startsWith('plaza-')) return { ...w, x: Math.sign(w.x) * 8.5 }
    if (w.id.startsWith('merchant-')) return { ...w, x: Math.sign(w.x) * 12, z: 5 + (w.z - 7) * 0.3 }
    return w
  })
  return [
    ...points,
    { id: 'market-west', activity: 'pass', x: -9, z: -6, links: ['cross-front-1'] },
    { id: 'market-east', activity: 'pass', x: 9, z: -6, links: ['cross-front1'] },
  ]
}

export function outpostLots(plan: CityPlanFull): DistrictLot[] {
  return [
    { prefab: 'barracks-lodge', x: 0, z: -33.6 },
    ...plan.lots.filter((lot) => lot.prefab === 'craftsman-guildhall').map((lot) => ({ ...lot, floors: 2 })),
  ]
}
