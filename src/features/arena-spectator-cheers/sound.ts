// The crowd's cheer: a few seconds of made-up voices, claps and roar without a seam (no recording), swelling under each cheer
// and dying away. It goes through the game's own mixer: its Ambience slider, its mute, its limiter.
import { Clip, RATE } from '../../audio/dsp.ts'
import { seamless } from '../../audio/score-sounds.ts'
import { CHEER } from './rules.ts'

export const LOOP = { seconds: 4, melt: 0.5, voices: 30, rms: 0.2 } as const
const LONG = LOOP.seconds + LOOP.melt
const even = { dur: LONG, attack: 0.002, hold: 0.997, fall: 1 } as const

/** Makes the loop a piece at a time, so that no frame has to wait for all of it. */
export class CheerBake {
  data: Float32Array | null = null
  private readonly clip = new Clip(LONG, 90417)
  private step = 0

  /** True once it is done. */
  next(): boolean {
    if (this.data) return true
    const c = this.clip
    const i = this.step++
    if (i === 0) c.noise({ ...even, gain: 0.5, filter: 'low', from: 380, q: 0.7, flutter: { hz: 5, depth: 0.5 } })
    // a crowd's open vowel: breath through the throat's own three pitches
    else if (i === 1) c.noise({ ...even, gain: 0.55, filter: 'band', from: 720, q: 1.6, flutter: { hz: 7, depth: 0.55 } })
    else if (i === 2) c.noise({ ...even, gain: 0.36, filter: 'band', from: 1180, q: 1.8, flutter: { hz: 9, depth: 0.6 } })
    else if (i === 3) c.noise({ ...even, gain: 0.13, filter: 'band', from: 2650, q: 1.4, flutter: { hz: 12, depth: 0.7 } })
    else if (i === 4) for (let k = 0; k < 90; k++) c.noise({ at: c.rnd() * (LONG - 0.06), dur: 0.02 + 0.02 * c.rnd(), gain: 0.15 + 0.3 * c.rnd(), filter: 'band', from: 1000 + 1300 * c.rnd(), q: 1.1, attack: 0.02, fall: 3 })
    else if (i <= 4 + LOOP.voices) {
      // somebody shouts: up, held, and down again, with the overtones of a throat
      const dur = 0.7 + 1.1 * c.rnd()
      const hz = (c.rnd() < 0.6 ? 150 : 270) * (0.85 + 0.5 * c.rnd())
      const at = c.rnd() * (LONG - dur)
      c.tone({ at, dur, gain: 0.05 + 0.05 * c.rnd(), from: hz * 0.86, to: hz * 1.14, glide: 0.3, attack: 0.2, hold: 0.4, fall: 1.4, drive: 5, fm: { ratio: 2 + Math.floor(c.rnd() * 2), index: 1.4 }, beat: { hz: 5 + 3 * c.rnd(), depth: 0.25 } })
    } else {
      const d = seamless(c.finish(0.8), Math.round(LOOP.seconds * RATE))
      let sum = 0
      let top = 0
      for (const x of d) {
        sum += x * x
        top = Math.max(top, Math.abs(x))
      }
      const k = Math.min(0.98 / top, LOOP.rms / Math.sqrt(sum / d.length))
      for (let n = 0; n < d.length; n++) d[n] *= k
      this.data = d
    }
    return !!this.data
  }
}

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'ambience'): AudioNode | null
}

/** loudness of a full cheer, before the mixer */
const GAIN = 0.34

/** (kept from one match to the next: made once) */
const bake = new CheerBake()

export class CheerSound {
  /** cheers that were heard, for checks */
  heard = 0
  private readonly bus: Bus | null
  private buffer: AudioBuffer | null = null
  private src: AudioBufferSourceNode | null = null
  private amp: GainNode | null = null
  private tone: BiquadFilterNode | null = null
  private power = 0
  private holds = 0

  constructor(bus: Bus | null) {
    this.bus = bus
  }

  /** Once a frame: a piece more of the loop, then its buffer, once there is sound to make it for. */
  prepare(): void {
    if (this.buffer || !this.bus || !bake.next()) return
    const ctx = this.bus.getContext()
    if (!ctx) return
    this.buffer = ctx.createBuffer(1, bake.data!.length, RATE)
    this.buffer.getChannelData(0).set(bake.data!)
  }

  /** The whole swell is written on the sound's own clock at once: it ends by itself, even if no frame comes any more. */
  swell(power: number): boolean {
    const { bus, buffer } = this
    const ctx = bus?.getContext()
    if (!bus || !ctx || !buffer || bus.muted || ctx.state !== 'running') return false
    const now = ctx.currentTime
    if (!this.src) {
      const into = bus.output('ambience')
      if (!into) return false
      const src = ctx.createBufferSource()
      const tone = ctx.createBiquadFilter()
      const amp = ctx.createGain()
      src.buffer = buffer
      src.loop = true
      tone.type = 'lowpass'
      tone.frequency.setValueAtTime(700, now)
      amp.gain.setValueAtTime(0, now)
      src.connect(tone)
      tone.connect(amp)
      amp.connect(into)
      src.onended = () => {
        amp.disconnect()
        if (this.src === src) this.src = null
      }
      // (never twice from the same place)
      src.start(now, (this.heard * 1.37) % LOOP.seconds)
      this.src = src
      this.amp = amp
      this.tone = tone
    }
    // (a smaller cheer inside a bigger one only makes it last)
    this.power = now < this.holds ? Math.max(this.power, power) : power
    this.holds = Math.max(this.holds, now + CHEER.hold + CHEER.more * power)
    const { gain } = this.amp!
    const { frequency } = this.tone!
    gain.cancelScheduledValues(now)
    frequency.cancelScheduledValues(now)
    gain.setTargetAtTime(GAIN * this.power, now, 0.16)
    frequency.setTargetAtTime(900 + 4600 * this.power, now, 0.2)
    gain.setTargetAtTime(0, this.holds, CHEER.fall / 4)
    frequency.setTargetAtTime(600, this.holds, CHEER.fall / 2)
    this.src.stop(this.holds + CHEER.fall * 1.6)
    this.heard++
    return true
  }

  /** Quiet now: the match is paused, or left. */
  hush(): void {
    const ctx = this.bus?.getContext()
    if (!this.src || !ctx) return
    const now = ctx.currentTime
    this.amp!.gain.cancelScheduledValues(now)
    this.amp!.gain.setTargetAtTime(0, now, 0.06)
    this.src.stop(now + 0.4)
    this.src = null
    this.holds = 0
  }
}
