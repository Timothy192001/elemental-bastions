// The sound mixer (MASTER_PLAN 4.1): one bus per group -> duck -> master -> limiter -> speakers.
// Rules and numbers live in mix.ts; this file only builds and drives the Web Audio graph.
//
//   music ----> duck ---\
//   ambience -> duck ----+--> pre (headroom) --> limiter --> ceiling --> master --> meter --> speakers
//   effects -------------/
//   voice --------------/
//   ui ----------------/

import { MIX, MIX_GROUPS, dbToGain, groupLevel, softClip, type MixGroup, type MixVolumes } from './mix.ts'

export class Mixer {
  readonly ctx: BaseAudioContext
  private readonly groups = new Map<MixGroup, GainNode>()
  private readonly ducks = new Map<MixGroup, GainNode>()
  private readonly pre: GainNode
  private readonly limiter: DynamicsCompressorNode
  private readonly ceiling: WaveShaperNode
  private readonly out: GainNode
  private readonly meter: AnalyserNode
  // A short, bright room tail (MASTER_PLAN 4.3: the parry ring). Sounds send into it; it returns before the limiter.
  private readonly reverb: ConvolverNode
  private readonly reverbIn: GainNode
  private readonly meterData: Float32Array
  private peakHold = 0
  private duckDepth = 1 // the lowest duck level currently scheduled (1 = none)
  private duckUntil = 0

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    const now = ctx.currentTime
    this.pre = ctx.createGain()
    this.pre.gain.setValueAtTime(MIX.preGain, now)
    const l = MIX.limiter
    this.limiter = ctx.createDynamicsCompressor()
    this.limiter.threshold.setValueAtTime(l.threshold, now)
    this.limiter.knee.setValueAtTime(l.knee, now)
    this.limiter.ratio.setValueAtTime(l.ratio, now)
    this.limiter.attack.setValueAtTime(l.attack, now)
    this.limiter.release.setValueAtTime(l.release, now)
    // The limiter is a compressor with a short but real attack (and Chrome adds make-up gain), so the very
    // start of a loud hit can still poke over full scale: the ceiling catches that.
    this.ceiling = ctx.createWaveShaper()
    const n = 2048
    const curve = new Float32Array(n)
    // Web Audio reads the curve over input -1..1 (louder input holds the end value, which is under the ceiling).
    for (let i = 0; i < n; i++) curve[i] = softClip((i / (n - 1)) * 2 - 1)
    this.ceiling.curve = curve
    this.ceiling.oversample = '2x'
    this.out = ctx.createGain()
    this.meter = ctx.createAnalyser()
    this.meter.fftSize = 512
    this.meterData = new Float32Array(this.meter.fftSize)
    this.pre.connect(this.limiter)
    this.limiter.connect(this.ceiling)
    this.ceiling.connect(this.out)
    this.out.connect(this.meter)
    this.meter.connect(ctx.destination)

    this.reverbIn = ctx.createGain()
    this.reverb = ctx.createConvolver()
    this.reverb.buffer = makeTail(ctx, MIX.reverb.seconds, MIX.reverb.decay)
    const ret = ctx.createGain()
    ret.gain.setValueAtTime(MIX.reverb.level, now)
    this.reverbIn.connect(this.reverb)
    this.reverb.connect(ret)
    ret.connect(this.pre)

    for (const g of MIX_GROUPS) {
      const bus = ctx.createGain()
      bus.gain.setValueAtTime(0, now)
      if (MIX.duck.groups.includes(g)) {
        const duck = ctx.createGain()
        duck.gain.setValueAtTime(1, now)
        bus.connect(duck)
        duck.connect(this.pre)
        this.ducks.set(g, duck)
      } else {
        bus.connect(this.pre)
      }
      this.groups.set(g, bus)
    }
  }

  // Where a sound of this group plugs in.
  input(group: MixGroup): AudioNode {
    return this.groups.get(group)!
  }

  // Where a sound sends some of itself for the reverb tail.
  reverbInput(): AudioNode {
    return this.reverbIn
  }

  // Sets every group's level from the settings sliders (smoothly, so dragging a slider never clicks).
  setLevels(vol: MixVolumes, muted: boolean): void {
    const now = this.ctx.currentTime
    for (const g of MIX_GROUPS) {
      this.groups.get(g)!.gain.setTargetAtTime(groupLevel(vol, g, muted), now, 0.05)
    }
  }

  // Music and ambience dip about 4 dB under a big hit or finisher, then come back (mix.ts duckGain shape).
  // strength 0..1. Overlapping hits extend the hold instead of stacking deeper.
  duck(strength = 1): void {
    const d = MIX.duck
    const now = this.ctx.currentTime
    const low = dbToGain(d.db * Math.min(1, Math.max(0, strength)))
    const deeper = now >= this.duckUntil || low < this.duckDepth
    this.duckDepth = deeper ? low : this.duckDepth
    const holdEnd = now + d.attack + d.hold
    this.duckUntil = holdEnd + d.release
    for (const node of this.ducks.values()) {
      const p = node.gain
      p.cancelScheduledValues(now)
      p.setValueAtTime(p.value, now)
      p.linearRampToValueAtTime(this.duckDepth, now + d.attack)
      p.setValueAtTime(this.duckDepth, holdEnd)
      p.linearRampToValueAtTime(1, this.duckUntil)
    }
  }

  // Duck level right now (1 = not ducked), for checks.
  duckLevel(): number {
    const first = this.ducks.values().next().value
    return first ? first.gain.value : 1
  }

  // Peak of the master output since the last call (0..1+; anything over 1 would clip).
  peak(): number {
    this.meter.getFloatTimeDomainData(this.meterData as Float32Array<ArrayBuffer>)
    let p = 0
    for (let i = 0; i < this.meterData.length; i++) p = Math.max(p, Math.abs(this.meterData[i]))
    this.peakHold = Math.max(this.peakHold * 0.5, p)
    return this.peakHold
  }

  // How hard the limiter is working (dB of gain reduction, 0 = idle).
  reduction(): number {
    return this.limiter.reduction
  }
}

// A stereo impulse response: decaying noise, a little darker as it fades (a small stone courtyard).
export function makeTail(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const t = i / len
      const k = 0.5 + 0.45 * t // more smoothing (darker) later in the tail
      lp = lp * k + (Math.random() * 2 - 1) * (1 - k)
      d[i] = lp * Math.pow(1 - t, decay) * 2
    }
  }
  return buf
}
