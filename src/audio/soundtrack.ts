// Plays the soundtrack (soundtrack-score.ts) into the mixer's Music bus, so the Music slider and its switch, the mute
// button, the ducking and the limiter all hold for it. In a match the score's clock gives the beat (MusicBus.onStep in
// game/music.ts); in the menus, on the loading screen and after a match it keeps its own. It begins with the first tap,
// as soon as its first instruments are made (off the main thread), and is silent behind another tab.

import type { MatchMood } from '../game/score.ts'
import { bakeJobs, type JobBaker } from './baker.ts'
import { RATE } from './dsp.ts'
import { MENU_STEP, carries, themeNotes, type ThemeEvent } from './soundtrack-score.ts'
import { THEME_NOTES, THEME_NOTE_IDS, type ThemeNote } from './soundtrack-sounds.ts'

/** Loudness of each at full, before the slider. */
export const THEME_GAIN: Record<ThemeNote, number> = {
  'war-drum': 0.08, 'hand-drum': 0.042, 'log-drum': 0.028, rattle: 0.011,
  drone: 0.02, zither: 0.042, flute: 0.028, 'flute-short': 0.028, wind: 0.015,
}

export const THEME = {
  /** notes at once; the war drum may go over it */
  voices: 24,
  /** how much louder it is in the menus, where nothing else sounds */
  menu: 1.5,
  /** s it waits after the match's last beat before it goes on alone (the win or lose sting is heard first) */
  wait: 3,
  /** s it plans ahead, and s between two looks at the clock */
  ahead: 0.4,
  look: 0.1,
  /** most the tension moves in one step: a pause or a new round is a turn of the music, not a cut */
  ease: 0.05,
} as const

/** What the calm opening needs: made first, and the music begins with them; the rest joins as it is ready. */
const FIRST: readonly ThemeNote[] = ['drone', 'zither', 'war-drum', 'flute', 'flute-short']
const OPENING = 3

export class Soundtrack {
  private ctx: BaseAudioContext | null = null
  private bus: GainNode | null = null
  private notes = new Map<ThemeNote, AudioBuffer[]>()
  private ends: number[] = []
  private turn = 0
  private n = 0
  private next = 0
  /** when the match's beat was last heard (audio clock) */
  private led = -Infinity
  private quiet = false
  private tension = 0
  private readonly bake: JobBaker
  private readonly hidden: () => boolean
  /** notes played, per instrument (for checks) */
  readonly played: Partial<Record<ThemeNote, number>> = {}

  constructor(bake: JobBaker = bakeJobs, hidden: () => boolean = () => typeof document !== 'undefined' && document.hidden) {
    this.bake = bake
    this.hidden = hidden
  }

  attach(ctx: BaseAudioContext, out: AudioNode, timer = true): void {
    if (this.ctx) return
    this.ctx = ctx
    this.bus = ctx.createGain()
    this.bus.gain.setValueAtTime(1, ctx.currentTime)
    this.bus.connect(out)
    const rank = (id: ThemeNote): number => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length)
    const list = THEME_NOTE_IDS.flatMap((id) => Array.from({ length: THEME_NOTES[id].takes }, (_, take) => ({ id, take })))
      .sort((a, b) => a.take - b.take || rank(a.id) - rank(b.id))
    this.bake(list, (id, _take, data) => {
      const buf = ctx.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      this.notes.set(id, [...(this.notes.get(id) ?? []), buf])
    })
    if (timer) setInterval(() => this.tick(), THEME.look * 1000)
  }

  get ready(): boolean {
    return FIRST.slice(0, OPENING).every((id) => this.notes.has(id))
  }

  /** The match's beat reaches step `n` at `when`. True when the soundtrack plays it, so that the score itself rests. */
  step(n: number, when: number, dur: number, state: MatchMood, tension: number): boolean {
    const { ctx } = this
    if (!ctx || !this.ready) return false
    this.led = when
    this.n = n + 1
    this.follow(tension)
    if (!carries(state)) return false
    if (!this.hush(ctx)) this.play(themeNotes(n, { tension: this.tension, state }), when, dur, 1)
    return true
  }

  /** Alone (menus): a few times a second. */
  tick(): void {
    const { ctx } = this
    if (!ctx || !this.ready || ctx.state !== 'running') return
    if (this.hush(ctx)) return
    const now = ctx.currentTime
    if (now < this.led + THEME.wait) return
    // after a match or a stall it goes on from here, from the start of a phrase, never hurrying to catch up
    if (this.next < now - THEME.look) {
      if (this.next < this.led) this.n = Math.ceil(this.n / 64) * 64
      this.next = now + 0.05
    }
    while (this.next < now + THEME.ahead) {
      this.follow(0)
      this.play(themeNotes(this.n++, { tension: this.tension, state: 'even' }), this.next, MENU_STEP, THEME.menu)
      this.next += MENU_STEP
    }
  }

  private follow(to: number): void {
    const t = Number.isFinite(to) ? Math.min(1, Math.max(0, to)) : 0
    this.tension += Math.min(THEME.ease, Math.max(-THEME.ease, t - this.tension))
  }

  /** Behind another tab it fades out and rests. */
  private hush(ctx: BaseAudioContext): boolean {
    const quiet = this.hidden()
    if (quiet !== this.quiet) {
      this.quiet = quiet
      this.bus?.gain.setTargetAtTime(quiet ? 0 : 1, ctx.currentTime, 0.15)
    }
    return quiet
  }

  private play(list: ThemeEvent[], when: number, dur: number, k: number): void {
    const { ctx, bus } = this
    if (!ctx || !bus) return
    const t = Math.max(ctx.currentTime, when)
    this.ends = this.ends.filter((x) => x > t)
    for (const e of list) {
      const takes = this.notes.get(e.note)
      if (!takes || (this.ends.length >= THEME.voices && e.note !== 'war-drum')) continue
      const buf = takes[this.turn++ % takes.length]
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.playbackRate.setValueAtTime(e.rate, t)
      const amp = ctx.createGain()
      amp.gain.setValueAtTime(THEME_GAIN[e.note] * e.vel * k, t)
      let end = t + buf.duration / e.rate
      if (e.steps > 0) {
        // let go: a breath's end, not a cut
        const off = t + e.steps * dur
        amp.gain.setTargetAtTime(0, off, 0.3)
        end = Math.min(end, off + 2)
      }
      src.connect(amp)
      amp.connect(bus)
      src.onended = () => amp.disconnect()
      src.start(t)
      src.stop(end)
      this.ends.push(end)
      this.played[e.note] = (this.played[e.note] ?? 0) + 1
    }
  }

  /** For checks. */
  info() {
    return { ready: this.ready, tension: +this.tension.toFixed(3), step: this.n, alone: (this.ctx?.currentTime ?? 0) >= this.led + THEME.wait, played: { ...this.played } }
  }
}
