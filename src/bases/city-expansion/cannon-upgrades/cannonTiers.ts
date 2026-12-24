// The cannons' three tiers: what each gives, what it costs in the city's gold, and the arsenal a save keeps. Pure.
import { type FactionId, clamp } from '../../core/index.ts'
import { type Wallet, spend } from '../../economy/wallet/index.ts'
import { AMMO, type AmmoId, type AmmoSpec, FACTION_AMMO } from './elementalAmmoTypes.ts'

export type CannonTier = 1 | 2 | 3
export const CANNON_TIERS: readonly CannonTier[] = [1, 2, 3]

export interface TierSpec {
  name: string
  /** Base Gold to go up to this tier, one cannon at a time; 0 for the first, which every bastion has. */
  gold: number
  /** The city level it needs. By then the city can store the price. */
  cityLevel: number
  /** Multipliers on the ammunition's own numbers. Reach grows with the square of `speed`. */
  damage: number
  reload: number
  speed: number
  radius: number
  /** Multiplier on burns, stuns, slows and freezes. */
  effect: number
  /** Metres the carriage runs back from a plain shell, and seconds until it is forward again. */
  kick: number
  settle: number
}

export const TIERS: Readonly<Record<CannonTier, Readonly<TierSpec>>> = {
  1: { name: 'Timber Truck', gold: 0, cityLevel: 1, damage: 1, reload: 1, speed: 1, radius: 1, effect: 1, kick: 0.6, settle: 1.5 },
  2: { name: 'Iron Slide', gold: 450, cityLevel: 2, damage: 1.35, reload: 0.88, speed: 1.06, radius: 1.1, effect: 1.15, kick: 0.5, settle: 1.15 },
  // (cylinders take up the kick: the best gun jumps least)
  3: { name: 'Bastion Engine', gold: 1400, cityLevel: 4, damage: 1.8, reload: 0.75, speed: 1.12, radius: 1.2, effect: 1.3, kick: 0.36, settle: 0.8 },
}

/** The tier that brings the second ammunition. */
export const SECOND_AMMO_TIER: CannonTier = 2

const more = (v: number | undefined, k: number): number | undefined => (v === undefined ? undefined : v * k)

/** The ammunition as a cannon of this tier shoots it. */
export function ammoAt(id: AmmoId, tier: CannonTier): AmmoSpec {
  const a = AMMO[id]
  const t = TIERS[tier]
  return {
    ...a,
    damage: a.damage * t.damage, reload: a.reload * t.reload, speed: a.speed * t.speed, radius: a.radius * t.radius,
    burn: more(a.burn, t.effect), slow: more(a.slow, t.effect), freeze: more(a.freeze, t.effect), stagger: more(a.stagger, t.effect),
    zone: a.zone && { time: a.zone.time, dps: a.zone.dps * t.damage },
  }
}

export const ammoFor = (faction: FactionId, tier: CannonTier): readonly AmmoId[] =>
  tier >= SECOND_AMMO_TIER ? FACTION_AMMO[faction] : FACTION_AMMO[faction].slice(0, 1)

// ---- the arsenal ----

/** One cannon, as a save keeps it (plain JSON). `id` is its bastion's. */
export interface CannonFit {
  readonly id: string
  readonly tier: CannonTier
  readonly ammo: AmmoId
}

export interface Arsenal {
  readonly faction: FactionId
  readonly cannons: readonly CannonFit[]
}

export function newArsenal(faction: FactionId, ids: readonly string[]): Arsenal {
  return { faction, cannons: ids.map((id) => ({ id, tier: 1, ammo: FACTION_AMMO[faction][0] })) }
}

/** A stored arsenal made safe for this city's bastions: unknown cannons go, missing ones come at tier 1. */
export function normalizeArsenal(value: unknown, faction: FactionId, ids: readonly string[]): Arsenal {
  const raw = typeof value === 'object' && value !== null ? (value as { cannons?: unknown }).cannons : null
  const stored = new Map<unknown, { tier?: unknown; ammo?: unknown }>()
  for (const c of Array.isArray(raw) ? raw : []) if (typeof c === 'object' && c !== null) stored.set((c as { id?: unknown }).id, c)
  return {
    faction,
    cannons: ids.map((id) => {
      const c = stored.get(id)
      const tier = (typeof c?.tier === 'number' && Number.isFinite(c.tier) ? clamp(Math.floor(c.tier), 1, 3) : 1) as CannonTier
      const allowed = ammoFor(faction, tier)
      return { id, tier, ammo: allowed.find((a) => a === c?.ammo) ?? allowed[0] }
    }),
  }
}

/** Loads other ammunition: free, at any time. The same arsenal if this cannon cannot shoot it. */
export function loadAmmo(a: Arsenal, id: string, ammo: AmmoId): Arsenal {
  const c = a.cannons.find((x) => x.id === id)
  if (!c || c.ammo === ammo || !ammoFor(a.faction, c.tier).includes(ammo)) return a
  return { ...a, cannons: a.cannons.map((x) => (x === c ? { ...x, ammo } : x)) }
}

export type UpgradeRefusal =
  | { reason: 'unknown-cannon' }
  | { reason: 'top-tier' }
  | { reason: 'city-level'; level: number }
  | { reason: 'gold'; missing: number }

/** What the next tier of a cannon costs and brings, for a panel to show. `blocked` is null when it can be bought now. */
export interface CannonOffer {
  tier: CannonTier
  name: string
  gold: number
  unlocks: AmmoId | null
  /** The loaded ammunition, now and after. */
  now: AmmoSpec
  then: AmmoSpec
  blocked: UpgradeRefusal | null
}

function refusal(c: CannonFit | undefined, gold: number, cityLevel: number): UpgradeRefusal | null {
  if (!c) return { reason: 'unknown-cannon' }
  if (c.tier >= 3) return { reason: 'top-tier' }
  const next = TIERS[(c.tier + 1) as CannonTier]
  if (!(cityLevel >= next.cityLevel)) return { reason: 'city-level', level: next.cityLevel }
  return gold >= next.gold ? null : { reason: 'gold', missing: next.gold - gold }
}

/** Null for a cannon that is not there or needs no more. */
export function cannonOffer(a: Arsenal, id: string, wallet: Wallet, cityLevel: number): CannonOffer | null {
  const c = a.cannons.find((x) => x.id === id)
  if (!c || c.tier >= 3) return null
  const tier = (c.tier + 1) as CannonTier
  return {
    tier, name: TIERS[tier].name, gold: TIERS[tier].gold,
    unlocks: tier === SECOND_AMMO_TIER ? FACTION_AMMO[a.faction][1] : null,
    now: ammoAt(c.ammo, c.tier), then: ammoAt(c.ammo, tier),
    blocked: refusal(c, wallet.gold, cityLevel),
  }
}

export type UpgradeResult =
  | { readonly ok: true; readonly arsenal: Arsenal; readonly wallet: Wallet }
  | { readonly ok: false; readonly arsenal: Arsenal; readonly wallet: Wallet; readonly refused: UpgradeRefusal }

/** Buys one cannon's next tier with the city's gold: paid and built, or nothing changes. */
export function upgradeCannon(a: Arsenal, id: string, wallet: Wallet, cityLevel: number): UpgradeResult {
  const c = a.cannons.find((x) => x.id === id)
  const refused = refusal(c, wallet.gold, cityLevel)
  if (!c || refused) return { ok: false, arsenal: a, wallet, refused: refused ?? { reason: 'unknown-cannon' } }
  const tier = (c.tier + 1) as CannonTier
  const paid = spend(wallet, { gold: TIERS[tier].gold }, `Wall cannon: ${TIERS[tier].name}`)
  if (!paid.ok) return { ok: false, arsenal: a, wallet, refused: { reason: 'gold', missing: TIERS[tier].gold } }
  return { ok: true, wallet: paid.wallet, arsenal: { ...a, cannons: a.cannons.map((x) => (x === c ? { ...x, tier } : x)) } }
}
