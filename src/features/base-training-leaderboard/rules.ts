// Personal bests of the one-player fights (pure): what counts as better, what the plaque says, and how it is stored.
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'

/** `by`: the faction that was played. Seconds are the fight's own. */
export interface DuelBest { readonly seconds: number; readonly rounds: number; readonly by: FactionId }
export interface SiegeBest { readonly seconds: number; readonly foe: FactionId; readonly by: FactionId }
/** `waves`: beaten in one raid; `seconds`: how long that raid was stood. */
export interface DefendBest { readonly waves: number; readonly seconds: number; readonly by: FactionId }
/** Championship bouts won in a row: the most ever, and now. */
export interface Streak { readonly best: number; readonly now: number }

export interface Records {
  readonly duel: DuelBest | null
  readonly streak: Streak
  readonly defend: DefendBest | null
  readonly siege: SiegeBest | null
}

export const NONE: Records = { duel: null, streak: { best: 0, now: 0 }, defend: null, siege: null }

// Each of these answers with the very same records when nothing is better, so that nothing is written or painted again.

const real = (seconds: number): boolean => Number.isFinite(seconds) && seconds > 0

export const afterDuel = (r: Records, d: DuelBest): Records =>
  !real(d.seconds) || (r.duel && r.duel.seconds <= d.seconds) ? r : { ...r, duel: d }

export const afterSiege = (r: Records, s: SiegeBest): Records =>
  !real(s.seconds) || (r.siege && r.siege.seconds <= s.seconds) ? r : { ...r, siege: s }

/** More waves beat fewer; between equals the longer stand. */
export function afterDefend(r: Records, d: DefendBest): Records {
  const was = r.defend
  if (d.waves < 1 || (was && (was.waves > d.waves || (was.waves === d.waves && was.seconds >= d.seconds)))) return r
  return { ...r, defend: d }
}

export function afterBout(r: Records, won: boolean): Records {
  const now = won ? r.streak.now + 1 : 0
  return now === r.streak.now ? r : { ...r, streak: { now, best: Math.max(r.streak.best, now) } }
}

/** Waves beaten, from what a raid says of itself: `wave` is the one being fought, or the last one beaten. */
export const wavesBeaten = (phase: string, wave: number): number =>
  phase === 'rest' || phase === 'held' ? wave : phase === 'wave' || phase === 'lost' ? Math.max(0, wave - 1) : 0

// ---- words --------------------------------------------------------------------------------------------------------------

/** 7.34 is '0:07.3'; without tenths '0:07'. Cut, not rounded: a time is never shown as better or worse than the next one. */
export function clock(seconds: number, tenths = true): string {
  const t = Math.floor(seconds * 10 + 1e-6)
  const whole = Math.floor(t / 10)
  const s = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
  return tenths ? `${s}.${t % 10}` : s
}

export interface Line { readonly name: string; readonly value: string; readonly note: string; readonly set: boolean }

export function linesOf({ duel, streak, defend, siege }: Records): readonly Line[] {
  const line = (name: string, value: string | null, note: string): Line => ({ name, value: value ?? '-', note, set: value !== null })
  return [
    duel
      ? line('Fastest duel', clock(duel.seconds), `${FACTION_NAMES[duel.by]}, ${duel.rounds === 1 ? 'one round' : `best of ${duel.rounds}`}`)
      : line('Fastest duel', null, 'Win a 1v1 duel'),
    streak.best
      ? line('Ladder streak', String(streak.best), streak.now ? `${streak.now} in a row now` : 'Bouts won in a row')
      : line('Ladder streak', null, 'Win bouts at the Arena'),
    defend
      ? line('Longest defense', `Wave ${defend.waves}`, `${FACTION_NAMES[defend.by]} stood ${clock(defend.seconds, false)}`)
      : line('Longest defense', null, 'Beat a wave in Defend'),
    siege
      ? line('Fastest siege', clock(siege.seconds), `${FACTION_NAMES[siege.by]} took ${FACTION_NAMES[siege.foe]}`)
      : line('Fastest siege', null, 'Win an Attack'),
  ]
}

// ---- the save -----------------------------------------------------------------------------------------------------------

export const RECORDS_KEY = 'eb_training_records_v1'
const VERSION = 1

export type Store = Pick<Storage, 'getItem' | 'setItem'>

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const whole = (v: unknown): number => Math.min(9999, Math.floor(num(v)))
const faction = (v: unknown): FactionId | null => FACTION_IDS.find((f) => f === v) ?? null

/** Whatever was stored, made safe: a damaged record reads as not set, the others stay. */
export function readRecords(text: string | null): Records {
  let raw: Raw
  try {
    raw = obj(JSON.parse(text ?? 'null'))
  } catch {
    return NONE
  }
  if (raw.version !== VERSION) return NONE
  const [d, k, w, s] = [obj(raw.duel), obj(raw.streak), obj(raw.defend), obj(raw.siege)]
  const [duelBy, defendBy, siegeBy, foe] = [faction(d.by), faction(w.by), faction(s.by), faction(s.foe)]
  const now = whole(k.now)
  return {
    duel: num(d.seconds) && whole(d.rounds) && duelBy ? { seconds: num(d.seconds), rounds: whole(d.rounds), by: duelBy } : null,
    streak: { now, best: Math.max(now, whole(k.best)) },
    defend: whole(w.waves) && defendBy ? { waves: whole(w.waves), seconds: num(w.seconds), by: defendBy } : null,
    siege: num(s.seconds) && siegeBy && foe ? { seconds: num(s.seconds), foe, by: siegeBy } : null,
  }
}

/** The records on this device. What it will not store is kept until the page closes. */
export class Book {
  private readonly store: Store | null
  private unsaved: Records | null = null

  constructor(store: Store | null) {
    this.store = store
  }

  read(): Records {
    if (this.unsaved) return this.unsaved
    try {
      return readRecords(this.store?.getItem(RECORDS_KEY) ?? null)
    } catch {
      return NONE
    }
  }

  /** Read anew for each change, for another page of the game may have written. True if something is better, or a streak moved. */
  change(by: (r: Records) => Records): boolean {
    const was = this.read()
    const next = by(was)
    if (next === was) return false
    this.unsaved = next
    try {
      if (this.store) {
        this.store.setItem(RECORDS_KEY, JSON.stringify({ version: VERSION, ...next }))
        this.unsaved = null
      }
    } catch {
      /* full or shut: kept in memory */
    }
    return true
  }
}
