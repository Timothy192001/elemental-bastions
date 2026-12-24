// Live arena duels between visitors: what the pages in one hangout say to each other. Pure.
//
// Everything that arrives comes from another player's page, so `parseLive` builds it anew from checked parts. Who sent
// it is the channel's word, never the message's.
import { NET_ELEMENTS, type FighterSnap, type NetElement, type NetEvent, type NetRounds, type Seat, type SnapMsg, type ThingSnap } from '../../../net/protocol.ts'
import type { ArenaModeId } from '../../arena-gate/index.ts'

export type LiveSize = Exclude<ArenaModeId, 'training'>
export const LIVE_SIZES: readonly LiveSize[] = ['1v1', '2v2', '3v3']
export const LIVE_ROUNDS: readonly NetRounds[] = [1, 3, 5]
export const perSide = (size: LiveSize): number => LIVE_SIZES.indexOf(size) + 1

/** Player ids; the challenger is `teams[0][0]`. Whoever stands at the same place in both lists meet in one duel. */
export type Teams = readonly [readonly string[], readonly string[]]
/** Which team won; 2 = nobody. */
export type Winner = Seat | 2

export interface LaneResult {
  w: Winner
  /** rounds won by each team's fighter */
  wins: [number, number]
}

export type LiveMsg =
  | { t: 'ask'; id: string; size: LiveSize; rounds: NetRounds; teams: Teams }
  | { t: 'yes'; id: string }
  | { t: 'no'; id: string; busy: boolean }
  /** out of it: takes a challenge back, or does not want a rematch */
  | { t: 'off'; id: string }
  /** the challenger: everybody said yes, game `n` begins */
  | { t: 'go'; id: string; n: number }
  /** to the other fighter of a duel only: the room is open, under this code */
  | { t: 'open'; id: string; n: number; code: string }
  /** a fighter's word on their duel; `r` null: the connection went, they cannot tell */
  | { t: 'done'; id: string; n: number; lane: number; r: LaneResult | null }
  | { t: 'again'; id: string; n: number }
  /** somebody just came in and asks what is going on */
  | { t: 'hi' }
  /** a challenger's answer to that */
  | { t: 'live'; id: string; size: LiveSize; rounds: NetRounds; teams: Teams; n: number; lanes: (LaneResult | null)[] }
  | { t: 'look'; id: string; lane: number; on: boolean }
  /** the picture of a duel for one who watches; `full`: a whole health bar */
  | { t: 'snap'; id: string; n: number; lane: number; full: number; s: SnapMsg }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const whole = (v: unknown, least: number, most: number): v is number => Number.isInteger(v) && (v as number) >= least && (v as number) <= most
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64
/** A number a picture can be drawn from: a wild one would leave the page drawing for ever. */
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-200, Math.min(400, v)) : 0)
const seat = (v: unknown): Seat => (v === 1 ? 1 : 0)
const word = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 32) : '')

export function readTeams(v: unknown, size: LiveSize): Teams | null {
  if (!Array.isArray(v) || v.length !== 2) return null
  const each = perSide(size)
  for (const t of v) if (!Array.isArray(t) || t.length !== each || !t.every(isId)) return null
  const [a, b] = v as [string[], string[]]
  return new Set([...a, ...b]).size === each * 2 ? [[...a], [...b]] : null
}

function readResult(v: unknown): LaneResult | null | undefined {
  if (v === null) return null
  if (!isObj(v) || !whole(v.w, 0, 2) || !Array.isArray(v.wins) || v.wins.length !== 2 || !v.wins.every((x) => whole(x, 0, 3))) return undefined
  return { w: v.w as Winner, wins: [v.wins[0] as number, v.wins[1] as number] }
}

const EVENTS: readonly NetEvent['k'][] = ['hit', 'punch', 'jump', 'boost', 'flip', 'pound', 'guard', 'hajime', 'round']

function readEvent(v: unknown): NetEvent | null {
  if (!isObj(v) || !EVENTS.includes(v.k as NetEvent['k'])) return null
  const wins = Array.isArray(v.wins) ? v.wins : []
  return {
    k: v.k, by: seat(v.by), to: seat(v.to), id: word(v.id), dmg: n(v.dmg), guard: v.guard === 'block' || v.guard === 'parry' ? v.guard : null, froze: v.froze === true,
    x: n(v.x), y: n(v.y), z: n(v.z), n: n(v.n), on: v.on === true, dir: word(v.dir), round: n(v.round), w: v.w === 2 ? 2 : seat(v.w), wins: [n(wins[0]), n(wins[1])],
  } as unknown as NetEvent
}

const readFighter = (v: Obj): FighterSnap =>
  ({
    x: n(v.x), z: n(v.z), y: n(v.y), vx: n(v.vx), vz: n(v.vz), yaw: n(v.yaw), hp: n(v.hp), sta: n(v.sta), stance: word(v.stance), m: v.m === null ? null : word(v.m),
    fr: n(v.fr), fo: v.fo === true, n: typeof v.n === 'number' ? v.n : 0, g: v.g === true, ice: n(v.ice), stun: n(v.stun),
  }) as FighterSnap

const readThing = (v: Obj): ThingSnap =>
  ({
    id: typeof v.id === 'number' ? v.id : 0, k: word(v.k), el: NET_ELEMENTS.includes(v.el as NetElement) ? v.el : 'earth', by: seat(v.by), x: n(v.x), z: n(v.z), y: n(v.y), yaw: n(v.yaw),
    half: n(v.half), deep: n(v.deep), high: n(v.high), r: n(v.r), len: n(v.len), ph: word(v.ph), hp: n(v.hp),
  }) as ThingSnap

/** One moment of a duel, for watching: everything only its fighter needs is left empty. */
export function readSnap(v: unknown): SnapMsg | null {
  if (!isObj(v) || typeof v.ms !== 'number' || !Number.isFinite(v.ms)) return null
  if (!Array.isArray(v.f) || v.f.length !== 2 || !v.f.every(isObj) || !Array.isArray(v.th) || v.th.length > 80 || !v.th.every(isObj) || !Array.isArray(v.ev)) return null
  const wins = Array.isArray(v.wins) ? v.wins : []
  return {
    t: 'snap', ms: v.ms, ph: v.ph === 'fight' || v.ph === 'outro' || v.ph === 'done' ? v.ph : 'intro', round: n(v.round), wins: [n(wins[0]), n(wins[1])], left: n(v.left),
    f: [readFighter(v.f[0]), readFighter(v.f[1])], th: v.th.map(readThing), ev: v.ev.slice(0, 60).map(readEvent).filter((e) => e !== null),
    ack: 0, cd: {}, ping: [0, 0], hold: isObj(v.hold) ? { who: v.hold.who === 0 || v.hold.who === 1 ? v.hold.who : -1, left: n(v.hold.left) } : null,
  }
}

/** A message of this module, made safe, or null when it is not one. */
export function parseLive(o: unknown): LiveMsg | null {
  if (!isObj(o)) return null
  if (o.t === 'hi') return { t: 'hi' }
  const id = o.id
  if (!isId(id)) return null
  const size = LIVE_SIZES.find((s) => s === o.size)
  const rounds = LIVE_ROUNDS.find((r) => r === o.rounds)
  const teams = size ? readTeams(o.teams, size) : null
  const game = whole(o.n, 1, 9999) ? o.n : 0
  const lane = whole(o.lane, 0, 2) ? o.lane : -1
  switch (o.t) {
    case 'ask': return size && rounds && teams ? { t: 'ask', id, size, rounds, teams } : null
    case 'yes': return { t: 'yes', id }
    case 'no': return { t: 'no', id, busy: o.busy === true }
    case 'off': return { t: 'off', id }
    case 'go': return game ? { t: 'go', id, n: game } : null
    case 'open': return game && typeof o.code === 'string' && /^[A-Z0-9]{4,12}$/.test(o.code) ? { t: 'open', id, n: game, code: o.code } : null
    case 'again': return game ? { t: 'again', id, n: game } : null
    case 'look': return lane >= 0 ? { t: 'look', id, lane, on: o.on === true } : null
    case 'done': {
      const r = readResult(o.r)
      return game && lane >= 0 && r !== undefined ? { t: 'done', id, n: game, lane, r } : null
    }
    case 'live': {
      if (!size || !rounds || !teams || !game || !Array.isArray(o.lanes) || o.lanes.length !== perSide(size)) return null
      const lanes = o.lanes.map(readResult)
      return lanes.every((r) => r !== undefined) ? { t: 'live', id, size, rounds, teams, n: game, lanes } : null
    }
    case 'snap': {
      const s = readSnap(o.s)
      return game && lane >= 0 && s ? { t: 'snap', id, n: game, lane, full: Math.max(1, n(o.full)), s } : null
    }
    default: return null
  }
}
