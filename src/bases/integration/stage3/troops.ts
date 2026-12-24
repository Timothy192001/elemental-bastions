// Whom the siege's squads are made of: what each soldier can do by role and tier, the levies who fill thin ranks, and
// who is missing at the end. Pure.
import { TROOP_ROLES, TROOP_TIERS, troopCounts, type TroopCounts, type TroopRole, type TroopTier } from '../../army/roster/index.ts'
import type { SquadSetup } from '../../siege/defense/lanes/index.ts'

export const TROOPS = {
  /** Health and strength by tier, against a tier 1 soldier's 100 and 1. */
  hp: { 1: 100, 2: 125, 3: 155 } as Readonly<Record<TroopTier, number>>,
  power: { 1: 1, 2: 1.2, 3: 1.45 } as Readonly<Record<TroopTier, number>>,
  /** A shieldbearer's extra health; a breacher's blows on walls. */
  bearer: 1.25,
  breacher: 1.8,
  /** Damage of one blow, seconds between two, and how far it reaches. */
  blow: 7,
  every: 1.1,
  reach: 1.9,
  /** Ranged soldiers, and anybody on the wall, who throws. */
  range: 15,
  far: 0.85,
  thrown: 0.3,
  /** Of a blow from below on somebody behind the battlements. */
  behindWall: 0.55,
  /** Squads that fight at once; whoever is over waits. The least soldiers a side takes the field with. */
  squads: 4,
  /** Defenders' squads outside; the rest of the garrison waits inside. */
  guards: 3,
  size: 6,
  least: 18,
} as const

export interface Kit { role: TroopRole; tier: TroopTier; levy: boolean }

export interface Company {
  id: string
  order: 'sally' | 'hold'
  men: Kit[]
}

/** The squads as single soldiers, six to a squad, levies added up to `least`. */
export function companies(squads: readonly SquadSetup[], prefix: string, least: number = TROOPS.least): Company[] {
  const out: Company[] = []
  for (const q of squads) {
    const men: Kit[] = []
    for (const t of q.troops) for (let i = 0; i < t.count; i++) men.push({ role: t.role, tier: t.tier, levy: false })
    // (the front rank first: whoever carries a shield leads)
    men.sort((a, b) => rank(a) - rank(b))
    for (let i = 0; i < men.length; i += TROOPS.size) out.push({ id: '', order: q.order ?? 'hold', men: men.slice(i, i + TROOPS.size) })
  }
  let short = least - out.reduce((n, c) => n + c.men.length, 0)
  for (const c of out) while (short > 0 && c.men.length < TROOPS.size) c.men.push(levy(short--))
  while (short > 0) {
    const men: Kit[] = []
    while (short > 0 && men.length < TROOPS.size) men.push(levy(short--))
    out.push({ id: '', order: 'hold', men })
  }
  out.forEach((c, i) => (c.id = `${prefix}${i + 1}`))
  return out
}

const rank = (k: Kit): number => ['shieldbearer', 'vanguard', 'breacher', 'ranged'].indexOf(k.role)
const levy = (n: number): Kit => ({ role: n % 3 === 0 ? 'ranged' : 'vanguard', tier: 1, levy: true })

export function count(men: Iterable<Kit>): TroopCounts {
  const c = troopCounts()
  for (const m of men) if (!m.levy) c[m.role][m.tier]++
  return c
}

/** Takes `n` out of the list, the weakest first (for squads that are only counted, not followed one by one). */
export function lose(men: Kit[], n: number): Kit[] {
  const order = [...men].sort((a, b) => Number(b.levy) - Number(a.levy) || a.tier - b.tier)
  const gone = order.slice(0, Math.max(0, n))
  for (const g of gone) men.splice(men.indexOf(g), 1)
  return gone
}

export const stacks = (men: readonly Kit[]) =>
  TROOP_ROLES.flatMap((role) => TROOP_TIERS.map((tier) => ({ role, tier, count: men.filter((m) => m.role === role && m.tier === tier).length }))).filter((s) => s.count > 0)
