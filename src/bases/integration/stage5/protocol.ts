// What a page and the social hub say to each other (pure). One connection a page, whichever base it is in; the walking
// (presence) and the voices have connections of their own. Everything a page sends goes through `parseSocial` first.
import { cleanName } from '../../../net/protocol.ts'
import { FACTION_IDS, clamp, type FactionId } from '../../core/index.ts'
import type { FriendNews } from '../../social/safety/index.ts'
import type { TradeAction, TradeView } from '../../social/trading/index.ts'
import { readBaseSnapshot, type BaseSnapshot } from '../../social/visits/index.ts'
import { isPublicId, isSecret } from './identity.ts'

/** Goes up whenever an old page and a new server would misunderstand each other. */
export const SOCIAL_PROTOCOL = 1

export const SOCIAL = {
  /** the longest message the hub reads (a duel's picture for those who watch is the longest there is) */
  maxMessage: 16_384,
  /** messages a second, and in one burst: a watched duel is told to each of up to twelve watchers ten times a second */
  rate: 180,
  burst: 400,
  /** open bases in the list */
  list: 40,
  /** ids of blocked players in one message, and in all */
  blocks: 200,
  mostBlocks: 1000,
  /** a trade that was asked for stands this long (ms) */
  ask: 60_000,
  /** looks in one bag */
  looks: 200,
  /** friend news kept for somebody who is away: senders for one player, and players */
  mail: 50,
  mailboxes: 5000,
  /** a page says it is there this often, is taken for gone after this much silence, and says who it is within this long (s) */
  ping: 5,
  silent: 20,
  hello: 6,
} as const

export interface SocialPlayer {
  id: string
  name: string
  f: FactionId
  /** hero level */
  level: number
}
/** Somebody in the same base. `pid`: their number in that base's presence room, 0 until they are in it. */
export interface SocialVisitor extends SocialPlayer {
  pid: number
  host: boolean
}
export interface OpenBase {
  base: BaseSnapshot
  /** visitors there now */
  n: number
}
/** A trade that went through, until the page says it has put it down. */
export interface Receipt {
  id: string
  gave: string[]
  got: string[]
}

export type SocialClientMsg =
  | { t: 'hello'; v: number; key: string; name: string; f: FactionId; level: number }
  /** `on`: these are blocked too; otherwise they no longer are */
  | { t: 'blocks'; on: boolean; ids: string[] }
  /** my own base stands open like this; null = shut */
  | { t: 'open'; base: BaseSnapshot | null }
  | { t: 'list' }
  | { t: 'load'; n: number; id: string }
  | { t: 'enter'; id: string }
  | { t: 'pid'; pid: number }
  | { t: 'out' }
  | { t: 'friend'; to: string; news: FriendNews }
  | { t: 'arena'; to: string | null; msg: unknown }
  | { t: 'ask'; to: string; looks: string[] }
  | { t: 'yes'; to: string; looks: string[] }
  /** takes back what I asked for, or says no to what they did */
  | { t: 'no'; to: string }
  | { t: 'act'; id: string; action: TradeAction }
  | { t: 'ack'; ids: string[] }
  | { t: 'ping' }

/** Why a player is not (or no longer) in a base. */
export type OutReason = 'closed' | 'full' | 'siege'
/** Why a trade did not begin. */
export type NoTrade = 'no' | 'busy' | 'gone' | 'late'

export type SocialServerMsg =
  | { t: 'welcome'; id: string }
  | { t: 'refused'; why: 'version' | 'bad' | 'busy' }
  | { t: 'list'; bases: OpenBase[] }
  | { t: 'base'; n: number; base: BaseSnapshot | null }
  | { t: 'here'; id: string; who: SocialVisitor[] }
  | { t: 'out'; why: OutReason }
  | { t: 'friend'; from: { id: string; name: string }; news: FriendNews }
  | { t: 'arena'; from: string; msg: unknown }
  | { t: 'ask'; from: string }
  | { t: 'no'; from: string; why: NoTrade }
  | { t: 'trade'; view: TradeView }
  | { t: 'owed'; trades: Receipt[] }
  | { t: 'pong' }

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const ids = (v: unknown, most: number): string[] | null => (Array.isArray(v) && v.length <= most && v.every(isPublicId) ? v : null)
const looks = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length <= SOCIAL.looks && v.every((x) => typeof x === 'string' && x.length <= 64) ? (v as string[]) : null
const tradeId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v)

/** A message to the hub, made safe, or null when it is not one. */
export function parseSocial(raw: unknown): SocialClientMsg | null {
  if (typeof raw !== 'string' || raw.length > SOCIAL.maxMessage) return null
  let o: unknown
  try {
    o = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObj(o)) return null
  switch (o.t) {
    case 'hello': {
      const f = FACTION_IDS.find((x) => x === o.f)
      if (typeof o.v !== 'number' || !isSecret(o.key) || !f) return null
      return { t: 'hello', v: o.v, key: o.key, name: cleanName(o.name), f, level: typeof o.level === 'number' && Number.isFinite(o.level) ? clamp(Math.floor(o.level), 1, 50) : 1 }
    }
    case 'blocks': {
      const list = ids(o.ids, SOCIAL.blocks)
      return list && { t: 'blocks', on: o.on === true, ids: list }
    }
    case 'open': {
      const base = o.base === null ? null : readBaseSnapshot(o.base)
      return o.base !== null && !base ? null : { t: 'open', base }
    }
    case 'load': return typeof o.n === 'number' && isPublicId(o.id) ? { t: 'load', n: o.n, id: o.id } : null
    case 'enter': return isPublicId(o.id) ? { t: 'enter', id: o.id } : null
    case 'pid': return Number.isSafeInteger(o.pid) && (o.pid as number) > 0 ? { t: 'pid', pid: o.pid as number } : null
    case 'friend': return isPublicId(o.to) && (o.news === 'request' || o.news === 'accept' || o.news === 'remove') ? { t: 'friend', to: o.to, news: o.news } : null
    case 'arena': return (o.to === null || isPublicId(o.to)) && isObj(o.msg) ? { t: 'arena', to: o.to, msg: o.msg } : null
    case 'ask':
    case 'yes': {
      const bag = looks(o.looks)
      return bag && isPublicId(o.to) ? { t: o.t, to: o.to, looks: bag } : null
    }
    case 'no': return isPublicId(o.to) ? { t: 'no', to: o.to } : null
    // (the desk reads every action as if it came from a stranger)
    case 'act': return tradeId(o.id) && isObj(o.action) ? { t: 'act', id: o.id, action: o.action as unknown as TradeAction } : null
    case 'ack': return Array.isArray(o.ids) && o.ids.length <= 50 && o.ids.every(tradeId) ? { t: 'ack', ids: o.ids } : null
    case 'list':
    case 'out':
    case 'ping': return { t: o.t }
    default: return null
  }
}
