// Shared shapes of the city theme kits: which surfaces a city is built from, and what describes a style. Pure.
import type { FactionId } from '../../core/index.ts'

/** The seven surfaces every city module is made of. A module names a surface; the theme decides how it looks. */
export type SurfaceId = 'masonry' | 'basalt' | 'timber' | 'roofTile' | 'paver' | 'metal' | 'cloth'

export const SURFACE_IDS: readonly SurfaceId[] = ['masonry', 'basalt', 'timber', 'roofTile', 'paver', 'metal', 'cloth']

/**
 * Metres one repeat of a surface covers. The same in every theme, so changing a city's theme never
 * needs its UVs changed. Timber's grain, a roof's fall and a banner's drop all run along V.
 */
export const SURFACE_TILE: Readonly<Record<SurfaceId, number>> = {
  masonry: 2.4,
  basalt: 2.4,
  timber: 1.2,
  roofTile: 1.6,
  paver: 2,
  metal: 0.8,
  cloth: 1,
}

/** How the years have treated it. */
export type ThemeVariant = 'kept' | 'weathered' | 'battered'

export const THEME_VARIANTS: readonly ThemeVariant[] = ['kept', 'weathered', 'battered']

/** How much moss, soot, chipping, patina and fading each variant shows. */
export const VARIANT_WEAR: Readonly<Record<ThemeVariant, number>> = { kept: 0.35, weathered: 1, battered: 1.7 }

/** Colours as 0xrrggbb (sRGB). */
export interface CityPalette {
  stone: number
  stoneAlt: number
  mortar: number
  basalt: number
  basaltAlt: number
  timber: number
  timberDark: number
  roof: number
  roofAlt: number
  paver: number
  paverAlt: number
  metal: number
  /** Rust, verdigris or soot in the metal's hollows. */
  patina: number
  cloth: number
  clothAccent: number
  /** What grows or settles on stone: moss, soot, lichen, salt. */
  growth: number
  /** Light in the basalt's seams; seen only where `basaltLook.ember` is above 0. */
  glow: number
}

export interface MasonryLook {
  courses: number
  /** Blocks in a course. */
  blocks: number
  /** 0..1: how uneven the courses and blocks are. */
  irregular: number
  /** Metres. */
  joint: number
  bevel: number
  relief: number
  /** 0..1 */
  pitting: number
  veins: number
  growth: number
  streaks: number
  rough: number
}

export interface BasaltLook {
  /** Fitted stones across one repeat. */
  cells: number
  /** 0..1: how glassy the split faces are. */
  gloss: number
  /** 0..1: glowing seams. */
  ember: number
  growth: number
}

export interface TimberLook {
  boards: number
  /** 0..1: how far it has bleached to silver. */
  silver: number
  /** 0..1: depth of the open grain and of the splits. */
  grain: number
  rough: number
}

export interface RoofLook {
  /** Half-round channel tiles, rounded fish scales, or flat shingles. */
  shape: 'barrel' | 'scale' | 'shingle'
  cols: number
  /** Even for 'scale' and 'shingle', which are laid staggered. */
  rows: number
  /** 0..1: how glassy the glaze is. */
  glaze: number
  growth: number
}

export interface PaverLook {
  shape: 'cobble' | 'hex' | 'sett' | 'pebble'
  /** Stones across one repeat. */
  cells: number
  growth: number
  rough: number
}

export interface MetalLook {
  /** 0..1 */
  hammered: number
  patina: number
  rough: number
}

export interface ClothLook {
  /** The band woven into the cloth. */
  motif: 'steps' | 'chevron' | 'feather' | 'wave'
  fade: number
}

/** One complete architectural style. */
export interface CityThemePreset {
  id: FactionId
  name: string
  summary: string
  palette: Readonly<CityPalette>
  masonryLook: Readonly<MasonryLook>
  basaltLook: Readonly<BasaltLook>
  timberLook: Readonly<TimberLook>
  roofLook: Readonly<RoofLook>
  paverLook: Readonly<PaverLook>
  metalLook: Readonly<MetalLook>
  clothLook: Readonly<ClothLook>
}

/** What a kit is made from. The same config always gives the same pictures. */
export interface ThemeConfig {
  faction: FactionId
  /** Where every stone, knot and stain falls. Default 1. */
  seed?: number
  /** Default 'weathered'. */
  variant?: ThemeVariant
  /** Pixels a side, a power of two from 64 to 1024. Default 256 on touch devices, else 512. */
  textureSize?: number
  /** Default 4. */
  anisotropy?: number
  /** Other colours in the same style (another map, another district). */
  palette?: Partial<CityPalette>
}
