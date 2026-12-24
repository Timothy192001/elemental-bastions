// How each faction's ground is laid and coloured. Pure data: a new skin (or map) is a new `ThemeConfig`, no code.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

/** How the road stones are cut: round field cobbles, waved setts, six-sided columns or long planks of slab. */
export type CobbleCut = 'round' | 'wave' | 'hex' | 'slab'
/** What runs in the channels. */
export type ChannelKind = 'water' | 'magma' | 'stream' | 'mist'
/** The mosaic's design. */
export type MosaicDesign = 'strata' | 'ripples' | 'tongues' | 'vanes'
export type FinialShape = 'cairn' | 'orb' | 'brazier' | 'spire'

/** 0xrrggbb each. */
export interface GroundPalette {
  /** three tones the road stones are mixed from */
  cobble: readonly [number, number, number]
  mortar: number
  /** what grows (or gathers) in the joints */
  moss: number
  /** cut stone: curbs, slabs, walls */
  dressed: number
  /** the second cut stone: steps' edges, copings, spokes */
  trim: number
  metal: number
  glow: number
  /** mosaic: ground, first, second, highlight */
  mosaic: readonly [number, number, number, number]
  flag: number
  soil: number
  /** the channel's deep and light colour */
  fluid: readonly [number, number]
}

export interface ThemeConfig {
  faction: FactionId
  cut: CobbleCut
  channel: ChannelKind
  design: MosaicDesign
  finial: FinialShape
  /** how often the mosaic's sector goes round */
  fold: number
  /** the balusters' outline from the foot up: radius, height, both 0..1; and how many sides they have */
  baluster: readonly (readonly [number, number])[]
  balusterSides: number
  /** 0..1: how overgrown the stones are, and how much of the open ground is bare soil */
  mossiness: number
  bareness: number
  /** 0..1: roughness of the stones where feet have polished them */
  polish: number
  /** 0..1: light in the road's joints */
  seamGlow: number
  palette: GroundPalette
}

export const GROUND_THEMES: Readonly<Record<FactionId, Readonly<ThemeConfig>>> = {
  stone: {
    faction: 'stone',
    cut: 'round',
    channel: 'stream',
    design: 'strata',
    finial: 'cairn',
    fold: 8,
    baluster: [[1, 0], [1, 0.14], [0.62, 0.2], [0.78, 0.5], [0.62, 0.8], [1, 0.86], [1, 1]],
    balusterSides: 4,
    mossiness: 0.62,
    bareness: 0.6,
    polish: 0.66,
    seamGlow: 0,
    palette: {
      cobble: [0x7d8078, 0x686b64, 0x8f8b7d],
      mortar: 0x4b463b,
      moss: 0x4f6630,
      dressed: 0x8b8d84,
      trim: 0x5d655f,
      metal: 0x4a443a,
      glow: 0x8dff78,
      mosaic: [0x8f8a78, 0x3d5a3c, 0x54605c, 0xb39a5c],
      flag: 0x76766c,
      soil: 0x574b39,
      fluid: [0x2c4a3e, 0x86a898],
    },
  },
  flame: {
    faction: 'flame',
    cut: 'hex',
    channel: 'magma',
    design: 'tongues',
    finial: 'brazier',
    fold: 9,
    baluster: [[1, 0], [1, 0.1], [0.5, 0.18], [0.86, 0.62], [0.52, 0.84], [1, 0.9], [1, 1]],
    balusterSides: 6,
    mossiness: 0.12,
    bareness: 0.72,
    polish: 0.5,
    seamGlow: 1,
    palette: {
      cobble: [0x45403f, 0x37353a, 0x534743],
      mortar: 0x231d1a,
      moss: 0x6b5f57,
      dressed: 0x57504e,
      trim: 0x553732,
      metal: 0x3a3230,
      glow: 0xff6a24,
      mosaic: [0x34302f, 0x7f2a22, 0xa5562c, 0xc4954a],
      flag: 0x433e3d,
      soil: 0x2f2a28,
      fluid: [0x1a1312, 0xff5a14],
    },
  },
  gale: {
    faction: 'gale',
    cut: 'slab',
    channel: 'mist',
    design: 'vanes',
    finial: 'spire',
    fold: 12,
    baluster: [[1, 0], [1, 0.08], [0.44, 0.14], [0.36, 0.5], [0.44, 0.86], [1, 0.92], [1, 1]],
    balusterSides: 8,
    mossiness: 0.4,
    bareness: 0.66,
    polish: 0.7,
    seamGlow: 0,
    palette: {
      cobble: [0xb9b3a2, 0xa7a498, 0xc8bfa8],
      mortar: 0x6d6852,
      moss: 0x7c8c4e,
      dressed: 0xc9c4b4,
      trim: 0x8b98a1,
      metal: 0x8a7448,
      glow: 0xe8f4fb,
      mosaic: [0xcfc8b6, 0x6f8796, 0xa9b8bf, 0xc0923f],
      flag: 0xaaa592,
      soil: 0x7f8a58,
      fluid: [0xb9c6cc, 0xf3f7fb],
    },
  },
  tide: {
    faction: 'tide',
    cut: 'wave',
    channel: 'water',
    design: 'ripples',
    finial: 'orb',
    fold: 10,
    baluster: [[1, 0], [1, 0.1], [0.5, 0.17], [0.95, 0.38], [0.72, 0.6], [0.4, 0.8], [1, 0.9], [1, 1]],
    balusterSides: 8,
    mossiness: 0.26,
    bareness: 0.3,
    polish: 0.42,
    seamGlow: 0,
    palette: {
      cobble: [0xa4b2b8, 0x8d9ea6, 0xb9c3c4],
      mortar: 0x67747a,
      moss: 0x5d7f70,
      dressed: 0xcdd8dc,
      trim: 0x7f9dae,
      metal: 0x6a7f86,
      glow: 0x8ee7ff,
      mosaic: [0xc6d0d2, 0x2b5b84, 0x4d8fa8, 0xdcd4b8],
      flag: 0xa9b8bf,
      soil: 0x8a9698,
      fluid: [0x135a78, 0x8edbe6],
    },
  },
}

export type ThemeOverride = Partial<Omit<ThemeConfig, 'palette'>> & { palette?: Partial<GroundPalette> }

/** The faction's theme with a map's own changes on top. */
export function groundTheme(faction: FactionId, over?: ThemeOverride): ThemeConfig {
  const base = GROUND_THEMES[faction]
  if (!base) throw new Error(`No ground theme for "${String(faction)}" (one of ${FACTION_IDS.join(', ')})`)
  return { ...base, ...over, faction, palette: { ...base.palette, ...over?.palette } }
}

export type GroundQuality = 'low' | 'medium' | 'high'

/** What a quality tier spends. */
export const GROUND_DETAIL: Readonly<Record<GroundQuality, {
  /** pixels across the road / open ground / mosaic pictures */
  cobblePx: number
  fieldPx: number
  mosaicPx: number
  /** metres between edge setts, raised cobbles a square metre, metres between balusters */
  sett: number
  proud: number
  baluster: number
  /** channel walls built block by block */
  courses: boolean
  /** boulders and pebbles a metre of channel */
  rocks: number
  embers: number
  anisotropy: number
}>> = {
  low: { cobblePx: 256, fieldPx: 256, mosaicPx: 128, sett: 0.62, proud: 0, baluster: 0.52, courses: false, rocks: 0.6, embers: 0.5, anisotropy: 2 },
  medium: { cobblePx: 512, fieldPx: 384, mosaicPx: 256, sett: 0.34, proud: 1.2, baluster: 0.38, courses: true, rocks: 1.1, embers: 1, anisotropy: 4 },
  high: { cobblePx: 512, fieldPx: 512, mosaicPx: 256, sett: 0.3, proud: 2.2, baluster: 0.32, courses: true, rocks: 1.6, embers: 1.6, anisotropy: 8 },
}
