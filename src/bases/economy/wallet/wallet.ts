// The Elemental Bases wallet: Base Gold, Elemental Essence and Cosmetic Shards. Pure: every change gives back a
// new frozen wallet and leaves the old one as it was, so a refused spend can never take half a price. Balances
// are always whole numbers from 0 to MAX_BALANCE. Storing the wallet is the save's job. Tests in wallet.test.ts.

import type { Resources } from '../../core/index.ts'

/** What a player owns. Shards buy looks only, never anything that changes a fight or a base. */
export interface Balances extends Resources {
  shards: number
}

export type Currency = keyof Balances

export const CURRENCIES: readonly Currency[] = ['gold', 'essence', 'shards']

export const CURRENCY_NAMES: Readonly<Record<Currency, string>> = {
  gold: 'Base Gold',
  essence: 'Elemental Essence',
  shards: 'Cosmetic Shards',
}

/** A price or a reward: whole numbers of 0 or more; a currency left out counts as 0. */
export type Amounts = Readonly<Partial<Balances>>

export interface Transaction {
  /** 1 for a wallet's first change, then one more each time. */
  readonly seq: number
  readonly kind: 'credit' | 'spend'
  /** What really moved: a credit leaves out what storage had no room for. */
  readonly amounts: Readonly<Balances>
  readonly reason: string
}

export interface Wallet extends Readonly<Balances> {
  /** The last HISTORY_SIZE changes, oldest first. */
  readonly history: readonly Transaction[]
}

export const MAX_BALANCE = Number.MAX_SAFE_INTEGER
export const HISTORY_SIZE = 50
export const REASON_LENGTH = 60
export const WALLET_VERSION = 1

/** Storage at base level L is this times L * (L + 1): 1,000 gold and 200 essence at level 1. */
const STORAGE: Readonly<Resources> = { gold: 500, essence: 100 }

function mapBalances(of: (c: Currency) => number): Readonly<Balances> {
  return Object.freeze({ gold: of('gold'), essence: of('essence'), shards: of('shards') })
}

/** The most a base of this level can store. Shards take no storage. A level that makes no sense counts as 1. */
export function storageCaps(baseLevel: number): Readonly<Balances> {
  const level = Number.isFinite(baseLevel) ? Math.max(1, Math.floor(baseLevel)) : 1
  return mapBalances((c) => (c === 'shards' ? MAX_BALANCE : Math.min(MAX_BALANCE, STORAGE[c] * level * (level + 1))))
}

function isAmount(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
}

/** Every currency filled in, or null if any amount is negative, broken, too big or of an unknown currency. */
function readAmounts(amounts: unknown): Readonly<Balances> | null {
  const raw = record(amounts)
  if (!raw || Object.keys(raw).some((k) => !(CURRENCIES as readonly string[]).includes(k))) return null
  const all = { gold: raw.gold ?? 0, essence: raw.essence ?? 0, shards: raw.shards ?? 0 }
  return isAmount(all.gold) && isAmount(all.essence) && isAmount(all.shards)
    ? mapBalances((c) => all[c] as number)
    : null
}

const isNothing = (b: Balances): boolean => CURRENCIES.every((c) => b[c] === 0)

function makeWallet(balances: Balances, history: readonly Transaction[]): Wallet {
  return Object.freeze({ ...mapBalances((c) => balances[c]), history: Object.freeze(history.slice(-HISTORY_SIZE)) })
}

/** A wallet with no history. Throws on a starting balance that is not a whole number of 0 or more. */
export function newWallet(start: Amounts = {}): Wallet {
  const balances = readAmounts(start)
  if (!balances) throw new RangeError('newWallet: bad starting balance')
  return makeWallet(balances, [])
}

function changed(w: Wallet, kind: Transaction['kind'], amounts: Readonly<Balances>, reason: string): Wallet {
  const sign = kind === 'credit' ? 1 : -1
  const seq = (w.history.at(-1)?.seq ?? 0) + 1
  const entry: Transaction = Object.freeze({ seq, kind, amounts, reason: reason.slice(0, REASON_LENGTH) })
  return makeWallet(mapBalances((c) => w[c] + sign * amounts[c]), [...w.history, entry])
}

/** Whether the balances cover the whole price. False for a price that is not valid. */
export function canAfford(wallet: Wallet, cost: Amounts): boolean {
  const price = readAmounts(cost)
  return price !== null && CURRENCIES.every((c) => wallet[c] >= price[c])
}

export type SpendResult =
  | { readonly ok: true; readonly wallet: Wallet }
  | { readonly ok: false; readonly wallet: Wallet; readonly error: 'invalid-amount' | 'shards-not-cosmetic' }
  | {
      readonly ok: false
      readonly wallet: Wallet
      readonly error: 'insufficient-funds'
      /** How much more of each currency the price needs. */
      readonly missing: Readonly<Balances>
    }

/** Pay the whole price or nothing; when refused, `wallet` is the one passed in. A price in shards is refused
 *  unless `use` is 'cosmetic', so no gameplay purchase can ever take them. */
export function spend(wallet: Wallet, cost: Amounts, reason: string, use: 'gameplay' | 'cosmetic' = 'gameplay'): SpendResult {
  const price = readAmounts(cost)
  if (!price) return { ok: false, wallet, error: 'invalid-amount' }
  if (price.shards > 0 && use !== 'cosmetic') return { ok: false, wallet, error: 'shards-not-cosmetic' }
  const missing = mapBalances((c) => Math.max(0, price[c] - wallet[c]))
  if (!isNothing(missing)) return { ok: false, wallet, error: 'insufficient-funds', missing }
  return { ok: true, wallet: isNothing(price) ? wallet : changed(wallet, 'spend', price, reason) }
}

export type CreditResult =
  | {
      readonly ok: true
      readonly wallet: Wallet
      readonly added: Readonly<Balances>
      /** What did not fit in storage. */
      readonly lost: Readonly<Balances>
    }
  | { readonly ok: false; readonly wallet: Wallet; readonly error: 'invalid-amount' }

/** Add what fits in the base's storage. A balance already over its cap is kept, it just does not grow. */
export function credit(wallet: Wallet, amounts: Amounts, reason: string, baseLevel: number): CreditResult {
  const gain = readAmounts(amounts)
  if (!gain) return { ok: false, wallet, error: 'invalid-amount' }
  const caps = storageCaps(baseLevel)
  const added = mapBalances((c) => Math.min(gain[c], Math.max(0, caps[c] - wallet[c])))
  const lost = mapBalances((c) => gain[c] - added[c])
  return { ok: true, wallet: isNothing(added) ? wallet : changed(wallet, 'credit', added, reason), added, lost }
}

type Raw = Record<string, unknown>

function record(v: unknown): Raw | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null
}

/** A stored balance made safe: whole, 0 to MAX_BALANCE, and 0 if it is not a number at all. */
function safeBalance(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_BALANCE, Math.max(0, Math.floor(v))) : 0
}

function readHistory(value: unknown): Transaction[] {
  const out: Transaction[] = []
  for (const item of Array.isArray(value) ? value : []) {
    const t = record(item)
    const amounts = readAmounts(t?.amounts)
    if (!t || !amounts || typeof t.reason !== 'string') continue
    if (t.kind !== 'credit' && t.kind !== 'spend') continue
    // In order, and with room left to count on from.
    if (!isAmount(t.seq) || t.seq <= (out.at(-1)?.seq ?? 0) || t.seq > MAX_BALANCE / 2) continue
    out.push(Object.freeze({ seq: t.seq, kind: t.kind, amounts, reason: t.reason.slice(0, REASON_LENGTH) }))
  }
  return out
}

/** A stored value made safe, or null if it is not a wallet at all. The bases save's plain `resources`
 *  (gold and essence) also reads as one, with no shards and no history. */
export function normalizeWallet(value: unknown): Wallet | null {
  const raw = record(value)
  if (!raw || !CURRENCIES.some((c) => Object.hasOwn(raw, c))) return null
  return makeWallet(mapBalances((c) => safeBalance(raw[c])), readHistory(raw.history))
}

export function serializeWallet(wallet: Wallet): string {
  return JSON.stringify({ version: WALLET_VERSION, ...wallet })
}

/** The wallet in this text, or null if there is none. Never throws. */
export function deserializeWallet(text: string): Wallet | null {
  try {
    return normalizeWallet(JSON.parse(text))
  } catch {
    return null
  }
}
