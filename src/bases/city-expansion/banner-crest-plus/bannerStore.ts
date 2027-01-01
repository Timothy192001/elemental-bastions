// A city's banner, kept on the device. One design and one list of what hangs for each `city` name.
import type { FactionId } from '../../core/index.ts'
import { normalizeHanging, type Hanging } from './bannerSpots.ts'
import { defaultCrest, normalizeCrest, type CrestDesign } from './crestGenerator.ts'

export const BANNER_STORE_KEY = 'elemental-bases-banner-crest-v1'

export interface SavedBanner {
  readonly design: CrestDesign
  readonly hanging: Hanging
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const page = (): Store | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function readAll(store: Store | null): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(store?.getItem(BANNER_STORE_KEY) ?? 'null')
    const cities = (raw as { cities?: unknown } | null)?.cities
    return cities && typeof cities === 'object' && !Array.isArray(cities) ? { ...cities } : {}
  } catch {
    return {}
  }
}

/** What was saved for a city, or its faction's own banner everywhere. */
export function loadBanner(faction: FactionId, city: string = faction, store: Store | null = page()): SavedBanner {
  const all = readAll(store)
  const kept = Object.hasOwn(all, city) ? (all[city] as { design?: unknown; hanging?: unknown } | null) : null
  return { design: kept?.design ? normalizeCrest(kept.design, faction) : defaultCrest(faction), hanging: normalizeHanging(kept?.hanging) }
}

/** False when the device would not keep it (private browsing, storage full). */
export function saveBanner(faction: FactionId, banner: SavedBanner, city: string = faction, store: Store | null = page()): boolean {
  if (!store) return false
  try {
    store.setItem(BANNER_STORE_KEY, JSON.stringify({ v: 1, cities: { ...readAll(store), [city]: { design: banner.design, hanging: banner.hanging } } }))
    return true
  } catch {
    return false
  }
}
