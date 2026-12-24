// The four city landmarks as plain numbers and rules: what each is called, when it opens, how big it stands and the
// small buff it gives its city. Pure: no three.js, no DOM. Tested in landmark-monuments.test.ts.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import type { BuildingId, BuildingStats } from '../../economy/upgrades/index.ts'

/** A landmark is raised at base level 4 and finished at level 5. */
export type LandmarkLevel = 4 | 5
export const LANDMARK_UNLOCK_LEVEL = 4
export const LANDMARK_FULL_LEVEL = 5

export interface LandmarkSpec {
  name: string
  /** One line for the unlock card. */
  blurb: string
  /** Metres to its highest solid point, by level. */
  height: Readonly<Record<LandmarkLevel, number>>
  /** Nothing solid stands further than this from its middle (m). */
  radius: number
  /** What it strengthens. */
  buff: {
    label: string
    building: BuildingId
    stat: string
    /** Share added, by level. */
    share: Readonly<Record<LandmarkLevel, number>>
  }
}

export const LANDMARKS: Readonly<Record<FactionId, Readonly<LandmarkSpec>>> = {
  tide: {
    name: 'The Glacial Spire & Conduit',
    blurb: 'A living shard of the first glacier, its meltwater led round it in silver.',
    height: { 4: 72, 5: 92 },
    radius: 19,
    buff: { label: 'Deep Reserves', building: 'citadel-vault', stat: 'essenceCap', share: { 4: 0.04, 5: 0.08 } },
  },
  stone: {
    name: 'The Colossal Monolith Arch',
    blurb: 'Two mountains leaning on one keystone, with the heart of the quarry hung between them.',
    height: { 4: 47, 5: 70 },
    radius: 20.5,
    buff: { label: 'Bedrock Walls', building: 'outer-walls', stat: 'hp', share: { 4: 0.04, 5: 0.08 } },
  },
  flame: {
    name: 'The Obsidian Crucible Tower',
    blurb: 'Black glass around a vein of fire. The crucible at its crown is never let go cold.',
    height: { 4: 73, 5: 84 },
    radius: 19,
    buff: { label: 'Undying Heat', building: 'blacksmith', stat: 'forgeSpeed', share: { 4: 0.04, 5: 0.08 } },
  },
  gale: {
    name: 'The Sky-Bell Sanctuary',
    blurb: 'An open belfry on a crag, where the wind itself rings the hour.',
    height: { 4: 66, 5: 80 },
    radius: 20,
    buff: { label: 'Ringing Drill', building: 'training-ground', stat: 'trainSpeed', share: { 4: 0.04, 5: 0.08 } },
  },
}

/** Which landmark level a base of this level has, or null while it is still locked. */
export function landmarkLevel(baseLevel: number): LandmarkLevel | null {
  if (!Number.isFinite(baseLevel) || baseLevel < LANDMARK_UNLOCK_LEVEL) return null
  return baseLevel >= LANDMARK_FULL_LEVEL ? 5 : 4
}

export interface LandmarkBuff {
  faction: FactionId
  level: LandmarkLevel
  label: string
  /** "+8% ..." for the HUD. */
  text: string
  building: BuildingId
  stat: string
  multiplier: number
}

const STAT_WORDS: Readonly<Record<string, string>> = {
  essenceCap: 'essence storage', hp: 'outer wall health', forgeSpeed: 'forging speed', trainSpeed: 'training speed',
}

/** The buff a base of this level gets, or null while its landmark is locked. */
export function landmarkBuff(faction: FactionId, baseLevel: number): LandmarkBuff | null {
  const level = landmarkLevel(baseLevel)
  if (level === null) return null
  const { buff } = LANDMARKS[faction]
  const share = buff.share[level]
  return {
    faction, level, label: buff.label, building: buff.building, stat: buff.stat, multiplier: 1 + share,
    text: `+${Math.round(share * 100)}% ${STAT_WORDS[buff.stat]}`,
  }
}

/** A structure's stats with the landmark's buff in them. Buildings it does not touch come back as they were. */
export function applyLandmarkBuff<B extends BuildingId>(
  building: B, stats: Readonly<BuildingStats[B]>, buff: LandmarkBuff | null,
): BuildingStats[B] {
  const out = { ...stats } as BuildingStats[B]
  if (!buff || buff.building !== building) return out
  const numbers = out as unknown as Record<string, number>
  const raw = numbers[buff.stat] * buff.multiplier
  // Whole amounts stay whole; paces keep two decimals.
  numbers[buff.stat] = Number.isInteger(numbers[buff.stat]) && numbers[buff.stat] >= 10 ? Math.round(raw) : Math.round(raw * 100) / 100
  return out
}

export function isFactionId(v: unknown): v is FactionId {
  return FACTION_IDS.includes(v as FactionId)
}

/** Any number as a seed that `makeRng` can use. */
export function cleanSeed(seed: number | undefined): number {
  return Number.isFinite(seed) ? Math.trunc(seed as number) | 0 : 1
}
