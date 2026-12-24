// The Blacksmith / Workshop: which pieces exist, what each tier gives and costs, how a design shifts a piece's
// points, and the forge itself. Pure: no DOM, no storage. The screen is blacksmith-ui.ts, the pieces catalog.ts.
//
// Why it is fair: a slot gives the same points for the same price in every faction, a design only moves points
// about, and no bar gains more than CAP.wearer from everything somebody carries.
import { clamp, type FactionId, type Resources, type StatBlock, type StatId } from '../core/index.ts'
import { STAT_IDS } from '../factions/stats/index.ts'
import { BLUEPRINTS, SLOTS, type Blueprint, type ForgeTab, type Wearer } from './catalog.ts'

export * from './catalog.ts'

export const TIER_NAMES = ['Rough', 'Tempered', 'Honed', 'Masterwork', 'Ancestral'] as const
export const MAX_TIER = TIER_NAMES.length

export const CAP = {
  /** The most one piece adds to one bar. */
  item: 8,
  /** The most everything one wearer carries adds to one bar. */
  wearer: 15,
} as const

export const COST = {
  /** Each tier costs this many times the one before. */
  growth: 1.8,
  /** Gold and essence are rounded to this. */
  step: 5,
  /** Changing a finished piece's design, as a share of what its tier cost. */
  reshape: 0.25,
} as const

/** How a piece is made: `even` keeps the blueprint's own shares, the others lean it toward one bar. */
export type DesignId = 'even' | 'edge' | 'ward' | 'stride' | 'heart'

export const DESIGNS: Readonly<Record<DesignId, { name: string; toward: StatId | null }>> = {
  even: { name: 'Even', toward: null },
  edge: { name: 'Edge', toward: 'power' },
  ward: { name: 'Ward', toward: 'defense' },
  stride: { name: 'Stride', toward: 'agility' },
  heart: { name: 'Heart', toward: 'health' },
}

export const DESIGN_IDS = Object.keys(DESIGNS) as DesignId[]

/** Share of a piece's points that a leaning design moves to its bar. */
export const DESIGN_LEAN = 0.35

export interface ForgedItem {
  tier: number
  design: DesignId
}

/** The pieces made so far, by blueprint id. What is made is worn: there is one blueprint a slot. */
export type ForgedItems = Readonly<Record<string, ForgedItem>>

/** Everything the forge needs to know. `forge` hands back a new one. */
export interface Bench {
  faction: FactionId
  /** The Workshop building's level: the highest tier it can make. */
  level: number
  resources: Resources
  items: ForgedItems
}

const byId = new Map(BLUEPRINTS.map((b) => [b.id, b]))

export const blueprintById = (id: string): Blueprint | undefined => byId.get(id)

export function blueprintsFor(faction: FactionId, tab?: ForgeTab): Blueprint[] {
  return BLUEPRINTS.filter((b) => b.faction === faction && (!tab || SLOTS[b.slot].tab === tab))
}

export const noStats = (): StatBlock => ({ power: 0, defense: 0, agility: 0, health: 0, recovery: 0, endurance: 0 })

/** A tier as a whole number the tables know; 0 = not made. */
const wholeTier = (tier: number): number => (Number.isFinite(tier) ? clamp(Math.floor(tier), 0, MAX_TIER) : 0)

/** What a piece adds to each bar. Points go out one at a time to the bar furthest behind its share, so a
 *  higher tier never lowers a bar, and the total is always the slot's. */
export function itemStats(b: Blueprint, tier: number, design: DesignId = 'even'): StatBlock {
  const out = noStats()
  const t = wholeTier(tier)
  if (!t) return out
  const toward = DESIGNS[design].toward
  const share = (s: StatId): number => {
    const own = (b.weights[s] ?? 0) / 100
    return toward ? own * (1 - DESIGN_LEAN) + (s === toward ? DESIGN_LEAN : 0) : own
  }
  for (let n = 1; n <= SLOTS[b.slot].points[t - 1]; n++) {
    let best: StatId | null = null
    let most = -Infinity
    for (const s of STAT_IDS) {
      const behind = share(s) * n - out[s]
      if (share(s) > 0 && out[s] < CAP.item && behind > most + 1e-9) {
        best = s
        most = behind
      }
    }
    if (best) out[best]++
  }
  return out
}

/** What everything the wearer carries adds up to, before the cap. */
export function rawGearStats(faction: FactionId, wearer: Wearer, items: ForgedItems): StatBlock {
  const sum = noStats()
  for (const b of blueprintsFor(faction)) {
    const item = items[b.id]
    if (!item || SLOTS[b.slot].wearer !== wearer) continue
    const s = itemStats(b, item.tier, item.design)
    for (const id of STAT_IDS) sum[id] += s[id]
  }
  return sum
}

/** What the wearer's gear really gives: no bar above `CAP.wearer`. */
export function gearStats(faction: FactionId, wearer: Wearer, items: ForgedItems): StatBlock {
  const sum = rawGearStats(faction, wearer, items)
  for (const id of STAT_IDS) sum[id] = Math.min(sum[id], CAP.wearer)
  return sum
}

/** Bars with gear on. May pass 100, so that a faction's best bar can gain as much as any other. */
export function withGear(bars: Readonly<StatBlock>, gear: Readonly<StatBlock>): StatBlock {
  const out = noStats()
  for (const id of STAT_IDS) out[id] = bars[id] + gear[id]
  return out
}

const roundCost = (v: number): number => Math.round(v / COST.step) * COST.step

/** What making this tier costs, coming from the one below. */
export function tierCost(b: Blueprint, tier: number): Resources {
  const k = COST.growth ** (clamp(Math.floor(tier), 1, MAX_TIER) - 1)
  return { gold: roundCost(SLOTS[b.slot].gold * k), essence: roundCost(SLOTS[b.slot].essence * k) }
}

/** What changing the design of a piece of this tier costs. */
export function reshapeCost(b: Blueprint, tier: number): Resources {
  const c = tierCost(b, tier)
  const part = (v: number): number => Math.max(COST.step, roundCost(v * COST.reshape))
  return { gold: part(c.gold), essence: part(c.essence) }
}

export interface ForgeOrder {
  /** `raise` makes the piece, or its next tier, in this design; `reshape` only changes the design. */
  action: 'raise' | 'reshape'
  blueprint: string
  design: DesignId
}

export type ForgeRefusal =
  | 'unknown' | 'other-faction' | 'top-tier' | 'not-made' | 'same-design' | 'workshop-level' | 'gold' | 'essence'

export interface ForgeQuote {
  /** The piece as it would be. */
  result: ForgedItem
  cost: Resources
  /** Why it cannot be done now; null when it can. */
  refusal: ForgeRefusal | null
}

/** What an order would make and cost, and what stands in its way. */
export function quote(bench: Bench, order: ForgeOrder): ForgeQuote {
  const b = blueprintById(order.blueprint)
  const known = b && Object.hasOwn(DESIGNS, order.design)
  if (!known) return { result: { tier: 0, design: 'even' }, cost: { gold: 0, essence: 0 }, refusal: 'unknown' }
  const have = bench.items[b.id]
  const now = wholeTier(have?.tier ?? 0)
  const raise = order.action === 'raise'
  const tier = raise ? Math.min(now + 1, MAX_TIER) : now
  const cost = raise ? tierCost(b, tier) : reshapeCost(b, tier)
  let refusal: ForgeRefusal | null = null
  if (b.faction !== bench.faction) refusal = 'other-faction'
  else if (raise && now >= MAX_TIER) refusal = 'top-tier'
  else if (!raise && now === 0) refusal = 'not-made'
  else if (!raise && have.design === order.design) refusal = 'same-design'
  else if (raise && !(bench.level >= tier)) refusal = 'workshop-level'
  else if (!(bench.resources.gold >= cost.gold)) refusal = 'gold'
  else if (!(bench.resources.essence >= cost.essence)) refusal = 'essence'
  return { result: { tier, design: order.design }, cost, refusal }
}

/** The bench after the order: paid for and made. The same bench, untouched, if the order is refused. */
export function forge(bench: Bench, order: ForgeOrder): Bench {
  const q = quote(bench, order)
  if (q.refusal) return bench
  return {
    ...bench,
    resources: { gold: bench.resources.gold - q.cost.gold, essence: bench.resources.essence - q.cost.essence },
    items: { ...bench.items, [order.blueprint]: q.result },
  }
}

/** Stored pieces made safe: unknown ones are left out, tiers whole and in range, a lost design is even. */
export function normalizeItems(value: unknown): Record<string, ForgedItem> {
  const out: Record<string, ForgedItem> = {}
  if (typeof value !== 'object' || value === null) return out
  for (const [id, raw] of Object.entries(value)) {
    if (!byId.has(id) || typeof raw !== 'object' || raw === null) continue
    const { tier, design } = raw as { tier?: unknown; design?: unknown }
    const t = typeof tier === 'number' ? wholeTier(tier) : 0
    if (!t) continue
    out[id] = { tier: t, design: typeof design === 'string' && Object.hasOwn(DESIGNS, design) ? (design as DesignId) : 'even' }
  }
  return out
}
