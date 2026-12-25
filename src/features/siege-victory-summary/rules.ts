// What a finished raid is worth and what is said of it (pure: no page, no storage, no clock). The score itself is kept by
// tracker.ts, the Coins are put away by ledger.ts.
import type { FactionId } from '../../bases/core/index.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'

/** Whose work a felled raider was: a wall cannon, the garrison's own arms, the hero, or what is tipped from over the arch. */
export type Source = 'cannons' | 'garrison' | 'hero' | 'gate'
export const SOURCES: readonly { id: Source; name: string }[] = [
  { id: 'cannons', name: 'Cannons' }, { id: 'garrison', name: 'Garrison' }, { id: 'hero', name: 'You' }, { id: 'gate', name: 'Gate drop' },
]

export interface WaveScore {
  wave: number
  felled: number
  /** felled, and those still coming when it ended */
  of: number
  seconds: number
  /** what was left of the gate when it ended, 0-1 */
  gate: number
  beaten: boolean
}

export interface SquadScore {
  role: SoldierRole
  name: string
  felled: number
  /** those of them that fell to a cannon this squad crewed */
  byCannon: number
  damage: number
  alive: number
  of: number
}

export interface RaidScore {
  faction: FactionId
  held: boolean
  /** the last wave that came, and how many there are */
  wave: number
  waves: number
  list: readonly WaveScore[]
  felled: number
  by: Readonly<Record<Source, number>>
  /** cannon kills with the player at the gun */
  ownCannon: number
  /** 0-1 at the end, and the gate at its worst */
  gate: number
  gateLow: number
  walls: number
  squads: readonly SquadScore[]
}

/** The squad that did most: raiders felled, then damage. Null when none of them hurt anybody. */
export function bestSquad(squads: readonly SquadScore[]): SquadScore | null {
  let best: SquadScore | null = null
  for (const s of squads) if (s.damage > 0 && (!best || s.felled > best.felled || (s.felled === best.felled && s.damage > best.damage))) best = s
  return best
}

/** Mastery Coins. A bounty pays 60 to 100 and the cheapest reward costs 60, so a raid held well is worth a little less than
 *  one bounty, and `day` keeps "Defend" from being the only thing worth playing. */
export const PAY = {
  wave: 4,
  held: 15,
  /** for a whole gate; less by its share. Only when the city held */
  gate: 10,
  /** one Coin for so many cannon kills, up to `most` */
  cannon: { kills: 10, most: 5 },
  /** all raids of one day together */
  day: 100,
} as const

export interface PayLine {
  what: string
  coins: number
}

export interface Payout {
  lines: PayLine[]
  /** what is really paid */
  total: number
}

const share = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
/** As it is written: never 100% with a scratch in it, never 0% while it stands. */
export function percent(v: number): string {
  const s = share(v)
  return `${s === 0 || s === 1 ? s * 100 : Math.min(99, Math.max(1, Math.round(s * 100)))}%`
}

/** `today`: Coins raids have paid already on this day. */
export function payout(s: RaidScore, today: number): Payout {
  const beaten = s.list.filter((w) => w.beaten).length
  const cannon = Math.min(PAY.cannon.most, Math.floor(s.by.cannons / PAY.cannon.kills))
  const lines: PayLine[] = [
    { what: `${beaten} of ${s.waves} waves beaten`, coins: beaten * PAY.wave },
    { what: s.held ? 'City held' : 'City not held', coins: s.held ? PAY.held : 0 },
    { what: `Gate at ${percent(s.gate)}`, coins: s.held ? Math.round(PAY.gate * share(s.gate)) : 0 },
    { what: `${s.by.cannons} cannon ${s.by.cannons === 1 ? 'kill' : 'kills'}`, coins: cannon },
  ]
  const earned = lines.reduce((n, l) => n + l.coins, 0)
  const total = Math.min(earned, Math.max(0, PAY.day - Math.max(0, today)))
  if (total < earned) lines.push({ what: `Daily limit of ${PAY.day}`, coins: total - earned })
  return { lines, total }
}

/** 75 -> "1:15" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
