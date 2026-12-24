// Online sieges: what the page and the siege server say to each other. Pure types, shared by both sides.
//
// As in the online duel, the page only says what its player wants; where everybody is comes from the server.
// `C` is an order (the attack commands' `CommandRequest`), `S` whatever changes in steps (stage, walls, turrets),
// `E` what happened (for looks and sounds). All of them plain JSON.

import type { InputFrame } from '../../net/protocol.ts'

export const SIEGE_PROTOCOL = 1

export interface SquadSnap {
  id: string | number
  x: number
  y: number
  z: number
  /** metres a second */
  vx: number
  vz: number
  yaw: number
  /** soldiers standing */
  n: number
  hp: number
  shield: number
  /** what it is doing (the attack commands' `SquadTask`) */
  task?: string
}

export interface ShotSnap {
  id: number
  /** whose turret, for the look */
  kind: string
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** pulls `vy` down (m/s²); 0 for a bolt */
  g: number
  /** the server's clock when it left the turret (ms) */
  born: number
  /** seconds until it lands or is spent */
  left: number
}

/** `ms`: the server's clock at that very moment; without it an event counts from its snapshot on. */
export type Timed<E> = E & { ms?: number }

export interface SiegeSnap<S = unknown, E = unknown> {
  t: 'snap'
  /** the server's clock (ms) */
  ms: number
  /** the last hero frame played */
  ack: number
  squads: SquadSnap[]
  shots: ShotSnap[]
  state: S
  /** what happened since the last snapshot, in order */
  ev: Timed<E>[]
}

export interface SeatState {
  /** connected now */
  on: boolean
  /** the computer has this side for good */
  ai: boolean
  /** seconds left to come back; 0 when here or when the computer has it */
  left: number
}

/** `ai`: too late, the computer has the seat. `gone`: no such siege (any more). */
export type SiegeRefusal = 'version' | 'gone' | 'full' | 'ai' | 'bad'

export type SiegeServerMsg<S = unknown, E = unknown, R = unknown> =
  /** `cmd`: the last order taken from this seat; `ack`: the last hero frame */
  | { t: 'welcome'; seat: number; token: string; cmd: number; ack: number }
  | SiegeSnap<S, E>
  /** the answer to order `s` */
  | { t: 'cmd'; s: number; ok: boolean; why?: string }
  | { t: 'seats'; seats: SeatState[] }
  | { t: 'over'; result: R }
  | { t: 'refused'; why: SiegeRefusal }
  | { t: 'pong'; c: number }

export type SiegeClientMsg<C = unknown> =
  /** `token`: the seat of an earlier connection, else '' ; `who`: what the match needs to know of a new player */
  | { t: 'hello'; v: number; token: string; who?: unknown }
  /** numbers only go up; a gap is no error, a number seen before is not carried out again */
  | { t: 'cmd'; s: number; c: C }
  | { t: 'input'; f: InputFrame[] }
  | { t: 'ping'; c: number }
  | { t: 'leave' }
