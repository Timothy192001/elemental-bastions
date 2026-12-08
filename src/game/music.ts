export type ElementKind = 'earth' | 'fire' | 'air' | 'water'
export type StingerKind = 'win' | 'lose' | 'coreLost'

const MASTER_GAIN = 0.08
const LOOKAHEAD_MS = 100
const SCHEDULE_AHEAD_SEC = 0.24
const MAX_SCHEDULED_VOICES = 8

// Shared D Dorian / D minor frequencies (Hz) so all 4 factions sound unified
const SCALE_HZ = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 329.63, 349.23, 440.0, 587.33]

interface ScheduledVoice {
  stopAt: number
  dispose: () => void
}

export class MusicBus {
  private readonly getCtx: () => AudioContext | null
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private loopBus: GainNode | null = null
  // Ambience bed (wind / water noise) has its own fade bus and output, so the mixer's Ambience slider drives it.
  private ambBus: GainNode | null = null
  private ambMaster: GainNode | null = null
  private readonly getOut: ((group: 'music' | 'ambience') => AudioNode | null) | null
  private stingerBus: GainNode | null = null
  private noise: AudioBuffer | null = null

  private droneOsc: OscillatorNode | null = null
  private droneFilter: BiquadFilterNode | null = null
  private droneGain: GainNode | null = null

  private ambSrc: AudioBufferSourceNode | null = null
  private ambFilter: BiquadFilterNode | null = null
  private ambGain: GainNode | null = null

  private intervalId: ReturnType<typeof setInterval> | null = null
  private fadeTimerId: ReturnType<typeof setTimeout> | null = null
  private voices: ScheduledVoice[] = []

  private element: ElementKind = 'earth'
  private intensity = 0
  private muted = false
  private volume = 1
  private playing = false
  private nextStepTime = 0
  private step = 0

  // getOut: the mixer bus for music / ambience (mixer.ts). Without it everything plays straight out, as before.
  constructor(getCtx: () => AudioContext | null, getOut?: (group: 'music' | 'ambience') => AudioNode | null) {
    this.getCtx = getCtx
    this.getOut = getOut ?? null
  }

  start(element: ElementKind): void {
    this.cancelFadeTimer()
    this.stopImmediate()

    const ctx = this.ensureContextAndBuses()
    if (!ctx || !this.master || !this.loopBus) return

    this.element = element
    this.playing = true
    this.step = 0

    const now = ctx.currentTime
    this.nextStepTime = now + 0.04

    for (const bus of [this.loopBus, this.ambBus]) {
      if (!bus) continue
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(0.0001, now)
      bus.gain.exponentialRampToValueAtTime(1.0, now + 0.7)
    }

    this.applyMasterGain(now, 0.2)
    this.buildElementBed(ctx, now, element)

    this.intervalId = setInterval(() => {
      this.tickScheduler()
    }, LOOKAHEAD_MS)
  }

  setIntensity(level: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0))
    this.intensity = clamped

    const ctx = this.ctx ?? this.getCtx()
    if (!ctx) return
    const now = ctx.currentTime

    if (this.droneFilter) {
      const baseCut = this.element === 'earth' ? 210 : 320
      this.droneFilter.frequency.setTargetAtTime(baseCut + clamped * 540, now, 0.14)
    }

    if (this.ambFilter) {
      const baseAmbCut = this.element === 'air' ? 880 : 480
      this.ambFilter.frequency.setTargetAtTime(baseAmbCut + clamped * 900, now, 0.14)
    }

    if (this.ambGain && this.playing) {
      const targetAmb =
        this.element === 'air'
          ? 0.22 + clamped * 0.16
          : this.element === 'water'
            ? 0.16 + clamped * 0.14
            : 0.04 + clamped * 0.06
      this.ambGain.gain.setTargetAtTime(targetAmb, now, 0.14)
    }
  }

  stinger(kind: StingerKind): void {
    const ctx = this.ensureContextAndBuses()
    if (!ctx || !this.stingerBus) return

    const now = ctx.currentTime + 0.02

    if (kind === 'win') {
      const freqs = [293.66, 349.23, 440.0, 587.33]
      freqs.forEach((f, i) => {
        const t0 = now + i * 0.22
        const dur = i === freqs.length - 1 ? 0.95 : 0.28
        this.spawnTone(f, t0, dur, 'triangle', 0.36, 1500, this.stingerBus!)
      })
      return
    }

    if (kind === 'lose') {
      const freqs = [293.66, 220.0, 174.61, 146.83]
      freqs.forEach((f, i) => {
        const t0 = now + i * 0.34
        const dur = i === freqs.length - 1 ? 1.05 : 0.38
        this.spawnTone(f, t0, dur, 'sine', 0.34, 720, this.stingerBus!)
      })
      return
    }

    this.spawnTone(146.83, now, 0.45, 'sawtooth', 0.3, 620, this.stingerBus)
    this.spawnTone(110.0, now + 0.36, 0.55, 'triangle', 0.36, 500, this.stingerBus)
    this.spawnTone(98.0, now + 0.78, 0.75, 'sine', 0.4, 400, this.stingerBus)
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
    const fadeSec = 1.0
    const ambBus = this.ambBus
    for (const bus of [loopBus, ambBus]) {
      if (!bus) continue
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now)
      bus.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec)
    }

    const pendingVoices = this.voices.splice(0, this.voices.length)
    const droneOsc = this.droneOsc
    const droneFilter = this.droneFilter
    const droneGain = this.droneGain
    const ambSrc = this.ambSrc
    const ambFilter = this.ambFilter
    const ambGain = this.ambGain

    this.droneOsc = null
    this.droneFilter = null
    this.droneGain = null
    this.ambSrc = null
    this.ambFilter = null
    this.ambGain = null
    this.loopBus = null
    this.ambBus = null

    this.fadeTimerId = setTimeout(() => {
      this.fadeTimerId = null
      for (const v of pendingVoices) v.dispose()
      this.disposeChain(droneOsc, droneFilter, droneGain)
      this.disposeChain(ambSrc, ambFilter, ambGain)
      this.disconnectNode(loopBus)
      this.disconnectNode(ambBus)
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

  private ensureContextAndBuses(): AudioContext | null {
    const ctx = this.getCtx()
    if (!ctx) return null

    if (this.ctx !== ctx) {
      this.resetAll(ctx)
    }

    const now = ctx.currentTime

    if (!this.master) {
      const m = ctx.createGain()
      m.gain.setValueAtTime(this.muted ? 0.0001 : this.masterTarget(), now)
      m.connect(this.getOut?.('music') ?? ctx.destination)
      this.master = m
    }

    if (!this.ambMaster) {
      const am = ctx.createGain()
      am.gain.setValueAtTime(this.muted ? 0.0001 : this.masterTarget(), now)
      am.connect(this.getOut?.('ambience') ?? ctx.destination)
      this.ambMaster = am
    }

    if (!this.ambBus && this.ambMaster) {
      const ab = ctx.createGain()
      ab.gain.setValueAtTime(1.0, now)
      ab.connect(this.ambMaster)
      this.ambBus = ab
    }

    if (!this.loopBus && this.master) {
      const lb = ctx.createGain()
      lb.gain.setValueAtTime(1.0, now)
      lb.connect(this.master)
      this.loopBus = lb
    }

    if (!this.stingerBus && this.master) {
      const sb = ctx.createGain()
      sb.gain.setValueAtTime(1.0, now)
      sb.connect(this.master)
      this.stingerBus = sb
    }

    if (!this.noise) {
      this.noise = this.makeNoiseBuffer(ctx)
    }

    return ctx
  }

  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 1.5)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const ch = buf.getChannelData(0)
    let smooth = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      smooth = (smooth + 0.045 * white) / 1.045
      ch[i] = smooth * 2.3
    }
    return buf
  }

  private applyMasterGain(now: number, timeConstant: number): void {
    if (!this.master) return
    const target = this.muted ? 0.0001 : this.masterTarget()
    this.master.gain.setTargetAtTime(target, now, timeConstant)
    this.ambMaster?.gain.setTargetAtTime(target, now, timeConstant)
  }

  // With the mixer the sliders live there; this bus only keeps the music's base level.
  private masterTarget(): number {
    return this.getOut ? MASTER_GAIN : MASTER_GAIN * this.volume
  }

  private buildElementBed(ctx: AudioContext, now: number, element: ElementKind): void {
    if (!this.loopBus) return

    const drone = ctx.createOscillator()
    const dFilter = ctx.createBiquadFilter()
    const dGain = ctx.createGain()

    if (element === 'earth') {
      drone.type = 'sawtooth'
      drone.frequency.setValueAtTime(73.42, now)
      dFilter.type = 'lowpass'
      dFilter.frequency.setValueAtTime(210, now)
      dFilter.Q.setValueAtTime(1.4, now)
      dGain.gain.setValueAtTime(0.28, now)
    } else if (element === 'fire') {
      drone.type = 'sawtooth'
      drone.frequency.setValueAtTime(146.83, now)
      dFilter.type = 'lowpass'
      dFilter.frequency.setValueAtTime(400, now)
      dFilter.Q.setValueAtTime(2.0, now)
      dGain.gain.setValueAtTime(0.14, now)
    } else if (element === 'air') {
      drone.type = 'sine'
      drone.frequency.setValueAtTime(220.0, now)
      dFilter.type = 'lowpass'
      dFilter.frequency.setValueAtTime(620, now)
      dFilter.Q.setValueAtTime(0.8, now)
      dGain.gain.setValueAtTime(0.16, now)
    } else {
      drone.type = 'triangle'
      drone.frequency.setValueAtTime(146.83, now)
      dFilter.type = 'lowpass'
      dFilter.frequency.setValueAtTime(480, now)
      dFilter.Q.setValueAtTime(1.0, now)
      dGain.gain.setValueAtTime(0.16, now)
    }

    drone.connect(dFilter)
    dFilter.connect(dGain)
    dGain.connect(this.loopBus)
    drone.start(now)

    this.droneOsc = drone
    this.droneFilter = dFilter
    this.droneGain = dGain

    if (this.noise) {
      const src = ctx.createBufferSource()
      src.buffer = this.noise
      src.loop = true

      const aFilter = ctx.createBiquadFilter()
      const aGain = ctx.createGain()

      if (element === 'air') {
        aFilter.type = 'bandpass'
        aFilter.frequency.setValueAtTime(880, now)
        aFilter.Q.setValueAtTime(1.5, now)
        aGain.gain.setValueAtTime(0.22, now)
      } else if (element === 'water') {
        aFilter.type = 'lowpass'
        aFilter.frequency.setValueAtTime(480, now)
        aFilter.Q.setValueAtTime(1.2, now)
        aGain.gain.setValueAtTime(0.16, now)
      } else {
        aFilter.type = 'lowpass'
        aFilter.frequency.setValueAtTime(320, now)
        aFilter.Q.setValueAtTime(0.9, now)
        aGain.gain.setValueAtTime(0.04, now)
      }

      src.connect(aFilter)
      aFilter.connect(aGain)
      aGain.connect(this.ambBus ?? this.loopBus)
      src.start(now)

      this.ambSrc = src
      this.ambFilter = aFilter
      this.ambGain = aGain
    }
  }

  private stepDurationSec(): number {
    const base =
      this.element === 'fire'
        ? 0.24
        : this.element === 'water'
          ? 0.42
          : this.element === 'air'
            ? 0.36
            : 0.48
    const factor = 1 - this.intensity * 0.28
    return Math.max(0.14, base * factor)
  }

  private tickScheduler(): void {
    if (!this.playing || !this.ctx || !this.loopBus) return
    if (this.ctx.state === 'suspended') return

    this.pruneVoices()

    const now = this.ctx.currentTime
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.02
    }

    const dur = this.stepDurationSec()
    let stepsQueued = 0
    while (this.nextStepTime < now + SCHEDULE_AHEAD_SEC && stepsQueued < 12) {
      this.emitStep(this.step, this.nextStepTime, dur)
      this.nextStepTime += dur
      this.step = (this.step + 1) % 32
      stepsQueued++
    }
  }

  private emitStep(stepIdx: number, when: number, stepDur: number): void {
    if (!this.loopBus) return

    if (this.element === 'earth') {
      if (stepIdx % 2 === 0) {
        this.spawnDrum(62, 42, when, 0.24, 0.36 + this.intensity * 0.14, this.loopBus)
      }
      if (this.intensity > 0.35 && stepIdx % 4 === 2) {
        this.spawnDrum(90, 54, when, 0.16, 0.18 * this.intensity, this.loopBus)
      }
      if (stepIdx % 8 === 0) {
        const note = stepIdx % 16 === 0 ? SCALE_HZ[0] : SCALE_HZ[3]
        this.spawnTone(note, when, stepDur * 3.5, 'triangle', 0.18, 420, this.loopBus)
      }
      return
    }

    if (this.element === 'fire') {
      const accent = stepIdx % 4 === 0 ? 1.25 : stepIdx % 2 === 0 ? 1.0 : 0.72
      const cutoff = 520 + this.intensity * 900 + (stepIdx % 4 === 0 ? 260 : 0)
      const pattern = [0, 3, 4, 5, 3, 6, 5, 4]
      const freq = SCALE_HZ[pattern[stepIdx % pattern.length]]
      this.spawnTone(freq, when, stepDur * 0.85, 'sawtooth', 0.22 * accent, cutoff, this.loopBus)

      if (this.intensity > 0.45 && stepIdx % 2 === 1) {
        this.spawnDrum(86, 48, when, 0.12, 0.14 * this.intensity, this.loopBus)
      }
      return
    }

    if (this.element === 'air') {
      if (stepIdx % 4 === 0) {
        const padRoots = [0, 2, 3, 1]
        const root = SCALE_HZ[padRoots[Math.floor(stepIdx / 4) % padRoots.length]]
        this.spawnTone(root, when, stepDur * 3.8, 'sine', 0.2, 920, this.loopBus)
      }
      if (stepIdx % 2 === 0 && (this.intensity > 0.2 || stepIdx % 4 === 2)) {
        const upper = SCALE_HZ[5 + (stepIdx % 4)]
        this.spawnTone(upper, when, stepDur * 1.4, 'triangle', 0.11, 1380, this.loopBus)
      }
      if (this.ambFilter) {
        const windCut = 740 + Math.sin(stepIdx * 0.45) * 300 + this.intensity * 620
        this.ambFilter.frequency.setTargetAtTime(Math.max(240, windCut), when, 0.08)
      }
      return
    }

    const arp = [0, 3, 5, 7, 5, 3, 4, 2]
    const freq = SCALE_HZ[arp[stepIdx % arp.length]]
    this.spawnTone(freq, when, stepDur * 1.65, 'sine', 0.22, 1080, this.loopBus)

    if (this.intensity > 0.3 && stepIdx % 2 === 0) {
      this.spawnTone(freq * 0.5, when, stepDur * 1.8, 'triangle', 0.12 * this.intensity, 580, this.loopBus)
    }

    if (this.ambFilter && this.ambGain) {
      const swell = 0.5 + 0.5 * Math.sin(stepIdx * 0.35)
      this.ambFilter.frequency.setTargetAtTime(340 + swell * 460 + this.intensity * 520, when, 0.12)
      this.ambGain.gain.setTargetAtTime(0.12 + swell * 0.12 + this.intensity * 0.12, when, 0.12)
    }
  }

  private spawnTone(
    freq: number,
    startTime: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    cutoff: number,
    dest: AudioNode,
  ): void {
    const ctx = this.ctx
    if (!ctx || this.voices.length >= MAX_SCHEDULED_VOICES) return

    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const env = ctx.createGain()

    osc.type = type
    osc.frequency.setValueAtTime(freq, startTime)

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoff, startTime)

    const atk = Math.min(0.03, dur * 0.25)
    const relStart = Math.max(startTime + atk, startTime + dur - 0.04)
    const endTime = startTime + dur + 0.02

    env.gain.setValueAtTime(0.0001, startTime)
    env.gain.linearRampToValueAtTime(Math.max(0.0002, peak), startTime + atk)
    env.gain.setValueAtTime(Math.max(0.0002, peak), relStart)
    env.gain.exponentialRampToValueAtTime(0.0001, endTime)

    osc.connect(filter)
    filter.connect(env)
    env.connect(dest)

    osc.start(startTime)
    osc.stop(endTime)

    this.voices.push({
      stopAt: endTime,
      dispose: () => {
        this.disposeChain(osc, filter, env)
      },
    })
  }

  private spawnDrum(
    startFreq: number,
    endFreq: number,
    startTime: number,
    dur: number,
    peak: number,
    dest: AudioNode,
  ): void {
    const ctx = this.ctx
    if (!ctx || this.voices.length >= MAX_SCHEDULED_VOICES) return

    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const endTime = startTime + dur + 0.02

    osc.type = 'sine'
    osc.frequency.setValueAtTime(startFreq, startTime)
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), startTime + dur)

    env.gain.setValueAtTime(0.0001, startTime)
    env.gain.linearRampToValueAtTime(peak, startTime + 0.012)
    env.gain.exponentialRampToValueAtTime(0.0001, endTime)

    osc.connect(env)
    env.connect(dest)

    osc.start(startTime)
    osc.stop(endTime)

    this.voices.push({
      stopAt: endTime,
      dispose: () => {
        this.disposeChain(osc, null, env)
      },
    })
  }

  private pruneVoices(): void {
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    const remaining: ScheduledVoice[] = []
    for (const v of this.voices) {
      if (v.stopAt <= now + 0.01) {
        v.dispose()
      } else {
        remaining.push(v)
      }
    }
    this.voices = remaining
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

    for (const v of this.voices) v.dispose()
    this.voices = []

    this.disposeChain(this.droneOsc, this.droneFilter, this.droneGain)
    this.droneOsc = null
    this.droneFilter = null
    this.droneGain = null

    this.disposeChain(this.ambSrc, this.ambFilter, this.ambGain)
    this.ambSrc = null
    this.ambFilter = null
    this.ambGain = null

    this.disconnectNode(this.loopBus)
    this.loopBus = null
    this.disconnectNode(this.ambBus)
    this.ambBus = null
  }

  private resetAll(ctx: AudioContext): void {
    this.cancelFadeTimer()
    this.stopImmediate()
    this.disconnectNode(this.stingerBus)
    this.stingerBus = null
    this.disconnectNode(this.master)
    this.master = null
    this.disconnectNode(this.ambMaster)
    this.ambMaster = null
    this.noise = null
    this.ctx = ctx
  }

  private disposeChain(
    source: AudioScheduledSourceNode | null,
    filter: BiquadFilterNode | null,
    gain: GainNode | null,
  ): void {
    if (source) {
      try {
        source.stop()
      } catch {
        // already stopped
      }
      this.disconnectNode(source)
    }
    this.disconnectNode(filter)
    this.disconnectNode(gain)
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
