// How a faction dresses its street props (pure, plain JSON: a district is copied to another faction, or to another
// map, by handing the same placements another ThemeConfig). Nothing that builds a prop asks for the faction's name:
// it reads these colours and shapes, so a new look is a new theme and no new code.
import { FACTION_COLORS, FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'

export type CanopyShape = 'lean' | 'gable' | 'swept' | 'wave'
export type ValanceShape = 'square' | 'pointed' | 'swallow' | 'scallop'
export type LanternShape = 'box' | 'hex' | 'tall' | 'orb'
export type FinialShape = 'block' | 'spike' | 'vane' | 'drop'

export interface ThemeColors {
  wood: number
  woodDark: number
  stone: number
  stoneDark: number
  iron: number
  /** brass, bronze or silver: caps, cords, bosses */
  trim: number
  steel: number
  /** the two canopy stripes */
  clothA: number
  clothB: number
  leather: number
  clay: number
  wicker: number
  rope: number
  water: number
  /** lantern light */
  glow: number
}

export interface ThemeConfig {
  faction: FactionId
  seed: number
  canopy: CanopyShape
  valance: ValanceShape
  lantern: LanternShape
  finial: FinialShape
  colors: ThemeColors
  /** what is for sale */
  spices: number[]
  fruits: number[]
}

export type ThemeOverrides = Partial<Omit<ThemeConfig, 'colors' | 'seed'>> & { colors?: Partial<ThemeColors> }

type Look = Omit<ThemeConfig, 'faction' | 'seed'>

const LOOKS: Readonly<Record<FactionId, Look>> = {
  stone: {
    canopy: 'lean', valance: 'square', lantern: 'box', finial: 'block',
    colors: {
      wood: 0x9a7146, woodDark: 0x5f432b, stone: 0x9a968a, stoneDark: 0x66655d, iron: 0x54585a, trim: 0xb08d4c,
      steel: 0xb9bfc2, clothA: 0x3d6334, clothB: 0xe2d5b5, leather: 0x6b4529, clay: 0xb5673f, wicker: 0xc49a5c,
      rope: 0xc7ab78, water: 0x2c4a48, glow: 0xffd27a,
    },
    spices: [0xd09a2c, 0x8c4a24, 0x6d7a32, 0xb8482a],
    fruits: [0x8fae3a, 0xc9822e, 0x9a3b3a],
  },
  flame: {
    canopy: 'gable', valance: 'pointed', lantern: 'hex', finial: 'spike',
    colors: {
      wood: 0x7a4c33, woodDark: 0x422a20, stone: 0x6c6462, stoneDark: 0x413c3e, iron: 0x46423f, trim: 0xc0813a,
      steel: 0xb3aeaa, clothA: 0x94271f, clothB: 0xe3b468, leather: 0x4f2c1f, clay: 0x9c4a30, wicker: 0xa87843,
      rope: 0xb59163, water: 0x34403f, glow: 0xff9a48,
    },
    spices: [0xc8321e, 0xe08a1e, 0x7c2418, 0xd8b030],
    fruits: [0xc23a22, 0xe0872a, 0x7a2440],
  },
  gale: {
    canopy: 'swept', valance: 'swallow', lantern: 'tall', finial: 'vane',
    colors: {
      wood: 0xc0a478, woodDark: 0x8a7150, stone: 0xcfc9b9, stoneDark: 0x9a968a, iron: 0x6b7378, trim: 0xc9cfd2,
      steel: 0xc9d2d8, clothA: 0x7f9fb6, clothB: 0xf2ecdc, leather: 0x8a6242, clay: 0xc99a72, wicker: 0xd7b57a,
      rope: 0xd9c79c, water: 0x3f6470, glow: 0xffedc0,
    },
    spices: [0xe6cf7a, 0xb4a1c8, 0xa9b86a, 0xdba85c],
    fruits: [0xe6c23c, 0xb9cc5a, 0xe39a62],
  },
  tide: {
    canopy: 'wave', valance: 'scallop', lantern: 'orb', finial: 'drop',
    colors: {
      wood: 0x8f8372, woodDark: 0x565251, stone: 0xb9c8cd, stoneDark: 0x7e929b, iron: 0x4f5b62, trim: 0xa9bcc2,
      steel: 0xbecbd1, clothA: 0x215f8c, clothB: 0xe8f0ee, leather: 0x4f4a45, clay: 0x5c8794, wicker: 0xb7a27a,
      rope: 0xc4bb9c, water: 0x2f6f86, glow: 0x9fe8ff,
    },
    spices: [0x3f8f8a, 0xe4ddc8, 0xc9743e, 0x5a7f42],
    fruits: [0x7c4a8c, 0xe07a4a, 0x9fc06a],
  },
}

/** Scale the light of a 0xrrggbb colour. */
function lighten(c: number, k: number): number {
  const ch = (s: number): number => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k)))
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/** A faction's look. The seed weathers its timber, stone and cloth a little, so two districts are not twins. */
export function createTheme(faction: FactionId, seed = 1, overrides: ThemeOverrides = {}): ThemeConfig {
  if (!FACTION_IDS.includes(faction)) throw new Error(`unknown faction: ${String(faction)}`)
  const base = LOOKS[faction]
  const rng = makeRng(seed * 7919 + 17)
  const colors = { ...base.colors }
  for (const k of ['wood', 'woodDark', 'stone', 'clothA', 'clothB', 'clay', 'wicker'] as const) colors[k] = lighten(colors[k], 0.93 + rng() * 0.14)
  return {
    ...base,
    spices: [...base.spices],
    fruits: [...base.fruits],
    ...overrides,
    faction: overrides.faction ?? faction,
    seed,
    colors: { ...colors, ...overrides.colors },
  }
}

/** The faction's name is enough wherever a theme is wanted. */
export function resolveTheme(theme: FactionId | ThemeConfig, seed = 1): ThemeConfig {
  return typeof theme === 'string' ? createTheme(theme, seed) : theme
}

/** The faction's own armour colour, for whoever wants a banner to match. */
export function factionColor(theme: ThemeConfig): number {
  return FACTION_COLORS[theme.faction].main
}
