// Every number and colour of the plugin (pure). Colours are the tokens' own (src/art/faction-tokens.ts), nothing else.
import { FACTION_TOKENS, type Hex } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'

export type LifeQuality = 'low' | 'medium' | 'high'

/** What each quality pays for. `low` is for phones. `wall`: most banners on the walls of one view. */
export const BUDGET: Readonly<Record<LifeQuality, { wall: number; drift: number; birds: number }>> = {
  low: { wall: 12, drift: 80, birds: 8 },
  medium: { wall: 20, drift: 170, birds: 14 },
  high: { wall: 28, drift: 280, birds: 20 },
}

/** With Reduce motion: this share of the particles, and everything moves this much slower. */
export const CALM = { drift: 0.35, pace: 0.4 } as const

// ---- banners

export interface ClothLook {
  field: Hex
  /** the band round the edge, and the bar and pole */
  trim: Hex
  /** the emblem and the pattern under it */
  thread: Hex
}

const cloth = (f: FactionId): ClothLook => {
  const t = FACTION_TOKENS[f]
  return { field: t.details.banner, trim: t.materials.metal.albedo, thread: t.hud.accent }
}
export const CLOTH: Readonly<Record<FactionId, ClothLook>> = {
  stone: cloth('stone'), flame: cloth('flame'), tide: cloth('tide'), gale: cloth('gale'),
}

/** How strongly the wind blows in each city: the cloth's pace and reach. */
export const WIND: Readonly<Record<FactionId, number>> = { stone: 0.7, flame: 0.9, tide: 0.85, gale: 1.35 }

// ---- particles

export type DriftShape = 'ember' | 'snow' | 'dust' | 'petal'

export interface DriftLook {
  shape: DriftShape
  /** most of them, and the `share` that is the other thing: ash, mist, coarse grains, leaves */
  color: Hex
  other: Hex
  share: number
  /** metres a second, and how far they sway (m) */
  go: readonly [number, number, number]
  sway: number
  /** half a card's width, smallest and largest (m) */
  size: readonly [number, number]
  /** 0 lit by the sky .. 1 shines by itself */
  glow: number
  alpha: number
}

const T = FACTION_TOKENS
export const DRIFT: Readonly<Record<FactionId, DriftLook>> = {
  // embers climbing on hot air, with flakes of ash among them
  flame: { shape: 'ember', color: T.flame.materials.glow.emissive, other: T.flame.details.weathering, share: 0.25, go: [0.35, 0.75, 0.2], sway: 0.7, size: [0.06, 0.13], glow: 1, alpha: 0.95 },
  // snow, and a few wide sheets of mist along the ground
  tide: { shape: 'snow', color: T.tide.details.weathering, other: T.tide.day.sky.horizon, share: 0.04, go: [0.3, -0.7, 0.22], sway: 0.5, size: [0.06, 0.13], glow: 0.15, alpha: 0.9 },
  // stone dust hanging in the sun
  stone: { shape: 'dust', color: T.stone.day.lighting.sun.color, other: T.stone.materials.trim.albedo, share: 0.3, go: [0.16, -0.04, 0.1], sway: 0.9, size: [0.05, 0.1], glow: 0.2, alpha: 0.7 },
  // petals and leaves running on the wind
  gale: { shape: 'petal', color: T.gale.materials.glow.albedo, other: T.gale.materials.trim.albedo, share: 0.4, go: [2.1, -0.32, 1.2], sway: 1.1, size: [0.1, 0.19], glow: 0.05, alpha: 1 },
}

/** The box of air round the camera that the particles live in (m): wider and higher than the city's own motes'. */
export const DRIFT_BOX = { x: 42, y: 11, z: 42 } as const

// ---- birds

export interface BirdLook {
  color: Hex
  flocks: number
  /** radius of their circles and height over the ground (m), smallest and largest */
  radius: readonly [number, number]
  height: readonly [number, number]
  /** metres a second, wing beats a second, the share of the time they only glide */
  speed: number
  beat: number
  glide: number
  /** half the span (m) */
  size: number
}

export const BIRDS: Readonly<Record<FactionId, BirdLook>> = {
  // crows over the smoke
  flame: { color: T.flame.details.weathering, flocks: 3, radius: [34, 62], height: [30, 44], speed: 8, beat: 2.6, glide: 0.35, size: 1.2 },
  // gulls
  tide: { color: T.tide.details.weathering, flocks: 3, radius: [38, 72], height: [26, 40], speed: 9, beat: 1.9, glide: 0.55, size: 1.5 },
  // hawks, high up and hardly beating
  stone: { color: T.stone.details.weathering, flocks: 3, radius: [30, 58], height: [36, 54], speed: 7, beat: 1.5, glide: 0.8, size: 1.8 },
  // swift parties on the wind
  gale: { color: T.gale.details.weathering, flocks: 3, radius: [40, 84], height: [28, 50], speed: 13, beat: 3.6, glide: 0.45, size: 1 },
}

/** How many particles are drawn: the quality's, the drawer's share and Reduce motion together. */
export function driftCount(quality: LifeQuality, share: number, calm: boolean): number {
  const k = Math.min(1, Math.max(0, share)) * (calm ? CALM.drift : 1)
  return k ? Math.max(1, Math.round(BUDGET[quality].drift * k)) : 0
}
