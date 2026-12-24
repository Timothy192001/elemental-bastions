// What a Stone city looks like, as plain numbers: colours, how mossy and how worn, and what each tier adds. Pure.
import { FACTION_COLORS, clamp, makeRng, type FactionId } from '../../core/index.ts'

export type StoneTier = 1 | 2 | 3 | 4 | 5

/** The parts a city is made of; each is its own named group and can be left out. */
export const STONE_MODULES = ['paving', 'walls', 'terraces', 'ramparts', 'gate', 'arches', 'pillars', 'halls', 'planters', 'kilns', 'greenery', 'atmosphere'] as const
export type StoneModuleId = (typeof STONE_MODULES)[number]

/** Colours are 0xrrggbb: what the material looks like on average, its texture included. */
export interface StoneTheme {
  granite: number
  sandstone: number
  paving: number
  soil: number
  clay: number
  oak: number
  bronze: number
  moss: number
  leaf: number
  dust: number
  /** The kilns' fire and the lit windows. */
  ember: number
  /** The faction whose colour the inlaid bosses carry. */
  accent: number
  /** 0 bare rock .. 1 overgrown. */
  mossiness: number
  /** 0 fresh from the mason .. 1 centuries old: how far edges are worn round and pale. */
  weathering: number
  /** How deep the masonry reads; 1 is as carved. */
  relief: number
  /** Golden dust in the air; 0 none, 1 usual, 2 thick. */
  motes: number
  /** Metres to the wall walk. */
  wallHeight: number
}

export interface StoneThemeOverrides extends StoneTheme {
  /** Only these parts, when another kit draws the rest. */
  modules: readonly StoneModuleId[]
}

export interface StoneCityConfig {
  /** A whole number; the same config always gives the same city. */
  seed: number
  tier: StoneTier
  variations?: Partial<StoneThemeOverrides>
  /** Whose district it is: the masonry stays Stone's, its tones, moss and inlay lean to that faction. */
  faction?: FactionId
  /** Pixels a side per surface (a power of two); 512, or 256 on a touch device. */
  textureSize?: number
}

export interface TierLook {
  /** Wall height against the blueprint's. */
  wall: number
  /** Planted steps down the outside of the walls. */
  steps: number
  /** Raised beds in the corners of the yard. */
  corners: number
  merlons: boolean
  /** A carved band along the walls. */
  frieze: boolean
  arches: number
  pillars: number
  planters: number
  kilns: number
  motes: number
}

export const TIER_LOOKS: Readonly<Record<StoneTier, Readonly<TierLook>>> = {
  1: { wall: 0.86, steps: 1, corners: 1, merlons: false, frieze: false, arches: 0, pillars: 4, planters: 4, kilns: 1, motes: 220 },
  2: { wall: 0.93, steps: 1, corners: 2, merlons: true, frieze: false, arches: 1, pillars: 6, planters: 6, kilns: 2, motes: 300 },
  3: { wall: 1, steps: 2, corners: 2, merlons: true, frieze: true, arches: 2, pillars: 8, planters: 9, kilns: 2, motes: 380 },
  4: { wall: 1.08, steps: 2, corners: 3, merlons: true, frieze: true, arches: 4, pillars: 12, planters: 12, kilns: 3, motes: 460 },
  5: { wall: 1.16, steps: 3, corners: 3, merlons: true, frieze: true, arches: 6, pillars: 16, planters: 15, kilns: 4, motes: 540 },
}

const STONE: Readonly<StoneTheme> = {
  granite: 0x857d70,
  sandstone: 0xb8956a,
  paving: 0x8f887a,
  soil: 0x57452f,
  clay: 0xa9714b,
  oak: 0x6d4c30,
  bronze: 0x9c7448,
  moss: 0x59632c,
  leaf: 0x5d7036,
  dust: 0xffb95c,
  ember: 0xff8a34,
  accent: FACTION_COLORS.stone.main,
  mossiness: 0.62,
  weathering: 0.6,
  relief: 1,
  motes: 1,
  wallHeight: 7,
}

/** What another faction's district changes. */
export const STONE_PRESETS: Readonly<Record<FactionId, Readonly<Partial<StoneTheme>>>> = {
  stone: {},
  flame: { granite: 0x665c55, sandstone: 0xb5835c, paving: 0x756c64, moss: 0x6f6d2e, leaf: 0x7a7a34, mossiness: 0.25, accent: FACTION_COLORS.flame.main },
  tide: { granite: 0x848a84, sandstone: 0xc9b998, paving: 0x8b918a, moss: 0x476843, leaf: 0x47694a, mossiness: 0.85, accent: FACTION_COLORS.tide.main },
  gale: { granite: 0xa5a59f, sandstone: 0xd6c199, paving: 0xa9a393, moss: 0x7d8a4a, leaf: 0x7c9a50, mossiness: 0.4, accent: FACTION_COLORS.gale.main },
}

const TONED = ['granite', 'sandstone', 'paving', 'clay', 'oak'] as const

/** A colour lighter or darker, and a little warmer or cooler. */
export function tone(hex: number, light: number, warm: number): number {
  const ch = (shift: number, k: number): number => Math.round(clamp(((hex >> shift) & 255) * light * k, 0, 255)) << shift
  return ch(16, 1 + warm) | ch(8, 1) | ch(0, 1 - warm)
}

/** The full look for a config: Stone's own, the faction's lean, a seeded nudge, then what was asked for outright. */
export function resolveStoneTheme(config: StoneCityConfig): StoneTheme {
  const theme: StoneTheme = { ...STONE, ...STONE_PRESETS[config.faction ?? 'stone'] }
  const rnd = makeRng(Math.imul(config.seed, 7919) + 17)
  for (const key of TONED) theme[key] = tone(theme[key], 0.95 + rnd() * 0.1, (rnd() - 0.5) * 0.05)
  theme.mossiness += (rnd() - 0.5) * 0.16
  theme.weathering += (rnd() - 0.5) * 0.2
  theme.wallHeight *= TIER_LOOKS[config.tier].wall
  const asked = config.variations ?? {}
  for (const key of Object.keys(STONE) as (keyof StoneTheme)[]) theme[key] = asked[key] ?? theme[key]
  theme.mossiness = clamp(theme.mossiness, 0, 1)
  theme.weathering = clamp(theme.weathering, 0, 1)
  theme.relief = clamp(theme.relief, 0, 2)
  theme.motes = clamp(theme.motes, 0, 2)
  theme.wallHeight = clamp(theme.wallHeight, 4, 14)
  return theme
}

/** Light and air that suit the city: suggestions for whoever owns the scene's sun and fog. Nothing here sets them. */
export interface StoneAtmosphere {
  sunColor: number
  /** Toward the sun. */
  sunDirection: readonly [number, number, number]
  skyColor: number
  groundColor: number
  fogColor: number
  fogNear: number
  fogFar: number
}

export const STONE_ATMOSPHERE: Readonly<StoneAtmosphere> = {
  sunColor: 0xffdfae,
  sunDirection: [0.52, 0.62, 0.58],
  skyColor: 0xbfd0dc,
  groundColor: 0x7a6547,
  fogColor: 0xd9c7a3,
  fogNear: 45,
  fogFar: 260,
}
