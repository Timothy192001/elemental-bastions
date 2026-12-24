// What a city's defences are at each of the five tiers, per faction. Pure numbers and words, no drawing.
import { clamp, type FactionId } from '../../core/index.ts'
import { getBuildingStats } from '../../economy/upgrades/index.ts'

export type FortTier = 1 | 2 | 3 | 4 | 5
export const FORT_TIERS: readonly FortTier[] = [1, 2, 3, 4, 5]

export type WallKind = 'palisade' | 'curtain' | 'double'
export type MerlonShape = 'block' | 'tongue' | 'round' | 'crest'
export type ArchShape = 'corbel' | 'pointed' | 'round' | 'basket'
export type RoofShape = 'hip' | 'spike' | 'cone' | 'bell'
/** How the War Gate opens: leaves that swing, or a portcullis that lifts first. */
export type GateKind = 'leaves' | 'portcullis'

/** What sets a faction's fortress apart whatever its tier. */
export interface FortStyle {
  /** Sides of its towers: 4 is square, 12 and up are drawn round. */
  sides: number
  merlon: MerlonShape
  arch: ArchShape
  roof: RoofShape
  masonry: string
  turret: string
}

export const FORT_STYLES: Readonly<Record<FactionId, Readonly<FortStyle>>> = {
  stone: { sides: 4, merlon: 'block', arch: 'corbel', roof: 'hip', masonry: 'rough-faced slate blocks, moss in the joints', turret: 'Boulder Hurler' },
  flame: { sides: 8, merlon: 'tongue', arch: 'pointed', roof: 'spike', masonry: 'dark basalt with ember-lit seams', turret: 'Coalmouth Cannon' },
  gale: { sides: 16, merlon: 'round', arch: 'round', roof: 'cone', masonry: 'pale coursed limestone', turret: 'Whirl Horn' },
  tide: { sides: 12, merlon: 'crest', arch: 'basket', roof: 'bell', masonry: 'smooth blue-grey ashlar under frost', turret: 'Frost Lance' },
}

const NAMES: Readonly<Record<FactionId, readonly [string, string, string, string, string]>> = {
  stone: ['Fieldstone Stockade', 'Slate Curtain', 'Banded Slate Wall', 'Terraced Bulwark', 'Mountain Rampart'],
  flame: ['Charred Stockade', 'Basalt Curtain', 'Ironbound Basalt Wall', 'Furnace Bulwark', 'Caldera Rampart'],
  gale: ['Windbreak Stockade', 'Limestone Curtain', 'High Coursed Wall', 'Cloudstep Bulwark', 'Skyward Rampart'],
  tide: ['Driftwood Stockade', 'Quay Curtain', 'Frosted Sea Wall', 'Breakwater Bulwark', 'Glacier Rampart'],
}

/** All in metres. Heights are above the ground; a wall walk is where defenders stand. */
export interface FortDims {
  wall: {
    kind: WallKind
    /** The (upper) wall walk. */
    walk: number
    /** The lower terrace's walk; 0 where the wall has one tier. */
    lowWalk: number
    /** From the inner face to the outer one, at the walk. */
    thickness: number
    /** How much of that the upper tier takes. */
    upperThickness: number
    /** How far the foot spreads outward beyond `thickness`. */
    batter: number
    parapet: number
  }
  /** `half`: middle to flat side. `platform`: the floor of its top. */
  tower: { half: number; platform: number; spacing: number }
  corner: { half: number; platform: number }
  gate: {
    kind: GateKind
    /** Half the way through. */
    open: number
    /** Where the arch springs from, and its top. */
    spring: number
    crown: number
    half: number
    depth: number
    height: number
    towerHalf: number
    towerPlatform: number
  }
}

export const FORT_DIMS: Readonly<Record<FortTier, Readonly<FortDims>>> = {
  1: {
    wall: { kind: 'palisade', walk: 1.9, lowWalk: 0, thickness: 1.5, upperThickness: 1.5, batter: 0.35, parapet: 1.6 },
    tower: { half: 1.7, platform: 5.4, spacing: 26 },
    corner: { half: 1.7, platform: 5.4 },
    gate: { kind: 'leaves', open: 3, spring: 3.9, crown: 3.9, half: 4.9, depth: 2, height: 5.6, towerHalf: 0.8, towerPlatform: 5.6 },
  },
  2: {
    wall: { kind: 'curtain', walk: 5.4, lowWalk: 0, thickness: 2.4, upperThickness: 2.4, batter: 0.5, parapet: 1.9 },
    tower: { half: 2.6, platform: 8.6, spacing: 28 },
    corner: { half: 2.8, platform: 9.2 },
    gate: { kind: 'leaves', open: 3.2, spring: 2.9, crown: 4.7, half: 8.8, depth: 5, height: 7.6, towerHalf: 2.5, towerPlatform: 10 },
  },
  3: {
    wall: { kind: 'curtain', walk: 7.8, lowWalk: 0, thickness: 3.2, upperThickness: 3.2, batter: 0.8, parapet: 2 },
    tower: { half: 3.2, platform: 12.2, spacing: 30 },
    corner: { half: 3.7, platform: 13 },
    gate: { kind: 'leaves', open: 3.6, spring: 3.4, crown: 5.6, half: 11.2, depth: 7, height: 10.6, towerHalf: 3.4, towerPlatform: 14.4 },
  },
  4: {
    wall: { kind: 'double', walk: 13, lowWalk: 7.4, thickness: 5.6, upperThickness: 3, batter: 1.1, parapet: 2 },
    tower: { half: 4, platform: 17, spacing: 34 },
    corner: { half: 6, platform: 18 },
    gate: { kind: 'portcullis', open: 4.2, spring: 4.4, crown: 7.2, half: 14.5, depth: 9.5, height: 16, towerHalf: 4.7, towerPlatform: 21 },
  },
  5: {
    wall: { kind: 'double', walk: 19, lowWalk: 10.4, thickness: 7.2, upperThickness: 3.8, batter: 1.6, parapet: 2.2 },
    tower: { half: 4.9, platform: 24.5, spacing: 36 },
    corner: { half: 8, platform: 26 },
    gate: { kind: 'portcullis', open: 5, spring: 5.6, crown: 9.2, half: 18.2, depth: 13, height: 22, towerHalf: 6, towerPlatform: 30 },
  },
}

export interface FortificationSpecs extends FortDims {
  tier: FortTier
  faction: FactionId
  name: string
  style: Readonly<FortStyle>
  /** What stands at this tier, for an upgrade screen. */
  features: readonly string[]
  /** The Outer Walls levels (economy/upgrades, 1-10) this tier is the look of. */
  levels: readonly [number, number]
  /** At the first of those levels. */
  hp: number
  breachResistance: number
  /** Whether towers and bastions carry elemental turrets, and the walls war banners. */
  turrets: boolean
  banners: boolean
}

export function toFortTier(tier: number): FortTier {
  return (Number.isFinite(tier) ? clamp(Math.round(tier), 1, 5) : 1) as FortTier
}

/** The tier an Outer Walls level (1-10) is drawn as: a new one every second level. */
export function tierForWallLevel(level: number): FortTier {
  return toFortTier(Math.ceil((Number.isFinite(level) ? Math.floor(level) : 1) / 2))
}

function featuresOf(tier: FortTier, s: Readonly<FortStyle>): string[] {
  if (tier === 1) return ['Timber palisade on a fieldstone footing', 'Wooden watchtowers', 'Timber gate']
  const built = [`Battlements of ${s.masonry}`]
  if (tier === 2) return [...built, 'Stone watchtowers', 'Iron-bound War Gate']
  if (tier === 3) return [...built, 'Overhanging galleries', 'Roofed stone towers', 'Tall iron-bound War Gate', 'War banners']
  return [...built, 'Double-tiered walls', `${s.turret} hardpoints`, 'Corner bastions', 'Lifting portcullis', 'War banners']
}

/** Everything about a faction's defences at a tier (held within 1-5). */
export function getFortificationSpecs(tier: number, faction: FactionId): FortificationSpecs {
  const t = toFortTier(tier)
  const first = t * 2 - 1
  const stats = getBuildingStats('outer-walls', first)
  return {
    ...structuredClone(FORT_DIMS[t]) as FortDims,
    tier: t,
    faction,
    name: NAMES[faction][t - 1],
    style: FORT_STYLES[faction],
    features: featuresOf(t, FORT_STYLES[faction]),
    levels: [first, first + 1],
    hp: stats.hp,
    breachResistance: stats.breachResistance,
    turrets: t >= 4,
    banners: t >= 3,
  }
}
