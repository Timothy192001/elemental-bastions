// The pulse (pure): what is struck on each step of the game's own music, and how loud. Nothing here allocates.
import type { FactionId } from '../../bases/core/index.ts'
import type { MatchMood } from '../../game/score.ts'

/** Modes with walls, gates or waves have war drums of their own (soundscape-wardrums): there only the faction's voice is
 *  added, for two bands of drums on one beat are mud. */
const SIEGES: ReadonlySet<string> = new Set(['siege', 'depth', 'stand', 'assault'])
export const hasDrums = (mode: string): boolean => SIEGES.has(mode)

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** 0..1: how hard the match is pressed. */
const FLOOR: Readonly<Record<MatchMood, number>> = { even: 0.12, winning: 0.18, march: 0.3, losing: 0.35, walls: 0.45, final: 0.55, storm: 0.8 }
export const heatOf = (state: MatchMood, tension: number): number => {
  const floor = FLOOR[state] ?? 0.12
  return floor + (1 - floor) * clamp01(tension)
}

/** Two bars of sixteen steps; 1-9 is how hard, '.' a rest. The last line whose `from` the heat has reached is played. */
interface Line { readonly from: number; readonly line: string }
export const LOW: readonly Line[] = [
  { from: 0, line: '9.............4.7...............' },
  { from: 0.3, line: '9.....6.....5...8.....6...4.5...' },
  { from: 0.65, line: '9..4..7...5.6...8..4..7..5.6.7..' },
]
export const FRAME: readonly Line[] = [
  { from: 0, line: '................................' },
  { from: 0.25, line: '....3.......4.......3.....3.4...' },
  { from: 0.6, line: '..3.5..3..4.5.3...3.5..3..4.5.36' },
]
/** Every eighth bar the frame drum runs up to the next. */
export const RUN = '........3.4.5678'

const at = (line: string, i: number): number => {
  const c = line.charCodeAt(i) - 48
  return c > 0 && c <= 9 ? c / 9 : 0
}
const lineFor = (part: readonly Line[], heat: number): string => {
  let k = 0
  for (let i = 1; i < part.length; i++) if (heat >= part[i].from) k = i
  return part[k].line
}
const wrap = (n: number, m: number): number => ((n % m) + m) % m

/** How hard the low drum is struck on step `n` (0 = not). */
export const lowAt = (n: number, heat: number): number => at(lineFor(LOW, heat), wrap(n, 32))
export function frameAt(n: number, heat: number): number {
  if (heat >= 0.4 && wrap(n, 128) >= 112) return at(RUN, wrap(n, 16))
  return at(lineFor(FRAME, heat), wrap(n, 32))
}

/** One note of a faction: the step it falls on (of four bars), semitones from D, how loud, and the heat it waits for. */
export interface Note { readonly step: number; readonly semi: number; readonly vel: number; readonly from: number }
const n = (step: number, semi: number, vel: number, from = 0): Note => ({ step, semi, vel, from })
/** Only the notes of the game's scale (D, E flat, G, A, C), so they sit in whatever it plays. */
export const PHRASES: Readonly<Record<FactionId, readonly Note[]>> = {
  // long breaths across the beat
  gale: [n(6, 7, 0.8), n(16, 5, 0.6), n(22, 7, 0.5, 0.45), n(38, 12, 0.7, 0.3), n(46, 10, 0.55), n(52, 7, 0.7)],
  // under the drum, never in a hurry
  stone: [n(0, 0, 0.9), n(20, -5, 0.6, 0.3), n(32, 0, 0.8), n(48, 1, 0.55), n(56, 0, 0.6, 0.5)],
  // drops, unevenly
  tide: [n(3, 0, 0.6), n(10, 7, 0.7), n(19, 12, 0.45, 0.35), n(29, 5, 0.6), n(42, 0, 0.6), n(47, 10, 0.4, 0.35), n(58, 7, 0.7)],
  // pairs of stabs off the beat
  flame: [n(6, 0, 0.7), n(8, 0, 0.9), n(22, 7, 0.6, 0.35), n(24, 5, 0.7, 0.35), n(38, 0, 0.7), n(40, 0, 0.9), n(54, 5, 0.6, 0.5), n(56, 7, 0.8, 0.3)],
}

export function noteAt(faction: FactionId, step: number, heat: number): Note | null {
  const i = wrap(step, 64)
  const list = PHRASES[faction]
  for (let k = 0; k < list.length; k++) if (list[k].step === i && heat >= list[k].from) return list[k]
  return null
}

export const rateOf = (semi: number): number => Math.pow(2, semi / 12)

/** How loud the faction's bed is: a breath in the menus and the city, more as a fight heats up. */
export function bedLevel(phase: string, paused: boolean, heat: number): number {
  if (phase === 'ending' || phase === 'ended') return 0
  if (paused || (phase !== 'play' && phase !== 'intro')) return 0.35
  return 0.5 + 0.5 * clamp01(heat)
}
