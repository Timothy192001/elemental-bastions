// What a Tide city is made from: tiers, colours and the settings a caller may change. Pure: no Three, no DOM.
import { clamp, type FactionId } from '../../core/index.ts'

export type TideTier = 1 | 2 | 3 | 4 | 5
export type TideQuality = 'phone' | 'desktop'

/** The parts of a city, each its own group (and each can be left out). */
export type TideModule = 'ground' | 'walls' | 'gate' | 'citadel' | 'houses' | 'stalls' | 'canals' | 'spires' | 'braziers' | 'atmosphere'

export const TIDE_MODULES: readonly TideModule[] = [
  'ground',
  'walls',
  'gate',
  'citadel',
  'houses',
  'stalls',
  'canals',
  'spires',
  'braziers',
  'atmosphere',
]

/** Colours as 0xrrggbb. They tint the painted surfaces, so they are lighter than what is seen. */
export interface TidePalette {
  stone: number
  slate: number
  paving: number
  timber: number
  snow: number
  ice: number
  /** What is seen deep inside the ice and the water. */
  deep: number
  water: number
  metal: number
  /** Whose city it is: banners and awnings. */
  cloth: number
  flameCore: number
  flameEdge: number
  /** Lamplight behind the window panes. */
  window: number
}

export interface TideThemeOverrides {
  palette: Partial<TidePalette>
  /** Rime on every ledge, block and slate, 0-1. */
  frost: number
  /** Lying snow: roofs, ledges and open ground, 0-1. */
  snow: number
  /** Cold mist and drifting ice motes, 0-1. */
  mist: number
  /** Icicles along the eaves, 0-1. */
  icicles: number
  /** Crystal spires, 0-1. */
  spires: number
  /** Canal speed, metres a second. */
  flow: number
  /** Leave a part out with `false`. */
  modules: Partial<Record<TideModule, boolean>>
}

export interface TideCityConfig {
  /** A whole number: the same seed always gives the same city, on the plan of `starterBaseLayout('tide', seed)`. */
  seed: number
  tier: TideTier
  variations?: Partial<TideThemeOverrides>
  /** Whose city it is (Tide unless said): the stone and ice stay, the banners, flames and lamps change. */
  faction?: FactionId
  /** Texture size, icicles, mist. Worked out from the device unless said. */
  quality?: TideQuality
}

const TIDE_PALETTE: Readonly<TidePalette> = {
  stone: 0xb3c3cd,
  slate: 0x66747f,
  paving: 0x8d9ba5,
  timber: 0x7d6f64,
  snow: 0xedf3f8,
  ice: 0xc4e0ea,
  deep: 0x1f5872,
  water: 0x3f7f8f,
  metal: 0x5a6672,
  cloth: 0x1b4a7c,
  flameCore: 0xd8f6ff,
  flameEdge: 0x1f7dff,
  window: 0xffc98a,
}

/** What each faction changes when a Tide city is theirs. */
export const HOLDER_PALETTES: Readonly<Record<FactionId, Readonly<Partial<TidePalette>>>> = {
  tide: {},
  stone: { cloth: 0x2f7a2c, flameCore: 0xeaffd8, flameEdge: 0x3fae3a, window: 0xffd89a },
  flame: { cloth: 0xa81f24, flameCore: 0xffe9b8, flameEdge: 0xff5a1c, window: 0xffb066 },
  gale: { cloth: 0xc3ced6, flameCore: 0xffffff, flameEdge: 0x9fc4e6, window: 0xfff0d2 },
}

export interface TierSpec {
  houses: number
  /** Most storeys a house may have. */
  storeys: number
  wallHeight: number
  /** Crystals in each corner tower's crown. */
  crown: number
  /** How far the Citadel's crown rises over its 12 m of stone. */
  citadelRise: number
  /** Loose crystal clusters about the city. */
  clusters: number
  braziers: number
  banners: boolean
  /** Frozen falls down the Citadel's sides. */
  falls: boolean
}

export const TIDE_TIERS: Readonly<Record<TideTier, Readonly<TierSpec>>> = {
  1: { houses: 7, storeys: 1, wallHeight: 7, crown: 3, citadelRise: 5, clusters: 8, braziers: 8, banners: false, falls: false },
  2: { houses: 10, storeys: 2, wallHeight: 7.4, crown: 4, citadelRise: 7, clusters: 11, braziers: 10, banners: false, falls: false },
  3: { houses: 13, storeys: 2, wallHeight: 7.8, crown: 5, citadelRise: 9.5, clusters: 14, braziers: 14, banners: true, falls: false },
  4: { houses: 16, storeys: 3, wallHeight: 8.4, crown: 6, citadelRise: 12, clusters: 17, braziers: 18, banners: true, falls: true },
  5: { houses: 18, storeys: 3, wallHeight: 9, crown: 7, citadelRise: 15, clusters: 20, braziers: 22, banners: true, falls: true },
}

export interface TideTheme {
  seed: number
  tier: TideTier
  spec: Readonly<TierSpec>
  faction: FactionId
  quality: TideQuality
  palette: Readonly<TidePalette>
  frost: number
  snow: number
  mist: number
  icicles: number
  spires: number
  flow: number
  modules: Readonly<Record<TideModule, boolean>>
}

/** A touch device gets the lighter city. */
function deviceQuality(): TideQuality {
  const g = globalThis as { matchMedia?: (q: string) => { matches: boolean } }
  return typeof g.matchMedia === 'function' && g.matchMedia('(pointer: coarse)').matches ? 'phone' : 'desktop'
}

const share = (v: number | undefined, or: number): number => (Number.isFinite(v) ? clamp(v as number, 0, 1) : or)

/** Everything filled in and held within bounds. */
export function resolveTheme(config: TideCityConfig): TideTheme {
  const v = config.variations ?? {}
  const faction = config.faction ?? 'tide'
  const tier = clamp(Math.round(config.tier) || 1, 1, 5) as TideTier
  const palette: TidePalette = { ...TIDE_PALETTE, ...HOLDER_PALETTES[faction] }
  for (const [key, colour] of Object.entries(v.palette ?? {})) {
    if (colour !== undefined) palette[key as keyof TidePalette] = colour
  }
  const modules = {} as Record<TideModule, boolean>
  for (const m of TIDE_MODULES) modules[m] = v.modules?.[m] ?? true
  return {
    seed: Math.trunc(config.seed) || 0,
    tier,
    spec: TIDE_TIERS[tier],
    faction,
    quality: config.quality ?? deviceQuality(),
    palette,
    frost: share(v.frost, 0.6),
    snow: share(v.snow, 0.65),
    mist: share(v.mist, 0.6),
    icicles: share(v.icicles, 0.8),
    spires: share(v.spires, 1),
    flow: Number.isFinite(v.flow) ? clamp(v.flow as number, 0, 4) : 0.55,
    modules,
  }
}
