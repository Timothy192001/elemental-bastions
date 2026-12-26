// The relics (pure, but for the storage a `Vault` is given): which there are, which one a won siege brings home, what they
// add up to, and the words the War Gate says of them. Tests in siege-loot-relics.test.ts.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import type { Bonus, Gains, Stat } from '../hero-skill-tree/rules.ts'

/** Won by marching on another's base, or by holding one's own. */
export type Deed = 'attack' | 'defend'

export interface Relic {
  readonly id: string
  /** whose work it is: the side that was beaten */
  readonly faction: FactionId
  readonly deed: Deed
  readonly name: string
  readonly gives: Gains
}

const relic = (faction: FactionId, deed: Deed, name: string, gives: Gains): Relic => ({ id: `${faction}-${deed}`, faction, deed, name, gives })

/** In the order they stand in the yard. All eight together stay under what two skills of the mastery tree give. */
export const RELICS: readonly Relic[] = [
  relic('stone', 'attack', 'Keystone Idol', { armor: 1 }),
  relic('stone', 'defend', 'Rampart Seal', { walls: 3 }),
  relic('tide', 'attack', 'Drowned Horn', { recovery: 5 }),
  relic('tide', 'defend', 'Frost Chalice', { health: 1 }),
  relic('flame', 'attack', 'Ember Crown', { damage: 1 }),
  relic('flame', 'defend', 'Coal Lantern', { damage: 1 }),
  relic('gale', 'attack', 'Storm Feather', { speed: 1 }),
  relic('gale', 'defend', 'Wind Chime', { push: 5 }),
]

const WORDS: Readonly<Record<Stat, string>> = {
  damage: 'damage', armor: 'armor', health: 'health', speed: 'speed', recovery: 'recovery', walls: 'wall strength', push: 'push from the walls',
}
const STATS = Object.keys(WORDS) as readonly Stat[]

export function bonusOf(won: readonly Relic[]): Bonus {
  const out: Bonus = { damage: 0, armor: 0, health: 0, speed: 0, recovery: 0, walls: 0, push: 0 }
  for (const { gives } of won) for (const k of STATS) out[k] += gives[k] ?? 0
  return out
}

/** "+2% damage, +1% armor" */
export const perks = (g: Gains): string => STATS.filter((k) => g[k]).map((k) => `+${g[k]}% ${WORDS[k]}`).join(', ')

/** The line in the War Gate. */
export function summary(won: readonly Relic[]): { count: string; text: string } {
  return {
    count: `Relics ${won.length} of ${RELICS.length}`,
    text: won.length ? `In your sieges: ${perks(bonusOf(won))}.` : 'Win an attack or hold your walls to bring one home.',
  }
}

export const wonLine = (r: Relic): string => `Relic won: ${r.name}, ${perks(r.gives)} in your sieges`

/** What a victory over `beaten` brings: that faction's own relic of this deed, or, if it stands in the yard already, the
 *  next one that is missing. Null once all four of the deed are home. */
export function lootOf(won: readonly Relic[], deed: Deed, beaten: FactionId): Relic | null {
  const from = FACTION_IDS.indexOf(beaten)
  for (let i = 0; i < FACTION_IDS.length; i++) {
    const f = FACTION_IDS[(from + i) % FACTION_IDS.length]
    const r = RELICS.find((o) => o.faction === f && o.deed === deed)
    if (r && !won.includes(r)) return r
  }
  return null
}

// ---- kept on the device -----------------------------------------------------------------------------------------------

export const RELICS_KEY = 'eb_siege_relics_v1'
export type Store = Pick<Storage, 'getItem' | 'setItem'>

/** What is stored made safe: unknown or doubled ids are dropped, anything damaged is an empty yard. */
export function readRelics(raw: string | null): Relic[] {
  try {
    const ids = (JSON.parse(raw ?? 'null') as { won?: unknown } | null)?.won
    return Array.isArray(ids) ? RELICS.filter((r) => ids.includes(r.id)) : []
  } catch {
    return []
  }
}

export class Vault {
  private readonly store: Store | null
  /** what is won on a device that keeps nothing lasts until the page closes */
  private kept: Relic[] = []

  constructor(store: Store | null) {
    this.store = store
  }

  /** Read anew each time: another open page may have won one. */
  won(): Relic[] {
    let stored: Relic[] = []
    try {
      stored = readRelics(this.store?.getItem(RELICS_KEY) ?? null)
    } catch {
      // (storage is shut)
    }
    return RELICS.filter((r) => stored.includes(r) || this.kept.includes(r))
  }

  /** A victory. The relic it brought, or null when there is none left of its kind. */
  take(deed: Deed, beaten: FactionId): Relic | null {
    const won = this.won()
    const r = lootOf(won, deed, beaten)
    if (!r) return null
    const all = [...won, r]
    try {
      if (!this.store) throw new Error('no storage')
      this.store.setItem(RELICS_KEY, JSON.stringify({ version: 1, won: all.map((o) => o.id) }))
      this.kept = []
    } catch {
      this.kept = all
    }
    return r
  }
}
