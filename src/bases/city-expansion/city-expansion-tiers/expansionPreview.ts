// What the next city level brings, for an upgrade screen to show before anybody pays for it. Pure: numbers and words.
import type { FactionId } from '../../core/index.ts'
import { BUILDINGS, type BuildingKind, type DistrictGroup } from './buildings.ts'
import {
  FACTION_RING_PRESETS, TIER_NAMES, TOP_TIER, cityTierOf, tierStats, towerCount,
  type CityRingPreset, type CityTier, type TierStats,
} from './tierRingLayouts.ts'

export interface NewBuilding {
  building: BuildingKind
  name: string
  group: DistrictGroup
  count: number
  /** Whether the city has none of these yet. */
  first: boolean
  /** Soldiers all of them house. */
  garrison: number
  /** Where they will stand, for a map or a ghost in the world. */
  slotIds: string[]
}

export interface NewWallRing {
  ring: CityTier
  name: string
  height: number
  thickness: number
  towers: number
  garrison: number
  /** Metres round its outer face. */
  length: number
}

export interface ExpansionPreview {
  faction: FactionId
  cityName: string
  from: CityTier
  to: CityTier
  title: string
  /** The bands of the city that open. */
  wards: string[]
  /** Kinds the city does not have yet come first, then the most numerous. */
  buildings: NewBuilding[]
  walls: NewWallRing[]
  before: TierStats
  after: TierStats
  /** `after` less `before`. */
  added: TierStats
  /** The same in short lines, ready to show. */
  lines: string[]
}

const counted = (b: NewBuilding): string => (b.count === 1 ? BUILDINGS[b.building].name : `${b.count} ${BUILDINGS[b.building].plural}`)

/** Going from one level to a higher one (the next unless given); null if there is none higher to go to. */
export function previewExpansion(preset: CityRingPreset, from: number, to: number = cityTierOf(from) + 1): ExpansionPreview | null {
  const a = cityTierOf(from)
  const b = cityTierOf(to)
  if (b <= a) return null
  const opened = preset.rings.filter((r) => r.tier > a && r.tier <= b)
  const had = new Set(preset.rings.filter((r) => r.tier <= a).flatMap((r) => r.slots.map((s) => s.building)))

  const byKind = new Map<BuildingKind, NewBuilding>()
  for (const s of opened.flatMap((r) => r.slots)) {
    const spec = BUILDINGS[s.building]
    let entry = byKind.get(s.building)
    if (!entry) {
      entry = { building: s.building, name: spec.name, group: spec.group, count: 0, first: !had.has(s.building), garrison: 0, slotIds: [] }
      byKind.set(s.building, entry)
    }
    entry.count++
    entry.garrison += spec.garrison
    entry.slotIds.push(s.id)
  }
  const buildings = [...byKind.values()].sort((x, y) => Number(y.first) - Number(x.first) || y.count - x.count)

  const walls = opened.map((r): NewWallRing => ({
    ring: r.tier,
    name: r.wall.name,
    height: r.wall.height,
    thickness: r.wall.thickness,
    towers: towerCount(r.wall),
    garrison: r.wall.garrison,
    length: (r.wall.halfWidth + r.wall.halfDepth + r.wall.thickness * 2) * 4,
  }))

  const before = tierStats(preset, a)
  const after = tierStats(preset, b)
  const added = Object.fromEntries(
    (Object.keys(after) as (keyof TierStats)[]).map((k) => [k, after[k] - before[k]]),
  ) as unknown as TierStats

  const firsts = buildings.filter((x) => x.first)
  const more = buildings.filter((x) => !x.first)
  return {
    faction: preset.faction,
    cityName: preset.name,
    from: a,
    to: b,
    title: `${preset.name}: ${TIER_NAMES[a]} to ${TIER_NAMES[b]}`,
    wards: opened.map((r) => r.name),
    buildings,
    walls,
    before,
    after,
    added,
    lines: [
      ...opened.map((r) => `Opens the ${r.name}`),
      ...(firsts.length > 0 ? [`New: ${firsts.map(counted).join(', ')}`] : []),
      ...(more.length > 0 ? [`More: ${more.map(counted).join(', ')}`] : []),
      ...walls.map((w) => `${w.name}: ${w.height} m high, ${w.towers} towers`),
      `Garrison ${before.garrison} to ${after.garrison} (+${added.garrison})`,
      `City ${before.width} x ${before.depth} m to ${after.width} x ${after.depth} m`,
    ],
  }
}

/** All the steps still ahead of a city, one level at a time. */
export function previewRoadmap(preset: CityRingPreset, from: number = 1): ExpansionPreview[] {
  const out: ExpansionPreview[] = []
  for (let t = cityTierOf(from); t < TOP_TIER; t++) {
    const step = previewExpansion(preset, t)
    if (step) out.push(step)
  }
  return out
}

/** The next step for a faction's own preset; null at the top level. */
export function previewNextTier(faction: FactionId, tier: number): ExpansionPreview | null {
  return previewExpansion(FACTION_RING_PRESETS[faction], tier)
}
