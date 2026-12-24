// The ranked boards and what a match is worth on them. Pure. Every score is a whole number that fits 32 bits, higher is
// better: that is what storefront leaderboards (Steam and others) can hold.

import { isPlayElement, isPlayMode, PLAY_MODES, type PlayElement, type PlayMode } from '../telemetry/names.ts'
import { publicNameProblem, cleanName, type Profile } from './profile.ts'

/** One board a mode. */
export type BoardId = PlayMode
export const BOARDS = PLAY_MODES

/** `rating`: goes up and down, the newest counts. `best`: only a better one counts. */
export const BOARD_KIND: Record<BoardId, 'rating' | 'best'> = { 'arena-1v1': 'rating', 'arena-3v3': 'rating', 'large-3v3': 'rating', 'city-stand': 'best' }

export interface Entry {
  key: string
  name: string
  /** null: the board does not say (storefronts keep no elements) */
  element: PlayElement | null
  score: number
  /** when it was set (ms); of two equal scores the earlier is ahead */
  at: number
}

export const MAX_SCORE = 2 ** 31 - 1
export const RATING = { start: 1000, k: 32, floor: 100 }

/** The Elo rating after a match: beating somebody stronger is worth more. `result`: 1 won, 0.5 drawn, 0 lost. */
export function ratingAfter(mine: number, theirs: number, result: 0 | 0.5 | 1): number {
  const expected = 1 / (1 + 10 ** ((theirs - mine) / 400))
  return Math.max(RATING.floor, Math.round(mine + RATING.k * (result - expected)))
}

/** City Last Stand: waves held first, foes felled between equals. */
export function standScore(waves: number, kills: number): number {
  const whole = (n: number, most: number) => Math.min(most, Math.max(0, Math.floor(n) || 0))
  return whole(waves, 9999) * 100_000 + whole(kills, 99_999)
}

export function entryOf(p: Profile, element: PlayElement, score: number, at: number): Entry {
  return { key: p.key, name: p.name, element, score, at }
}

/** An entry from storage or a server made safe to show; null if it is not one. */
export function cleanEntry(raw: unknown): Entry | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.key !== 'string' || !/^[\w-]{1,64}$/.test(r.key) || typeof r.name !== 'string') return null
  if (!Number.isSafeInteger(r.score) || Math.abs(r.score as number) > MAX_SCORE || typeof r.at !== 'number' || !Number.isFinite(r.at)) return null
  return { key: r.key, name: publicNameProblem(r.name) === null ? cleanName(r.name) : 'Ronin', element: isPlayElement(r.element) ? r.element : null, score: r.score as number, at: r.at }
}

export const isBoard = (v: unknown): v is BoardId => isPlayMode(v)

export const ahead = (a: Entry, b: Entry): number => b.score - a.score || a.at - b.at

/** The board with this entry on it: one line a player. */
export function place(board: BoardId, list: readonly Entry[], e: Entry): Entry[] {
  const old = list.find((x) => x.key === e.key)
  const keep = old && BOARD_KIND[board] === 'best' && old.score >= e.score ? { ...old, name: e.name } : e
  return [...list.filter((x) => x.key !== e.key), keep].sort(ahead)
}
