// What a Flame city looks like, as numbers: its colours, how sooty and how hot it is, and what each tier adds. Pure.
import { clamp, type FactionId } from '../../core/index.ts'

export type FlameTier = 1 | 2 | 3 | 4 | 5

/** Everything a district may change about the look. Colours are 0xrrggbb (sRGB). */
export interface FlameThemeOverrides {
  /** Dressed basalt blocks and columns, and the paler, ash-dusted stones among them. */
  basalt: number
  basaltPale: number
  obsidian: number
  iron: number
  rust: number
  silk: number
  silkTrim: number
  /** The glow of cooling and of white-hot rock. */
  ember: number
  emberCore: number
  smoke: number
  /** 0..1: how black everything under the stacks has gone. */
  soot: number
  /** 0..2: how bright lava, coals and seams burn. */
  glow: number
  /** 0..1: how many of the stones have glowing seams. */
  seams: number
  /** 0..1: how unevenly the basalt columns have broken off. */
  jagged: number
  /** 0..2: sparks and smoke in the air. */
  cinders: number
}

export type FlameTheme = Readonly<FlameThemeOverrides>

export const FLAME_THEME: FlameTheme = {
  basalt: 0x343135,
  basaltPale: 0x55504f,
  obsidian: 0x0c0a0e,
  iron: 0x3b3a3d,
  rust: 0x5d2c1a,
  silk: 0x8c0c17,
  silkTrim: 0xb98a3c,
  ember: 0xff3a08,
  emberCore: 0xffb648,
  smoke: 0x2a2526,
  soot: 0.55,
  glow: 1,
  seams: 0.35,
  jagged: 0.6,
  cinders: 1,
}

/** The same architecture in another faction's colours: a captured or allied district. */
export const FACTION_VARIATIONS: Readonly<Record<FactionId, Readonly<Partial<FlameThemeOverrides>>>> = {
  flame: {},
  stone: { basalt: 0x3f443c, basaltPale: 0x6a6b5c, silk: 0x1f5a24, silkTrim: 0xa9a06a, ember: 0xd06a10, emberCore: 0xffd070, soot: 0.3 },
  tide: { basalt: 0x2e3942, basaltPale: 0x5b6a73, silk: 0x0f4478, silkTrim: 0xb8c6cc, ember: 0x1488ff, emberCore: 0xb8f0ff, soot: 0.3 },
  gale: { basalt: 0x4a4c50, basaltPale: 0x85868a, silk: 0x9aa4ab, silkTrim: 0xc69a48, ember: 0xff8a3a, emberCore: 0xfff0d0, soot: 0.25 },
}

const COLOURS = ['basalt', 'basaltPale', 'obsidian', 'iron', 'rust', 'silk', 'silkTrim', 'ember', 'emberCore', 'smoke'] as const
const SHARES = { soot: 1, glow: 2, seams: 1, jagged: 1, cinders: 2 } as const

/** The faction's look with a district's own changes laid over it; anything that is not a usable number is ignored. */
export function resolveTheme(faction: FactionId = 'flame', variations: Partial<FlameThemeOverrides> = {}): FlameTheme {
  const out: FlameThemeOverrides = { ...FLAME_THEME, ...FACTION_VARIATIONS[faction] }
  for (const key of COLOURS) {
    const v = variations[key]
    if (v !== undefined && Number.isFinite(v)) out[key] = clamp(Math.round(v), 0, 0xffffff)
  }
  for (const key of Object.keys(SHARES) as (keyof typeof SHARES)[]) {
    const v = variations[key]
    if (v !== undefined && Number.isFinite(v)) out[key] = clamp(v, 0, SHARES[key])
  }
  return out
}

export interface TierLook {
  /** Metres to the walk along the wall's top. */
  wallHeight: number
  stacks: number
  stackHeight: number
  /** Rows of basalt columns at each joint in the wall. */
  columnRows: number
  /** Iron pikes in each gap between merlons. */
  pikes: number
  /** Iron bands round the wall. */
  bands: number
  /** A banner on every n-th stretch of wall. */
  bannerEvery: number
  /** Lava spouts pouring from the wall into the moat, on every n-th stretch; 0 for none. */
  spoutEvery: number
  /** The lava moat outside the walls. */
  moat: boolean
  /** Obsidian blades at each joint. */
  blades: number
}

export const FLAME_TIERS: Readonly<Record<FlameTier, Readonly<TierLook>>> = {
  1: { wallHeight: 6, stacks: 1, stackHeight: 15, columnRows: 1, pikes: 0, bands: 0, bannerEvery: 4, spoutEvery: 0, moat: false, blades: 1 },
  2: { wallHeight: 6.5, stacks: 2, stackHeight: 17, columnRows: 2, pikes: 1, bands: 1, bannerEvery: 3, spoutEvery: 0, moat: false, blades: 2 },
  3: { wallHeight: 7, stacks: 3, stackHeight: 20, columnRows: 2, pikes: 1, bands: 1, bannerEvery: 2, spoutEvery: 0, moat: true, blades: 3 },
  4: { wallHeight: 7.6, stacks: 4, stackHeight: 23, columnRows: 3, pikes: 2, bands: 2, bannerEvery: 2, spoutEvery: 5, moat: true, blades: 4 },
  5: { wallHeight: 8.4, stacks: 6, stackHeight: 27, columnRows: 3, pikes: 2, bands: 2, bannerEvery: 2, spoutEvery: 3, moat: true, blades: 5 },
}
