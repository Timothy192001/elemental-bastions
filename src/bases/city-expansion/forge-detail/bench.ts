// The forge and its bench (pure): what of the player's gear hangs where, which piece the plinth shows, and an order paid
// in Gold and Essence. The pieces, prices and refusals are the Blacksmith's own (src/bases/blacksmith).
import type { FactionId, Resources } from '../../core/index.ts'
import {
  MAX_TIER, SLOT_IDS, TIER_NAMES, blueprintById, blueprintsFor, forge, quote,
  type Bench, type DesignId, type ForgeOrder, type ForgeRefusal, type SlotId,
} from '../../blacksmith/index.ts'

/** Who keeps the save. `write` gets the bench as it is after an order was paid. */
export interface ForgeHost {
  read(): Bench
  write(bench: Bench, order: ForgeOrder): void
}

/** A bench with nothing made yet, for a forge without a host. */
export function newBench(faction: FactionId, resources: Readonly<Resources> = { gold: 400, essence: 60 }, level = 1): Bench {
  return { faction, level, resources: { ...resources }, items: {} }
}

export type SlotTiers = Readonly<Record<SlotId, number>>

/** The tier of the piece in every slot, 0 = not made: what the racks show. */
export function displayTiers(bench: Bench): SlotTiers {
  const out = {} as Record<SlotId, number>
  for (const slot of SLOT_IDS) {
    const tier = bench.items[`${bench.faction}-${slot}`]?.tier ?? 0
    out[slot] = Number.isFinite(tier) ? Math.min(MAX_TIER, Math.max(0, Math.floor(tier))) : 0
  }
  return out
}

/** The slots whose piece is another than before. */
export const changedSlots = (was: SlotTiers, now: SlotTiers): SlotId[] => SLOT_IDS.filter((s) => was[s] !== now[s])

/** The piece to be proud of: the highest tier, the earlier slot among equals; null when nothing is made. */
export function bestSlot(tiers: SlotTiers): SlotId | null {
  let best: SlotId | null = null
  for (const s of SLOT_IDS) if (tiers[s] > (best ? tiers[best] : 0)) best = s
  return best
}

export type OrderResult =
  | { ok: true; bench: Bench; tier: number }
  | { ok: false; refusal: ForgeRefusal }

/** Pays for an order and has it made, or says why not. Nothing is written when it is refused. */
export function placeOrder(host: ForgeHost, order: ForgeOrder): OrderResult {
  const bench = host.read()
  const q = quote(bench, order)
  if (q.refusal) return { ok: false, refusal: q.refusal }
  const next = forge(bench, order)
  host.write(next, order)
  return { ok: true, bench: next, tier: q.result.tier }
}

/** The next step for a piece: its first tier, or the one after the one it has, in the design it has or `design`. */
export function raiseOrder(bench: Bench, blueprint: string, design?: DesignId): ForgeOrder {
  return { action: 'raise', blueprint, design: design ?? bench.items[blueprint]?.design ?? 'even' }
}

export const tierName = (tier: number): string => TIER_NAMES[tier - 1] ?? 'Not made yet'

export function refusalText(why: ForgeRefusal, tier: number): string {
  switch (why) {
    case 'workshop-level': return `Needs Workshop level ${tier}`
    case 'gold': return 'Not enough gold'
    case 'essence': return 'Not enough essence'
    case 'top-tier': return 'Highest tier reached'
    case 'same-design': return 'Already in this design'
    default: return 'Not available'
  }
}

export { MAX_TIER, SLOT_IDS, blueprintById, blueprintsFor }
export type { Bench, DesignId, ForgeOrder, ForgeRefusal, SlotId }
