// Every number the harness judges by. Pure: no three.js here.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

export type CityQaTier = 1 | 2 | 3 | 4 | 5
export type CityQaProfile = 'mobile' | 'desktop'

export interface CityQaViewport {
  id: string
  width: number
  height: number
  pixelRatio: number
  /** Which quality the city is asked for, and which budget it must keep. */
  profile: CityQaProfile
}

export interface CityQaBudget {
  /** A frame of the city alone, its shadow pass included, in its dearest view. */
  drawCalls: number
  triangles: number
  /** The slowest frame but for one in twenty, in milliseconds: 60 a second. */
  frameMs: number
}

export const QA_FACTIONS: readonly FactionId[] = FACTION_IDS
export const QA_TIERS: readonly CityQaTier[] = [1, 5]
export const TIER_NAMES: Readonly<Record<CityQaTier, string>> = {
  1: 'Starter Outpost',
  2: 'Tier 2',
  3: 'Tier 3',
  4: 'Tier 4',
  5: 'Giant City',
}

export const QA_VIEWPORTS: readonly Readonly<CityQaViewport>[] = [
  { id: '1280x800', width: 1280, height: 800, pixelRatio: 1, profile: 'desktop' },
  { id: '844x390', width: 844, height: 390, pixelRatio: 2, profile: 'mobile' },
]

/** Draw calls and triangles are the same as the city performance manager's budget (OV-20). */
export const QA_BUDGETS: Readonly<Record<CityQaProfile, Readonly<CityQaBudget>>> = {
  mobile: { drawCalls: 220, triangles: 450_000, frameMs: 1000 / 60 },
  desktop: { drawCalls: 600, triangles: 1_800_000, frameMs: 1000 / 60 },
}

export interface CityQaLook {
  /** Least share of the picture the city fills. */
  coverage: number
  /** Least mean step in brightness (0-255) from one pixel to the next, on the city. */
  detail: number
  /** Most of the city that may be one plain tone (blocks of 8 x 8 pixels without any grain). */
  flat: number
  /** Most of the city that may be burnt out to white, or lost in black. */
  white: number
  black: number
}

export const QA_LOOK: Readonly<CityQaLook> = { coverage: 0.08, detail: 2, flat: 0.35, white: 0.15, black: 0.3 }

export const QA_RULES = {
  /** A tier 5 city spans at least this many times the tier 1 city, or is built of this many times the triangles. */
  growth: 1.2,
  /** Least distance (0-441, red green blue) between two factions' average colour at one tier. */
  distinct: 8,
  /** Timed frames, after this many that are not counted. */
  frames: 60,
  warmFrames: 8,
  /** On a software renderer the times say nothing about a phone, so only a few are taken. */
  softwareFrames: 2,
} as const
