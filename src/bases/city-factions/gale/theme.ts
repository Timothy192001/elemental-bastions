// What a Gale city is asked for, and the colours it is dressed in. Pure: no DOM, no three.js.
import { clamp, type FactionId } from '../../core/index.ts'

export type GaleTier = 1 | 2 | 3 | 4 | 5
export type GaleDetail = 'low' | 'medium' | 'high'

/** Colours as 0xrrggbb, laid over the painted (near white) surfaces. */
export interface GalePalette {
  /** cut limestone: retaining walls, stairs, bridges, houses */
  stone: number
  /** the living cliff and its pinnacles */
  cliff: number
  /** flagstones */
  paving: number
  cedar: number
  shingle: number
  brass: number
  /** the pennants' two dyes */
  cloth: number
  clothPale: number
  cloud: number
}

export interface GaleThemeOverrides {
  palette: Partial<GalePalette>
  /** 0 freshly cut .. 1 long weathered: stains, lichen, worn edges */
  weathering: number
  /** 0 still .. 1 the usual highland wind .. 2 a storm */
  wind: number
  /** 0 .. 1: how many pennants hang on the ropes */
  pennants: number
  /** 0 .. 1: how many cloud wisps drift by */
  clouds: number
  /** Mesh and texture richness. Left out: 'low' on a touch device, else 'medium'. */
  detail: GaleDetail
}

export interface GaleCityConfig {
  seed: number
  tier: GaleTier
  /** Whose colours the city wears. Gale's own if left out; the shapes stay the same for all four. */
  faction?: FactionId
  variations?: Partial<GaleThemeOverrides>
}

export interface GaleTheme extends Omit<GaleThemeOverrides, 'palette'> {
  seed: number
  tier: GaleTier
  faction: FactionId
  palette: GalePalette
}

export const GALE_PALETTES: Readonly<Record<FactionId, Readonly<GalePalette>>> = {
  gale: {
    stone: 0xfbf4e8, cliff: 0xf0e8da, paving: 0xece4d6, cedar: 0xd39c6c, shingle: 0x6a9896,
    brass: 0xe6bd72, cloth: 0x2a9093, clothPale: 0xf6eedb, cloud: 0xffffff,
  },
  stone: {
    stone: 0xb9b9a6, cliff: 0x9a9c8c, paving: 0xa8a694, cedar: 0x8a6a48, shingle: 0x5d7a4c,
    brass: 0x9c8a62, cloth: 0x3d8a38, clothPale: 0xe6dfc4, cloud: 0xf4f4ee,
  },
  flame: {
    stone: 0x8d7f78, cliff: 0x6c5f5c, paving: 0x7d7069, cedar: 0x7a4632, shingle: 0x9c3a30,
    brass: 0xd48a45, cloth: 0xc22e2a, clothPale: 0xf0d6ac, cloud: 0xe6dad4,
  },
  tide: {
    stone: 0xdde8ec, cliff: 0xb7c6cc, paving: 0xc4d2d8, cedar: 0x94806c, shingle: 0x35618e,
    brass: 0x8fb09a, cloth: 0x1d6fb4, clothPale: 0xe8f4f6, cloud: 0xf6fbff,
  },
}

/** Light and air that suit the city: a crisp, high, sunlit morning. Data only; whoever owns the lights reads it. */
export const GALE_ATMOSPHERE = {
  sunColor: 0xfff1d8,
  sunIntensity: 4.2,
  /** degrees above the horizon; compass direction with 0 = +z, 90 = +x */
  sunElevation: 38,
  sunAzimuth: 48,
  skyColor: 0x9cc7ea,
  hemiSky: 0xcfe2f4,
  hemiGround: 0xb7a688,
  hemiIntensity: 0.9,
  fogColor: 0xcfe0ec,
  fogNear: 140,
  fogFar: 620,
} as const

/** Texture edge in pixels per detail. */
export const GALE_TEXTURE: Readonly<Record<GaleDetail, number>> = { low: 256, medium: 512, high: 512 }

function isTouch(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
}

const share = (v: number | undefined, usual: number, most: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, most) : usual

export function resolveGaleTheme(config: GaleCityConfig): GaleTheme {
  const v = config.variations ?? {}
  const faction = config.faction ?? 'gale'
  const palette = { ...GALE_PALETTES[faction] }
  for (const [key, colour] of Object.entries(v.palette ?? {})) {
    if (typeof colour === 'number') palette[key as keyof GalePalette] = colour
  }
  const tier = Number.isFinite(config.tier) ? clamp(Math.round(config.tier), 1, 5) : 1
  return {
    seed: (Number.isFinite(config.seed) ? Math.floor(config.seed) : 0) >>> 0,
    tier: tier as GaleTier,
    faction,
    palette,
    weathering: share(v.weathering, 0.5, 1),
    wind: share(v.wind, 1, 2),
    pennants: share(v.pennants, 1, 1),
    clouds: share(v.clouds, 1, 1),
    detail: v.detail ?? (isTouch() ? 'low' : 'medium'),
  }
}
