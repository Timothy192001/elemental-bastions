// Who else is walking about this base: what a page and the presence room say to each other. Pure; both sides read it.
//
// Nothing is at stake here but a picture, so a page says where its walker is. The room still keeps everybody inside the
// field and at walking speed (room.ts). Everything a page sends goes through `parsePresence` first.
import { NET, cleanName } from '../../../net/protocol.ts'
import { FACTION_IDS, clamp, type FactionId } from '../../core/index.ts'

/** Goes up whenever an old page and a new server would misunderstand each other. */
export const PRESENCE_PROTOCOL = 1

export const PRESENCE = {
  /** visitors in one base at a time, the owner not counted: usual, and the most a base may be opened to */
  visitors: 8,
  mostVisitors: 16,
  /** a page says where it is this often while it moves; the room passes on what is new this often */
  sendHz: 10,
  snapHz: 15,
  /** nobody is ever further out than this (m) */
  half: 250,
  /** a page says it is still there this often, and is taken for gone after this much silence (s) */
  ping: 2,
  silent: 15,
  /** a connection says who it is within this long; a dropped one keeps its place this long (s) */
  hello: 6,
  grace: 8,
} as const

/** Swatch ids, as hero/'s `HeroCustomization` has them. (Written down again: that folder needs a page, the server has none.) */
export interface PresenceLook {
  skin: string
  hair: string
  accent: string
}

/** Somebody in the base, and where they stood when this was sent. */
export interface PresenceWho {
  id: number
  name: string
  f: FactionId
  look: PresenceLook
  /** the owner of this base */
  host: boolean
  x: number
  z: number
  yaw: number
}

export interface PresenceHello {
  t: 'hello'
  v: number
  name: string
  f: FactionId
  look: PresenceLook
  /** the place of an earlier connection ('' = a new visitor) */
  token: string
  /** the owner's proof that this is their base ('' = a visitor) */
  key: string
  x: number
  z: number
  yaw: number
}
/** `c`: the page's own clock (ms), so that the walk is shown at the pace it was walked. `m`: on the move. */
export interface PresenceAt { t: 'at'; c: number; x: number; z: number; yaw: number; m: boolean }
export type PresenceClientMsg = PresenceHello | PresenceAt | { t: 'ping'; c: number } | { t: 'leave' }

/** `full`: every visitor's place is taken; `busy`: the server has no room for another base. */
export type PresenceRefusal = 'version' | 'full' | 'busy' | 'bad'
/** One step of one walker: id, when (the room's clock, ms), x, z, yaw, on the move (1) or standing (0). */
export type PresenceStep = [id: number, at: number, x: number, z: number, yaw: number, moving: 0 | 1]

export type PresenceServerMsg =
  /** `ms`: the room's clock; `who`: everybody else */
  | { t: 'welcome'; v: number; id: number; token: string; cap: number; ms: number; who: PresenceWho[] }
  | { t: 'join'; who: PresenceWho }
  | { t: 'gone'; id: number }
  /** only those who did something since the last one: a base where all stand still is silent */
  | { t: 'snap'; ms: number; p: PresenceStep[] }
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: PresenceRefusal }

/** A base's name on the wire (the last part of the address), or null when it cannot be one. */
export function readBaseId(raw: unknown): string | null {
  return typeof raw === 'string' && /^[A-Za-z0-9]{1,32}$/.test(raw) ? raw.toUpperCase() : null
}

export const roundTo = (v: number, n: number): number => Math.round(v * n) / n || 0

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const word = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most) : '')
/** (a swatch the hero does not know becomes their own colour: hero/starter.ts) */
const swatch = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9-]{1,16}$/.test(v) ? v : 'own')

function place(o: Record<string, unknown>): { x: number; z: number; yaw: number } | null {
  if (!num(o.x) || !num(o.z) || !num(o.yaw)) return null
  const h = PRESENCE.half
  return { x: roundTo(clamp(o.x, -h, h), 100), z: roundTo(clamp(o.z, -h, h), 100), yaw: roundTo(Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw)), 1000) }
}

/** A message to the room, made safe, or null when it is not one. */
export function parsePresence(raw: unknown): PresenceClientMsg | null {
  if (typeof raw !== 'string' || raw.length > NET.maxMessage) return null
  let o: Record<string, unknown>
  try {
    const v: unknown = JSON.parse(raw)
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
    o = v as Record<string, unknown>
  } catch {
    return null
  }
  switch (o.t) {
    case 'hello': {
      const f = FACTION_IDS.find((id) => id === o.f)
      const at = place(o)
      if (!f || !at || !num(o.v)) return null
      const l = (typeof o.look === 'object' && o.look !== null ? o.look : {}) as Record<string, unknown>
      return { t: 'hello', v: o.v, name: cleanName(o.name), f, look: { skin: swatch(l.skin), hair: swatch(l.hair), accent: swatch(l.accent) }, token: word(o.token, 64), key: word(o.key, 128), ...at }
    }
    case 'at': {
      const at = place(o)
      return at && num(o.c) ? { t: 'at', c: o.c, m: o.m === true, ...at } : null
    }
    case 'ping': return num(o.c) ? { t: 'ping', c: o.c } : null
    case 'leave': return { t: 'leave' }
    default: return null
  }
}
