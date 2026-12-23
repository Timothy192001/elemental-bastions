// Plays fight-score.ts: each note is one ready-made buffer and one gain, into the mixer's Music bus, at the moment the
// score's own clock gives. So the Music slider, the mute button, the ducking and the limiter hold for it as for the
// score, and a phone has almost nothing to do for it.

import type { MatchMood } from '../game/score.ts'
import { bakeJobs, type JobBaker } from './baker.ts'
import { RATE } from './dsp.ts'
import { fightNotes, type FightNow } from './fight-score.ts'
import { SCORE_NOTES, SCORE_NOTE_IDS, type ScoreNote } from './score-sounds.ts'

/** Loudness of each at full, before the slider. */
export const FIGHT_GAIN: Record<ScoreNote, number> = {
  odaiko: 0.085, rim: 0.022, shime: 0.02, chappa: 0.02,
  'voice-earth': 0.05, 'voice-water': 0.032, 'voice-fire': 0.036, 'voice-air': 0.03,
}

const VOICES = 18
const BUSY: ReadonlySet<MatchMood> = new Set<MatchMood>(['storm', 'final', 'walls', 'march'])

export class FightMusic {
  private ctx: BaseAudioContext | null = null
  private out: AudioNode | null = null
  private notes = new Map<ScoreNote, AudioBuffer[]>()
  private ends: number[] = []
  private turn = 0
  private readonly bake: JobBaker
  /** notes played, per instrument (for checks) */
  readonly played: Partial<Record<ScoreNote, number>> = {}

  constructor(bake: JobBaker = bakeJobs) {
    this.bake = bake
  }

  attach(ctx: BaseAudioContext, out: AudioNode): void {
    if (this.ctx) return
    this.ctx = ctx
    this.out = out
    const list = SCORE_NOTE_IDS.flatMap((id) => Array.from({ length: SCORE_NOTES[id].takes }, (_, take) => ({ id, take })))
    this.bake(list, (id, _take, data) => {
      const buf = ctx.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      this.notes.set(id, [...(this.notes.get(id) ?? []), buf])
    })
  }

  get ready(): boolean {
    return this.notes.size === SCORE_NOTE_IDS.length
  }

  /** The score reaches step `n` at `when` (audio clock); a step lasts `dur` s. */
  step(n: number, when: number, dur: number, state: MatchMood, now: Omit<FightNow, 'busy'>): void {
    const { ctx, out } = this
    if (!ctx || !out) return
    for (const e of fightNotes(n, { ...now, busy: BUSY.has(state) })) {
      const list = this.notes.get(e.note)
      if (!list) continue
      const t = Math.max(ctx.currentTime, when + e.late * dur)
      this.ends = this.ends.filter((x) => x > ctx.currentTime)
      if (this.ends.length >= VOICES) return
      const buf = list[this.turn++ % list.length]
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.playbackRate.setValueAtTime(e.rate, t)
      const amp = ctx.createGain()
      amp.gain.setValueAtTime(FIGHT_GAIN[e.note] * e.vel, t)
      src.connect(amp)
      amp.connect(out)
      src.start(t)
      this.ends.push(t + buf.duration / e.rate)
      this.played[e.note] = (this.played[e.note] ?? 0) + 1
    }
  }
}
