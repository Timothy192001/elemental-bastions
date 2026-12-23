// What the fight music plays on each 16th of the score's beat (game/score.ts), pure: a taiko pulse that grows with the
// clash, and the two elements calling and answering. At a low heat a heartbeat; then the rims; then the small drums run
// and roll into every fourth bar; at the top the cymbals. It lies on the score's own steps, so the two are one band.

import { D2, D3, D4, SCALE, SCORE } from '../game/score.ts'
import type { ElementId } from '../game/elements.ts'
import { VOICE_HZ, type ScoreNote } from './score-sounds.ts'

export interface FightNote {
  note: ScoreNote
  /** loudness, 0..1 */
  vel: number
  /** playback speed: the pitch against the note as it was made */
  rate: number
  /** share of a step later than the step itself (the second stroke of a roll) */
  late: number
}

export interface FightNow {
  heat: number
  mine: ElementId
  foe: ElementId | null
  /** the score's own drums are all out (the Storm, the last core, the walls): the pulse keeps under them */
  busy: boolean
}

/** Each part comes in from `from` and is full at `to` (heat). */
export const PARTS = {
  odaiko: { from: 0.06, to: 0.6 },
  rim: { from: 0.3, to: 0.75 },
  shime: { from: 0.5, to: 0.95 },
  chappa: { from: 0.7, to: 1 },
  motif: { from: 0.16, to: 0.6 },
} as const

/** How much softer the drums are while the score's own are all out. */
const UNDER = 0.55

// per 16th, 0..1
const HEARTBEAT = [1, 0, 0, 0.55, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
const PULSE = [1, 0, 0, 0.6, 0, 0, 0, 0, 0.85, 0, 0, 0.6, 0, 0, 0, 0]
const DRIVE = [1, 0, 0, 0.65, 0, 0, 0.7, 0, 0.95, 0, 0, 0.65, 0, 0, 0.8, 0]
const RIM = [0, 0, 0, 0, 1, 0, 0, 0.5, 0, 0, 0, 0, 1, 0, 0.6, 0]
const SHIME = [0.5, 0.25, 0.7, 0.25, 0.5, 0.25, 0.9, 0.3, 0.5, 0.25, 0.7, 0.25, 0.5, 0.4, 0.9, 0.5]

/** [16th, degree of the scale above the voice's root, loudness]: heavy and low, rolling down, leaping up, long calls. */
export const MOTIFS: Record<ElementId, { root: number; phrases: readonly (readonly (readonly [number, number, number])[])[] }> = {
  earth: { root: D3 - 3, phrases: [[[0, 3, 1], [4, 3, 0.7], [6, 4, 0.8], [8, 3, 1], [12, 1, 0.9]], [[0, 3, 1], [3, 5, 0.8], [6, 4, 0.8], [8, 3, 0.9], [11, 3, 0.7], [12, 0, 1]]] },
  water: { root: D4, phrases: [[[0, 5, 0.9], [2, 4, 0.6], [4, 3, 0.7], [6, 4, 0.6], [8, 3, 0.8], [10, 1, 0.6], [12, 0, 0.8]], [[0, 0, 0.7], [2, 1, 0.6], [4, 3, 0.7], [6, 5, 0.9], [9, 4, 0.7], [12, 3, 0.8]]] },
  fire: { root: D3, phrases: [[[0, 0, 0.9], [1, 1, 0.6], [2, 3, 0.8], [4, 4, 1], [6, 3, 0.7], [7, 4, 0.7], [8, 5, 1]], [[0, 5, 1], [2, 5, 0.7], [3, 6, 0.9], [6, 5, 0.7], [8, 3, 0.9], [10, 4, 0.7], [11, 3, 0.7], [12, 0, 1]]] },
  air: { root: D4, phrases: [[[0, 3, 0.8], [6, 5, 1], [11, 4, 0.7]], [[2, 5, 0.9], [8, 3, 0.8], [12, 4, 0.7]]] },
}

const ramp = (heat: number, p: { from: number; to: number }): number => {
  const t = Math.min(1, Math.max(0, (heat - p.from) / (p.to - p.from)))
  return t * t * (3 - 2 * t)
}

/** A part that has come in is heard, not hinted at. */
const level = (k: number): number => (k > 0 ? 0.35 + 0.65 * k : 0)

function motif(el: ElementId, s: number, turn: number, vel: number, out: FightNote[]): void {
  const { root, phrases } = MOTIFS[el]
  for (const [at, deg, v] of phrases[turn % phrases.length]) {
    if (at !== s) continue
    const hz = SCALE[Math.min(SCALE.length - 1, Math.max(D2, root + deg))]
    out.push({ note: `voice-${el}`, vel: vel * v, rate: hz / VOICE_HZ, late: 0 })
  }
}

/** Everything that starts on step `n` (the score's own count). */
export function fightNotes(n: number, now: FightNow): FightNote[] {
  const out: FightNote[] = []
  const heat = Number.isFinite(now.heat) ? Math.min(1, Math.max(0, now.heat)) : 0
  if (heat <= PARTS.odaiko.from) return out
  const S = SCORE.stepsPerBar
  const s = ((n % S) + S) % S
  const bar = Math.floor(n / S)
  const drums = now.busy ? UNDER : 1
  const drum = (note: ScoreNote, vel: number, rate = 1, late = 0): void => {
    if (vel > 0.02) out.push({ note, vel: vel * drums, rate, late })
  }

  const beat = heat < 0.28 ? HEARTBEAT : heat < 0.62 ? PULSE : DRIVE
  // (the off-beat strokes are on the drum's edge: a little higher)
  drum('odaiko', level(ramp(heat, PARTS.odaiko)) * beat[s], s % 8 === 0 ? 1 : 1.18)
  drum('rim', level(ramp(heat, PARTS.rim)) * RIM[s])

  const run = level(ramp(heat, PARTS.shime))
  const rolling = bar % 4 === 3 && s >= 8
  if (rolling) {
    const swell = 0.35 + 0.65 * ((s - 8) / 7)
    drum('shime', run * swell, 1)
    drum('shime', run * swell * 0.8, 1, 0.5)
  } else drum('shime', run * SHIME[s])

  // the roll breaks into a crash; at the very top every other bar has one
  if (s === 0 && (bar % 4 === 0 || (heat > 0.9 && bar % 2 === 0))) drum('chappa', level(ramp(heat, PARTS.chappa)))

  // yours in the first bar of four, theirs answers in the third; all out, you press again in the second
  const sing = level(ramp(heat, PARTS.motif))
  const turn = Math.floor(bar / 4)
  const phase = bar % 4
  if (sing > 0) {
    if (phase === 0 || (phase === 1 && heat > 0.8)) motif(now.mine, s, turn + phase, sing, out)
    else if (phase === 2) motif(now.foe ?? now.mine, s, turn + (now.foe ? 0 : 1), sing * (now.foe ? 0.8 : 0.9), out)
  }
  return out
}
