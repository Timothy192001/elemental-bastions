// Plays the Foley through the game's own mixer: its one AudioContext (opened by the game on the first tap, never here),
// its Effects slider and On / Off switch, its mute and its limiter. The voices are made once and kept: a gain and a
// panner a voice, each played sound one buffer source into one of them. The takes are made on the device, one a frame,
// once the game's sound is open. The cloth is one loop through one band filter, its level eased on the audio thread.
import { RATE } from '../../audio/dsp.ts'
import { LOOP_SECONDS, bakeRustle, bakeSound, levelOf, pitchOf } from './recipes.ts'
import { FOLEY, SOUND_IDS, SOUND_INDEX, VoiceGate, type SoundId } from './rules.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'effects'): AudioNode | null
}

interface Voice {
  readonly amp: GainNode
  readonly pan: StereoPannerNode | null
  src: AudioBufferSourceNode | null
  /** on the sound's clock: when what it plays is over, and how much it mattered */
  end: number
  prio: number
}

interface Loop {
  readonly src: AudioBufferSourceNode
  readonly band: BiquadFilterNode
  readonly amp: GainNode
}

const TAKES = FOLEY.takes
const ALL = SOUND_IDS.length * TAKES

export class FoleyEngine {
  /** for checks */
  readonly made = { played: 0, dropped: 0, held: 0, muted: 0, baked: 0, loops: 0, voices: 0 }
  private readonly bus: Bus
  private readonly gate = new VoiceGate()
  private readonly takes: (AudioBuffer | null)[] = new Array<AudioBuffer | null>(ALL).fill(null)
  private readonly voices: Voice[] = []
  private on: AudioContext | null = null
  private into: AudioNode | null = null
  private cloth: AudioBuffer | null = null
  private loop: Loop | null = null
  private baked = 0
  private turn = 0
  private use: number = FOLEY.voices.full
  private quiet = 0
  private level = -1
  private hz = -1

  constructor(bus: Bus) {
    this.bus = bus
  }

  /** Every take and the loop are made. */
  get ready(): boolean {
    return this.baked >= ALL && !!this.cloth
  }

  /** How many voices may sound at once (fewer on Low quality and phones). */
  setVoices(n: number): void {
    this.use = Math.max(1, Math.min(FOLEY.voices.full, n | 0))
  }

  /** The game's sound, if it is open; a new one (never, so far) starts us afresh. */
  private context(): AudioContext | null {
    const ctx = this.bus.getContext()
    if (ctx && ctx !== this.on) {
      this.on = ctx
      this.into = null
      this.voices.length = 0
      this.loop = null
      this.takes.fill(null)
      this.cloth = null
      this.baked = 0
    }
    return ctx
  }

  /** Makes one take more, the steps and blows first, once the game's sound is open. Call it once a frame. */
  prepare(): void {
    if (this.ready) return
    const ctx = this.context()
    if (!ctx) return
    if (this.baked < ALL) {
      const n = this.baked
      // (every sound's first take before any second one: all of them are heard within a second)
      const id = SOUND_IDS[n % SOUND_IDS.length]
      const take = Math.floor(n / SOUND_IDS.length)
      const data = bakeSound(id, take)
      const buf = ctx.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      this.takes[SOUND_INDEX[id] * TAKES + take] = buf
      this.baked++
      this.made.baked++
      return
    }
    const data = bakeRustle()
    const buf = ctx.createBuffer(1, data.length, RATE)
    buf.getChannelData(0).set(data)
    this.cloth = buf
    this.made.baked++
  }

  /** The voices, made once on the game's context. */
  private build(ctx: AudioContext): boolean {
    const into = this.bus.output('effects')
    if (!into) return false
    if (into === this.into && this.voices.length) return true
    this.into = into
    this.voices.length = 0
    const panner = typeof ctx.createStereoPanner === 'function'
    for (let i = 0; i < FOLEY.voices.full; i++) {
      const amp = ctx.createGain()
      amp.gain.value = 0
      // (Safari before 14.1 has no StereoPanner: then it plays in the middle)
      const pan = panner ? ctx.createStereoPanner() : null
      if (pan) amp.connect(pan).connect(into)
      else amp.connect(into)
      this.voices.push({ amp, pan, src: null, end: -1, prio: 0 })
    }
    this.made.voices = this.voices.length
    return true
  }

  /** One layer: `loud` about 1 for a normal one, `delay` s from now, `pan` -1..1, `prio` what may push what out (a blow
   *  is more than a grain of grit). False when nothing was started. A clock that stands still gets nothing: it would all
   *  come out at once when it ran again. */
  play(id: SoundId, loud: number, delay = 0, pan = 0, prio = 1): boolean {
    if (!(loud > 0.015)) return false
    const ctx = this.context()
    if (!ctx || ctx.state !== 'running') return false
    if (this.bus.muted) {
      this.made.muted++
      return false
    }
    const i = SOUND_INDEX[id] * TAKES
    const buf = this.takes[i + (this.turn % TAKES)] ?? this.takes[i]
    if (!buf || !this.build(ctx)) return false
    const now = ctx.currentTime
    const at = now + (delay > 0 ? delay : 0)
    if (!this.gate.ask(id, at)) {
      this.made.held++
      return false
    }
    // a voice that is free, else the least of those about to end
    const { voices } = this
    let v: Voice | null = null
    for (let k = 0; k < this.use; k++) {
      const w = voices[k]
      if (w.end <= at) {
        v = w
        break
      }
      if (w.prio < prio && (!v || w.end < v.end)) v = w
    }
    if (!v) {
      this.made.dropped++
      return false
    }
    const old = v.src
    if (old) {
      // (one still sounding is stopped where the new one begins; one that is over only lets go)
      if (v.end > at) {
        try {
          old.stop(at)
        } catch {
          // (it had not started, or was stopped already)
        }
      }
      old.disconnect()
    }
    this.turn++
    const rate = pitchOf(this.turn, 0.045)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = rate
    src.connect(v.amp)
    const most = FOLEY.most
    v.amp.gain.setValueAtTime(FOLEY.gain * levelOf(id) * (loud < most ? loud : most), at)
    if (v.pan) v.pan.pan.setValueAtTime(pan > 0.8 ? 0.8 : pan < -0.8 ? -0.8 : pan, at)
    src.start(at)
    v.src = src
    v.end = at + buf.duration / rate
    v.prio = prio
    this.made.played++
    return true
  }

  /** The cloth now: `level` 0..1 (already the outfit's share), `hz` the band's middle. Call it a few times a second;
   *  it changes the audio thread's values only when they have moved. */
  rustle(level: number, hz: number, dt: number): void {
    const ctx = this.on
    const mute = this.bus.muted
    const want = mute ? 0 : level
    if (want < 0.004) {
      this.quiet += dt
      if (this.loop && this.quiet > FOLEY.rustle.idle) this.stopLoop()
    } else this.quiet = 0
    if (!ctx || ctx.state !== 'running') return
    if (!this.loop) {
      if (want < 0.004 || !this.cloth || !this.build(ctx)) return
      this.startLoop(ctx)
    }
    const loop = this.loop!
    const now = ctx.currentTime
    const g = FOLEY.gain * want
    if (Math.abs(g - this.level) > 0.0008) {
      this.level = g
      loop.amp.gain.setTargetAtTime(g, now, 0.045)
    }
    if (Math.abs(hz - this.hz) > 40) {
      this.hz = hz
      loop.band.frequency.setTargetAtTime(hz, now, 0.08)
    }
  }

  private startLoop(ctx: AudioContext): void {
    const src = ctx.createBufferSource()
    src.buffer = this.cloth
    src.loop = true
    src.loopEnd = LOOP_SECONDS
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 0.75
    band.frequency.value = FOLEY.rustle.hz[0]
    const amp = ctx.createGain()
    amp.gain.value = 0
    src.connect(band).connect(amp).connect(this.into!)
    // (each start somewhere else in the loop: never the same fold twice running)
    src.start(ctx.currentTime, ((this.made.loops * 0.618034) % 1) * LOOP_SECONDS)
    this.loop = { src, band, amp }
    this.level = 0
    this.hz = FOLEY.rustle.hz[0]
    this.made.loops++
  }

  private stopLoop(): void {
    const loop = this.loop
    if (!loop) return
    this.loop = null
    try {
      loop.src.stop()
    } catch {
      // (never started)
    }
    loop.src.disconnect()
    loop.band.disconnect()
    loop.amp.disconnect()
  }

  /** Is the cloth sounding? (for checks) */
  get looping(): boolean {
    return !!this.loop
  }

  /** Nothing of ours goes on sounding (a new screen, the app put away). The takes are kept. */
  clear(): void {
    this.gate.clear()
    this.stopLoop()
    this.quiet = 0
    const t = this.on?.currentTime ?? 0
    for (const v of this.voices) {
      if (v.src && v.end > t) {
        try {
          v.src.stop()
        } catch {
          // (never started)
        }
      }
      v.src?.disconnect()
      v.src = null
      v.end = -1
    }
  }

  dispose(): void {
    this.clear()
    for (const v of this.voices) {
      v.amp.disconnect()
      v.pan?.disconnect()
    }
    this.voices.length = 0
    this.into = null
  }
}
