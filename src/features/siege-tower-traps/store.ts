// Which traps lie before each city's gate, and buying them with Coins, the one wallet of `src/progression`. Bought once,
// a trap stands in every raid on that city until it is taken up again.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { readProgression, saveProgression } from '../../progression/store.ts'
import { readShop } from '../../shop/store.ts'
import { PADS, TRAPS, readLayout, refund, type SiegeTrapKind, type TrapLayout } from './rules.ts'

export const TRAPS_KEY = 'elemental-bases-siege-traps-v1'

type All = Record<FactionId, TrapLayout>

/** Everything stored, made safe. Never throws. */
function readAll(): All {
  let raw: unknown = null
  try {
    raw = JSON.parse(localStorage.getItem(TRAPS_KEY) ?? 'null')
  } catch {
    /* no storage, or damaged: nothing is laid */
  }
  const of = (raw as { cities?: Record<string, unknown> } | null)?.cities
  return Object.fromEntries(FACTION_IDS.map((f) => [f, readLayout(of?.[f])])) as All
}

function write(all: All): boolean {
  try {
    localStorage.setItem(TRAPS_KEY, JSON.stringify({ version: 1, cities: all }))
    return true
  } catch {
    return false
  }
}

export const loadTraps = (f: FactionId): TrapLayout => readAll()[f]

export function readCoins(): number {
  readShop() // (another tab may have spent some, and an old shop purse is joined to the Coins by it)
  return readProgression().coins
}

export interface Said {
  ok: boolean
  /** a line for the player */
  text: string
}

const NO_SAVES = 'This device does not keep saves, so nothing was changed.'

function change(f: FactionId, all: All, pad: string, kind: SiegeTrapKind | null, coins: number): boolean {
  const next: Partial<Record<string, SiegeTrapKind>> = { ...all[f] }
  if (kind) next[pad] = kind
  else delete next[pad]
  if (!write({ ...all, [f]: next })) return false
  saveProgression({ ...readProgression(), coins })
  // (it says nothing when it could not be kept: read again, the old sum is back)
  if (readProgression().coins === coins) return true
  write(all)
  return false
}

/** Laid and paid, or nothing changes. Both are read anew, so a second open page cannot spend the same Coins. */
export function buyTrap(f: FactionId, padId: string, kind: SiegeTrapKind): Said {
  const all = readAll()
  const pad = PADS.find((p) => p.id === padId)
  const { name, price } = TRAPS[kind]
  if (!pad || all[f][padId]) return { ok: false, text: 'Something stands there already. Take it up first.' }
  const coins = readCoins()
  if (coins < price) return { ok: false, text: `You need ${price - coins} more Coins. Bounties and new ranks pay them.` }
  if (!change(f, all, padId, kind, coins - price)) return { ok: false, text: NO_SAVES }
  return { ok: true, text: `${name} laid: ${pad.name.toLowerCase()}.` }
}

/** Taken up, and half its price is back. */
export function sellTrap(f: FactionId, padId: string): Said {
  const all = readAll()
  const kind = all[f][padId]
  if (!kind) return { ok: false, text: 'Nothing stands there.' }
  if (!change(f, all, padId, null, readCoins() + refund(kind))) return { ok: false, text: NO_SAVES }
  return { ok: true, text: `${TRAPS[kind].name} taken up. ${refund(kind)} Coins back.` }
}
