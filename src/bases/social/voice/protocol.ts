// Base voice chat: what a page and the voice room say to each other. Pure, shared by both sides. The room never hears
// anybody: it only says who is there and carries the notes two pages need to find each other. The sound itself goes
// straight from page to page (WebRTC). Whatever arrives at the room goes through `parseVoice` first.
import { cleanName } from '../../../net/protocol.ts'

/** Goes up whenever an old page and a new server would misunderstand each other. */
export const VOICE_PROTOCOL = 1

export const VOICE_NET = {
  /** voices in one room: everybody sends to everybody else, so this stays small */
  most: 10,
  /** a page says something at least this often (s), and is gone after this long without a word */
  ping: 5,
  silent: 15,
  /** characters; the server takes messages of up to 4096 (`NET.maxMessage`) */
  sdp: 3600,
  candidate: 600,
  blocked: 80,
} as const

/** One note between two pages. `n` tells one try to connect from the next. */
export type Note =
  | { k: 'offer' | 'answer'; n: number; sdp: string }
  | { k: 'ice'; n: number; c: string; mid: string | null; line: number | null }

export interface JoinMsg {
  t: 'join'
  v: number
  /** who this is in the base: the id the others know this player's figure by */
  who: string
  name: string
  /** made up by the page: only the same page may take its own place again after a lost connection */
  key: string
  /** for a server that checks who somebody is (`VoiceRoomOptions.allow`) */
  pass: string
  blocked: string[]
}

export type VoiceClientMsg =
  | JoinMsg
  | { t: 'note'; to: number; d: Note }
  /** my mic is open (or not) */
  | { t: 'live'; on: boolean }
  | { t: 'block'; who: string; on: boolean }
  | { t: 'ping'; c: number }

export interface VoicePeerInfo {
  /** this connection's number in the room; the higher of two makes the offer */
  id: number
  who: string
  name: string
  live: boolean
}

export interface IceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

export type VoiceRefusal = 'version' | 'full' | 'taken' | 'not-allowed'

export type VoiceServerMsg =
  | { t: 'welcome'; id: number; peers: VoicePeerInfo[]; ice: IceServer[] }
  | { t: 'in'; p: VoicePeerInfo }
  | { t: 'out'; id: number }
  | { t: 'note'; from: number; d: Note }
  | { t: 'live'; id: number; on: boolean }
  | { t: 'refused'; why: VoiceRefusal }
  | { t: 'pong'; c: number }

/** A room's address on the server that is already there for duels (`duelServer()`). `room`: letters and digits, 32 at most. */
export function voiceAddress(server: string, room: string): string {
  if (!/^[A-Za-z0-9]{1,32}$/.test(room)) throw new Error('a voice room is named with letters and digits, 32 at most')
  return `${server.replace(/\/+$/, '')}/parties/voice/${room.toUpperCase()}`
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown, most: number, least = 0): v is string => typeof v === 'string' && v.length >= least && v.length <= most
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
/** An id: short, printable, no spaces. */
const isWho = (v: unknown): v is string => typeof v === 'string' && /^[\x21-\x7e]{1,64}$/.test(v)

export function parseNote(v: unknown): Note | null {
  if (!isObj(v) || !count(v.n)) return null
  if (v.k === 'offer' || v.k === 'answer') return text(v.sdp, VOICE_NET.sdp, 1) && v.sdp.startsWith('v=0') ? { k: v.k, n: v.n, sdp: v.sdp } : null
  if (v.k !== 'ice' || !text(v.c, VOICE_NET.candidate)) return null
  const mid = v.mid === null ? null : text(v.mid, 32) ? v.mid : undefined
  const line = v.line === null ? null : count(v.line) && v.line < 16 ? v.line : undefined
  return mid === undefined || line === undefined ? null : { k: 'ice', n: v.n, c: v.c, mid, line }
}

/** A page's message, made anew from what is allowed in it, or null. */
export function parseVoice(raw: unknown): VoiceClientMsg | null {
  let m: unknown
  try {
    m = typeof raw === 'string' ? JSON.parse(raw) : null
  } catch {
    return null
  }
  if (!isObj(m)) return null
  switch (m.t) {
    case 'join':
      if (!count(m.v) || !isWho(m.who) || !text(m.key, 64, 8) || !Array.isArray(m.blocked)) return null
      return {
        t: 'join', v: m.v, who: m.who, name: cleanName(m.name), key: m.key, pass: text(m.pass, 1024) ? m.pass : '',
        blocked: m.blocked.filter(isWho).slice(0, VOICE_NET.blocked),
      }
    case 'note': {
      const d = parseNote(m.d)
      return d && count(m.to) ? { t: 'note', to: m.to, d } : null
    }
    case 'live':
      return typeof m.on === 'boolean' ? { t: 'live', on: m.on } : null
    case 'block':
      return typeof m.on === 'boolean' && isWho(m.who) ? { t: 'block', who: m.who, on: m.on } : null
    case 'ping':
      return typeof m.c === 'number' && Number.isFinite(m.c) ? { t: 'ping', c: m.c } : null
  }
  return null
}
