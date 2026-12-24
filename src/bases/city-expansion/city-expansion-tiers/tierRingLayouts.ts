// A city as five concentric rings, one per level: ring 1 is the starter base, and each later level sets a band of new
// ground and a new curtain wall round what already stands. Nothing ever moves. Pure and JSON-safe.
//
// Metres round the city's middle, War Gate at +z, yaw 0 along +z (`atan2(x, z)`), as in `src/bases/layout/`.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { BASE_THEMES, LAYOUT } from '../../layout/index.ts'
import { BUILDINGS, type BuildingKind } from './buildings.ts'

export type CityTier = 1 | 2 | 3 | 4 | 5

export const CITY_TIERS: readonly CityTier[] = [1, 2, 3, 4, 5]
export const TOP_TIER: CityTier = 5

export const TIER_NAMES: Readonly<Record<CityTier, string>> = {
  1: 'Outpost',
  2: 'Fortified Town',
  3: 'Walled Keep',
  4: 'Stronghold City',
  5: 'Grand Bastion',
}

/** A side of the city: `front` is the War Gate's (+z), `right` is +x. */
export type Side = 'front' | 'right' | 'back' | 'left'

export const SIDES: readonly Side[] = ['front', 'right', 'back', 'left']

/** The way out through each side. */
export const SIDE_YAW: Readonly<Record<Side, number>> = {
  front: 0,
  right: Math.PI / 2,
  back: Math.PI,
  left: -Math.PI / 2,
}

export interface RingSlot {
  /** `r<ring>-<run>-<n>`, or a name of its own in ring 1. The same slot in every faction's city. */
  id: string
  building: BuildingKind
  x: number
  z: number
  /** The way the building's front looks. */
  yaw: number
}

export interface CurtainWall {
  name: string
  /** To the wall's inner face. */
  halfWidth: number
  halfDepth: number
  thickness: number
  height: number
  /** Towers along each of the wall's eight half sides, besides four at the corners and two at the War Gate. */
  midTowers: number
  /** Soldiers who man it. */
  garrison: number
  /** Sides walled shut until the next ring is built outside them, then opened to it. The front is the War Gate. */
  passages: Side[]
}

export interface RingLayout {
  tier: CityTier
  name: string
  wall: CurtainWall
  /** The street round the ring, against the wall inside it; 0 in ring 1, which has the plaza. */
  roadWidth: number
  slots: RingSlot[]
}

/** One faction's city at every level. */
export interface CityRingPreset {
  schema: 1
  id: string
  name: string
  faction: FactionId
  /** Ring 1 first. A city of level n is the first n of them. */
  rings: RingLayout[]
}

export const RING = {
  /** Clear ground between a wall and what stands beside it: its towers reach 1 m into this. */
  wallMargin: 2,
  /** Between the ring street and the buildings along it. */
  verge: 1,
  /** Half the strip kept clear for the four avenues. */
  avenueClear: 6,
  avenueWidth: 6,
  /** The least room between two neighbours. */
  minGap: 1.5,
} as const

const cm = (v: number): number => Math.round(v * 100) / 100

/** Half a side: from the avenue out to the corner, on the lower or higher end of x (front, back) or z (left, right). */
type Run = `${Side}-${'low' | 'high'}`

interface RingTemplate {
  tier: CityTier
  name: string
  wall: CurtainWall
  roadWidth: number
  /** What stands in each half side, from the avenue outward; the room left over is shared out between them. */
  runs: Readonly<Record<Run, readonly BuildingKind[]>>
}

/** Ring 1 has the starter base's own walls (`LAYOUT`), and is placed by hand round its plaza. */
const STARTER_RING: RingLayout = {
  tier: 1,
  name: 'Inner Ward',
  wall: {
    name: 'Starter Wall',
    halfWidth: LAYOUT.halfWidth,
    halfDepth: LAYOUT.halfDepth,
    thickness: LAYOUT.wallThickness,
    height: LAYOUT.wallHeight,
    midTowers: 0,
    garrison: 8,
    // The Citadel stands across the back.
    passages: ['left', 'right'],
  },
  roadWidth: 0,
  slots: [
    { id: 'plaza', building: 'plaza', x: 0, z: 0, yaw: SIDE_YAW.front },
    { id: 'citadel', building: 'citadel-keep', x: 0, z: -30, yaw: SIDE_YAW.front },
    { id: 'market', building: 'market', x: -25, z: 12, yaw: SIDE_YAW.right },
    { id: 'blacksmith', building: 'blacksmith', x: 25, z: 12, yaw: SIDE_YAW.left },
    { id: 'training-yard', building: 'training-yard', x: -25, z: -12, yaw: SIDE_YAW.right },
    { id: 'arena', building: 'sparring-ring', x: 25, z: -12, yaw: SIDE_YAW.left },
    { id: 'cottages', building: 'cottages', x: -18, z: 30, yaw: SIDE_YAW.right },
    { id: 'guardhouse', building: 'guardhouse', x: 18, z: 30, yaw: SIDE_YAW.left },
    { id: 'storehouse', building: 'storehouse', x: -25, z: -30, yaw: SIDE_YAW.right },
  ],
}

const RING_TEMPLATES: readonly RingTemplate[] = [
  {
    tier: 2,
    name: 'Lower Town',
    wall: { name: 'Town Wall', halfWidth: 66, halfDepth: 69, thickness: 3, height: 8, midTowers: 1, garrison: 8, passages: ['left', 'right', 'back'] },
    roadWidth: 5,
    runs: {
      'front-low': ['market-row', 'homes'],
      'front-high': ['workshops', 'homes'],
      'left-high': ['barracks', 'storehouse'],
      'left-low': ['stables', 'cottages'],
      'right-high': ['barracks', 'storehouse'],
      'right-low': ['homes'],
      'back-low': ['homes', 'homes'],
      'back-high': ['homes', 'homes'],
    },
  },
  {
    tier: 3,
    name: 'Middle City',
    wall: { name: 'Keep Wall', halfWidth: 97, halfDepth: 100, thickness: 4, height: 10, midTowers: 1, garrison: 16, passages: ['left', 'right', 'back'] },
    roadWidth: 5,
    runs: {
      'front-low': ['shrine', 'market-row', 'homes'],
      'front-high': ['barracks', 'workshops', 'homes'],
      'left-high': ['barracks', 'stables', 'storehouse'],
      'left-low': ['homes', 'homes', 'cottages'],
      'right-high': ['barracks', 'workshops', 'cottages'],
      'right-low': ['homes', 'shrine', 'storehouse'],
      'back-low': ['homes', 'homes', 'homes'],
      'back-high': ['homes', 'homes', 'homes'],
    },
  },
  {
    tier: 4,
    name: 'High Bailey',
    wall: { name: 'Stronghold Wall', halfWidth: 136, halfDepth: 139, thickness: 5, height: 12, midTowers: 2, garrison: 18, passages: ['left', 'right', 'back'] },
    roadWidth: 6,
    runs: {
      'front-low': ['grand-market', 'housing-quarter', 'housing-quarter'],
      'front-high': ['war-college', 'caravan-yard', 'housing-quarter'],
      'left-high': ['army-camp', 'barracks', 'stables'],
      'left-low': ['housing-quarter', 'shrine', 'housing-quarter'],
      'right-high': ['army-camp', 'barracks', 'workshops'],
      'right-low': ['housing-quarter', 'housing-quarter', 'storehouse'],
      'back-low': ['housing-quarter', 'shrine', 'housing-quarter', 'market-row'],
      'back-high': ['housing-quarter', 'workshops', 'housing-quarter', 'cottages'],
    },
  },
  {
    tier: 5,
    name: 'Outer City',
    wall: { name: 'Great Curtain Wall', halfWidth: 181, halfDepth: 184, thickness: 6, height: 15, midTowers: 2, garrison: 22, passages: [] },
    roadWidth: 7,
    runs: {
      'front-low': ['parade-ground', 'stables', 'caravan-yard', 'housing-quarter'],
      'front-high': ['grand-arena', 'grand-market', 'housing-quarter', 'housing-quarter'],
      'left-high': ['war-camp', 'workshops', 'housing-quarter'],
      'left-low': ['housing-quarter', 'shrine', 'housing-quarter', 'housing-quarter'],
      'right-high': ['war-camp', 'workshops', 'housing-quarter'],
      'right-low': ['housing-quarter', 'war-college', 'housing-quarter', 'housing-quarter'],
      'back-low': ['housing-quarter', 'housing-quarter', 'market-row', 'housing-quarter', 'storehouse'],
      'back-high': ['housing-quarter', 'housing-quarter', 'shrine', 'housing-quarter', 'storehouse'],
    },
  },
]

/** The outer face of a wall. */
export function outerHalf(w: CurtainWall): { x: number; z: number } {
  return { x: w.halfWidth + w.thickness, z: w.halfDepth + w.thickness }
}

/** How far out the middle of a ring's street runs. */
export function roadLine(inside: CurtainWall, roadWidth: number): { x: number; z: number } {
  const o = outerHalf(inside)
  return { x: o.x + RING.wallMargin + roadWidth / 2, z: o.z + RING.wallMargin + roadWidth / 2 }
}

function fillRing(t: RingTemplate, inside: CurtainWall): RingLayout {
  const line = roadLine(inside, t.roadWidth)
  const off = t.roadWidth / 2 + RING.verge
  const slots: RingSlot[] = []
  for (const side of SIDES) {
    const across = side === 'front' || side === 'back'
    // The front and back take the corners; the left and right fill in between them.
    const end = across ? t.wall.halfWidth - RING.wallMargin : line.z + t.roadWidth / 2
    const front = (across ? line.z : line.x) + off
    const out = side === 'front' || side === 'right' ? 1 : -1
    for (const [half, sign] of [['low', -1], ['high', 1]] as const) {
      const kinds = t.runs[`${side}-${half}`]
      const spare = end - RING.avenueClear - kinds.reduce((sum, k) => sum + BUILDINGS[k].width, 0)
      const gap = spare / kinds.length
      if (gap < RING.minGap) throw new Error(`Ring ${t.tier} has no room for its ${side}-${half} run: ${cm(gap)} m between buildings`)
      let at: number = RING.avenueClear
      kinds.forEach((building, i) => {
        const { width, depth } = BUILDINGS[building]
        const along = cm(sign * (at + width / 2))
        const deep = cm(out * (front + depth / 2))
        at += width + gap
        slots.push({
          id: `r${t.tier}-${side}-${half}-${i + 1}`,
          building,
          x: across ? along : deep,
          z: across ? deep : along,
          // Every front looks onto the ring street, toward the middle of the city.
          yaw: SIDE_YAW[SIDES[(SIDES.indexOf(side) + 2) % 4]],
        })
      })
    }
  }
  return { tier: t.tier, name: t.name, wall: { ...t.wall }, roadWidth: t.roadWidth, slots }
}

/** The five rings, the same for every faction. Copy them with `duplicateRingPreset`; do not change them. */
export const TIER_RING_LAYOUTS: readonly RingLayout[] = RING_TEMPLATES.reduce<RingLayout[]>(
  (rings, t) => [...rings, fillRing(t, rings[rings.length - 1].wall)],
  [STARTER_RING],
)

/** What a copy may change. Slots go by id: `null` clears one. */
export interface RingPresetOverrides {
  id?: string
  name?: string
  faction?: FactionId
  slots?: Record<string, Partial<Omit<RingSlot, 'id'>> | null>
  /** New slots, by the ring they belong to. */
  addSlots?: Partial<Record<CityTier, RingSlot[]>>
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

function tweakSlot(s: RingSlot, tweak: Partial<Omit<RingSlot, 'id'>>): RingSlot {
  // Copied, so an `undefined` changes nothing.
  const t = copy(tweak)
  const out: RingSlot = { ...s, ...t, id: s.id }
  if (t.building && t.x === undefined && t.z === undefined && Object.hasOwn(BUILDINGS, t.building)) {
    // A deeper or shallower building keeps its front where the old one had it: on the street.
    const back = (BUILDINGS[t.building].depth - BUILDINGS[s.building].depth) / 2
    out.x = cm(s.x - Math.sin(s.yaw) * back)
    out.z = cm(s.z - Math.cos(s.yaw) * back)
  }
  return out
}

/** A new preset from an old one, which is left as it was and shares nothing with the copy. An unknown slot id is an error. */
export function duplicateRingPreset(base: CityRingPreset, o: RingPresetOverrides = {}): CityRingPreset {
  const tweaks = o.slots ?? {}
  const known = new Set(base.rings.flatMap((r) => r.slots.map((s) => s.id)))
  for (const id of Object.keys(tweaks)) if (!known.has(id)) throw new Error(`No slot "${id}" to change`)
  const faction = o.faction ?? base.faction
  return {
    schema: 1,
    id: o.id ?? `${base.id}-copy`,
    // A city still called by its faction's own name takes the new faction's.
    name: o.name ?? (base.name === BASE_THEMES[base.faction].baseName ? BASE_THEMES[faction].baseName : base.name),
    faction,
    rings: copy(base.rings).map((r) => ({
      ...r,
      slots: [
        ...r.slots.flatMap((s) => {
          const t = Object.hasOwn(tweaks, s.id) ? tweaks[s.id] : undefined
          return t === null ? [] : [t ? tweakSlot(s, t) : s]
        }),
        ...copy(o.addSlots?.[r.tier] ?? []),
      ],
    })),
  }
}

const STONE_PRESET: CityRingPreset = {
  schema: 1,
  id: 'stone-rings',
  name: BASE_THEMES.stone.baseName,
  faction: 'stone',
  rings: copy([...TIER_RING_LAYOUTS]),
}

export const FACTION_RING_PRESETS: Readonly<Record<FactionId, CityRingPreset>> = Object.fromEntries(
  FACTION_IDS.map((faction) => [faction, duplicateRingPreset(STONE_PRESET, { id: `${faction}-rings`, faction })]),
) as Record<FactionId, CityRingPreset>

/** A whole level within 1-5, whatever was stored. */
export function cityTierOf(level: number): CityTier {
  return Math.min(TOP_TIER, Math.max(1, Math.floor(level) || 1)) as CityTier
}

export function ringsAt(preset: CityRingPreset, tier: CityTier): RingLayout[] {
  return preset.rings.filter((r) => r.tier <= tier)
}

export function towerCount(w: CurtainWall): number {
  return 4 + 2 + w.midTowers * 8
}

export function ringGarrison(r: RingLayout): number {
  return r.slots.reduce((sum, s) => sum + BUILDINGS[s.building].garrison, r.wall.garrison)
}

export interface TierStats {
  buildings: number
  wallRings: number
  towers: number
  garrison: number
  /** Outside the outermost wall, metres. */
  width: number
  depth: number
}

/** The whole city at a level, added up from what stands in it. */
export function tierStats(preset: CityRingPreset, tier: CityTier): TierStats {
  const rings = ringsAt(preset, tier)
  const edge = outerHalf(rings[rings.length - 1].wall)
  const sum = (of: (r: RingLayout) => number): number => rings.reduce((n, r) => n + of(r), 0)
  return {
    buildings: sum((r) => r.slots.length),
    wallRings: rings.length,
    towers: sum((r) => towerCount(r.wall)),
    garrison: sum(ringGarrison),
    width: edge.x * 2,
    depth: edge.z * 2,
  }
}
