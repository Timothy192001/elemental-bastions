// The saved outfits, one a faction, under a localStorage key of their own. Reading never throws and never writes; what a
// save holds that this version does not know is as tailored (`normalizeOutfit`).
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { normalizeOutfit, type Outfit } from './outfitCatalog.ts'

export const WARDROBE_KEY = 'elemental-bases-wardrobe-v1'
const VERSION = 1

type Saved = Partial<Record<FactionId, Outfit>>

/** The last save the device would not take (private browsing, storage full): it lasts until the page closes. */
let unsaved: Saved | null = null

export function parseWardrobe(text: string | null): Saved {
  try {
    const raw = JSON.parse(text ?? 'null') as { outfits?: Record<string, unknown> } | null
    const of = raw?.outfits
    if (!of || typeof of !== 'object') return {}
    return Object.fromEntries(FACTION_IDS.filter((f) => of[f] && typeof of[f] === 'object').map((f) => [f, normalizeOutfit(of[f])]))
  } catch {
    return {}
  }
}

function read(): Saved {
  if (unsaved) return unsaved
  try {
    return parseWardrobe(localStorage.getItem(WARDROBE_KEY))
  } catch {
    return {}
  }
}

/** False if the device would not store it. */
function write(all: Saved): boolean {
  try {
    localStorage.setItem(WARDROBE_KEY, JSON.stringify({ version: VERSION, outfits: all }))
    unsaved = null
    return true
  } catch {
    unsaved = all
    return false
  }
}

/** What this faction's hero wears; the plain robe if nothing was saved. */
export const loadOutfit = (faction: FactionId): Outfit => normalizeOutfit(read()[faction])

/** Keeps it. False if the device would not store it; it then lasts until the page closes. */
export const saveOutfit = (faction: FactionId, outfit: Outfit): boolean => write({ ...read(), [faction]: normalizeOutfit(outfit) })
