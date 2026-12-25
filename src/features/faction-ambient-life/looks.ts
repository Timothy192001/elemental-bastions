// Every number and colour of the plugin (pure). Colours are the tokens' own (src/art/faction-tokens.ts).
import { FACTION_TOKENS, type Hex } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'

export type AmbientQuality = 'low' | 'medium' | 'high'

export interface Budget {
  /** birds in all, shared by the groups in `KETTLES` */
  birds: number
  /** puffs to one column of smoke, and columns: over the outer quarter's own chimneys, and beyond the hills */
  puffs: number
  flues: number
  far: number
  /** embers, flakes and spray, or motes */
  drift: number
  /** Gale's ribbons on one city's walls, and its clouds */
  streamers: number
  clouds: number
}

/** What each quality pays for. `low` is for phones. */
export const BUDGET: Readonly<Record<AmbientQuality, Budget>> = {
  low: { birds: 9, puffs: 7, flues: 4, far: 2, drift: 200, streamers: 8, clouds: 5 },
  medium: { birds: 14, puffs: 10, flues: 6, far: 3, drift: 420, streamers: 12, clouds: 8 },
  high: { birds: 18, puffs: 13, flues: 8, far: 4, drift: 640, streamers: 16, clouds: 11 },
}

/** The most draw calls the plugin may add to any view. */
export const MOST_CALLS = 6

/** Reduce motion: everything at this pace, and this share of the drift. */
export const CALM = { pace: 0.4, drift: 0.4 } as const

const T = FACTION_TOKENS

export interface BirdLook {
  color: Hex
  /** half the span (m), metres a second, wing beats a second, and the share of the time it only glides */
  size: number
  speed: number
  beat: number
  glide: number
}

/** Large birds far out, on rising air. (Those right overhead are `city-wildlife-banners`' own.) */
export const BIRDS: Readonly<Record<FactionId, BirdLook>> = {
  flame: { color: T.flame.details.weathering, size: 1.7, speed: 7, beat: 1.7, glide: 0.72 },
  tide: { color: T.tide.details.weathering, size: 1.7, speed: 8, beat: 1.6, glide: 0.7 },
  stone: { color: T.stone.details.weathering, size: 2.1, speed: 7, beat: 1.2, glide: 0.86 },
  gale: { color: T.gale.details.weathering, size: 1.8, speed: 9, beat: 1.5, glide: 0.78 },
}

/** The columns of rising air they turn in: how far from the city's middle, how wide, how high (m). The first stands just
 *  outside the walls, the others out over the land. */
export const KETTLES: readonly { out: readonly [number, number]; radius: readonly [number, number]; high: readonly [number, number] }[] = [
  { out: [62, 74], radius: [15, 22], high: [34, 48] },
  { out: [105, 130], radius: [18, 28], high: [46, 66] },
  { out: [140, 175], radius: [22, 34], high: [58, 84] },
]

/** Homesteads out of sight: their smoke stands behind the crest of the nearest hills (`sky.ts`: about 154 m from z = 20). */
export const FAR_SMOKE = { z: 20, out: [164, 180], y: 2.5, scale: [4.2, 5.4] } as const

/** The share of the haze the smoke stands in. In all of it a column that far off has just the haze's colour, and is not seen. */
export const SMOKE_HAZE = 0.32

/** The scale of a column over one of the outer quarter's chimneys. */
export const FLUE_SMOKE = 0.95

/** Flame: sparks climbing off the braziers and out of the forge's flue. */
export const EMBER = { color: T.flame.materials.glow.emissive as Hex, forge: 0.3 } as const

/** Tide: `mist` is the share of wide, thin sheets of spray among the blown snow. It is torn off in
 *  plumes, one to so many metres of wall (`every`). */
export const SPRAY = { color: T.tide.details.weathering, mist: 0.14, every: 9 } as const

/** Stone: motes hang in bundles that lie along the light: how long and how wide (m). */
export const MOTES = { color: T.stone.day.lighting.sun.color, long: 8, wide: 1.2 } as const

/** Gale: ribbons on poles of their own in the parapet (m), and how far they keep from the flags that stand there. */
export const STREAMER = {
  colors: [T.gale.details.banner, T.gale.hud.accent, T.gale.materials.trim.albedo] as readonly Hex[],
  pole: 2.6, length: [5.5, 7.5], width: 0.27, clear: 1.3,
} as const

/** Gale: high cloud, in a square of air this wide that it crosses with the wind and comes into again (m). */
export const CLOUD = { span: 760, y: [150, 215], long: [95, 170], wide: [34, 60], speed: 3.2 } as const

/** How many are drawn of the drift. */
export const driftCount = (quality: AmbientQuality, calm: boolean): number => Math.round(BUDGET[quality].drift * (calm ? CALM.drift : 1))
