// The character designer's choices (pure): for each element an outfit, what is worn on the arms, and accessories.
// Kept on this device (localStorage `eb_character`), worn by the player's fighter in every mode. The looks are gear.ts,
// the screen is character-designer.ts. Tests in character-design.test.ts.

import type { ElementId } from './elements.ts'

export type OutfitTier = 'robes' | 'battlegear' | 'samurai'
/** 'own': what goes with the outfit (the character's own bracers, forged bracers, a samurai's kote) */
export type Gauntlets = 'own' | 'none' | 'wraps' | 'bracers' | 'kote'
export type Accessory = 'mask' | 'headband' | 'pauldrons' | 'cloak' | 'sash'

export interface CharacterDesign {
  outfit: OutfitTier
  gauntlets: Gauntlets
  /** in the order of ACCESSORIES, each at most once */
  extras: Accessory[]
}
export type CharacterDesigns = Record<ElementId, CharacterDesign>

export const DESIGN_KEY = 'eb_character'
export const DESIGN_ELS: readonly ElementId[] = ['earth', 'water', 'fire', 'air']
export const OUTFITS: readonly { id: OutfitTier; name: string; note: string }[] = [
  { id: 'robes', name: 'Robes', note: 'The clothes of your element, as they are.' },
  { id: 'battlegear', name: 'Battlegear', note: 'Fitted tunic and trousers, shoulder plates and forged bracers.' },
  { id: 'samurai', name: 'Samurai Armor', note: 'Laced armour plate: cuirass, shoulder guards, skirt plates, greaves.' },
]
export const GAUNTLETS: readonly { id: Gauntlets; name: string }[] = [
  { id: 'own', name: 'With outfit' },
  { id: 'none', name: 'None' },
  { id: 'wraps', name: 'Cloth Wraps' },
  { id: 'bracers', name: 'Forged Bracers' },
  { id: 'kote', name: 'Samurai Kote' },
]
export const ACCESSORIES: readonly { id: Accessory; name: string }[] = [
  { id: 'mask', name: 'War Mask' },
  { id: 'headband', name: 'Battle Headband' },
  { id: 'pauldrons', name: 'Shoulder Pauldrons' },
  { id: 'cloak', name: 'Battle Cloak' },
  { id: 'sash', name: 'War Sash' },
]

export const plainDesign = (): CharacterDesign => ({ outfit: 'robes', gauntlets: 'own', extras: [] })

const pick = <T extends string>(list: readonly { id: T }[], v: unknown, or: T): T => list.find((o) => o.id === v)?.id ?? or

export function normalizeDesign(raw: unknown): CharacterDesign {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const extras = Array.isArray(o.extras) ? o.extras : []
  return { outfit: pick(OUTFITS, o.outfit, 'robes'), gauntlets: pick(GAUNTLETS, o.gauntlets, 'own'), extras: ACCESSORIES.filter((a) => extras.includes(a.id)).map((a) => a.id) }
}

export function normalizeDesigns(raw: unknown): CharacterDesigns {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(DESIGN_ELS.map((el) => [el, normalizeDesign(o[el])])) as CharacterDesigns
}

export const toggleExtra = (d: CharacterDesign, a: Accessory): CharacterDesign => normalizeDesign({ ...d, extras: d.extras.includes(a) ? d.extras.filter((x) => x !== a) : [...d.extras, a] })

/** What is really on the arms: 'own' is the character's own bracers with the robes, else what goes with the armour. */
export function armsOf(d: CharacterDesign): Gauntlets {
  return d.gauntlets !== 'own' ? d.gauntlets : d.outfit === 'samurai' ? 'kote' : d.outfit === 'battlegear' ? 'bracers' : 'own'
}

/** Nothing to put on and nothing to take off. */
export const isPlain = (d: CharacterDesign): boolean => d.outfit === 'robes' && d.gauntlets === 'own' && !d.extras.length

/** The same words for the same look. */
export const designKey = (d: CharacterDesign): string => `${d.outfit}|${armsOf(d)}|${d.extras.join('+')}`

// ---- on this device -------------------------------------------------------------------------------------------------

let now: CharacterDesigns | null = null

function read(): CharacterDesigns {
  try {
    const s = localStorage.getItem(DESIGN_KEY)
    return normalizeDesigns(s ? JSON.parse(s) : null)
  } catch {
    return normalizeDesigns(null)
  }
}

export const getDesign = (el: ElementId): CharacterDesign => (now ??= read())[el]

export function setDesign(el: ElementId, d: CharacterDesign): void {
  now = { ...(now ?? read()), [el]: normalizeDesign(d) }
  try {
    localStorage.setItem(DESIGN_KEY, JSON.stringify({ v: 1, ...now }))
  } catch {
    /* private mode: kept until the page is closed */
  }
}
