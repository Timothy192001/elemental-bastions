// What grows in each faction's city, as plain numbers. Pure: no Three, no DOM.
import { type FactionId } from '../../core/index.ts'

export type LeafShape = 'needle' | 'blossom' | 'willow' | 'maple'
export type BarkKind = 'plated' | 'smooth' | 'ridged' | 'charred'
export type PlanterStyle = 'trough' | 'basin' | 'brazier' | 'urn'

/** How a tree grows. Lengths in metres, for a tree at scale 1. */
export interface TreeHabit {
  trunk: number
  radius: number
  /** Turns of the trunk's S and how far it swings to the side. */
  twist: number
  gnarl: number
  /** Limbs, spread from `from` (share of the trunk) to its top; `rise` 0 = level, 1 = straight up. */
  limbs: number
  from: number
  rise: number
  limb: number
  /** Smaller branches on each limb. */
  subs: number
  sub: number
  /** How branches bend on their way out: above 0 toward the light, below 0 under their own weight. */
  lift: number
  /** Everything blown toward the tree's own +x. */
  swept: number
  /** Half width and half height of one mass of leaves, and how big its cards are. */
  pad: number
  padHigh: number
  card: number
  cards: number
  /** Hanging strands (a willow's), and how long. */
  strands: number
  strand: number
}

/** The smaller plant that stands between the trees: a clump of canes, or a dwarf of the same tree. */
export type Accent =
  | { kind: 'canes'; canes: number; high: number; thick: number; spread: number; tone: number; sprays: number; spray: number }
  | { kind: 'dwarf'; scale: number }

export interface FloraTheme {
  /** For whoever labels or lists it. */
  name: string
  leafShape: LeafShape
  bark: BarkKind
  planter: PlanterStyle
  tree: TreeHabit
  accent: Accent
  /** 0xrrggbb. `leaf` from shaded to sunlit; `fleck` is the odd one out (a blossom, a new needle, an ember leaf). */
  colors: {
    leaf: readonly [number, number, number]
    fleck: number
    ivy: readonly [number, number, number]
    shrub: readonly [number, number, number]
    flower: number
    grass: readonly [number, number, number]
    bark: number
    rock: number
    planter: number
    moss: number
    soil: number
    drift: readonly [number, number]
  }
  /** Glow in the cracks of the bark, 0 = none. */
  ember: number
  /** Share of upward stone that moss covers. */
  mossy: number
  /** How many leaves are in the air, against the usual. */
  drifting: number
}

export const FLORA_THEMES: Readonly<Record<FactionId, Readonly<FloraTheme>>> = {
  stone: {
    name: 'Gnarled mountain pines',
    leafShape: 'needle',
    bark: 'plated',
    planter: 'trough',
    tree: {
      trunk: 6, radius: 0.34, twist: 1.25, gnarl: 0.2, limbs: 8, from: 0.36, rise: 0.06, limb: 2.5, subs: 2, sub: 1.05,
      lift: 0.05, swept: 0, pad: 0.98, padHigh: 0.34, card: 0.86, cards: 230, strands: 0, strand: 0,
    },
    accent: { kind: 'dwarf', scale: 0.42 },
    colors: {
      leaf: [0x35502f, 0x587a42, 0x8aa45a], fleck: 0xa8ad62, ivy: [0x23401f, 0x3d6330, 0x6c8a45], shrub: [0x2a4424, 0x4a6a33, 0x7a9350],
      flower: 0xd9d3b4, grass: [0x3d5228, 0x66793a, 0x9b9a58], bark: 0x84705f, rock: 0x8d8f88, planter: 0x9b9c94, moss: 0x5d7434,
      soil: 0x3a2c20, drift: [0x6f7a3c, 0x9a7a44],
    },
    ember: 0, mossy: 0.75, drifting: 0.45,
  },
  flame: {
    name: 'Charred ember maples',
    leafShape: 'maple',
    bark: 'charred',
    planter: 'brazier',
    tree: {
      trunk: 2.7, radius: 0.31, twist: 0.7, gnarl: 0.17, limbs: 5, from: 0.62, rise: 0.52, limb: 2.5, subs: 3, sub: 1.45,
      lift: 0.03, swept: 0, pad: 1.12, padHigh: 0.55, card: 0.92, cards: 250, strands: 0, strand: 0,
    },
    accent: { kind: 'dwarf', scale: 0.45 },
    colors: {
      leaf: [0x6a2a1c, 0xa84a26, 0xcf7c3a], fleck: 0xdda650, ivy: [0x4a201a, 0x803226, 0xb0583a], shrub: [0x45341f, 0x745030, 0xa0743e],
      flower: 0xf09a34, grass: [0x5a4726, 0x8a6a34, 0xb8914c], bark: 0x5c514b, rock: 0x67605c, planter: 0x6f6763, moss: 0x6d5a34,
      soil: 0x2a211d, drift: [0xc8421c, 0xe58a2c],
    },
    ember: 1, mossy: 0.22, drifting: 1,
  },
  gale: {
    name: 'Windswept blossom trees and bamboo',
    leafShape: 'blossom',
    bark: 'smooth',
    planter: 'urn',
    tree: {
      trunk: 2.9, radius: 0.25, twist: 0.6, gnarl: 0.15, limbs: 5, from: 0.6, rise: 0.5, limb: 2.55, subs: 3, sub: 1.5,
      lift: 0.02, swept: 0.42, pad: 1.08, padHigh: 0.6, card: 0.84, cards: 260, strands: 0, strand: 0,
    },
    accent: { kind: 'canes', canes: 11, high: 5.2, thick: 0.042, spread: 0.62, tone: 0x8fa356, sprays: 7, spray: 0.95 },
    colors: {
      leaf: [0xc08a9c, 0xe6b9c4, 0xf8e3e6], fleck: 0x8a9a5c, ivy: [0x3d5a35, 0x66824a, 0x9aac70], shrub: [0x3f5c3a, 0x6a8650, 0x9db274],
      flower: 0xe9e4f4, grass: [0x5b7040, 0x8a9a58, 0xbdbd84], bark: 0x7c6660, rock: 0xa9aca9, planter: 0xc6c5bd, moss: 0x869a5c,
      soil: 0x4a3b2e, drift: [0xf0ccd4, 0xfaeaec],
    },
    ember: 0, mossy: 0.35, drifting: 1.35,
  },
  tide: {
    name: 'Coastal weeping willows',
    leafShape: 'willow',
    bark: 'ridged',
    planter: 'basin',
    tree: {
      trunk: 3, radius: 0.4, twist: 0.5, gnarl: 0.14, limbs: 6, from: 0.62, rise: 0.62, limb: 2.5, subs: 3, sub: 1.5,
      lift: -0.13, swept: 0.06, pad: 0.95, padHigh: 0.42, card: 0.86, cards: 110, strands: 84, strand: 2.9,
    },
    accent: { kind: 'canes', canes: 15, high: 1.9, thick: 0.016, spread: 0.5, tone: 0x8a9460, sprays: 2, spray: 0.7 },
    colors: {
      leaf: [0x3c5c38, 0x6a8a4c, 0x9fb36a], fleck: 0xc3c67e, ivy: [0x1f4640, 0x3a6d5a, 0x72a084], shrub: [0x2c5245, 0x4f7c62, 0x8bab84],
      flower: 0xb9cfe8, grass: [0x47684a, 0x7a9462, 0xb4bb86], bark: 0x857a68, rock: 0x87908f, planter: 0xa4adab, moss: 0x55784e,
      soil: 0x33302a, drift: [0x9fae58, 0xc9c472],
    },
    ember: 0, mossy: 0.6, drifting: 0.7,
  },
}

/** What a builder takes: a faction and a seed, and whatever a map wants different from the faction's own look. */
export interface ThemeConfig {
  faction: FactionId
  seed: number
  theme?: Partial<Omit<FloraTheme, 'tree' | 'colors'>> & { tree?: Partial<TreeHabit>; colors?: Partial<FloraTheme['colors']> }
}

export function themeOf(config: ThemeConfig): FloraTheme {
  const own = FLORA_THEMES[config.faction]
  const over = config.theme
  if (!over) return own
  return { ...own, ...over, tree: { ...own.tree, ...over.tree }, colors: { ...own.colors, ...over.colors } }
}

export type FloraDetail = 'low' | 'medium' | 'high'

export const FLORA_DETAIL: Readonly<Record<FloraDetail, {
  /** Share of the leaf cards; fewer ones are bigger, so a crown stays as full. */
  cards: number
  clutter: number
  drift: number
  /** Texture sizes: one cell of the leaf sheet, and the bark and rock squares. */
  leafCell: number
  surface: number
  /** Sides of a trunk. */
  sides: number
}>> = {
  low: { cards: 0.5, clutter: 0.5, drift: 36, leafCell: 128, surface: 128, sides: 7 },
  medium: { cards: 0.75, clutter: 0.75, drift: 70, leafCell: 128, surface: 256, sides: 9 },
  high: { cards: 1, clutter: 1, drift: 120, leafCell: 256, surface: 256, sides: 11 },
}
