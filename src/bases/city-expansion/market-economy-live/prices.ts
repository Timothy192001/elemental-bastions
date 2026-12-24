// How prices move (pure): no clock of its own, `now` is always passed in (ms). The same faction, seed and moment give the
// same prices on every device.
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { SPECIALTIES, type GoodId } from './goods.ts'

export const HOUR = 3600_000
export const DAY = 24 * HOUR

export const PRICES = {
  /** A slow swell and a quick ripple, either way, and how long each takes to turn (hours). */
  swell: 0.1, swellHours: 6,
  ripple: 0.04, rippleHours: 1.5,
  /** Prices are chalked up anew this often (minutes): a price that was read stays good for a while. */
  chalk: 15,
  /** What a visiting caravan takes off its own specialties. */
  visitor: 0.07,
} as const

/** A number that belongs to these words and numbers alone. */
export function hashOf(...parts: readonly (string | number)[]): number {
  let h = 0x811c9dc5
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193)
  h ^= h >>> 15
  return Math.imul(h, 0x2c1b3c6d) >>> 0
}

const safe = (now: number): number => (Number.isFinite(now) ? Math.max(0, now) : 0)
export const dayOf = (now: number): number => Math.floor(safe(now) / DAY)

/** Smooth noise -1..1 along time. */
function wander(key: string, t: number): number {
  const i = Math.floor(t), f = t - i
  const at = (n: number): number => makeRng(hashOf(key, n))() * 2 - 1
  const k = f * f * (3 - 2 * f)
  return at(i) * (1 - k) + at(i + 1) * k
}

/** What a good costs against its worth: about 1, never below 0.86 or above 1.14. */
export function priceIndex(faction: FactionId, seed: number, good: GoodId, now: number): number {
  const chalk = PRICES.chalk * 60_000
  const t = (Math.floor(safe(now) / chalk) * chalk) / HOUR
  const key = `${faction}|${seed >>> 0}|${good}`
  return 1 + PRICES.swell * wander(`${key}|swell`, t / PRICES.swellHours) + PRICES.ripple * wander(`${key}|ripple`, t / PRICES.rippleHours)
}

/** Which way a price is going: against two hours ago. */
export function priceTrend(faction: FactionId, seed: number, good: GoodId, now: number): 'up' | 'down' | 'steady' {
  const d = priceIndex(faction, seed, good, now) - priceIndex(faction, seed, good, safe(now) - 2 * HOUR)
  return d > 0.015 ? 'up' : d < -0.015 ? 'down' : 'steady'
}

/** The index over the last `hours`, oldest first, for a small chart. */
export function priceHistory(faction: FactionId, seed: number, good: GoodId, now: number, hours = 24, points = 25): number[] {
  const from = safe(now) - hours * HOUR
  return Array.from({ length: points }, (_, i) => priceIndex(faction, seed, good, from + (i / (points - 1)) * hours * HOUR))
}

/** 1, or less for what the visitors are known for. */
export const visitorCut = (visitor: FactionId | null | undefined, good: GoodId): number =>
  visitor && SPECIALTIES[visitor].includes(good) ? 1 - PRICES.visitor : 1

/** Gold for one Elemental Essence. */
export const EXCHANGE = {
  base: 5.7,
  /** Always above what a trade post pays for essence, so it never pays to turn it back. */
  least: 5.1, most: 7.5,
  /** Essence is weighed out in this step. */
  step: 5,
  /** Every ten already weighed out today make the next this much dearer. */
  surge: 0.012,
  /** The most in a day. */
  daily: 200,
} as const

/** Gold for one essence right now, with `taken` already bought today. */
export function essenceRate(faction: FactionId, seed: number, now: number, taken = 0, visitor?: FactionId | null): number {
  const r = EXCHANGE.base * priceIndex(faction, seed, 'essence', now) * visitorCut(visitor, 'essence') * (1 + (Math.max(0, taken) / 10) * EXCHANGE.surge)
  return clamp(r, EXCHANGE.least, EXCHANGE.most)
}

/** Gold for `essence` together: each step moves the rate of the next. */
export function essencePrice(faction: FactionId, seed: number, now: number, essence: number, taken = 0, visitor?: FactionId | null): number {
  let gold = 0
  for (let n = 0; n < essence; n += EXCHANGE.step) gold += Math.min(EXCHANGE.step, essence - n) * essenceRate(faction, seed, now, taken + n, visitor)
  return Math.ceil(gold - 1e-9)
}

