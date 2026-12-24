// What two players of an online siege show each other: their army, walls, turrets and stance. Pure, and read by the page
// and by the server alike. It comes from somebody else's page, so `readLoadout` trusts nothing in it.
import { ROSTER, TROOP_ROLES, TROOP_TIERS, type SiegeSquad, type TroopRole, type TroopTier } from '../../army/roster/index.ts'
import { clamp, type FactionId } from '../../core/index.ts'
import type { AiBase, GarrisonStack } from '../../matchmaking/ai-bases/index.ts'

export interface Loadout {
  /** 1-10 */
  walls: number
  turrets: number
  stance: 'sally' | 'lockdown'
  /** One list per squad, each stack of soldiers as one number (`pack`): a big army has to fit into one message. */
  squads: number[][]
}

/** The most a loadout may hold, whatever it says. */
export const LOADOUT = { level: 10, squads: 24, squadSize: ROSTER.squadSize } as const

/** Who stands at the gate of a base with no soldiers (as in the saved defense, defense-async `PLAN.watch`). */
export const WATCH: readonly (readonly GarrisonStack[])[] = [
  [{ role: 'vanguard', tier: 1, count: 6 }],
  [{ role: 'ranged', tier: 1, count: 3 }],
]

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const whole = (v: unknown, least: number, most: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), least, most) : least

/** Role, tier and count as the three digits of a number. */
const pack = (role: TroopRole, tier: TroopTier, count: number): number => TROOP_ROLES.indexOf(role) * 100 + tier * 10 + count

function unpack(n: unknown): GarrisonStack | null {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return null
  const role = TROOP_ROLES[Math.floor(n / 100)]
  const tier = TROOP_TIERS.find((t) => t === Math.floor(n / 10) % 10)
  return role && tier && n % 10 ? { role, tier, count: n % 10 } : null
}

export const loadoutOf = (squads: readonly SiegeSquad[], levels: { walls: number; turrets: number }, stance: Loadout['stance']): Loadout =>
  readLoadout({
    ...levels, stance,
    squads: squads.map((s) => TROOP_ROLES.flatMap((role) => TROOP_TIERS.flatMap((tier) => (s.troops[role][tier] ? [pack(role, tier, s.troops[role][tier])] : [])))),
  })

/** Any value as a fair loadout: known soldiers only, squads no bigger than a squad may be. */
export function readLoadout(value: unknown): Loadout {
  const v = record(value)
  const squads: number[][] = []
  for (const list of Array.isArray(v.squads) ? v.squads.slice(0, LOADOUT.squads) : []) {
    let room: number = LOADOUT.squadSize
    const squad: number[] = []
    for (const item of Array.isArray(list) ? list.slice(0, LOADOUT.squadSize) : []) {
      const s = unpack(item)
      const count = Math.min(room, s?.count ?? 0)
      if (!s || !count) continue
      room -= count
      squad.push(pack(s.role, s.tier, count))
    }
    if (squad.length) squads.push(squad)
  }
  return { walls: whole(v.walls, 1, LOADOUT.level), turrets: whole(v.turrets, 1, LOADOUT.level), stance: v.stance === 'sally' ? 'sally' : 'lockdown', squads }
}

/** The rival's own base in place of the computer's: what the siege of Stage 3 is played against. */
export function rivalBase(rival: { name: string; faction: FactionId; trophies: number }, room: string, l: Loadout): AiBase {
  const own = l.squads.map((s) => s.flatMap((n) => unpack(n) ?? []))
  const squads: readonly (readonly GarrisonStack[])[] = own.length ? own : WATCH
  return {
    id: `rival-${room}`,
    name: rival.name,
    faction: rival.faction,
    trophies: rival.trophies,
    stance: l.stance === 'sally' ? 'forward-sally' : 'lockdown-fort',
    wallLevel: l.walls,
    turretLevel: l.turrets,
    // (the siege places turrets and traps itself, by level)
    turrets: [],
    traps: { pattern: 'gate-choke', placed: [] },
    garrison: squads.map((troops, i) => ({
      id: `rival-${i}`, post: 'gate-yard', order: l.stance === 'sally' && i < squads.length / 2 ? 'sally' : 'hold', troops: [...troops],
    })),
  }
}
