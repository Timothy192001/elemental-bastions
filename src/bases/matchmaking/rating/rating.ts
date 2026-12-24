// The trophy ladder for Elemental Bases (EB 2.8). Pure rules: no storage, no opponent search.
//
// Elo decides how a result is weighed (beating a stronger base pays more), but wins and losses have their own
// scales: an even win pays 30 trophies, an even loss costs 8. After losses in a row the player is quietly matched
// with slightly weaker bases, until the next win.
import { clamp } from '../../core/index.ts'

export const RATING = {
  /** Nobody falls below this, and new players start here. */
  floor: 0,
  /** A gap of this many trophies means the stronger side is expected to win 10 times in 11. */
  eloScale: 400,
  /** `k` times the surprise of the result, held between `min` and `max`. An even match is k / 2. */
  win: { k: 60, min: 20, max: 45 },
  loss: { k: 16, min: 4, max: 12 },
  /** Matchmaking looks this far either side of the middle of the band. */
  bandHalfWidth: 150,
  /** The hidden offset: nothing until `from` losses in a row, then `step` trophies for each, up to `max`. */
  offset: { from: 2, step: 40, max: 200 },
} as const

export type LeagueId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master' | 'grandmaster'

export interface League {
  id: LeagueId
  name: string
  /** The rating at which the league begins. */
  min: number
}

/** Lowest first. */
export const LEAGUES: readonly Readonly<League>[] = [
  { id: 'bronze', name: 'Bronze Bastion', min: 0 },
  { id: 'silver', name: 'Silver Stronghold', min: 400 },
  { id: 'gold', name: 'Gold Garrison', min: 800 },
  { id: 'platinum', name: 'Platinum Palisade', min: 1300 },
  { id: 'diamond', name: 'Diamond Redoubt', min: 1900 },
  { id: 'master', name: 'Master Keep', min: 2600 },
  { id: 'grandmaster', name: 'Grandmaster Citadel', min: 3400 },
]

/** A whole rating at or above the floor; anything that is not a number (a damaged save) is the floor. */
export function normalizeRating(rating: number): number {
  return Number.isFinite(rating) ? Math.max(RATING.floor, Math.round(rating)) : RATING.floor
}

function normalizeStreak(lossStreak: number): number {
  return Number.isFinite(lossStreak) ? Math.max(0, Math.floor(lossStreak)) : 0
}

function leagueIndex(rating: number): number {
  const r = normalizeRating(rating)
  let i = 0
  while (i + 1 < LEAGUES.length && r >= LEAGUES[i + 1].min) i++
  return i
}

export function leagueFor(rating: number): Readonly<League> {
  return LEAGUES[leagueIndex(rating)]
}

/** The league above, or null at the top. */
export function nextLeague(rating: number): Readonly<League> | null {
  return LEAGUES[leagueIndex(rating) + 1] ?? null
}

/** How likely `rating` is to beat `opponent`, 0..1. */
export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((normalizeRating(opponent) - normalizeRating(rating)) / RATING.eloScale))
}

/** How many trophies lower to look for opponents after `lossStreak` losses in a row. Not for showing to players. */
export function matchOffset(lossStreak: number): number {
  const { from, step, max } = RATING.offset
  return clamp((normalizeStreak(lossStreak) - from + 1) * step, 0, max)
}

export interface MatchBand {
  min: number
  max: number
  /** The rating to look nearest to. */
  target: number
}

/** The opponent ratings to search, both ends included. */
export function getMatchBand(rating: number, lossStreak = 0): MatchBand {
  const target = Math.max(RATING.floor, normalizeRating(rating) - matchOffset(lossStreak))
  return {
    min: Math.max(RATING.floor, target - RATING.bandHalfWidth),
    max: target + RATING.bandHalfWidth,
    target,
  }
}

/**
 * Trophies for a result, before the floor: above 0 for a win, below 0 for a loss. `lossStreak` is the streak going
 * into the match. Its offset is added back to the opponent, so an easier match we chose for the player neither pays
 * less for a win nor costs more for a loss.
 */
export function ratingDelta(rating: number, opponent: number, won: boolean, lossStreak = 0): number {
  const expected = expectedScore(rating, normalizeRating(opponent) + matchOffset(lossStreak))
  const { k, min, max } = won ? RATING.win : RATING.loss
  const size = clamp(Math.round(k * (won ? 1 - expected : expected)), min, max)
  return won ? size : -size
}

export interface RatingState {
  rating: number
  /** Losses in a row; a win clears it. */
  lossStreak: number
}

export interface RatingResult extends RatingState {
  /** What the rating really moved by; a loss at the floor costs nothing. */
  delta: number
  league: Readonly<League>
  promoted: boolean
  demoted: boolean
}

/** The player after a match. Never changes `state`. */
export function applyResult(state: Readonly<RatingState>, opponent: number, won: boolean): RatingResult {
  const before = normalizeRating(state.rating)
  const streak = normalizeStreak(state.lossStreak)
  const rating = Math.max(RATING.floor, before + ratingDelta(before, opponent, won, streak))
  const from = leagueIndex(before)
  const to = leagueIndex(rating)
  return {
    rating,
    lossStreak: won ? 0 : streak + 1,
    delta: rating - before,
    league: LEAGUES[to],
    promoted: to > from,
    demoted: to < from,
  }
}
