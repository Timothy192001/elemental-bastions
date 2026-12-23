// Online 1v1: what the page and the duel server say to each other. Pure (no DOM, no node, no three.js), shared by both
// sides: `server/` imports this file, so there is one description of the wire.
//
// The page only ever says what its player WANTS (a stick, a button). Where everybody is, what a move does, who is hurt
// and who won come from the server. Everything that arrives there goes through `parseClient` / `parseLobby` first.

import { BEND_MOVES, type BendMoveId, type BendStance } from '../game/bending-moves.ts'
import type { BendDeny } from '../game/bending.ts'
import type { BendEl, ThingKind, ThingPhase, BendSource } from '../game/bending-world.ts'

/** Goes up whenever an old page and a new server (or the other way round) would misunderstand each other. */
export const PROTOCOL = 2

export const NET = {
  /** the server plays this many ticks a second, and tells the pages how things stand this often */
  tickHz: 60,
  snapHz: 20,
  /** the page sends what its player wants this often */
  inputHz: 30,
  /** a quick match waits this long for a second person (s), then an AI bot takes the place */
  botAfter: 10,
  /** seconds a player may be away in one match, all their absences together; then the other one wins */
  grace: 20,
  /** the longest message the server reads (characters) */
  maxMessage: 4096,
  /** input frames in one message, at most */
  maxFrames: 12,
} as const

export type NetElement = BendEl
export const NET_ELEMENTS: readonly NetElement[] = ['earth', 'fire', 'water', 'air']
export type NetRounds = 1 | 3 | 5
/** Which of the two players; `2` as a winner = nobody. */
export type Seat = 0 | 1
export type RoomMode = 'quick' | 'friend' | 'bot'

/** Why the server closed a connection (WebSocket close codes 4000-4999 are ours). */
export const CLOSE = {
  bye: 4000,
  /** the same player came back on another connection (a second tab, a reconnect) */
  replaced: 4001,
  refused: 4002,
  silent: 4003,
  flood: 4008,
} as const

// ---- page -> server ---------------------------------------------------------------------------------------------

/** What a player wants, for one step of time. The stick is a direction in the world, length 0..1. */
export interface InputFrame {
  /** counts up by one per frame; the server answers with the last one it played (`ack`) */
  s: number
  x: number
  z: number
  /** held: sprint, Block */
  sp: boolean
  g: boolean
  /** pressed in this frame: a move, Jump (in the air: the boost, then the flip), Punch (in the air after either: the ground pound) */
  m?: BendMoveId
  j?: boolean
  p?: boolean
  /** the stance the player has picked */
  st?: BendStance
}

export interface HelloMsg {
  t: 'hello'
  v: number
  name: string
  el: NetElement
  mode: RoomMode
  /** opens the room when it is not there yet (the friend who sends the code); without it a wrong code is an error */
  create: boolean
  rounds: NetRounds
  /** the seat of an earlier connection */
  token: string
}
export type ClientMsg =
  | HelloMsg
  | { t: 'input'; f: InputFrame[] }
  /** `c`: the page's clock, sent back as it is; `r`: the round trip it measured last (ms), shown to the other player */
  | { t: 'ping'; c: number; r: number }
  | { t: 'rematch' }
  | { t: 'leave' }

export type LobbyClientMsg = { t: 'queue'; v: number; name: string; el: NetElement } | { t: 'ping'; c: number; r: number }

// ---- server -> page ---------------------------------------------------------------------------------------------

export type RefuseWhy = 'version' | 'no-room' | 'taken' | 'full' | 'gone' | 'busy' | 'bad'

export interface SeatInfo {
  name: string
  el: NetElement
  bot: boolean
  /** connected now */
  on: boolean
}

export type GuardResult = 'block' | 'parry' | null

/** What happened, in the order it happened. */
export type NetEvent =
  | { k: 'cast'; by: Seat; id: BendMoveId; follow: boolean }
  /** a wall comes up, or a standing one is sent off */
  | { k: 'wall'; by: Seat; id: BendMoveId; sent: boolean }
  | { k: 'hit'; by: Seat; to: Seat; id: BendSource | 'punch'; dmg: number; guard: GuardResult; froze: boolean; x: number; y: number; z: number }
  /** `n`: which blow of its element's chain (combo.ts) */
  | { k: 'punch'; by: Seat; n: number }
  | { k: 'jump'; by: Seat }
  /** the second jump, straight up */
  | { k: 'boost'; by: Seat }
  | { k: 'flip'; by: Seat; dir: 'front' | 'back' | 'left' | 'right' }
  | { k: 'pound'; by: Seat }
  | { k: 'guard'; by: Seat; on: boolean }
  /** the server said no to a button (only its own player hears it) */
  | { k: 'deny'; by: Seat; why: BendDeny }
  | { k: 'hajime'; round: number }
  | { k: 'round'; w: Seat | 2; wins: [number, number] }

export interface FighterSnap {
  x: number
  z: number
  y: number
  vx: number
  vz: number
  yaw: number
  hp: number
  /** stamina 0..100 */
  sta: number
  stance: BendStance
  /** the move under way, the frame it is on, whether it is its follow-up, and a number that is new for every move */
  m: BendMoveId | null
  fr: number
  fo: boolean
  n: number
  g: boolean
  /** seconds of ice and of stun left */
  ice: number
  stun: number
}

export interface ThingSnap {
  id: number
  k: ThingKind
  el: NetElement
  by: Seat
  x: number
  z: number
  y: number
  yaw: number
  half: number
  deep: number
  high: number
  r: number
  len: number
  ph: ThingPhase
  /** what is left of it, 0..1 */
  hp: number
}

export type MatchPhase = 'intro' | 'fight' | 'outro' | 'done'

export interface SnapMsg {
  t: 'snap'
  /** the room's clock (ms): what the page's interpolation runs on */
  ms: number
  ph: MatchPhase
  round: number
  wins: [number, number]
  /** seconds left in the round */
  left: number
  f: [FighterSnap, FighterSnap]
  th: ThingSnap[]
  ev: NetEvent[]
  /** only for the one who gets it: the last input frame played, and seconds until each move can be used again */
  ack: number
  cd: Partial<Record<BendMoveId, number>>
  /** the round trips of both players (ms, as their pages measured them) */
  ping: [number, number]
  /** the fight stands still: who is away, and how long the other one still waits (s); `who` -1: it goes on in a moment */
  hold: { who: Seat | -1; left: number } | null
}

export interface SideStats {
  damage: number
  thrown: number
  landed: number
  blocked: number
}
export type OverWhy = 'rounds' | 'forfeit' | 'left'

export type ServerMsg =
  | { t: 'welcome'; v: number; seat: Seat; token: string; room: string; mode: RoomMode; resumed: boolean; ack: number }
  | { t: 'roster'; phase: 'waiting' | 'playing' | 'over'; rounds: NetRounds; seats: SeatInfo[] }
  | SnapMsg
  | { t: 'over'; w: Seat | 2; why: OverWhy; wins: [number, number]; stats: [SideStats, SideStats] }
  | { t: 'rematch'; want: [boolean, boolean] }
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: RefuseWhy }

export type LobbyServerMsg =
  | { t: 'queued'; wait: number }
  | { t: 'matched'; room: string; mode: 'quick' | 'bot'; foe: string }
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: RefuseWhy }

// ---- room codes -------------------------------------------------------------------------------------------------

/** No 0 / O, 1 / I / L: a code is read out loud and typed on phones. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6

/** `rand`: a random whole number below n. */
export function makeCode(rand: (n: number) => number, length = CODE_LENGTH): string {
  let s = ''
  for (let i = 0; i < length; i++) s += LETTERS[rand(LETTERS.length)]
  return s
}

/** A whole number below n that nobody can guess (n up to 256), without favouring the low ones. */
export function secureBelow(n: number): number {
  const b = new Uint8Array(1)
  const most = 256 - (256 % n)
  do crypto.getRandomValues(b)
  while (b[0] >= most)
  return b[0] % n
}

/** What a person typed or a link carried, as a friend's room code, or null when it cannot be one. */
export function readCode(raw: string | null | undefined): string | null {
  const s = (raw ?? '').toUpperCase().replace(/[\s-]/g, '')
  return s.length === CODE_LENGTH && [...s].every((c) => LETTERS.includes(c)) ? s : null
}

// ---- reading what a page sent -----------------------------------------------------------------------------------

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const has = (o: object, k: unknown): boolean => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k)
const STANCES: readonly string[] = ['water', 'ice', 'blaze', 'spark', 'storm', 'sky']

function read(raw: unknown): Obj | null {
  if (typeof raw !== 'string' || raw.length > NET.maxMessage) return null
  try {
    const v: unknown = JSON.parse(raw)
    return isObj(v) ? v : null
  } catch {
    return null
  }
}

/** A name as the other player will see it: short, one line, letters and digits of any language. */
export function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v.slice(0, 64).replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim() : ''
  return [...s].slice(0, 16).join('').trim() || 'Samurai'
}
const element = (v: unknown): NetElement | null => NET_ELEMENTS.find((e) => e === v) ?? null

function frame(v: unknown): InputFrame | null {
  if (!isObj(v) || !num(v.s) || !Number.isSafeInteger(v.s) || v.s < 1 || !num(v.x) || !num(v.z)) return null
  if (v.m !== undefined && !has(BEND_MOVES, v.m)) return null
  if (v.st !== undefined && !STANCES.includes(v.st as string)) return null
  const len = Math.max(1, Math.hypot(v.x, v.z)) // (nobody runs faster by pushing harder)
  const f: InputFrame = { s: v.s, x: v.x / len, z: v.z / len, sp: v.sp === true, g: v.g === true }
  if (v.m !== undefined) f.m = v.m as BendMoveId
  if (v.st !== undefined) f.st = v.st as BendStance
  if (v.j === true) f.j = true
  if (v.p === true) f.p = true
  return f
}

const ping = (o: Obj): { t: 'ping'; c: number; r: number } | null =>
  num(o.c) ? { t: 'ping', c: o.c, r: num(o.r) ? Math.round(Math.min(9999, Math.max(0, o.r))) : 0 } : null

/** A message to a duel room, made safe, or null when it is not one. */
export function parseClient(raw: unknown): ClientMsg | null {
  const o = read(raw)
  if (!o) return null
  switch (o.t) {
    case 'hello': {
      const el = element(o.el)
      if (!el || !num(o.v)) return null
      const mode = o.mode === 'friend' || o.mode === 'bot' ? o.mode : 'quick'
      const rounds = o.rounds === 1 || o.rounds === 5 ? o.rounds : 3
      return { t: 'hello', v: o.v, name: cleanName(o.name), el, mode, rounds, create: o.create === true, token: typeof o.token === 'string' ? o.token.slice(0, 64) : '' }
    }
    case 'input': {
      if (!Array.isArray(o.f) || o.f.length > NET.maxFrames) return null
      const f = o.f.map(frame)
      return f.every((v) => v !== null) ? { t: 'input', f } : null
    }
    case 'ping': return ping(o)
    case 'rematch': return { t: 'rematch' }
    case 'leave': return { t: 'leave' }
    default: return null
  }
}

export function parseLobby(raw: unknown): LobbyClientMsg | null {
  const o = read(raw)
  if (o?.t === 'ping') return ping(o)
  const el = element(o?.el)
  return o?.t === 'queue' && el && num(o.v) ? { t: 'queue', v: o.v, name: cleanName(o.name), el } : null
}
