import { MIX, falloff, hillBetween, muffled, pitchVary, type Ear, type Falloff, type MixGroup, type MixVolumes } from './mix.ts'
import { Mixer } from './mixer.ts'

const MUTE_KEY = 'eb_muted'
const MAX_VOICES = 8

// Where a sound happens in the world (metres). Sounds without one play centred at full level.
export interface SoundSpot {
  x: number
  y?: number
  z: number
}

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
  private mixer: Mixer | null = null
  private noise: AudioBuffer | null = null
  private voices = 0
  private tapBound = false
  private levels: MixVolumes = { masterVolume: 1, musicVolume: 0.7, sfxVolume: 1, ambienceVolume: 0.8, voiceVolume: 1 }
  private ear: Ear = { x: 0, y: 1.6, z: 0, yaw: 0 }
  private groundAt: ((x: number, z: number) => number) | null = null
  // The place and group of the sound being played right now (set by `play`, read by tone / burst).
  private spot: Falloff | null = null
  private group: MixGroup = 'effects'
  muted = false

  constructor() {
    this.muted = readMute()
  }

  getContext(): AudioContext | null {
    return this.ctx
  }

  getMixer(): Mixer | null {
    return this.mixer
  }

  // The mixer bus a group plugs into (music.ts uses 'music' and 'ambience').
  output(group: MixGroup): AudioNode | null {
    return this.mixer ? this.mixer.input(group) : null
  }

  getVolume(): number {
    return this.levels.sfxVolume
  }

  getLevels(): MixVolumes {
    return { ...this.levels }
  }

  // All five sliders (settings.ts). Mute still wins over every one of them.
  setLevels(levels: MixVolumes): void {
    this.levels = { ...levels }
    this.applyLevels()
  }

  private applyLevels(): void {
    this.mixer?.setLevels(this.levels, this.muted)
  }

  // Music and ambience dip under a big hit or finisher (strength 0..1).
  duck(strength = 1): void {
    this.mixer?.duck(strength)
  }

  // The listener: the camera's position and yaw (0 faces +Z). Called every frame.
  setListener(x: number, y: number, z: number, yaw: number): void {
    this.ear.x = x
    this.ear.y = y
    this.ear.z = z
    this.ear.yaw = yaw
  }

  // Ground height, so a hill or ridge between the listener and a sound muffles it.
  setGround(groundAt: (x: number, z: number) => number): void {
    this.groundAt = groundAt
  }

  // Runs one sound's tones / bursts with the falloff of `at` and the bus of `group`.
  private play(at: SoundSpot | undefined, group: MixGroup, body: () => void): void {
    if (!this.ctx || this.muted) return
    let f: Falloff | null = null
    if (at) {
      const y = at.y ?? this.ear.y - 1
      f = falloff(this.ear, at.x, y, at.z)
      if (f.gain < MIX.falloff.cull) return
      if (this.groundAt && hillBetween(this.ear, at.x, y + 0.8, at.z, this.groundAt)) f = muffled(f)
    }
    this.spot = f
    this.group = group
    body()
    this.spot = null
    this.group = 'effects'
  }

  // Connects one voice's last node through the current falloff (low-pass, pan) into its bus.
  private route(node: AudioNode, amp: GainNode, gain: number, t: number): void {
    const ctx = this.ctx!
    const bus = this.mixer ? this.mixer.input(this.group) : ctx.destination
    const f = this.spot
    amp.gain.setValueAtTime(gain * (f ? f.gain : 1), t)
    if (!f) {
      node.connect(amp)
      amp.connect(bus)
      return
    }
    let tail: AudioNode = node
    if (f.lowpass < 16000) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(f.lowpass, t)
      lp.Q.value = 0.5
      tail.connect(lp)
      tail = lp
    }
    tail.connect(amp)
    if (Math.abs(f.pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner()
      pan.pan.setValueAtTime(f.pan, t)
      amp.connect(pan)
      pan.connect(bus)
    } else {
      amp.connect(bus)
    }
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
    if (this.ctx && !this.mixer) {
      this.mixer = new Mixer(this.ctx)
      this.applyLevels()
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
    this.applyLevels()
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
    const vary = pitchVary(Math.random())
    osc.type = type
    osc.frequency.setValueAtTime(freq * vary, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, (freq + slide) * vary), t + dur)
    this.route(osc, amp, gain, t)
    amp.gain.exponentialRampToValueAtTime(0.0008, t + dur)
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
    filter.frequency.value = freq * pitchVary(Math.random())
    filter.Q.value = 0.7
    src.playbackRate.value = pitchVary(Math.random())
    const amp = this.ctx.createGain()
    src.connect(filter)
    this.route(filter, amp, gain, t)
    amp.gain.exponentialRampToValueAtTime(0.0008, t + dur)
    src.start(t)
    src.stop(t + dur)
    this.release(dur)
  }

  // World sounds: pass where it happened (`at`) for distance, pan and hill muffling; omit for "right here".

  swing(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.12, 0.05, 900))
  }

  jump(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.08, 0.03, 1500))
  }

  dodge(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.2, 0.045, 520))
  }

  block(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.tone(340, 0.07, 'square', 0.03, -140)
      this.burst(0.05, 0.03, 2400)
    })
  }

  parry(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.tone(1250, 0.22, 'triangle', 0.05, -380)
      this.tone(1880, 0.12, 'sine', 0.025, -200)
    })
  }

  land(heavy: boolean, at?: SoundSpot): void {
    this.play(at, 'effects', () => this.tone(heavy ? 70 : 110, heavy ? 0.16 : 0.08, 'sine', heavy ? 0.07 : 0.035, -40))
  }

  hit(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.tone(160, 0.09, 'square', 0.03, -80))
  }

  burn(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.08, 0.02, 1800))
  }

  core(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.tone(240, 0.18, 'sine', 0.04, -60))
  }

  shatter(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.tone(180, 0.4, 'sawtooth', 0.04, -120)
      this.burst(0.3, 0.05, 400)
    })
  }

  bulwark(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.tone(90, 0.16, 'square', 0.035, -30)
      this.burst(0.14, 0.04, 220)
    })
  }

  cinderBurst(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.tone(280, 0.14, 'sawtooth', 0.03, 220)
      this.burst(0.18, 0.045, 1400)
    })
  }

  gale(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.burst(0.22, 0.04, 1600)
      this.tone(740, 0.18, 'sine', 0.02, -400)
    })
  }

  undertow(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      this.tone(110, 0.28, 'sine', 0.035, -40)
      this.burst(0.2, 0.03, 280)
    })
  }

  // Interface sounds: always centred, on the ui bus (above the fight in the mix).

  place(): void {
    this.play(undefined, 'ui', () => this.tone(320, 0.08, 'triangle', 0.03, 80))
  }

  deny(): void {
    this.play(undefined, 'ui', () => this.tone(140, 0.12, 'square', 0.02))
  }

  summon(): void {
    this.play(undefined, 'ui', () => this.tone(420, 0.1, 'triangle', 0.03, 140))
  }

  ui(): void {
    this.play(undefined, 'ui', () => this.tone(560, 0.06, 'sine', 0.025, 80))
  }

  victory(): void {
    this.play(undefined, 'ui', () => {
      this.tone(392, 0.16, 'triangle', 0.04)
      this.tone(494, 0.16, 'triangle', 0.04)
      this.tone(587, 0.28, 'triangle', 0.045)
    })
  }

  defeat(): void {
    this.play(undefined, 'ui', () => {
      this.tone(220, 0.3, 'sine', 0.04, -80)
      this.tone(146, 0.4, 'sine', 0.035, -40)
    })
  }

  // A short loud test burst for checks (the limiter must hold it under clipping).
  testBlast(count = 24): void {
    this.play(undefined, 'effects', () => {
      const saved = this.voices
      this.voices = 0
      for (let i = 0; i < count; i++) {
        this.voices = 0
        this.tone(80 + i * 37, 0.5, 'square', 0.9)
      }
      this.voices = saved
    })
  }
}
