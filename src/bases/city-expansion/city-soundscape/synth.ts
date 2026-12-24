// The instrument everything here is played on: oscillators and one loop of noise, shaped by filters and envelopes as
// they sound. No files, no baked clips. A `Shot` is one short sound; it takes its nodes away when it has rung out.

import { seeded } from '../../../audio/dsp.ts'
import type { SoundscapeBus } from './types.ts'

export const SYNTH = {
  /** s of noise, looped */
  noise: 5,
  /** most short sounds at once; what is `sure` (horn, drums) may go over by this many */
  voices: { touch: 12, desktop: 20 },
  sure: 12,
} as const

interface Envelope {
  /** s after the shot begins */
  at?: number
  attack?: number
  hold?: number
  /** s from the end of the hold to silence */
  fall: number
  gain: number
}

export interface Tone extends Envelope {
  wave?: OscillatorType
  from: number
  to?: number
  /** s the pitch takes to get from `from` to `to` (the whole length if left out) */
  glide?: number
  detune?: number
  /** a slow wobble in pitch that comes in once the note stands */
  vibrato?: { hz: number; cents: number }
  /** a lowpass that opens to `open` with the attack and closes to `shut`: brass, and drums' skin */
  bite?: { open: number; shut: number; q?: number }
}

export interface Burst extends Envelope {
  filter: BiquadFilterType
  from: number
  to?: number
  q?: number
}

/** A struck thing's resonances: pitch (Hz), s to die away, loudness. */
export type Modes = readonly (readonly [number, number, number])[]

export interface ShotPlace {
  /** when, on the audio clock (now, if that has passed) */
  at?: number
  gain?: number
  /** -1 left .. 1 right */
  pan?: number
  /** share sent to the echo off the walls */
  echo?: number
  /** whose echo: each bus has its own, so a slider takes a sound's echo down with it ('sfx' if left out) */
  bus?: SoundscapeBus
  /** may go over the usual number of voices */
  sure?: boolean
}

const QUIET = 0.0008

export class Shot {
  private readonly ctx: BaseAudioContext
  private readonly noise: AudioBuffer
  private readonly rnd: () => number
  private readonly input: GainNode
  private readonly nodes: AudioNode[]
  private readonly t: number
  private left = 0
  /** audio clock: when its last part is silent */
  end: number

  constructor(ctx: BaseAudioContext, noise: AudioBuffer, rnd: () => number, dest: AudioNode, echo: AudioNode, p: ShotPlace) {
    this.ctx = ctx
    this.noise = noise
    this.rnd = rnd
    this.t = this.end = Math.max(ctx.currentTime, p.at ?? 0)
    this.input = ctx.createGain()
    this.input.gain.value = p.gain ?? 1
    this.nodes = [this.input]
    let out: AudioNode = this.input
    // (Safari before 14.1 has no stereo panner: then it sounds from the middle)
    if (p.pan && typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner()
      pan.pan.value = Math.max(-1, Math.min(1, p.pan))
      out.connect(pan)
      this.nodes.push(pan)
      out = pan
    }
    out.connect(dest)
    if (p.echo) {
      const send = ctx.createGain()
      send.gain.value = p.echo
      out.connect(send)
      send.connect(echo)
      this.nodes.push(send)
    }
  }

  tone(o: Tone): this {
    const { ctx } = this
    const t = this.t + (o.at ?? 0)
    const osc = ctx.createOscillator()
    osc.type = o.wave ?? 'sine'
    if (o.detune) osc.detune.value = o.detune
    const amp = this.envelope(o, t)
    const end = t + (o.attack ?? 0.004) + (o.hold ?? 0) + o.fall
    osc.frequency.setValueAtTime(o.from, t)
    if (o.to !== undefined && o.to !== o.from) osc.frequency.exponentialRampToValueAtTime(o.to, t + Math.min(o.glide ?? Infinity, end - t))
    if (o.vibrato) {
      const lfo = ctx.createOscillator()
      const depth = ctx.createGain()
      lfo.frequency.value = o.vibrato.hz
      depth.gain.setValueAtTime(0, t)
      depth.gain.linearRampToValueAtTime(o.vibrato.cents, t + (end - t) * 0.6)
      lfo.connect(depth)
      depth.connect(osc.detune)
      this.run(lfo, t, end, depth)
    }
    if (o.bite) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.Q.value = o.bite.q ?? 0.7
      f.frequency.setValueAtTime(o.bite.shut, t)
      f.frequency.exponentialRampToValueAtTime(o.bite.open, t + (o.attack ?? 0.004))
      f.frequency.setValueAtTime(o.bite.open, t + (o.attack ?? 0.004) + (o.hold ?? 0))
      f.frequency.exponentialRampToValueAtTime(o.bite.shut, end)
      osc.connect(f)
      f.connect(amp)
      this.run(osc, t, end, f, amp)
    } else {
      osc.connect(amp)
      this.run(osc, t, end, amp)
    }
    return this
  }

  burst(o: Burst): this {
    const { ctx } = this
    const t = this.t + (o.at ?? 0)
    const end = t + (o.attack ?? 0.004) + (o.hold ?? 0) + o.fall
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = o.filter
    f.Q.value = o.q ?? 0.7
    f.frequency.setValueAtTime(o.from, t)
    if (o.to !== undefined && o.to !== o.from) f.frequency.exponentialRampToValueAtTime(o.to, end)
    const amp = this.envelope(o, t)
    src.connect(f)
    f.connect(amp)
    this.run(src, t, end, f, amp)
    return this
  }

  strike(modes: Modes, gain: number, at = 0, pitch = 1): this {
    for (const [hz, fall, loud] of modes) this.tone({ from: hz * pitch, fall, gain: gain * loud, at, attack: 0.002 })
    return this
  }

  private envelope(o: Envelope, t: number): GainNode {
    const amp = this.ctx.createGain()
    const top = t + (o.attack ?? 0.004)
    const g = Math.max(QUIET, o.gain)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(g, top)
    if (o.hold) amp.gain.setValueAtTime(g, top + o.hold)
    amp.gain.exponentialRampToValueAtTime(g * QUIET, top + (o.hold ?? 0) + o.fall)
    amp.connect(this.input)
    return amp
  }

  private run(src: AudioScheduledSourceNode, t: number, end: number, ...with_: AudioNode[]): void {
    this.left++
    this.end = Math.max(this.end, end)
    src.onended = () => {
      src.disconnect()
      for (const n of with_) n.disconnect()
      if (--this.left === 0) for (const n of this.nodes) n.disconnect()
    }
    // each burst reads the noise from another place, so no two are alike
    if ('loopStart' in src) (src as AudioBufferSourceNode).start(t, this.rnd() * (SYNTH.noise - 0.1))
    else src.start(t)
    src.stop(end + 0.01)
  }
}

interface Echo {
  input: GainNode
  nodes: AudioNode[]
}

/** Two delays that feed each other, duller each time round. Far lighter than a convolution on a phone. */
function makeEcho(ctx: BaseAudioContext, out: AudioNode): Echo {
  const input = ctx.createGain()
  const a = ctx.createDelay(1)
  const b = ctx.createDelay(1)
  a.delayTime.value = 0.19
  b.delayTime.value = 0.31
  const dull = ctx.createBiquadFilter()
  dull.type = 'lowpass'
  dull.frequency.value = 1700
  const back = ctx.createGain()
  back.gain.value = 0.42
  input.connect(a)
  a.connect(dull)
  dull.connect(b)
  b.connect(back)
  back.connect(a)
  dull.connect(out)
  b.connect(out)
  return { input, nodes: [input, a, b, dull, back] }
}

export class Synth {
  readonly ctx: BaseAudioContext
  readonly rnd: () => number
  readonly noise: AudioBuffer
  private readonly most: number
  private readonly echoes: Record<SoundscapeBus, Echo>
  private ends: number[] = []
  /** short sounds played, and left out for want of a voice (for checks) */
  played = 0
  dropped = 0

  constructor(ctx: BaseAudioContext, buses: Record<SoundscapeBus, AudioNode>, seed: number, touch: boolean) {
    this.ctx = ctx
    this.rnd = seeded(seed)
    this.most = touch ? SYNTH.voices.touch : SYNTH.voices.desktop
    this.noise = ctx.createBuffer(1, Math.ceil(SYNTH.noise * ctx.sampleRate), ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    const rnd = seeded(seed ^ 0x5eed)
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1
    this.echoes = { ambience: makeEcho(ctx, buses.ambience), sfx: makeEcho(ctx, buses.sfx) }
  }

  /** A short sound to be built up; null when too many sound already. */
  shot(dest: AudioNode, p: ShotPlace, build: (s: Shot) => void): Shot | null {
    if (this.live() >= this.most + (p.sure ? SYNTH.sure : 0)) {
      this.dropped++
      return null
    }
    const s = new Shot(this.ctx, this.noise, this.rnd, dest, this.echoes[p.bus ?? 'sfx'].input, p)
    build(s)
    this.ends.push(s.end)
    this.played++
    return s
  }

  live(): number {
    const now = this.ctx.currentTime
    this.ends = this.ends.filter((e) => e > now)
    return this.ends.length
  }

  dispose(): void {
    for (const e of [this.echoes.ambience, this.echoes.sfx]) for (const n of e.nodes) n.disconnect()
  }
}
