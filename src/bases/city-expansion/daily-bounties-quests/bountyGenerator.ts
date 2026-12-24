// The bounties there are, and which three a day has (pure: no DOM, no storage, no clock). The same date gives everybody
// the same three. Tests in bounties.test.ts.
import { dayKey } from '../../../progression/rules.ts'
import { FACTION_IDS, FACTION_NAMES, makeRng, type FactionId } from '../../core/index.ts'

export { dayKey }

/** What a bounty counts. bountyWatch.ts reads each of these out of a running match. */
export type BountyMetric =
  | 'cannon-hits' | 'shield-hits' | 'traps-sprung' | 'sieges-held'
  | 'flip-counters' | 'guards' | 'combos' | 'kills'
  | 'sieges-won' | 'turrets-razed' | 'breaches' | 'champions-felled'

export type BountyKind = 'defense' | 'skill' | 'siege'

export interface BountyReward {
  gold: number
  shards: number
}

export interface BountyDef {
  id: string
  kind: BountyKind
  title: string
  /** How it is done, in a line. */
  note: string
  metric: BountyMetric
  goal: number
  reward: Readonly<BountyReward>
  /** Only fights that this faction takes part in, on either side. */
  faction?: FactionId
}

export const KIND_NAMES: Readonly<Record<BountyKind, string>> = { defense: 'Defense', skill: 'Skill', siege: 'Siege' }

const bounty = (kind: BountyKind, id: string, title: string, note: string, metric: BountyMetric, goal: number, gold: number, shards: number): BountyDef =>
  ({ id, kind, title, note, metric, goal, reward: { gold, shards } })

/** One of each row a day. No row has fewer than three, or two days running could not differ. */
export const BOUNTY_POOLS: Readonly<Record<BountyKind, readonly BountyDef[]>> = {
  defense: [
    bounty('defense', 'cannon-3', 'Defend from the upper walls with 3 cannon hits', 'Defend your base while its wall turrets stand.', 'cannon-hits', 3, 80, 1),
    bounty('defense', 'cannon-100', 'Land 100 cannon hits from the upper walls', 'Keep your wall turrets standing while you defend.', 'cannon-hits', 100, 120, 1),
    bounty('defense', 'shields-10', 'Hit shield walls 10 times with your cannons', 'Attackers raise them under fire from your wall turrets.', 'shield-hits', 10, 120, 1),
    bounty('defense', 'traps-3', 'Spring 3 traps on attackers', 'Lay traps in the lanes while you defend.', 'traps-sprung', 3, 100, 1),
    bounty('defense', 'hold-1', 'Hold your base through a siege', 'Pick Defend at the War Gate, and win.', 'sieges-held', 1, 140, 1),
  ],
  skill: [
    bounty('skill', 'flip-5', 'Land 5 karate flip counters', 'Flip, then strike a foe within a second and a half.', 'flip-counters', 5, 100, 1),
    bounty('skill', 'guard-12', 'Block or parry 12 blows', 'Any match counts.', 'guards', 12, 80, 1),
    bounty('skill', 'combo-8', 'Land eight 3-hit combos', 'Any match counts.', 'combos', 8, 80, 1),
    bounty('skill', 'kills-15', 'Defeat 15 foes', 'Any match counts.', 'kills', 15, 100, 1),
  ],
  siege: [
    ...FACTION_IDS.map((f): BountyDef => ({
      ...bounty('siege', `win-${f}`, `Win a ${FACTION_NAMES[f]} bastion siege`, `Attack or defend, with ${FACTION_NAMES[f]} on either side.`, 'sieges-won', 1, 160, 2),
      faction: f,
    })),
    bounty('siege', 'turrets-5', 'Destroy 5 enemy turrets', 'Attack at the War Gate. Destroyed turrets count in a lost siege too.', 'turrets-razed', 5, 140, 2),
    bounty('siege', 'breach-1', 'Breach an enemy wall or gate', 'Attack at the War Gate and bring a section down.', 'breaches', 1, 140, 2),
    bounty('siege', 'champion-1', 'Bring down an enemy champion', 'Attack or defend at the War Gate.', 'champions-felled', 1, 140, 2),
  ],
}

/** The order on the board, quickest first. */
export const BOUNTY_KINDS: readonly BountyKind[] = ['defense', 'skill', 'siege']

const BY_ID = new Map(BOUNTY_KINDS.flatMap((k) => BOUNTY_POOLS[k]).map((b) => [b.id, b]))
export const bountyById = (id: unknown): BountyDef | undefined => BY_ID.get(id as string)

export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** Whole days since 1970 of a `dayKey` date. */
export const dayNumber = (day: string): number => Math.floor(Date.parse(day) / 86_400_000)

/** The pool in the order of its `round`: every bounty comes once a round. */
function shuffled(row: number, round: number): BountyDef[] {
  const rng = makeRng((round * 31 + row) * 7919 + 81)
  const list = [...BOUNTY_POOLS[BOUNTY_KINDS[row]]]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

/** The three bounties of a date, one of each kind; none of them was there the day before. */
export function bountiesFor(day: string): BountyDef[] {
  const n = dayNumber(day)
  return BOUNTY_KINDS.map((kind, row) => {
    const size = BOUNTY_POOLS[kind].length
    const round = Math.floor(n / size)
    const list = shuffled(row, round)
    // (a round must not begin with what the last one ended on; the swap leaves every round's end as it is)
    if (list[0] === shuffled(row, round - 1)[size - 1]) [list[0], list[1]] = [list[1], list[0]]
    return list[n - round * size]
  })
}

/** Milliseconds until the player's own midnight, when the board changes. */
export function untilNextDay(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()
}
