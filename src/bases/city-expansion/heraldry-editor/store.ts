// Where designs are kept on this device: one localStorage entry holding a design per city.
import type { FactionId } from '../../core/index.ts'
import { normalizeHeraldry, type HeraldryDesign } from './heraldry.ts'

export const HERALDRY_KEY = 'elemental-bases-heraldry-v1'
/** The part of `Storage` used here. */
export type HeraldryStorage = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): HeraldryStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null // storage switched off
  }
}

function readAll(storage: HeraldryStorage | null): Record<string, unknown> {
  try {
    const raw = JSON.parse(storage?.getItem(HERALDRY_KEY) ?? 'null') as { cities?: unknown } | null
    return raw && typeof raw.cities === 'object' && raw.cities && !Array.isArray(raw.cities) ? { ...(raw.cities as Record<string, unknown>) } : {}
  } catch {
    return {}
  }
}

/** A city's stored design, or null if it has none (or one of another faction: the city has changed hands). */
export function loadHeraldry(city: string, faction: FactionId, storage = defaultStorage()): HeraldryDesign | null {
  const all = readAll(storage)
  if (!Object.hasOwn(all, city)) return null
  const d = normalizeHeraldry(all[city], faction)
  return d.faction === faction ? d : null
}

/** False if this device would not store it. */
export function saveHeraldry(city: string, design: HeraldryDesign, storage = defaultStorage()): boolean {
  if (!storage) return false
  try {
    // defineProperty: a city may have any name, "__proto__" too
    const cities = Object.defineProperty(readAll(storage), city, { value: design, enumerable: true, configurable: true, writable: true })
    storage.setItem(HERALDRY_KEY, JSON.stringify({ version: 1, cities }))
    return true
  } catch {
    return false
  }
}
