// How a faction's landmarks are dressed, and what every builder here takes (pure).
import { FACTION_IDS, makeRng, type FactionId, type Rng } from '../../core/index.ts'

export type Detail = 'low' | 'medium' | 'high'

/** Colours as 0xrrggbb. */
export interface LandmarkPalette {
  /** Carved stone, and the darker stone of its footings. */
  stone: number
  stoneDark: number
  /** What settles on ledges: moss, soot, lichen, lime. */
  growth: number
  metal: number
  metalDark: number
  wood: number
  /** The banner's cloth: its field, its bands, and the thread of the emblem. */
  field: number
  band: number
  thread: number
  /** Inlays, coals, the light in the carvings. */
  glow: number
}

export interface ThemeConfig {
  faction: FactionId
  /** A whole number: the same faction and seed always build the same thing. */
  seed?: number
  detail?: Detail
  /** Colours to change, for a re-skinned district or another map. */
  palette?: Partial<LandmarkPalette>
}

export interface Theme {
  readonly faction: FactionId
  readonly seed: number
  readonly detail: Detail
  readonly palette: Readonly<LandmarkPalette>
}

export const PALETTES: Readonly<Record<FactionId, Readonly<LandmarkPalette>>> = {
  stone: {
    stone: 0x8b8c80, stoneDark: 0x5a5f58, growth: 0x55682f, metal: 0xa07a45, metalDark: 0x4a4335, wood: 0x5b4330,
    field: 0x3d5f36, band: 0x1f2c1e, thread: 0xdcc78f, glow: 0x8dff78,
  },
  flame: {
    stone: 0x6d6462, stoneDark: 0x3c3739, growth: 0x1d1a1a, metal: 0xb98445, metalDark: 0x3a3534, wood: 0x3b2721,
    field: 0x93231d, band: 0x2a1614, thread: 0xf0b25a, glow: 0xff7a3c,
  },
  gale: {
    stone: 0xcbc5b4, stoneDark: 0x8f9088, growth: 0x9a9a62, metal: 0xc3c8ca, metalDark: 0x66737d, wood: 0x8d7455,
    field: 0xe4dfd2, band: 0x5d7588, thread: 0x3e566b, glow: 0xcfeaff,
  },
  tide: {
    stone: 0xb9c6ca, stoneDark: 0x72868f, growth: 0x4f7768, metal: 0x86b5ac, metalDark: 0x2f5a62, wood: 0x6a5a4c,
    field: 0x1b5c96, band: 0x0d2c4e, thread: 0xd7eef2, glow: 0x8ee7ff,
  },
}

/** A faction by itself, or with a seed, a level of detail and colours of its own. */
export function resolveTheme(input: FactionId | ThemeConfig): Theme {
  const c: ThemeConfig = typeof input === 'string' ? { faction: input } : input
  if (!FACTION_IDS.includes(c.faction)) throw new Error(`No faction ${String(c.faction)}`)
  return {
    faction: c.faction,
    seed: Math.trunc(c.seed ?? 1) || 0,
    detail: c.detail ?? 'medium',
    palette: { ...PALETTES[c.faction], ...c.palette },
  }
}

/** Random numbers for one part of a theme: parts never disturb each other's. */
export function themeRng(theme: Theme, part: string): Rng {
  let h = Math.imul(theme.seed + 1, 0x9e3779b1) ^ (FACTION_IDS.indexOf(theme.faction) * 7919)
  for (let i = 0; i < part.length; i++) h = Math.imul(h ^ part.charCodeAt(i), 0x01000193)
  return makeRng(h)
}

/** Where a copy stands. Yaw 0 looks along +z. */
export interface Placement {
  x: number
  z: number
  y?: number
  yaw?: number
  scale?: number
}
