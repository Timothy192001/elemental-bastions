const MUTE_KEY = 'eb_muted'
const MAX_VOICES = 8

function readMute(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function writeMute(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    /* private mode or blocked storage */
  }
}

export class AudioBus {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private voices = 0
  private tapBound = false
  private volume = 1
  muted = false

  constructor() {
    this.muted = readMute()
  }

  getContext(): AudioContext | null {
    return this.ctx
  }

  getVolume(): number {
    return this.volume
  }

  setVolume(volume: number): void {
    const next = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1))
    this.volume = next
    this.applyMasterGain()
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.master) return
    const now = this.ctx.currentTime
    const target = this.muted ? 0.0001 : this.volume
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.value = target
    this.master.gain.setValueAtTime(target, now)
  }

  unlock(): void {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    if (!this.ctx) {
      const ctx = new AC()
      this.ctx = ctx
      const samples = ctx.sampleRate * 0.4
      const buffer = ctx.createBuffer(1, samples, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < samples; i++) data[i] = Math.random() * 2 - 1
      this.noise = buffer
    }
    if (this.ctx && !this.master) {
      const master = this.ctx.createGain()
      master.gain.setValueAtTime(this.muted ? 0.0001 : this.volume, this.ctx.currentTime)
      master.connect(this.ctx.destination)
      this.master = master
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  bindFirstTapUnlock(): void {
    if (this.tapBound || typeof window === 'undefined') return
    this.tapBound = true
    const once = () => {
      this.unlock()
      window.removeEventListener('pointerdown', once)
      window.removeEventListener('touchstart', once)
      window.removeEventListener('click', once)
      window.removeEventListener('keydown', once)
    }
    window.addEventListener('pointerdown', once)
    window.addEventListener('touchstart', once, { passive: true })
    window.addEventListener('click', once)
    window.addEventListener('keydown', once)
  }

  toggle(): boolean {
    this.muted = !this.muted
    writeMute(this.muted)
    this.applyMasterGain()
    return this.muted
  }

  private acquire(): boolean {
    if (this.voices >= MAX_VOICES) return false
    this.voices++
    return true
  }

  private release(after: number): void {
    const ms = Math.max(0, after) * 1000 + 30
    window.setTimeout(() => {
      this.voices = Math.max(0, this.voices - 1)
    }, ms)
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slide = 0): void {
    if (!this.ctx || this.muted || !this.acquire()) return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const amp = this.ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur)
    amp.gain.setValueAtTime(gain, t)
    amp.gain.exponentialRampToValueAtTime(0.0008, t + dur)
    osc.connect(amp)
    amp.connect(this.master ?? this.ctx.destination)
    osc.start(t)
    osc.stop(t + dur + 0.02)
    this.release(dur + 0.02)
  }

  private burst(dur: number, gain: number, freq: number): void {
    if (!this.ctx || !this.noise || this.muted || !this.acquire()) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = freq
    filter.Q.value = 0.7
    const amp = this.ctx.createGain()
    amp.gain.setValueAtTime(gain, t)
    amp.gain.exponentialRampToValueAtTime(0.0008, t + dur)
    src.connect(filter)
    filter.connect(amp)
    amp.connect(this.master ?? this.ctx.destination)
    src.start(t)
    src.stop(t + dur)
    this.release(dur)
  }

  swing(): void {
    this.burst(0.12, 0.05, 900)
  }

  jump(): void {
    this.burst(0.08, 0.03, 1500)
  }

  dodge(): void {
    this.burst(0.2, 0.045, 520)
  }

  block(): void {
    this.tone(340, 0.07, 'square', 0.03, -140)
    this.burst(0.05, 0.03, 2400)
  }

  parry(): void {
    this.tone(1250, 0.22, 'triangle', 0.05, -380)
    this.tone(1880, 0.12, 'sine', 0.025, -200)
  }

  land(heavy: boolean): void {
    this.tone(heavy ? 70 : 110, heavy ? 0.16 : 0.08, 'sine', heavy ? 0.07 : 0.035, -40)
  }

  hit(): void {
    this.tone(160, 0.09, 'square', 0.03, -80)
  }

  burn(): void {
    this.burst(0.08, 0.02, 1800)
  }

  core(): void {
    this.tone(240, 0.18, 'sine', 0.04, -60)
  }

  shatter(): void {
    this.tone(180, 0.4, 'sawtooth', 0.04, -120)
    this.burst(0.3, 0.05, 400)
  }

  place(): void {
    this.tone(320, 0.08, 'triangle', 0.03, 80)
  }

  deny(): void {
    this.tone(140, 0.12, 'square', 0.02)
  }

  summon(): void {
    this.tone(420, 0.1, 'triangle', 0.03, 140)
  }

  ui(): void {
    this.tone(560, 0.06, 'sine', 0.025, 80)
  }

  victory(): void {
    this.tone(392, 0.16, 'triangle', 0.04)
    this.tone(494, 0.16, 'triangle', 0.04)
    this.tone(587, 0.28, 'triangle', 0.045)
  }

  defeat(): void {
    this.tone(220, 0.3, 'sine', 0.04, -80)
    this.tone(146, 0.4, 'sine', 0.035, -40)
  }

  bulwark(): void {
    this.tone(90, 0.16, 'square', 0.035, -30)
    this.burst(0.14, 0.04, 220)
  }

  cinderBurst(): void {
    this.tone(280, 0.14, 'sawtooth', 0.03, 220)
    this.burst(0.18, 0.045, 1400)
  }

  gale(): void {
    this.burst(0.22, 0.04, 1600)
    this.tone(740, 0.18, 'sine', 0.02, -400)
  }

  undertow(): void {
    this.tone(110, 0.28, 'sine', 0.035, -40)
    this.burst(0.2, 0.03, 280)
  }
}
