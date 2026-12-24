// Online sieges: what a page and the siege server say to each other. Pure (no DOM, no node), so the page can import it.
//
// A page only says what its player orders. What an order does, what falls and who won come from the server.

import { FACTION_IDS, type FactionId } from '../../src/bases/core/index.ts'
import { NET, cleanName, type OverWhy as DuelWhy } from '../../src/net/protocol.ts'

/** Goes up whenever an old page and a new server would misunderstand each other. */
export const SIEGE_PROTOCOL = 1

export type SiegeRole = 'attack' | 'defend'
export const SIEGE_ROLES: readonly SiegeRole[] = ['attack', 'defend']
export const otherRole = (r: SiegeRole): SiegeRole => (r === 'attack' ? 'defend' : 'attack')

export interface SiegePlayer {
  name: string
  faction: FactionId
  trophies: number
}

/**
 * One order. The same fields as the siege commands' request (EB 3.10), and a place for orders that need one. The room
 * only checks the shape; whether this side may give it, and what it does, is the simulation's to say.
 */
export interface SiegeCommand {
  command: string
  squads?: string[]
  lane?: string
  target?: string
  x?: number
  z?: number
}

// ---- page -> server ---------------------------------------------------------------------------------------------

export type SiegePing = { t: 'ping'; c: number }

export type QueueClientMsg = ({ t: 'queue'; v: number; role: SiegeRole } & SiegePlayer) | SiegePing

export type SiegeHello = {
  t: 'hello'
  v: number
  role: SiegeRole
  /** the seat of an earlier connection; empty for a new one */
  token: string
  /** the squads, or the base: handed to the simulation unread, which must not trust it */
  loadout: unknown
} & SiegePlayer

export type SiegeClientMsg =
  | SiegeHello
  /** `s` counts up by one per order. An order sent again after a reconnect is not carried out twice. */
  | { t: 'command'; s: number; c: SiegeCommand }
  | SiegePing
  | { t: 'leave' }

// ---- server -> page ---------------------------------------------------------------------------------------------

export type SiegeRefuse = 'version' | 'full' | 'gone'
/** Play a siege against the computer instead. `no-rival`: the queue ran out; `no-show`: the rival never arrived. */
export type SiegeAiMsg = { t: 'ai'; role: SiegeRole; why: 'no-rival' | 'no-show' }

export type QueueServerMsg =
  /** in the line, and again each time the band widens. `aiIn`: seconds until the computer takes the rival's place */
  | { t: 'queued'; role: SiegeRole; band: number; waited: number; aiIn: number }
  | { t: 'matched'; room: string; role: SiegeRole; rival: SiegePlayer }
  | SiegeAiMsg
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: SiegeRefuse }

export type SiegeEvent =
  /** an order that was taken, for both sides to show */
  | { k: 'command'; by: SiegeRole; c: SiegeCommand }
  /** something the simulation reports */
  | { k: 'sim'; e: unknown }

export interface SiegeSeat extends SiegePlayer {
  role: SiegeRole
  on: boolean
}

export interface SiegeSnap {
  t: 'snap'
  /** seconds of siege played */
  at: number
  /** what the simulation shows this side */
  state: unknown
  ev: SiegeEvent[]
  /** the siege stands still: who is away and how long the other still waits (s); `who` null: it goes on in a moment */
  hold: { who: SiegeRole | null; left: number } | null
}

/** `siege`: decided by the simulation. `time`: the attack took too long. `void`: nobody wins and no trophies move. */
export type SiegeWhy = 'siege' | 'time' | 'void' | Exclude<DuelWhy, 'rounds'>

export interface TrophyResult {
  change: number
  total: number
}

export interface SiegeOver {
  t: 'over'
  winner: SiegeRole | null
  why: SiegeWhy
  trophies: Record<SiegeRole, TrophyResult>
  /** the simulation's own account of it, when it decided */
  detail: unknown
}

export type SiegeServerMsg =
  | { t: 'welcome'; v: number; role: SiegeRole; token: string; room: string; resumed: boolean; ack: number }
  | { t: 'roster'; phase: 'waiting' | 'playing' | 'over'; seats: SiegeSeat[] }
  | SiegeSnap
  /** what became of order `s`: `why` is null when it was taken */
  | { t: 'ack'; s: number; why: string | null }
  | SiegeOver
  | SiegeAiMsg
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: SiegeRefuse }

// ---- reading what a page sent -----------------------------------------------------------------------------------

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const word = (v: unknown): v is string => typeof v === 'string' && /^[\w:.-]{1,40}$/.test(v)

const MOST_TROPHIES = 100_000
const MOST_SQUADS = 16

function read(raw: unknown): Obj | null {
  if (typeof raw !== 'string' || raw.length > NET.maxMessage) return null
  try {
    const v: unknown = JSON.parse(raw)
    return isObj(v) ? v : null
  } catch {
    return null
  }
}

function player(o: Obj): (SiegePlayer & { role: SiegeRole; v: number }) | null {
  const role = SIEGE_ROLES.find((r) => r === o.role)
  const faction = FACTION_IDS.find((f) => f === o.faction)
  if (!role || !faction || !num(o.v) || !num(o.trophies)) return null
  return { v: o.v, role, faction, name: cleanName(o.name), trophies: Math.round(Math.min(MOST_TROPHIES, Math.max(0, o.trophies))) }
}

function command(v: unknown): SiegeCommand | null {
  if (!isObj(v) || !word(v.command)) return null
  const c: SiegeCommand = { command: v.command }
  if (v.squads !== undefined) {
    if (!Array.isArray(v.squads) || v.squads.length > MOST_SQUADS || !v.squads.every(word)) return null
    c.squads = v.squads
  }
  for (const k of ['lane', 'target'] as const) {
    const s = v[k]
    if (s === undefined) continue
    if (!word(s)) return null
    c[k] = s
  }
  for (const k of ['x', 'z'] as const) {
    const n = v[k]
    if (n === undefined) continue
    if (!num(n)) return null
    c[k] = n
  }
  return c
}

export function parseQueue(raw: unknown): QueueClientMsg | null {
  const o = read(raw)
  if (o?.t === 'ping') return num(o.c) ? { t: 'ping', c: o.c } : null
  const p = o?.t === 'queue' ? player(o) : null
  return p && { t: 'queue', ...p }
}

export function parseSiege(raw: unknown): SiegeClientMsg | null {
  const o = read(raw)
  switch (o?.t) {
    case 'hello': {
      const p = player(o)
      return p && { t: 'hello', ...p, token: typeof o.token === 'string' ? o.token.slice(0, 64) : '', loadout: o.loadout ?? null }
    }
    case 'command': {
      const c = command(o.c)
      return c && Number.isSafeInteger(o.s) && (o.s as number) > 0 ? { t: 'command', s: o.s as number, c } : null
    }
    case 'ping': return num(o.c) ? { t: 'ping', c: o.c } : null
    case 'leave': return { t: 'leave' }
    default: return null
  }
}
