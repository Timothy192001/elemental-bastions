// The matchmaking queue's rules: how long a search has run, how long it should take, when it counts as quiet, and
// which AI base stands in for a rival. Pure (no DOM, no clock of its own: times are milliseconds handed in).
import type { Difficulty } from '../../../game/bot-skill.ts'
import { FACTION_IDS, clamp, makeRng, type FactionId } from '../../core/index.ts'

/** Every number of the queue, in seconds unless it says otherwise. */
export const QUEUE = {
  /** What a match takes when nobody's waits are known yet. */
  typical: 20,
  shortest: 3,
  longest: 180,
  /** Each other player searching shortens the wait by this share of it (1 / (1 + n * share)). */
  crowd: 0.25,
  /** With nobody else searching, or a long wait ahead, the AI base is offered after this long. */
  quietAfter: 3,
  /** An expected wait past this is a long one. */
  longWait: 45,
  /** With no word from the server about who is searching. */
  unknownAfter: 10,
  /** However good it looked: this many times the expected wait, and never before `patience`. */
  overdue: 1.5,
  patience: 15,
  /** How long "Rival found" stands before the battle opens. */
  foundHold: 1.2,
} as const

/** What the match server knows of the queue around this player's rating. */
export interface QueueStatus {
  /** Other players searching now, this one not counted. */
  searching: number
  /** Seconds the last few searches took. */
  recentWaits?: readonly number[]
}

export interface Rival {
  id: string
  name: string
  rating: number
  faction: FactionId
}

/** idle -> searching -> found / ai / cancelled; a lost connection makes it offline, from where it can search again. */
export type QueuePhase = 'idle' | 'searching' | 'offline' | 'found' | 'ai' | 'cancelled'

/** Why the AI base is offered; null while it is only one of the two buttons. */
export type OfferReason = 'empty' | 'long' | 'overdue' | 'unknown' | 'offline'

/** Expected seconds until a rival is found; null when nobody is searching, or nothing is known. */
export function estimateWait(status: QueueStatus | null): number | null {
  const others = status ? people(status.searching) : 0
  if (!status || others === 0) return null
  const waits = (status.recentWaits ?? []).filter((w) => Number.isFinite(w) && w >= 0).sort((a, b) => a - b)
  const mid = waits.length >> 1
  const usual = !waits.length ? QUEUE.typical : waits.length % 2 ? waits[mid] : (waits[mid - 1] + waits[mid]) / 2
  return clamp(usual / (1 + others * QUEUE.crowd), QUEUE.shortest, QUEUE.longest)
}

/** A whole number of players, never below zero. */
export function people(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

/** Why the queue counts as quiet after `elapsed` seconds, or null while it is worth waiting. */
export function quietReason(status: QueueStatus | null, elapsed: number): OfferReason | null {
  if (!status) return elapsed >= QUEUE.unknownAfter ? 'unknown' : null
  const wait = estimateWait(status)
  if (wait === null) return elapsed >= QUEUE.quietAfter ? 'empty' : null
  if (wait > QUEUE.longWait && elapsed >= QUEUE.quietAfter) return 'long'
  return elapsed >= Math.max(QUEUE.patience, wait * QUEUE.overdue) ? 'overdue' : null
}

/** One visit to the queue. Every way out of it is taken once: whichever comes first wins, the rest answer false. */
export class QueueSession {
  phase: QueuePhase = 'idle'
  status: QueueStatus | null = null
  rival: Rival | null = null
  /** Once offered, the AI base stays offered for the rest of the visit, so the screen does not flip back and forth. */
  offer: OfferReason | null = null
  private startedAt = 0
  private endedAt = 0

  /** Starts searching, or searches again after a lost connection. */
  start(now: number): boolean {
    if (this.phase !== 'idle' && this.phase !== 'offline') return false
    this.phase = 'searching'
    this.startedAt = now
    this.status = null
    this.offer = null
    return true
  }

  /** Seconds searched. From the clock and not from ticks, so it is right after the page was in the background. */
  elapsed(now: number): number {
    if (this.phase === 'idle') return 0
    return Math.max(0, ((this.phase === 'searching' ? now : this.endedAt) - this.startedAt) / 1000)
  }

  /** News from the server. */
  update(status: QueueStatus): boolean {
    if (this.phase !== 'searching') return false
    this.status = status
    return true
  }

  /** Looks whether the queue has gone quiet; true when the AI base is newly offered. */
  tick(now: number): boolean {
    if (this.phase !== 'searching' || this.offer) return false
    this.offer = quietReason(this.status, this.elapsed(now))
    return this.offer !== null
  }

  found(rival: Rival, now: number): boolean {
    if (!this.leave('found', now, false)) return false
    this.rival = rival
    return true
  }

  /** The server cannot be reached. */
  lost(now: number): boolean {
    if (!this.leave('offline', now, false)) return false
    this.offer = 'offline'
    return true
  }

  takeAi(now: number): boolean {
    return this.leave('ai', now, true)
  }

  cancel(now: number): boolean {
    return this.leave('cancelled', now, true)
  }

  private leave(to: QueuePhase, now: number, whenOffline: boolean): boolean {
    if (this.phase !== 'searching' && !(whenOffline && this.phase === 'offline')) return false
    if (this.phase === 'searching') this.endedAt = now
    this.phase = to
    return true
  }
}

/** The AI base attacked in a rival's place. Always shown as AI, never passed off as a player. */
export interface AiBase {
  name: string
  faction: FactionId
  rating: number
  skill: Difficulty
  /** The same seed and rating always give the same base. */
  seed: number
}

/** From which rating each level defends: the borders of the Silver, Platinum and Master leagues. */
export const AI_SKILL_FROM: readonly (readonly [number, Difficulty])[] = [
  [2600, 'master'], [1300, 'shogun'], [400, 'samurai'], [0, 'recruit'],
]

/** How far from the player's rating an AI base may stand. */
export const AI_SPREAD = 40

export const AI_BASE_NAMES: Readonly<Record<FactionId, readonly string[]>> = {
  stone: ['Mossback Hold', 'Quarrymaw', 'Old Lintel', 'The Leaning Cairn'],
  tide: ['Saltglass Quay', 'Lowwater Keep', 'Brinehollow', 'The Drowned Stair'],
  flame: ['Cinderlatch', 'Kilnmother Yard', 'Ashwick Post', 'The Red Flue'],
  gale: ['Kitestring Watch', 'Thinair Ledge', 'Whistledown', 'The Bent Vane'],
}

export function aiSkillFor(rating: number): Difficulty {
  return AI_SKILL_FROM.find(([from]) => rating >= from)?.[1] ?? 'recruit'
}

/**
 * An AI base for a player at `rating`, of another faction than theirs. For a player on a losing streak pass the lower
 * rating their matches are looked for at.
 */
export function pickAiBase(rating: number, seed: number, own?: FactionId): AiBase {
  const rng = makeRng(seed)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)]
  const at = Number.isFinite(rating) ? Math.max(0, Math.round(rating)) : 0
  const faction = pick(FACTION_IDS.filter((f) => f !== own))
  return {
    name: pick(AI_BASE_NAMES[faction]),
    faction,
    rating: Math.max(0, at + Math.round((rng() * 2 - 1) * AI_SPREAD)),
    skill: aiSkillFor(at),
    seed,
  }
}

/** "0:07", "12:30". */
export function clockText(seconds: number): string {
  const s = Math.floor(Math.max(0, seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The expected wait in words: to five seconds under a minute, to whole minutes from there. */
export function waitLabel(status: QueueStatus | null, elapsed: number): string {
  if (!status) return 'Checking'
  const wait = estimateWait(status)
  if (wait === null) return 'Unknown'
  if (elapsed > wait * QUEUE.overdue) return 'Longer than usual'
  const s = Math.max(5, Math.round(wait / 5) * 5)
  return s < 60 ? `About ${s} s` : `About ${Math.round(s / 60)} min`
}

export function searchingLabel(status: QueueStatus | null): string {
  return status ? String(people(status.searching)) : 'Checking'
}

/** The heading and the line under it. */
export function queueText(s: Pick<QueueSession, 'phase' | 'offer' | 'rival'>): { title: string; line: string } {
  if (s.phase === 'found' && s.rival) return { title: 'Rival found', line: `${s.rival.name}, ${s.rival.rating} trophies` }
  switch (s.offer) {
    case 'offline': return { title: 'No connection', line: 'The match server cannot be reached. An AI base is ready to attack.' }
    case 'empty': return { title: 'The queue is quiet', line: 'Nobody else is searching. Attack an AI base now, or keep waiting.' }
    case 'long': return { title: 'The queue is quiet', line: 'This could take a while. Attack an AI base now, or keep waiting.' }
    case 'overdue': return { title: 'The queue is quiet', line: 'No rival yet. Attack an AI base now, or keep waiting.' }
    case 'unknown': return { title: 'Still searching', line: 'No word on other players. Attack an AI base now, or keep waiting.' }
    default: return { title: 'Searching for a rival', line: 'Looking for a base near your rating.' }
  }
}
