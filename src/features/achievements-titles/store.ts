// The book on this device, and what other parts of the game have stored that achievements ask about. Those are read by
// their storage keys, so this feature goes on without the Dojo Trials. Nothing here throws.
import type { FactionId } from '../../bases/core/index.ts'
import { BUILDING_IDS } from '../../bases/economy/upgrades/index.ts'
import { readSettlement } from '../../bases/integration/city-details/construction.ts'
import { newStanding, normalizeBook, readMedals, type Book, type Standing } from './rules.ts'

export const BOOK_KEY = 'eb_titles_v1'
export const DOJO_KEY = 'eb_dojo_trials_v1'
export const BASE_KEY = 'elemental-bases-progress-v1'
export const cityKey = (f: FactionId): string => `eb.outpost.1.${f}`

const CITIES: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']
const WATCHED: readonly string[] = [DOJO_KEY, BASE_KEY, ...CITIES.map(cityKey)]

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function parse(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null')
  } catch {
    return null
  }
}

/** What the device would not store: kept until the page closes. */
let unsaved: Book | null = null

export const loadBook = (): Book => unsaved ?? normalizeBook(parse(read(BOOK_KEY)))

export function saveBook(b: Book): void {
  try {
    localStorage.setItem(BOOK_KEY, JSON.stringify(b))
    unsaved = null
  } catch {
    unsaved = b
  }
}

/** Medals, cities and base as they are stored. Cheap to ask: nothing is parsed until one of them has changed. */
export class StandingReader {
  private readonly raw: (string | null | undefined)[] = WATCHED.map(() => undefined)
  now: Standing = newStanding()

  /** True if something has changed since the last look. */
  look(): boolean {
    let changed = false
    for (let i = 0; i < WATCHED.length; i++) {
      const raw = read(WATCHED[i])
      if (raw === this.raw[i]) continue
      this.raw[i] = raw
      changed = true
    }
    if (!changed) return false
    const levels = (parse(read(BASE_KEY)) as { levels?: Record<string, unknown> } | null)?.levels
    this.now = {
      ...readMedals(parse(read(DOJO_KEY))),
      cities: Object.fromEntries(CITIES.map((f) => [f, readSettlement(read(cityKey(f)))])) as unknown as Standing['cities'],
      levels: BUILDING_IDS.map((id) => (typeof levels?.[id] === 'number' ? (levels[id] as number) : 1)),
    }
    return true
  }
}
