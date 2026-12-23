// Elemental Bases: what a new hero wears and looks like (pure). Every faction starts in its fighter's everyday hooded
// robe: cloth, leather and a sash, no armour plate and nothing legendary. The body is made in base-hero.ts.

import type { ElementId } from '../../game/elements.ts'

export type HeroFaction = 'stone' | 'tide' | 'flame' | 'gale'
export const HERO_FACTIONS: readonly HeroFaction[] = ['stone', 'tide', 'flame', 'gale']

/** Linear red, green, blue, as materials hold them. */
export type Rgb = readonly [number, number, number]

export interface StarterOutfit {
  id: string
  name: string
  note: string
  tier: 'starter'
  element: ElementId
  /** the fighter's file name in public/models/forge/fighters */
  fighter: string
  /** the materials of the fighter that an accent dyes (Flame's sash and trousers are one cloth) */
  accentCloth: readonly string[]
  /** the fighter's parts that are for battle, and stay in the chest */
  leaveOff: readonly string[]
  /** the middle colour of this fighter's skin and hair pictures, linear: a chosen tone is worked out against it */
  skin: Rgb
  hair: Rgb
}

export const STARTER_OUTFITS: Readonly<Record<HeroFaction, StarterOutfit>> = {
  stone: {
    id: 'stone-starter', name: 'Quarry Robe', note: 'Undyed hooded robe, brown sash, worn leather bracers and boots.', tier: 'starter',
    element: 'earth', fighter: 'stone', accentCloth: ['wrap'], leaveOff: [], skin: [0.141, 0.054, 0.032], hair: [0.021, 0.015, 0.012],
  },
  tide: {
    id: 'tide-starter', name: 'Harbour Robe', note: 'Deep blue hooded robe with wave piping and a plain cloth sash.', tier: 'starter',
    element: 'water', fighter: 'water', accentCloth: ['wrap'], leaveOff: [], skin: [0.456, 0.195, 0.114], hair: [0.023, 0.015, 0.012],
  },
  flame: {
    id: 'flame-starter', name: 'Kiln Robe', note: 'Dark red hooded robe over black trousers, with stitched trim.', tier: 'starter',
    element: 'fire', fighter: 'fire', accentCloth: ['under'], leaveOff: ['ShoulderGuard', 'ShoulderGuardBuckles'], skin: [0.434, 0.188, 0.114], hair: [0.068, 0.037, 0.021],
  },
  gale: {
    id: 'gale-starter', name: 'Hillwind Robe', note: 'Light sand hooded robe, linen wraps at the arms and shins.', tier: 'starter',
    element: 'air', fighter: 'air', accentCloth: ['wrap'], leaveOff: [], skin: [0.332, 0.136, 0.072], hair: [0.023, 0.016, 0.012],
  },
}

export interface Swatch {
  id: string
  name: string
  /** 0xrrggbb as seen on screen; null leaves the fighter's own colour alone */
  hex: number | null
}
const OWN: Swatch = { id: 'own', name: 'As they are', hex: null }

export const SKIN_TONES: readonly Swatch[] = [
  OWN,
  { id: 'fair', name: 'Fair', hex: 0xc58f78 },
  { id: 'warm', name: 'Warm', hex: 0xb0785f },
  { id: 'golden', name: 'Golden', hex: 0xa06a49 },
  { id: 'bronze', name: 'Bronze', hex: 0x86583d },
  { id: 'umber', name: 'Umber', hex: 0x694232 },
  { id: 'deep', name: 'Deep', hex: 0x4c2f25 },
]
export const HAIR_COLORS: readonly Swatch[] = [
  OWN,
  { id: 'black', name: 'Black', hex: 0x1c1917 },
  { id: 'brown', name: 'Brown', hex: 0x3d2a1e },
  { id: 'chestnut', name: 'Chestnut', hex: 0x5a3523 },
  { id: 'auburn', name: 'Auburn', hex: 0x4f2a1d },
  { id: 'sand', name: 'Sand', hex: 0x86694a },
  { id: 'ash', name: 'Ash grey', hex: 0x77736e },
]
export const ACCENTS: readonly Swatch[] = [
  OWN,
  { id: 'ochre', name: 'Ochre', hex: 0x9a6a2c },
  { id: 'moss', name: 'Moss', hex: 0x4d5a34 },
  { id: 'indigo', name: 'Indigo', hex: 0x2c3a5e },
  { id: 'madder', name: 'Madder red', hex: 0x7a2f2a },
  { id: 'slate', name: 'Slate', hex: 0x4a4f55 },
  { id: 'linen', name: 'Linen', hex: 0xb8a88a },
]

/** What a player has chosen: swatch ids. */
export interface HeroCustomization {
  skin: string
  hair: string
  accent: string
}
export const DEFAULT_CUSTOMIZATION: Readonly<HeroCustomization> = { skin: 'own', hair: 'own', accent: 'own' }

const swatch = (list: readonly Swatch[], v: unknown): Swatch => list.find((s) => s.id === v) ?? OWN

/** Anything a save may hold, made safe: each choice that is missing or unknown is the fighter's own. */
export function normalizeCustomization(raw?: unknown): HeroCustomization {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { skin: swatch(SKIN_TONES, o.skin).id, hair: swatch(HAIR_COLORS, o.hair).id, accent: swatch(ACCENTS, o.accent).id }
}

/** An unknown faction gets the hooded Stone hero. */
export const normalizeFaction = (v: unknown): HeroFaction => HERO_FACTIONS.find((f) => f === v) ?? 'stone'

export function linear(hex: number): Rgb {
  const c = (n: number): number => {
    const s = (n & 255) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return [c(hex >> 16), c(hex >> 8), c(hex)]
}

export interface HeroLook {
  faction: HeroFaction
  outfit: StarterOutfit
  custom: HeroCustomization
  /** what the skin and hair pictures are multiplied by (1, 1, 1 = as painted) */
  skinTint: Rgb
  hairTint: Rgb
  /** middle brightness (linear) of the skin's picture: well under it are its painted scalp, brows and beard */
  skinMid: number
  /** the hair's picked colour, or null for its own */
  hair: Rgb | null
  /** the accent cloth's colour, or null for the outfit's own */
  accent: Rgb | null
}

const PLAIN: Rgb = [1, 1, 1]
export const luminance = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

/** From the middle colour a picture has to the one that was picked. */
function tint(from: Rgb, list: readonly Swatch[], id: string): Rgb {
  const { hex } = swatch(list, id)
  if (hex === null) return PLAIN
  const to = linear(hex)
  return [to[0] / from[0], to[1] / from[1], to[2] / from[2]]
}

/** The whole look of a hero, worked out from a faction and a save's customization. */
export function heroLook(faction: unknown, customization?: unknown): HeroLook {
  const f = normalizeFaction(faction)
  const outfit = STARTER_OUTFITS[f]
  const custom = normalizeCustomization(customization)
  const dye = swatch(ACCENTS, custom.accent).hex
  const hair = swatch(HAIR_COLORS, custom.hair).hex
  return {
    faction: f, outfit, custom, skinTint: tint(outfit.skin, SKIN_TONES, custom.skin), hairTint: tint(outfit.hair, HAIR_COLORS, custom.hair),
    skinMid: luminance(outfit.skin), hair: hair === null ? null : linear(hair), accent: dye === null ? null : linear(dye),
  }
}
