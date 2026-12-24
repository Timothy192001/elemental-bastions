// What the economy HUD says, as plain data. Pure: no page, no storage. Tests in base-economy-hud.test.ts.
import { clamp } from '../../core/index.ts'
import { exactNumber, shortNumber, whole } from '../../ui/progress-hud/view.ts'

export type ResourceId = 'gold' | 'stone' | 'timber' | 'elementalShards'

/** The pills from left to right. */
export const RESOURCE_IDS: readonly ResourceId[] = ['gold', 'stone', 'timber', 'elementalShards']

export const RESOURCE_NAMES: Readonly<Record<ResourceId, string>> = {
  gold: 'Gold',
  stone: 'Stone',
  timber: 'Timber',
  elementalShards: 'Elemental Shards',
}

/** What the player holds. null: the game does not keep this one (yet), and its pill stays away. */
export type Holdings = Record<ResourceId, number | null>

/** The most the stores take. Left out: no limit is shown. */
export type Caps = Partial<Record<ResourceId, number>>

export type CauseKind = 'market' | 'caravan' | 'upgrade' | 'siege-defense'

/** Why the numbers moved. */
export interface Cause {
  kind: CauseKind
  /** Shown in place of the kind's own words: a building's name, a merchant's. */
  label?: string
}

export const CAUSE_WORDS: Readonly<Record<CauseKind, string>> = {
  market: 'Market earnings',
  caravan: 'Caravan trade',
  upgrade: 'Building upgraded',
  'siege-defense': 'Siege defended',
}

export const causeWords = (c: Cause): string => c.label?.trim() || CAUSE_WORDS[c.kind]

/** How much each number moved; only what did. */
export type Change = Partial<Record<ResourceId, number>>

/** Holdings as they can be shown: whole numbers of 0 or more, or null. */
export function tidyHoldings(h: Readonly<Holdings>): Holdings {
  const out = {} as Holdings
  for (const id of RESOURCE_IDS) out[id] = h[id] === null || h[id] === undefined ? null : whole(h[id])
  return out
}

/** What really came in or went out. A resource only just kept, or no longer kept, has not moved. */
export function changeOf(before: Readonly<Holdings>, after: Readonly<Holdings>): Change {
  const out: Change = {}
  for (const id of RESOURCE_IDS) {
    const a = before[id]
    const b = after[id]
    if (a !== null && b !== null && a !== b) out[id] = b - a
  }
  return out
}

export const isNothing = (c: Change): boolean => RESOURCE_IDS.every((id) => !c[id])

/** +250, −1,200, +12.3K. The minus is a real one, as wide as the plus. */
export function deltaText(n: number): string {
  return `${n < 0 ? '−' : '+'}${shortNumber(Math.abs(n))}`
}

/** For screen readers: "Caravan trade: plus 250 Gold, minus 10 Timber". */
export function spokenChange(cause: Cause, change: Change): string {
  const parts = RESOURCE_IDS.filter((id) => change[id]).map((id) => {
    const n = change[id]!
    return `${n < 0 ? 'minus' : 'plus'} ${exactNumber(Math.abs(n))} ${RESOURCE_NAMES[id]}`
  })
  return `${causeWords(cause)}: ${parts.join(', ')}`
}

export interface PillView {
  value: string
  /** 0-1 of the store; null without a cap. */
  fill: number | null
  full: boolean
  spoken: string
}

export function pillView(id: ResourceId, held: number, cap?: number): PillView {
  const n = whole(held)
  const room = cap !== undefined && Number.isFinite(cap) && cap > 0 ? whole(cap) : 0
  const full = room > 0 && n >= room
  return {
    value: shortNumber(n),
    fill: room > 0 ? clamp(n / room, 0, 1) : null,
    full,
    spoken: `${RESOURCE_NAMES[id]}: ${exactNumber(n)}${room > 0 ? ` of ${exactNumber(room)}` : ''}${full ? ', store full' : ''}`,
  }
}

export type CityTier = 1 | 2 | 3 | 4 | 5
export const CITY_TIERS: readonly CityTier[] = [1, 2, 3, 4, 5]

export const TIER_NAMES: Readonly<Record<CityTier, string>> = {
  1: 'Outpost',
  2: 'Fortified Town',
  3: 'Walled Keep',
  4: 'Stronghold City',
  5: 'Grand Bastion',
}

/** A tier that makes no sense is the nearest one that does. */
export function cityTier(level: number): CityTier {
  return (Number.isFinite(level) ? clamp(Math.floor(level), 1, 5) : 1) as CityTier
}

/** One happening waiting to be shown. */
export interface Waiting {
  cause: Cause
  change: Change
}

/**
 * Puts a change with those not shown yet. The same cause adds up, so an hour's trade behind a full-screen panel comes out
 * as one line; what adds up to nothing goes.
 */
export function queueChange(list: readonly Waiting[], cause: Cause, change: Change): Waiting[] {
  const out = list.map((w) => ({ cause: w.cause, change: { ...w.change } }))
  let into = out.find((w) => w.cause.kind === cause.kind && causeWords(w.cause) === causeWords(cause))
  if (!into) out.push((into = { cause, change: {} }))
  for (const id of RESOURCE_IDS) {
    const n = (into.change[id] ?? 0) + (change[id] ?? 0)
    if (n) into.change[id] = n
    else delete into.change[id]
  }
  return out.filter((w) => !isNothing(w.change))
}
