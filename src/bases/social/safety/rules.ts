// Friends, blocks and reports (pure). Every function returns a new state and leaves the one it was given alone.
// Players are known by their account's `id`; a name can change and is only kept to show who it was.

export interface Player {
  id: string
  /** As it reached us. Show it through `safeName`. */
  name: string
}

/** `out`: you asked. `in`: they asked. `friends`: both said yes. */
export type FriendState = 'out' | 'in' | 'friends'
export interface Friend extends Player { state: FriendState; since: number }
export interface Blocked extends Player { since: number }

export type ReportReason = 'harassment' | 'threats' | 'chat' | 'name' | 'cheating' | 'other'
export const REPORT_REASONS: Readonly<Record<ReportReason, string>> = {
  harassment: 'Bullying or harassment',
  threats: 'Threats or danger',
  chat: 'Bad chat or voice',
  name: 'Bad name',
  cheating: 'Cheating',
  other: 'Something else',
}

export interface Report {
  /** The same report always carries the same id, so a server can drop a second copy. */
  id: string
  player: Player
  reason: ReportReason
  note: string
  at: number
  sent: boolean
}

export interface SafetyState {
  version: number
  friends: readonly Friend[]
  blocked: readonly Blocked[]
  reports: readonly Report[]
}

export const SAFETY = {
  version: 1,
  friends: 200,
  /** Requests waiting for your answer; more are dropped, so nobody can flood the list. */
  requests: 50,
  blocked: 1000,
  /** Reports in one day. */
  reports: 20,
  note: 300,
  name: 40,
  day: 24 * 60 * 60 * 1000,
}

/** Why something was not done. */
export type Refusal =
  | 'player' // no such player, or it is you
  | 'blocked' | 'already' | 'full'
  | 'note' // 'other' needs a few words
export type Result = { ok: true; state: SafetyState } | { ok: false; why: Refusal }

const no = (why: Refusal): Result => ({ ok: false, why })
const yes = (state: SafetyState): Result => ({ ok: true, state })

export function newSafety(): SafetyState {
  return { version: SAFETY.version, friends: [], blocked: [], reports: [] }
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w:-]{1,64}$/.test(v)
const line = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : ''

/** The player kept as plain data, or null if it is nobody or yourself. */
function other(p: Player, me: string): Player | null {
  return isId(p.id) && p.id !== me ? { id: p.id, name: line(p.name, SAFETY.name) } : null
}

const without = <T extends Player>(list: readonly T[], id: string): T[] => list.filter((p) => p.id !== id)

export function isBlocked(s: Pick<SafetyState, 'blocked'>, id: string): boolean {
  return s.blocked.some((b) => b.id === id)
}

export function friendState(s: SafetyState, id: string): FriendState | null {
  return s.friends.find((f) => f.id === id)?.state ?? null
}

// --- Contact: the one gate that voice, trade, challenges, chat and friend requests go through.

export type Contact = 'voice' | 'trade' | 'challenge' | 'message' | 'friend'
const CONTACT_TEXT: Readonly<Record<Contact, string>> = {
  voice: 'talk to them',
  trade: 'trade with them',
  challenge: 'challenge them',
  message: 'message them',
  friend: 'add them as a friend',
}

/** Why you and this player may not have this contact, in words for the screen; null if you may. Ask it for what you
 *  start and for what reaches you alike. A player with no usable id is refused, for nobody could block them.
 *  `theyBlockedYou` comes from a server, and its line does not give away that they did. */
export function contactRefusal(s: Pick<SafetyState, 'blocked'>, id: string, contact: Contact, theyBlockedYou = false): string | null {
  if (isBlocked(s, id)) return `You blocked this player. Unblock them to ${CONTACT_TEXT[contact]}.`
  if (theyBlockedYou || !isId(id)) return 'This player is not available.'
  return null
}

/** The same gate for a server, which knows both lists: a block by either side counts. */
export function pairMayMeet(a: { id: string; blocked: readonly string[] }, b: { id: string; blocked: readonly string[] }): boolean {
  return isId(a.id) && isId(b.id) && a.id !== b.id && !a.blocked.includes(b.id) && !b.blocked.includes(a.id)
}

// --- Friends

function setFriend(s: SafetyState, p: Player, state: FriendState, now: number): SafetyState {
  return { ...s, friends: [{ ...p, state, since: now }, ...without(s.friends, p.id)] }
}

/** Requests from others wait outside your own room, so that strangers cannot fill it. */
const mine = (s: SafetyState): number => s.friends.filter((f) => f.state !== 'in').length

/** Ask someone to be friends. If they asked first, you are friends at once. */
export function requestFriend(s: SafetyState, me: string, player: Player, now: number): Result {
  const p = other(player, me)
  if (!p) return no('player')
  if (isBlocked(s, p.id)) return no('blocked')
  const have = friendState(s, p.id)
  if (have === 'out' || have === 'friends') return no('already')
  if (mine(s) >= SAFETY.friends) return no('full')
  return yes(setFriend(s, p, have === 'in' ? 'friends' : 'out', now))
}

/** Say yes to a request. */
export function acceptFriend(s: SafetyState, id: string, now: number): Result {
  const f = s.friends.find((x) => x.id === id && x.state === 'in')
  if (!f) return no('player')
  if (isBlocked(s, id)) return no('blocked')
  if (mine(s) >= SAFETY.friends) return no('full')
  return yes(setFriend(s, { id, name: f.name }, 'friends', now))
}

/** End a friendship, take back a request, or say no to one. */
export function removeFriend(s: SafetyState, id: string): Result {
  return friendState(s, id) ? yes({ ...s, friends: without(s.friends, id) }) : no('player')
}

/** What one player's game tells the other's. */
export type FriendNews = 'request' | 'accept' | 'remove'

/** News from another player. A blocked player changes nothing, and an accept counts only if you asked. */
export function receiveFriend(s: SafetyState, me: string, from: Player, news: FriendNews, now: number): SafetyState {
  const p = other(from, me)
  if (!p || isBlocked(s, p.id)) return s
  const have = friendState(s, p.id)
  if (news === 'remove') return have ? { ...s, friends: without(s.friends, p.id) } : s
  if (have === 'out') return setFriend(s, p, 'friends', now)
  if (news === 'accept' || have) return s
  return s.friends.length - mine(s) >= SAFETY.requests ? s : setFriend(s, p, 'in', now)
}

// --- Blocks

/** Block someone. It ends a friendship, and unblocking does not bring that back. */
export function blockPlayer(s: SafetyState, me: string, player: Player, now: number): Result {
  const p = other(player, me)
  if (!p) return no('player')
  if (isBlocked(s, p.id)) return no('already')
  if (s.blocked.length >= SAFETY.blocked) return no('full')
  return yes({ ...s, friends: without(s.friends, p.id), blocked: [{ ...p, since: now }, ...s.blocked] })
}

export function unblockPlayer(s: SafetyState, id: string): Result {
  return isBlocked(s, id) ? yes({ ...s, blocked: without(s.blocked, id) }) : no('player')
}

// --- Reports

export interface ReportInput { player: Player; reason: ReportReason; note?: string }

/** Write a report down, to be sent. The same player for the same reason counts once a day. */
export function fileReport(s: SafetyState, me: string, input: ReportInput, now: number): Result {
  const player = other(input.player, me)
  if (!player) return no('player')
  const note = line(input.note, SAFETY.note)
  if (input.reason === 'other' && !note) return no('note')
  // sent ones are only kept to count the day; one that is still waiting stays however old it is
  const kept = s.reports.filter((r) => !r.sent || now - r.at < SAFETY.day)
  const today = kept.filter((r) => now - r.at < SAFETY.day)
  if (today.some((r) => r.player.id === player.id && r.reason === input.reason)) return no('already')
  if (today.length >= SAFETY.reports) return no('full')
  const report: Report = { id: `${now.toString(36)}-${input.reason}-${player.id}`, player, reason: input.reason, note, at: now, sent: false }
  return yes({ ...s, reports: [...kept, report] })
}

/** A report has arrived: its words need not stay on this device. */
export function reportSent(s: SafetyState, id: string): SafetyState {
  return { ...s, reports: s.reports.map((r) => (r.id === id ? { ...r, note: '', sent: true } : r)) }
}

// --- Storage

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null ? (v as Raw) : {})
const when = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function readList<T extends Player>(v: unknown, max: number, read: (raw: Raw, p: Player) => T | null): T[] {
  const out = new Map<string, T>()
  for (const item of Array.isArray(v) ? v : []) {
    const raw = record(item)
    if (!isId(raw.id) || out.has(raw.id) || out.size >= max) continue
    const p = read(raw, { id: raw.id, name: line(raw.name, SAFETY.name) })
    if (p) out.set(p.id, p)
  }
  return [...out.values()]
}

/** A stored value made safe. A bad entry is left out, the good ones stay, and a block always beats a friendship. */
export function normalizeSafety(value: unknown): SafetyState {
  const v = record(value)
  const blocked = readList<Blocked>(v.blocked, SAFETY.blocked, (raw, p) => ({ ...p, since: when(raw.since) }))
  const friends = readList<Friend>(v.friends, SAFETY.friends + SAFETY.requests, (raw, p) => {
    const state = raw.state
    if (state !== 'out' && state !== 'in' && state !== 'friends') return null
    return isBlocked({ blocked }, p.id) ? null : { ...p, state, since: when(raw.since) }
  })
  const reports: Report[] = []
  for (const item of Array.isArray(v.reports) ? v.reports : []) {
    const r = record(item)
    const p = record(r.player)
    if (typeof r.id !== 'string' || !isId(p.id) || typeof r.reason !== 'string' || !Object.hasOwn(REPORT_REASONS, r.reason)) continue
    reports.push({
      id: r.id, player: { id: p.id, name: line(p.name, SAFETY.name) }, reason: r.reason as ReportReason,
      note: line(r.note, SAFETY.note), at: when(r.at), sent: r.sent === true,
    })
  }
  return { version: SAFETY.version, friends, blocked, reports }
}
