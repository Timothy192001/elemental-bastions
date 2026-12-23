// Procedural music (MASTER_PLAN 4.5). The score (which instrument plays which note on each step, and how
// loud each layer is for the match's mood) lives in score.ts; this file only turns it into sound.
// Instruments are all synthesized: drone (a soft reed-organ pad), koto (plucked zither), shakuhachi (breathy
// bamboo flute with a scoop into each note and late vibrato), taiko (big drum) and shime (small high drum).
import { makeTail } from './mixer.ts'
import { type MatchMood, type Mood, type NoteEvent, stepEvents, stepSeconds } from './score.ts'

export type ElementKind = 'earth' | 'fire' | 'air' | 'water'
export type StingerKind = 'win' | 'lose' | 'coreLost' | 'wave' | 'storm' | 'slam'
export type MusicOut = 'music' | 'ambience'

const MASTER_GAIN = 0.08
const LOOKAHEAD_MS = 100
const SCHEDULE_AHEAD_SEC = 0.3
// Held drones and ringing koto notes overlap, so allow more than one bar's worth of notes.
const MAX_SCHEDULED_VOICES = 16
// The music's own reverb: a longer, darker hall than the effects' room.
const HALL = { seconds: 2.2, decay: 2.6, level: 0.55 }
// Share of each instrument sent to the hall.
const WET: Record<NoteEvent['inst'], number> = { drone: 0.5, koto: 0.45, flute: 0.7, taiko: 0.35, shime: 0.2 }
// Base loudness of each instrument before the layer level from score.ts.
const LEVEL: Record<NoteEvent['inst'], number> = { drone: 0.16, koto: 0.3, flute: 0.2, taiko: 0.85, shime: 0.16 }

interface ScheduledVoice {
  stopAt: number
  nodes: AudioNode[]
}

export class MusicBus {
  private readonly getCtx: () => BaseAudioContext | null
  private readonly getOut: ((group: MusicOut) => AudioNode | null) | null
  private ctx: BaseAudioContext | null = null
  private master: GainNode | null = null
  private loopBus: GainNode | null = null
  private wetBus: GainNode | null = null
  private wetNodes: AudioNode[] = []
  private stingerBus: GainNode | null = null
  private noise: AudioBuffer | null = null

  private intervalId: ReturnType<typeof setInterval> | null = null
  private fadeTimerId: ReturnType<typeof setTimeout> | null = null
  private voices: ScheduledVoice[] = []

  private element: ElementKind = 'earth'
  private mood: Mood = { tension: 0, state: 'even' }
  private muted = false
  private volume = 1
  private playing = false
  private nextStepTime = 0
  private step = 0
  /** Told each step as it is scheduled, so that others play on the same beat (src/audio/). True: another plays this
   *  step's music (src/audio/soundtrack.ts), so the score only keeps time. */
  onStep: ((step: number, when: number, stepDur: number, state: MatchMood, tension: number) => boolean) | null = null
  /** Notes started since the music began, per instrument (for checks). */
  readonly played: Record<NoteEvent['inst'], number> = { drone: 0, koto: 0, flute: 0, taiko: 0, shime: 0 }

  // getOut: the mixer bus for music (mixer.ts). Without it everything plays straight out, as before.
  constructor(getCtx: () => BaseAudioContext | null, getOut?: (group: MusicOut) => AudioNode | null) {
    this.getCtx = getCtx
    this.getOut = getOut ?? null
  }

  /** Starts the score. `timer: false` leaves scheduling to `schedule()` (used for offline renders). */
  start(element: ElementKind, timer = true): void {
    this.cancelFadeTimer()
    this.stopImmediate()

    const ctx = this.ensureContextAndBuses()
    if (!ctx || !this.master || !this.loopBus) return

    this.element = element
    this.playing = true
    this.step = 0

    const now = ctx.currentTime
    this.nextStepTime = now + 0.05
    this.loopBus.gain.cancelScheduledValues(now)
    this.loopBus.gain.setValueAtTime(0.0001, now)
    this.loopBus.gain.exponentialRampToValueAtTime(1.0, now + 1.2)
    this.applyMasterGain(now, 0.2)

    if (timer) this.intervalId = setInterval(() => this.tick(), LOOKAHEAD_MS)
  }

  /** The match's mood (score.ts): how much fighting, and how the match is going. */
  setMood(mood: Mood): void {
    const t = Number.isFinite(mood.tension) ? Math.max(0, Math.min(1, mood.tension)) : 0
    this.mood = { tension: t, state: mood.state }
  }

  getMood(): Mood {
    return this.mood
  }

  /** Old entry point: fight level only. */
  setIntensity(level: number): void {
    this.setMood({ tension: level, state: this.mood.state })
  }

  /** Queues every step that starts before `until` (seconds on the audio clock). */
  schedule(until: number): void {
    if (!this.playing || !this.ctx || !this.loopBus) return
    this.pruneVoices()
    let queued = 0
    while (this.nextStepTime < until && queued < 64) {
      const dur = stepSeconds(this.mood, this.element)
      const carried = this.onStep?.(this.step, this.nextStepTime, dur, this.mood.state, this.mood.tension) ?? false
      if (!carried) for (const e of stepEvents(this.step, this.mood)) this.play(e, this.nextStepTime, dur)
      this.nextStepTime += dur
      this.step++
      queued++
    }
  }

  stinger(kind: StingerKind): void {
    const ctx = this.ensureContextAndBuses()
    if (!ctx || !this.stingerBus) return
    const now = ctx.currentTime + 0.02
    const bus = this.stingerBus

    if (kind === 'win') {
      // rising koto run into a big drum and a held flute note
      ;[146.83, 196.0, 220.0, 293.66, 392.0, 440.0].forEach((f, i) => this.koto(f, now + i * 0.11, 0.9, bus, 0.32))
      this.taiko(52, now + 0.66, 1.0, bus)
      this.flute(587.33, now + 0.7, 1.6, 0.26, bus)
      return
    }

    if (kind === 'wave') {
      // Last Stand (9.7): a wave held: a short rising koto figure and one drum, lighter than the win
      ;[220.0, 293.66, 392.0].forEach((f, i) => this.koto(f, now + i * 0.1, 0.7, bus, 0.26))
      this.taiko(56, now + 0.32, 0.8, bus)
      return
    }

    if (kind === 'storm') {
      // Harmony Storm (9.7): the storm chord struck one colour at a time, a drum roll, a high flute call
      ;[146.83, 196.0, 220.0, 261.63, 293.66, 392.0, 440.0, 523.25].forEach((f, i) => this.koto(f, now + i * 0.07, 1.1, bus, 0.3))
      ;[0, 0.12, 0.22, 0.3, 0.36].forEach((t, i) => this.taiko(i === 4 ? 50 : 62, now + t, i === 4 ? 1.0 : 0.6, bus))
      this.flute(587.33, now + 0.4, 1.8, 0.26, bus)
      return
    }

    if (kind === 'slam') {
      // the landing slam: two heavy drums and the chord's top falling back to D
      this.taiko(48, now, 1.0, bus)
      this.taiko(52, now + 0.2, 0.85, bus)
      ;[523.25, 440.0, 293.66].forEach((f, i) => this.koto(f, now + 0.1 + i * 0.09, 0.9, bus, 0.24))
      return
    }

    if (kind === 'lose') {
      // falling koto, low drum, the flute sinking
      ;[440.0, 311.13, 293.66, 220.0, 155.56, 146.83].forEach((f, i) => this.koto(f, now + i * 0.18, 1.2, bus, 0.28))
      this.taiko(46, now + 1.1, 0.9, bus)
      this.flute(311.13, now + 0.3, 1.8, 0.2, bus, -0.06)
      return
    }

    // own core lost: two heavy drums and a bent low note
    this.taiko(50, now, 1.0, bus)
    this.taiko(46, now + 0.34, 0.9, bus)
    this.flute(155.56, now + 0.2, 1.4, 0.22, bus, -0.08)
  }

  stop(): void {
    this.clearIntervalTimer()
    this.cancelFadeTimer()
    this.playing = false

    const ctx = this.ctx
    const loopBus = this.loopBus
    if (!ctx || !loopBus) {
      this.stopImmediate()
      return
    }

    const now = ctx.currentTime
    const fadeSec = 1.2
    loopBus.gain.cancelScheduledValues(now)
    loopBus.gain.setValueAtTime(Math.max(0.0001, loopBus.gain.value), now)
    loopBus.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec)

    const pending = this.voices.splice(0, this.voices.length)
    const wet = [this.wetBus, ...this.wetNodes]
    this.loopBus = null
    this.wetBus = null
    this.wetNodes = []

    this.fadeTimerId = setTimeout(() => {
      this.fadeTimerId = null
      for (const v of pending) this.disposeVoice(v)
      this.disconnectNode(loopBus)
      for (const n of wet) this.disconnectNode(n)
    }, Math.ceil(fadeSec * 1000) + 50)
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    const ctx = this.ctx ?? this.getCtx()
    if (!ctx || !this.master) return
    this.applyMasterGain(ctx.currentTime, 0.12)
  }

  getVolume(): number {
    return this.volume
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1))
    const ctx = this.ctx ?? this.getCtx()
    if (!ctx || !this.master) return
    this.applyMasterGain(ctx.currentTime, 0.12)
  }

  voiceCount(): number {
    return this.voices.length
  }

  private tick(): void {
    const ctx = this.ctx
    if (!ctx || ctx.state === 'suspended') return
    const now = ctx.currentTime
    if (this.nextStepTime < now - 0.15) this.nextStepTime = now + 0.02
    this.schedule(now + SCHEDULE_AHEAD_SEC)
  }

  private play(e: NoteEvent, when: number, stepDur: number): void {
    const bus = this.loopBus
    if (!bus) return
    this.played[e.inst]++
    const len = e.steps * stepDur
    const v = e.vel
    switch (e.inst) {
      case 'drone':
        return this.drone(e.hz, when, len, v, bus)
      case 'koto':
        return this.koto(e.hz, when, Math.max(0.9, len), bus, LEVEL.koto * v)
      case 'flute':
        return this.flute(e.hz, when, len, LEVEL.flute * v, bus)
      case 'taiko':
        return this.taiko(e.hz, when, v, bus)
      case 'shime':
        return this.shime(when, v, bus)
    }
  }

  // --- instruments -------------------------------------------------------------------------------------

  // Soft reed pad: two slightly detuned triangles and a quiet octave, slow swell in and out.
  private drone(hz: number, t: number, len: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx
    if (!ctx || !this.room()) return
    const peak = LEVEL.drone * vel
    const env = ctx.createGain()
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(520, t)
    lp.Q.setValueAtTime(0.6, t)
    const oscs: OscillatorNode[] = []
    for (const [mul, det, type] of [[1, -5, 'triangle'], [1, 5, 'triangle'], [2, 0, 'sine']] as const) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(hz * mul, t)
      o.detune.setValueAtTime(det, t)
      o.connect(lp)
      oscs.push(o)
    }
    const atk = Math.min(1.6, len * 0.3)
    const end = t + len + 1.2
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(peak, t + atk)
    env.gain.setValueAtTime(peak, t + len)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    lp.connect(env)
    this.out(env, dest, 'drone')
    for (const o of oscs) {
      o.start(t)
      o.stop(end)
    }
    this.track(end, [...oscs, lp, env])
  }

  // Koto: bright pluck (sawtooth through a closing low-pass), a small pitch drop as the string settles,
  // and a quiet sine body; rings out for about a second.
  private koto(hz: number, t: number, ring: number, dest: AudioNode, peak: number): void {
    const ctx = this.ctx
    if (!ctx || !this.room()) return
    const o = ctx.createOscillator()
    const body = ctx.createOscillator()
    const lp = ctx.createBiquadFilter()
    const env = ctx.createGain()
    o.type = 'sawtooth'
    body.type = 'sine'
    o.frequency.setValueAtTime(hz * 1.012, t)
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.06)
    body.frequency.setValueAtTime(hz, t)
    lp.type = 'lowpass'
    lp.Q.setValueAtTime(2.5, t)
    lp.frequency.setValueAtTime(Math.min(9000, hz * 14), t)
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, hz * 2.2), t + 0.35)
    const end = t + ring
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(peak, t + 0.004)
    env.gain.exponentialRampToValueAtTime(peak * 0.25, t + 0.25)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    o.connect(lp)
    body.connect(lp)
    lp.connect(env)
    this.out(env, dest, 'koto')
    o.start(t)
    body.start(t)
    o.stop(end)
    body.stop(end)
    this.track(end, [o, body, lp, env])
  }

  // Shakuhachi: a sine with a little second harmonic, a scoop up into the note, breath noise round the
  // pitch, vibrato that comes in late, and a breathy swell. `bend` sinks the end of the note (octaves).
  private flute(hz: number, t: number, len: number, peak: number, dest: AudioNode, bend = 0): void {
    const ctx = this.ctx
    if (!ctx || !this.room()) return
    const o = ctx.createOscillator()
    const h2 = ctx.createOscillator()
    const h2g = ctx.createGain()
    const vib = ctx.createOscillator()
    const vibAmt = ctx.createGain()
    const env = ctx.createGain()
    const end = t + len + 0.25
    o.type = 'sine'
    h2.type = 'sine'
    o.frequency.setValueAtTime(hz * 0.94, t)
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.12)
    h2.frequency.setValueAtTime(hz * 2 * 0.94, t)
    h2.frequency.exponentialRampToValueAtTime(hz * 2, t + 0.12)
    if (bend !== 0) {
      o.frequency.setValueAtTime(hz, t + len * 0.5)
      o.frequency.exponentialRampToValueAtTime(hz * Math.pow(2, bend), t + len)
    }
    h2g.gain.setValueAtTime(0.18, t)
    vib.frequency.setValueAtTime(5.2, t)
    vibAmt.gain.setValueAtTime(0, t)
    vibAmt.gain.linearRampToValueAtTime(0, t + Math.min(0.5, len * 0.4))
    vibAmt.gain.linearRampToValueAtTime(hz * 0.012, t + len)
    vib.connect(vibAmt)
    vibAmt.connect(o.frequency)
    const atk = Math.min(0.18, len * 0.3)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(peak, t + atk)
    env.gain.linearRampToValueAtTime(peak * 0.85, t + len * 0.6)
    env.gain.linearRampToValueAtTime(peak, t + len * 0.9)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    o.connect(env)
    h2.connect(h2g)
    h2g.connect(env)
    const nodes: AudioNode[] = [o, h2, h2g, vib, vibAmt, env]
    // breath: noise in a band round the note, strongest at the attack
    if (this.noise) {
      const n = ctx.createBufferSource()
      n.buffer = this.noise
      n.loop = true
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(hz * 2, t)
      bp.Q.setValueAtTime(3, t)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(0.0001, t)
      ng.gain.linearRampToValueAtTime(peak * 0.9, t + 0.05)
      ng.gain.exponentialRampToValueAtTime(peak * 0.25, t + 0.3)
      ng.gain.exponentialRampToValueAtTime(0.0001, end)
      n.connect(bp)
      bp.connect(ng)
      ng.connect(env)
      n.start(t, Math.random() * 1.2)
      n.stop(end)
      nodes.push(n, bp, ng)
    }
    this.out(env, dest, 'flute')
    for (const s of [o, h2, vib]) {
      s.start(t)
      s.stop(end)
    }
    this.track(end, nodes)
  }

  // Taiko: a deep pitch drop with a skin slap of low noise on top.
  private taiko(hz: number, t: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx
    if (!ctx || !this.room()) return
    const peak = LEVEL.taiko * vel
    const o = ctx.createOscillator()
    const env = ctx.createGain()
    const end = t + 0.75
    o.type = 'sine'
    o.frequency.setValueAtTime(hz * 2.2, t)
    o.frequency.exponentialRampToValueAtTime(hz, t + 0.06)
    o.frequency.exponentialRampToValueAtTime(hz * 0.85, end)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(peak, t + 0.006)
    env.gain.exponentialRampToValueAtTime(peak * 0.3, t + 0.18)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    o.connect(env)
    const nodes: AudioNode[] = [o, env]
    if (this.noise) {
      const n = ctx.createBufferSource()
      n.buffer = this.noise
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(900, t)
      const ng = ctx.createGain()
      ng.gain.setValueAtTime(peak * 0.7, t)
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
      n.connect(lp)
      lp.connect(ng)
      ng.connect(env)
      n.start(t, Math.random() * 1.2)
      n.stop(t + 0.1)
      nodes.push(n, lp, ng)
    }
    this.out(env, dest, 'taiko')
    o.start(t)
    o.stop(end)
    this.track(end, nodes)
  }

  // Shime-daiko: a tight high knock.
  private shime(t: number, vel: number, dest: AudioNode): void {
    const ctx = this.ctx
    if (!ctx || !this.room() || !this.noise) return
    const peak = LEVEL.shime * vel
    const n = ctx.createBufferSource()
    n.buffer = this.noise
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(1400, t)
    bp.Q.setValueAtTime(4, t)
    const o = ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.setValueAtTime(420, t)
    o.frequency.exponentialRampToValueAtTime(300, t + 0.05)
    const env = ctx.createGain()
    const end = t + 0.09
    env.gain.setValueAtTime(peak, t)
    env.gain.exponentialRampToValueAtTime(0.0001, end)
    n.connect(bp)
    bp.connect(env)
    o.connect(env)
    this.out(env, dest, 'shime')
    n.start(t, Math.random() * 1.2)
    n.stop(end)
    o.start(t)
    o.stop(end)
    this.track(end, [n, bp, o, env])
  }

  // --- plumbing ----------------------------------------------------------------------------------------

  private room(): boolean {
    return this.voices.length < MAX_SCHEDULED_VOICES
  }

  private out(node: AudioNode, dest: AudioNode, inst: NoteEvent['inst']): void {
    node.connect(dest)
    if (this.wetBus) {
      const ctx = this.ctx!
      const s = ctx.createGain()
      s.gain.value = WET[inst]
      node.connect(s)
      s.connect(this.wetBus)
    }
  }

  private track(stopAt: number, nodes: AudioNode[]): void {
    this.voices.push({ stopAt, nodes })
  }

  private ensureContextAndBuses(): BaseAudioContext | null {
    const ctx = this.getCtx()
    if (!ctx) return null
    if (this.ctx !== ctx) this.resetAll(ctx)
    const now = ctx.currentTime

    if (!this.master) {
      const m = ctx.createGain()
      m.gain.setValueAtTime(this.muted ? 0.0001 : this.masterTarget(), now)
      m.connect(this.getOut?.('music') ?? ctx.destination)
      this.master = m
    }
    if (!this.loopBus && this.master) {
      const lb = ctx.createGain()
      lb.gain.setValueAtTime(1.0, now)
      lb.connect(this.master)
      this.loopBus = lb
      // the music's own hall: voices send a share to wetBus, the tail comes back into the loop bus, so the
      // fades, mute and the Music slider all cover it
      const w = ctx.createGain()
      const hall = ctx.createConvolver()
      hall.buffer = makeTail(ctx, HALL.seconds, HALL.decay)
      const ret = ctx.createGain()
      ret.gain.setValueAtTime(HALL.level, now)
      w.connect(hall)
      hall.connect(ret)
      ret.connect(lb)
      this.wetBus = w
      this.wetNodes = [hall, ret]
    }
    if (!this.stingerBus && this.master) {
      const sb = ctx.createGain()
      sb.gain.setValueAtTime(1.0, now)
      sb.connect(this.master)
      this.stingerBus = sb
    }
    if (!this.noise) this.noise = this.makeNoiseBuffer(ctx)
    return ctx
  }

  private makeNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 1.5)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const ch = buf.getChannelData(0)
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1
    return buf
  }

  private applyMasterGain(now: number, timeConstant: number): void {
    if (!this.master) return
    const target = this.muted ? 0.0001 : this.masterTarget()
    this.master.gain.setTargetAtTime(target, now, timeConstant)
  }

  // With the mixer the sliders live there; this bus only keeps the music's base level.
  private masterTarget(): number {
    return this.getOut ? MASTER_GAIN : MASTER_GAIN * this.volume
  }

  private pruneVoices(): void {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    const keep: ScheduledVoice[] = []
    for (const v of this.voices) {
      if (v.stopAt <= now + 0.01) this.disposeVoice(v)
      else keep.push(v)
    }
    this.voices = keep
  }

  private disposeVoice(v: ScheduledVoice): void {
    for (const n of v.nodes) {
      if (n instanceof AudioScheduledSourceNode) {
        try {
          n.stop()
        } catch {
          // already stopped
        }
      }
      this.disconnectNode(n)
    }
  }

  private clearIntervalTimer(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
  }

  private cancelFadeTimer(): void {
    if (this.fadeTimerId !== null) {
      clearTimeout(this.fadeTimerId)
      this.fadeTimerId = null
    }
  }

  private stopImmediate(): void {
    this.clearIntervalTimer()
    this.playing = false
    for (const v of this.voices) this.disposeVoice(v)
    this.voices = []
    this.disconnectNode(this.loopBus)
    this.loopBus = null
    this.disconnectNode(this.wetBus)
    for (const n of this.wetNodes) this.disconnectNode(n)
    this.wetBus = null
    this.wetNodes = []
  }

  private resetAll(ctx: BaseAudioContext): void {
    this.cancelFadeTimer()
    this.stopImmediate()
    this.disconnectNode(this.stingerBus)
    this.stingerBus = null
    this.disconnectNode(this.master)
    this.master = null
    this.noise = null
    this.ctx = ctx
  }

  private disconnectNode(node: AudioNode | null): void {
    if (!node) return
    try {
      node.disconnect()
    } catch {
      // already disconnected
    }
  }
}
