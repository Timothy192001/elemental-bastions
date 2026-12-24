// Every number of the city's performance budget. Pure: no three.js here.
import type { FactionId } from '../../core/index.ts'

export type CityLodKind = 'district' | 'building' | 'prop' | 'foliage' | 'soldier'
export type CityProfile = 'mobile' | 'desktop'
/** 0 full detail, 1 middle, 2 far. */
export type LodLevel = 0 | 1 | 2

export const CITY_LOD_KINDS: readonly CityLodKind[] = ['district', 'building', 'prop', 'foliage', 'soldier']

export interface KindRule {
  /** Metres up to which each level is shown; past the last one nothing is drawn. */
  reach: readonly [number, number, number]
  /** Which levels cast a shadow. */
  cast: readonly [boolean, boolean, boolean]
  /** Distant copies of it may be left out when frames are late. Never people or houses: a player counts those. */
  thin: boolean
}

const EVER = Infinity

/** Distances for a 60 degree view; a narrower one sees further (`viewZoom`). */
export const KIND_RULES: Readonly<Record<CityLodKind, KindRule>> = {
  district: { reach: [70, 150, EVER], cast: [true, true, false], thin: false },
  building: { reach: [42, 105, EVER], cast: [true, true, false], thin: false },
  prop: { reach: [18, 42, 95], cast: [true, false, false], thin: true },
  foliage: { reach: [24, 60, 170], cast: [true, false, false], thin: true },
  soldier: { reach: [14, 38, 240], cast: [true, false, false], thin: false },
}

/** How far detail carries in each faction's air: sky-cliff clarity, stone dust, sea mist, forge smoke. */
export const FACTION_REACH: Readonly<Record<FactionId, number>> = { gale: 1.12, stone: 1, tide: 0.95, flame: 0.9 }

export interface CityBudget {
  /** Draw calls and triangles a frame, shadow pass included, for the city alone. */
  drawCalls: number
  triangles: number
  /** Texture memory on the graphics card (bytes, mip levels included). */
  textureBytes: number
}

const MB = 1024 * 1024
export const CITY_BUDGETS: Readonly<Record<CityProfile, Readonly<CityBudget>>> = {
  mobile: { drawCalls: 220, triangles: 450_000, textureBytes: 96 * MB },
  desktop: { drawCalls: 600, triangles: 1_800_000, textureBytes: 384 * MB },
}

export interface QualityStep {
  /** Share of the LOD distances. */
  distance: number
  /** Share of distant props and foliage kept. */
  density: number
  /** Advice for whoever owns the renderer: share of its pixel ratio, and draw the shadow map every n frames. */
  resolution: number
  shadowEvery: number
}

/** What is given up as frames get late, least visible first. No step changes a shader or a light, so none compiles. */
export const QUALITY_STEPS: readonly Readonly<QualityStep>[] = [
  { distance: 1, density: 1, resolution: 1, shadowEvery: 1 },
  { distance: 0.85, density: 0.8, resolution: 1, shadowEvery: 1 },
  { distance: 0.72, density: 0.65, resolution: 1, shadowEvery: 2 },
  { distance: 0.6, density: 0.5, resolution: 0.9, shadowEvery: 2 },
  { distance: 0.5, density: 0.4, resolution: 0.8, shadowEvery: 2 },
  { distance: 0.42, density: 0.3, resolution: 0.7, shadowEvery: 3 },
]

export const LOD_TUNING = {
  /** A finer level comes back only this share inside its distance, so nothing flickers at the line. */
  back: 0.92,
  /** Copies change level up to this share nearer or further than the rest, so a street never pops all at once. */
  jitter: 0.08,
  /** The budget may pull the distances in to this share, looked for in this many steps. */
  leastFit: 0.3,
  fitSteps: 56,
  /** The distances go out again only when there is room for this many steps more. */
  fitRoom: 3,
  /** Kits that sort their own detail are measured every this many updates. */
  meterEvery: 12,
  /** Largest error of a level made here, in pixels, where it is first shown (780 lines: 390 at pixel ratio 2). */
  errorPx: 1.5,
  errorLines: 780,
  /** A made level that keeps more than this share of the triangles is not worth another draw call. */
  worthwhile: 0.75,
} as const
