// What is recorded, and nothing else. Pure.
//
// Every field is a number or a word from a fixed list, and `cleanEvent` builds each event anew from those lists, so a
// name, an account id or free text cannot get in even by mistake. The day is kept, never the time of day.

import { isGameMode, isPlayElement, isPlayMode, type GameMode, type PlayElement, type PlayMode } from './names.ts'

export const EVENT_KINDS = ['pick', 'start', 'end', 'drop'] as const
export type EventKind = (typeof EVENT_KINDS)[number]
/** How far a player had come when they left: choosing, on the loading screen or intro, or fighting. */
export const STAGES = ['setup', 'loading', 'fight'] as const
export type Stage = (typeof STAGES)[number]
/** How they left: back to the menu, started over, or closed the page. */
export const EXITS = ['menu', 'restart', 'closed'] as const
export type Exit = (typeof EXITS)[number]
export const RESULTS = ['win', 'loss', 'draw'] as const
export type Result = (typeof RESULTS)[number]

export interface PlayEvent {
  /** counts up on this device, so a server can drop an event that reached it twice */
  n: number
  /** one visit to the page: random, made anew on every load, never tied to an account */
  visit: string
  /** UTC date, YYYY-MM-DD */
  day: string
  kind: EventKind
  mode: PlayMode | 'other'
  /** the game's own mode, when it is a finer answer than `mode` */
  game?: GameMode
  /** missing on a `pick` made before the side is chosen */
  element?: PlayElement
  /** start: the same mode and element again, straight after a finished match */
  rematch?: boolean
  /** end, drop: seconds played */
  seconds?: number
  result?: Result
  stage?: Stage
  exit?: Exit
}

/** A match longer than this is a page that was left open. */
export const MAX_SECONDS = 4 * 3600

const from = <T extends string>(list: readonly T[], v: unknown): T | undefined => (list as readonly unknown[]).includes(v) ? (v as T) : undefined

/** The event rebuilt from known fields only; null if it is not one. */
export function cleanEvent(raw: unknown): PlayEvent | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const kind = from(EVENT_KINDS, r.kind)
  if (!kind || !Number.isSafeInteger(r.n) || (r.n as number) < 1) return null
  if (typeof r.visit !== 'string' || !/^[0-9a-z]{8}$/.test(r.visit)) return null
  if (typeof r.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.day)) return null
  const e: PlayEvent = { n: r.n as number, visit: r.visit, day: r.day, kind, mode: isPlayMode(r.mode) ? r.mode : 'other' }
  if (isGameMode(r.game)) e.game = r.game
  if (isPlayElement(r.element)) e.element = r.element
  if (kind === 'start') e.rematch = r.rematch === true
  if (kind === 'end' || kind === 'drop') {
    const s = typeof r.seconds === 'number' && Number.isFinite(r.seconds) ? r.seconds : 0
    e.seconds = Math.min(MAX_SECONDS, Math.max(0, Math.round(s)))
  }
  if (kind === 'end') e.result = from(RESULTS, r.result) ?? 'draw'
  if (kind === 'drop') {
    e.stage = from(STAGES, r.stage) ?? 'fight'
    e.exit = from(EXITS, r.exit) ?? 'closed'
  }
  return e
}
