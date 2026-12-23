// The soundtrack's composition, pure: "The Four Gates", written for this game. A low drone on D, a plucked zither and a
// bamboo flute that share four-bar phrases with long rests between them, wind in the gaps, and a war drum with hand
// drums, a log drum and a seed rattle under it. Everything is in the score's five-note scale (game/score.ts: D Eb G A C),
// so the stings, the fight's drums and the elements' motifs (fight-score.ts) fit over it. Calm it is mostly space; as
// the fight grows the drums come in from the bottom up and the zither turns into a low driving figure.

import { SCALE, SCORE, type MatchMood } from '../game/score.ts'
import { THEME_HZ, type ThemeNote } from './soundtrack-sounds.ts'

export interface ThemeEvent {
  note: ThemeNote
  /** loudness, 0..1 */
  vel: number
  /** playback speed: the pitch against the note as it was made */
  rate: number
  /** for held notes: steps until it is let go (0 = rings out by itself) */
  steps: number
}

export interface ThemeNow {
  /** 0 menus and exploring .. 1 full battle */
  tension: number
  state: MatchMood
}

/** s a step (a 16th) lasts in the menus, where the soundtrack keeps its own time. */
export const MENU_STEP = 0.225

/** Each drum comes in from `from` and is full at `to` (tension): deep first, light last. */
export const DRUMS = {
  war: { from: 0.1, to: 0.55 },
  hand: { from: 0.28, to: 0.7 },
  log: { from: 0.42, to: 0.85 },
  rattle: { from: 0.55, to: 1 },
} as const

/** The moods this piece plays for; the Storm and the siege keep their own music (game/score.ts). */
export const carries = (state: MatchMood): boolean => state === 'even' || state === 'winning' || state === 'losing' || state === 'final'

const S = SCORE.stepsPerBar
/** A phrase is four bars. */
const PHRASE = S * 4

// zither: [step in the phrase, note of the scale (0 = D2, 5 = D3, 10 = D4)]
type Line = readonly (readonly [number, number])[]
const CLIMB: Line = [[0, 5], [6, 8], [10, 7], [16, 8], [22, 9], [26, 8], [32, 10], [40, 9], [44, 8], [48, 7], [56, 5]]
const TURN: Line = [[0, 3], [8, 5], [14, 6], [16, 5], [28, 8], [32, 7], [38, 8], [42, 9], [48, 8], [58, 6], [60, 5]]
const DEEP: Line = [[0, 0], [12, 3], [24, 5], [32, 1], [36, 0], [48, 3], [52, 5]]

// flute: [step in the phrase, note of the scale, steps held]
type Song = readonly (readonly [number, number, number])[]
const CALL: Song = [[4, 13, 10], [16, 12, 6], [22, 11, 4], [26, 10, 18], [52, 8, 10]]
const RISE: Song = [[2, 10, 6], [8, 12, 6], [14, 13, 14], [32, 14, 6], [38, 13, 4], [42, 12, 18]]
const HIGH: Song = [[0, 15, 14], [18, 14, 4], [22, 13, 20], [48, 12, 12]]

/** The whole piece: eight phrases, near two minutes at rest before it comes round. */
export const FORM: readonly { zither?: Line; flute?: Song }[] = [
  { zither: CLIMB }, { zither: CLIMB, flute: CALL }, { zither: TURN }, { zither: DEEP, flute: RISE },
  { flute: HIGH }, { zither: TURN, flute: CALL }, { zither: CLIMB, flute: RISE }, { zither: DEEP },
]

// the drums, per 16th, 0..1: threes against the four of the bar
const PULSE = [1, 0, 0, 0, 0, 0, 0.6, 0, 0, 0, 0.75, 0, 0, 0, 0, 0]
const MARCH = [1, 0, 0, 0.5, 0, 0, 0.8, 0, 0.4, 0, 0.9, 0, 0, 0.5, 0.7, 0]
const HAND = [0, 0, 0.6, 0, 0.9, 0, 0, 0.5, 0, 0, 0.6, 0, 1, 0, 0.4, 0.5]
const LOG_LOW = [0, 0.6, 0, 0, 0, 0.8, 0, 0, 0, 0.6, 0, 0, 0, 0.9, 0, 0]
const LOG_HIGH = [0, 0, 0, 0.7, 0, 0, 0, 0.6, 0, 0, 0, 0.8, 0, 0, 0, 0.5]
const RATTLE = [0.6, 0.25, 0.45, 0.25, 0.8, 0.25, 0.45, 0.3, 0.6, 0.25, 0.45, 0.25, 0.9, 0.3, 0.5, 0.4]
/** the zither's low figure in battle, on every other step, per bar of four */
const DRIVE = [[0, 0, 5, 0, 3, 0, 2, 3], [0, 0, 5, 0, 3, 5, 4, 3], [0, 0, 5, 0, 1, 0, 3, 1], [0, 3, 5, 3, 7, 5, 3, 2]]

const clamp = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const come = (t: number, p: { from: number; to: number }): number => {
  const k = clamp((t - p.from) / (p.to - p.from))
  return k > 0 ? 0.3 + 0.7 * k * k * (3 - 2 * k) : 0
}
const pitch = (i: number): number => SCALE[Math.min(SCALE.length - 1, Math.max(0, i))] / THEME_HZ

/** Everything that starts on step `n`. */
export function themeNotes(n: number, now: ThemeNow): ThemeEvent[] {
  const out: ThemeEvent[] = []
  if (!Number.isFinite(n)) return out
  const at = Math.floor(((n % (PHRASE * FORM.length)) + PHRASE * FORM.length) % (PHRASE * FORM.length))
  const s = at % S
  const bar = Math.floor(at / S)
  const p = at % PHRASE
  const { zither, flute } = FORM[Math.floor(at / PHRASE)]
  const last = now.state === 'final'
  const t = Math.max(clamp(now.tension), last ? 0.6 : 0)
  // ahead it sings higher, in trouble lower and darker
  const lift = now.state === 'winning' || last ? 2 : now.state === 'losing' ? -2 : 0
  const add = (note: ThemeNote, vel: number, rate = 1, steps = 0): void => {
    if (vel > 0.02) out.push({ note, vel, rate, steps })
  }

  // the ground under it all; every eighth bar pair it leans down to the C or, in trouble, up to the Eb
  if (s === 0 && bar % 2 === 0) add('drone', 0.8 + 0.2 * t, bar % 16 === 14 ? (now.state === 'losing' ? 77.78 : 65.41) / 73.42 : 1, S * 2)
  // wind where the tunes rest, and before the piece comes round
  if (p === 32 && (!zither || !flute)) add('wind', 0.9 - 0.5 * t, zither ? 1 : 1.5)

  // the tunes: in battle the zither leaves its tune for the low figure
  const drive = clamp((t - 0.4) / 0.3)
  if (zither && drive < 1) for (const [a, i] of zither) if (a === p) add('zither', (1 - drive) * (p % 32 === 0 ? 1 : 0.75), pitch(i + lift))
  if (drive > 0 && s % 2 === 0) add('zither', drive * (s % 8 === 0 ? 0.8 : 0.5), pitch(DRIVE[bar % 4][s / 2]))
  if (flute) for (const [a, i, len] of flute) if (a === p) add(len > 7 ? 'flute' : 'flute-short', 0.8 + 0.2 * t, pitch(i + lift), len)

  // the drums
  const war = come(t, DRUMS.war)
  if (war === 0) {
    // at rest: one far heartbeat every other bar
    if (bar % 2 === 0 && (s === 0 || s === 3)) add('war-drum', s === 0 ? 0.4 : 0.2, 0.94)
  } else add('war-drum', war * (t < 0.6 ? PULSE : MARCH)[s], s % 8 === 0 ? 1 : 1.12)
  // the last bar of eight rolls into the next
  const roll = bar % 8 === 7 && s >= 8
  const hand = come(t, DRUMS.hand)
  add('hand-drum', hand * (roll ? 0.4 + 0.6 * ((s - 8) / 7) : HAND[s]), roll && s % 2 === 1 ? 1.12 : 1)
  const log = come(t, DRUMS.log)
  add('log-drum', log * LOG_LOW[s], 1)
  add('log-drum', log * LOG_HIGH[s], 4 / 3)
  add('rattle', come(t, DRUMS.rattle) * RATTLE[s])
  return out
}
