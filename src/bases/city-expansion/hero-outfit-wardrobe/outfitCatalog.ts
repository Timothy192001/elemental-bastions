// What a hero can wear over the faction's hooded robe (pure: no DOM, nothing drawn). An outfit is five choices, each an
// id from a list here; 'own' is the cloth as the fighter's file has it. Looks only: nothing here has a number a fight reads.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

export type OutfitPart = 'fabric' | 'metal' | 'sash' | 'mantle' | 'crest'
export const OUTFIT_PARTS: readonly OutfitPart[] = ['fabric', 'metal', 'sash', 'mantle', 'crest']

/** Plain JSON: option ids. */
export type Outfit = Record<OutfitPart, string>

export interface OutfitOption {
  id: string
  name: string
}

/** A dye: 0xrrggbb as seen on screen, or null for the fighter's own. */
export interface DyeOption extends OutfitOption {
  hex: number | null
  /** how rough it is against the fighter's own weave or metal (1: the same) */
  rough: number
}

export interface FabricOption extends DyeOption {
  /** the ribbon sewn along the hems, under its embroidery */
  edge: number
}

const own = (name: string): DyeOption => ({ id: 'own', name, hex: null, rough: 1 })

export const FABRICS: readonly FabricOption[] = [
  { ...own('As tailored'), edge: 0 },
  { id: 'undyed', name: 'Undyed linen', hex: 0xc6b897, rough: 1, edge: 0x6d5a41 },
  { id: 'sand', name: 'Sand wool', hex: 0xa3885f, rough: 1.05, edge: 0x4c3a27 },
  { id: 'rust', name: 'Rust twill', hex: 0x87482a, rough: 1, edge: 0x2e1a13 },
  { id: 'kiln', name: 'Kiln red', hex: 0x74211d, rough: 1, edge: 0x1d1211 },
  { id: 'moss', name: 'Moss twill', hex: 0x4d5836, rough: 1, edge: 0x24291b },
  { id: 'lagoon', name: 'Lagoon green', hex: 0x2b5553, rough: 0.92, edge: 0x142a2c },
  { id: 'harbour', name: 'Harbour blue', hex: 0x263f63, rough: 1, edge: 0x111b2d },
  { id: 'slate', name: 'Slate wool', hex: 0x5a6067, rough: 1.05, edge: 0x2a2e33 },
  { id: 'soot', name: 'Soot wool', hex: 0x2b2928, rough: 1.05, edge: 0x141314 },
  { id: 'cloud', name: 'Cloud silk', hex: 0xd2d0c6, rough: 0.7, edge: 0x7c8189 },
]

export const METALS: readonly DyeOption[] = [
  own('As forged'),
  { id: 'iron', name: 'Dark iron', hex: 0x55565a, rough: 1.3 },
  { id: 'steel', name: 'Steel', hex: 0xa9afb5, rough: 0.9 },
  { id: 'silver', name: 'Silver', hex: 0xd9dadb, rough: 0.75 },
  { id: 'bronze', name: 'Bronze', hex: 0x9a6a3c, rough: 1.1 },
  { id: 'copper', name: 'Copper', hex: 0xbd6b45, rough: 0.95 },
  { id: 'brass', name: 'Brass', hex: 0xcfa14d, rough: 0.9 },
]

export const SASHES: readonly DyeOption[] = [
  own('As tailored'),
  { id: 'linen', name: 'Linen', hex: 0xb8a88a, rough: 1 },
  { id: 'ochre', name: 'Ochre', hex: 0xa8742d, rough: 1 },
  { id: 'ember', name: 'Ember orange', hex: 0xb04e22, rough: 1 },
  { id: 'madder', name: 'Madder red', hex: 0x7c2a27, rough: 1 },
  { id: 'fern', name: 'Fern green', hex: 0x55683c, rough: 1 },
  { id: 'wave', name: 'Wave blue', hex: 0x2f6187, rough: 1 },
  { id: 'indigo', name: 'Indigo', hex: 0x2b3560, rough: 1 },
  { id: 'dusk', name: 'Dusk violet', hex: 0x57405f, rough: 1 },
  { id: 'soot', name: 'Soot', hex: 0x282627, rough: 1 },
]

/** Pieces of the fighter's own gear file; the cloth of a cape is dyed with the sash. */
export interface MantleOption extends OutfitOption {
  note: string
  cape: boolean
  /** shoulder plates: none, the left one, or both */
  plates: 0 | 1 | 2
}

export const MANTLES: readonly MantleOption[] = [
  { id: 'none', name: 'No mantle', note: 'The hood and robe alone', cape: false, plates: 0 },
  { id: 'cape', name: 'Travel cape', note: 'Cloth to match the sash', cape: true, plates: 0 },
  { id: 'guard', name: 'Single guard', note: 'A plate on the left shoulder', cape: false, plates: 1 },
  { id: 'guards', name: 'Paired guards', note: 'A plate on each shoulder', cape: false, plates: 2 },
  { id: 'captain', name: 'Cape and guard', note: 'The cape, under one plate', cape: true, plates: 1 },
]

/** Where the faction's crest is embroidered, in thread of the trim's metal. */
export interface CrestOption extends OutfitOption {
  note: string
  chest: boolean
  back: boolean
}

export const CRESTS: readonly CrestOption[] = [
  { id: 'none', name: 'No crest', note: 'Plain cloth', chest: false, back: false },
  { id: 'chest', name: 'Over the heart', note: 'Small, on the left breast', chest: true, back: false },
  { id: 'back', name: 'Across the back', note: 'Large, between the shoulders', chest: false, back: true },
  { id: 'both', name: 'Heart and back', note: 'Both of them', chest: true, back: true },
]

export const OPTIONS = { fabric: FABRICS, metal: METALS, sash: SASHES, mantle: MANTLES, crest: CRESTS } as const satisfies Record<OutfitPart, readonly OutfitOption[]>

/** What a new hero wears: the robe as it was tailored. */
export const PLAIN_OUTFIT: Readonly<Outfit> = { fabric: 'own', metal: 'own', sash: 'own', mantle: 'none', crest: 'none' }

export interface OutfitPreset {
  id: string
  name: string
  note: string
  outfit: Readonly<Outfit>
}

const preset = (id: string, name: string, note: string, fabric: string, metal: string, sash: string, mantle: string, crest: string): OutfitPreset =>
  ({ id, name, note, outfit: { fabric, metal, sash, mantle, crest } })

/** Four a faction; the first is always the robe as tailored. */
export const PRESETS: Readonly<Record<FactionId, readonly OutfitPreset[]>> = {
  flame: [
    { id: 'flame-plain', name: 'Kiln Robe', note: 'Everyday dark red, as tailored', outfit: PLAIN_OUTFIT },
    preset('flame-smith', 'Hearthkeeper', 'Rust twill and steel for the forge', 'rust', 'steel', 'soot', 'guard', 'chest'),
    preset('flame-watch', 'Cinder Watch', 'Soot wool with an ember sash', 'soot', 'brass', 'ember', 'guards', 'back'),
    preset('flame-envoy', 'Brazier Envoy', 'Kiln red under a madder cape', 'kiln', 'brass', 'madder', 'cape', 'both'),
  ],
  tide: [
    { id: 'tide-plain', name: 'Harbour Robe', note: 'Everyday deep blue, as tailored', outfit: PLAIN_OUTFIT },
    preset('tide-pilot', 'Reef Pilot', 'Lagoon green and brass, salt-proof', 'lagoon', 'brass', 'linen', 'none', 'chest'),
    preset('tide-warden', 'Breakwater Warden', 'Slate wool, steel on both shoulders', 'slate', 'steel', 'wave', 'guards', 'back'),
    preset('tide-moon', 'Moonwake', 'Cloud silk and silver, an indigo cape', 'cloud', 'silver', 'indigo', 'cape', 'both'),
  ],
  stone: [
    { id: 'stone-plain', name: 'Quarry Robe', note: 'Everyday undyed cloth, as tailored', outfit: PLAIN_OUTFIT },
    preset('stone-terrace', 'Terrace Keeper', 'Moss twill with an ochre sash', 'moss', 'bronze', 'ochre', 'none', 'chest'),
    preset('stone-mason', 'Master Mason', 'Sand wool, dark iron on the shoulders', 'sand', 'iron', 'fern', 'guards', 'back'),
    preset('stone-deep', 'Deep Vault', 'Soot wool and brass, cape and guard', 'soot', 'brass', 'fern', 'captain', 'both'),
  ],
  gale: [
    { id: 'gale-plain', name: 'Hillwind Robe', note: 'Everyday light sand, as tailored', outfit: PLAIN_OUTFIT },
    preset('gale-kite', 'Kite Runner', 'Undyed linen, ember sash, no weight', 'undyed', 'iron', 'ember', 'none', 'back'),
    preset('gale-storm', 'Storm Lookout', 'Slate wool and silver, one guard', 'slate', 'silver', 'ochre', 'guard', 'chest'),
    preset('gale-summit', 'Summit Herald', 'Cloud silk and a dusk violet cape', 'cloud', 'silver', 'dusk', 'cape', 'both'),
  ],
}

/** The colours a panel shows for 'own': the colour factors of the fighters' files. */
export const OWN_COLORS: Readonly<Record<FactionId, Readonly<Record<'fabric' | 'metal' | 'sash', number>>>> = {
  flame: { fabric: 0x6d1e1e, metal: 0xffeda2, sash: 0x272223 },
  tide: { fabric: 0x192842, metal: 0xcacac8, sash: 0x2c4965 },
  stone: { fabric: 0xdec5a1, metal: 0xd1ae87, sash: 0x402e24 },
  gale: { fabric: 0xdfcda9, metal: 0xf6d597, sash: 0xab7023 },
}

export type OptionOf<P extends OutfitPart> = (typeof OPTIONS)[P][number]

/** The option an id names, or the list's first (nothing changed) for an unknown one. */
export function optionOf<P extends OutfitPart>(part: P, id: unknown): OptionOf<P> {
  const list = OPTIONS[part] as readonly OptionOf<P>[]
  return list.find((o) => o.id === id) ?? list[0]
}

/** Anything at all made a whole outfit; what is missing or unknown is as tailored. */
export function normalizeOutfit(raw?: unknown): Outfit {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(OUTFIT_PARTS.map((p) => [p, optionOf(p, o[p]).id])) as Outfit
}

export const sameOutfit = (a: Outfit, b: Outfit): boolean => OUTFIT_PARTS.every((p) => a[p] === b[p])

/** The preset an outfit is, choice for choice; null once it has been mixed. */
export const presetOf = (faction: FactionId, outfit: Outfit): OutfitPreset | null => PRESETS[faction].find((p) => sameOutfit(p.outfit, outfit)) ?? null

/** What colour to show for a dye on this faction's hero. */
export const shownColor = (faction: FactionId, part: 'fabric' | 'metal' | 'sash', id: string): number => optionOf(part, id).hex ?? OWN_COLORS[faction][part]

export const isFaction = (v: unknown): v is FactionId => (FACTION_IDS as readonly unknown[]).includes(v)
