// Pure Last Stand polish (MASTER_PLAN 9.7): what the announcer says (a banner and a gong) and the music's
// mood through the waves. No DOM, no three.js, no sound. Tests in stand-calls.test.ts.
// Game side: game.ts `stepStandMode` (wave calls, entrance calls), `hurtCore` (Heartstone calls),
// `announce` (the banner under the wave title and `audio.gong`), `pulseMusic` (`standMood`).

import type { Mood } from './score.ts'

export const CALLS = {
  /** Seconds the Heartstone must be left alone before "under attack" is called again. */
  quiet: 20,
  /** Share of the Heartstone's health under which "breaking" is called (once a match) and the low stinger plays. */
  heartLow: 0.25,
  /** An entrance is "overrun" when this many foes are within `range` m of it; said again at most every `every` s, and any two gate calls `gap` s apart. */
  overrun: { foes: 8, range: 26, every: 30, gap: 8 },
  /** Seconds a call stays on screen. */
  show: 2.8,
  /** Music: tension floor in a wave, in a break; how hurt the Heartstone is before the music turns dark. */
  mood: { wave: 0.5, rest: 0.08, losing: 0.4 },
}

export interface WaveCall {
  title: string
  line: string
}

/** The banner when wave `wave` starts: "Wave 5" / "A warlord leads them." */
export function waveCall(wave: number, total: number, warlord: boolean, endless: boolean): WaveCall {
  const title = `Wave ${wave}`
  if (!endless && wave >= total) return { title, line: 'Their whole army.' }
  if (endless && wave > total) return { title, line: warlord ? 'Endless. A warlord leads them.' : 'Endless. They keep coming.' }
  if (warlord) return { title, line: 'A warlord leads them.' }
  return { title, line: 'They are coming.' }
}

/** Compass name of an entrance from its outward direction (+z is north, +x east). */
export function gateName(ox: number, oz: number): string {
  if (Math.abs(oz) >= Math.abs(ox)) return oz >= 0 ? 'north' : 'south'
  return ox >= 0 ? 'east' : 'west'
}

export interface CallState {
  /** Match time of the last blow on the Heartstone (-Infinity before the first). */
  lastHeartHit: number
  /** "Breaking" said already this match. */
  heartLowSaid: boolean
  /** Match time each entrance was last called overrun. */
  gateSaid: number[]
  /** Match time of the last gate call of any entrance. */
  lastGate: number
}

export function newCalls(gates: number): CallState {
  return { lastHeartHit: -Infinity, heartLowSaid: false, gateSaid: new Array(gates).fill(-Infinity), lastGate: -Infinity }
}

export type HeartCall = { text: string; low: boolean } | null

/** A blow on the Heartstone at `now` leaving `share` of its health: what (if anything) to call. */
export function heartCall(s: CallState, now: number, share: number): HeartCall {
  const quietFor = now - s.lastHeartHit
  s.lastHeartHit = now
  if (!s.heartLowSaid && share > 0 && share < CALLS.heartLow) {
    s.heartLowSaid = true
    return { text: 'The Heartstone is breaking!', low: true }
  }
  if (quietFor >= CALLS.quiet && share > 0) return { text: 'The Heartstone is under attack!', low: false }
  return null
}

/**
 * Which entrance (if any) to call overrun: the first with at least `overrun.foes` foes near it that was not
 * called in the last `overrun.every` s. `near[i]` counts foes within `overrun.range` of entrance i.
 */
export function overrunCall(s: CallState, now: number, near: readonly number[]): number {
  if (now - s.lastGate < CALLS.overrun.gap) return -1
  for (let i = 0; i < near.length; i++) {
    if (near[i] < CALLS.overrun.foes) continue
    if (now - s.gateSaid[i] < CALLS.overrun.every) continue
    s.gateSaid[i] = now
    s.lastGate = now
    return i
  }
  return -1
}

export function overrunText(name: string): string {
  return `The ${name} gate is overrun!`
}

export interface StandMoodIn {
  phase: 'break' | 'wave'
  /** Tension from foes near the player (0..1), as the other modes work it out. */
  fight: number
  /** The Heartstone was hit lately, or the player is nearly down. */
  threat: boolean
  /** The Heartstone's health share. */
  heart: number
  /** A warlord leads this wave, or it is the last wave: the heavy drums. */
  big: boolean
}

/** The music's mood in Last Stand: quiet in the breaks, battle in the waves, heavy on warlord / last waves, dark when the Heartstone is low. */
export function standMood(i: StandMoodIn): Mood {
  const m = CALLS.mood
  const losing = i.heart < m.losing
  if (i.phase === 'break') return { tension: Math.max(m.rest, i.fight * 0.5), state: losing ? 'losing' : 'winning' }
  const tension = Math.max(m.wave, i.fight, i.threat ? 1 : 0)
  return { tension, state: losing ? 'losing' : i.big ? 'final' : 'even' }
}
