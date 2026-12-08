import { SWORD, impactLayers, whooshFor, type Impact } from './combat-sfx.ts'
import { FOOT, type FootSound, type Surface } from './footsteps.ts'
import type { StrikeKind } from './rig.ts'
import { MIX, falloff, hillBetween, muffled, pitchVary, type Ear, type Falloff, type MixGroup, type MixVolumes } from './mix.ts'
import { Mixer } from './mixer.ts'

const MUTE_KEY = 'eb_muted'
const MAX_VOICES = 24

// Noise-burst options: filter shape, start delay (s) and fade-in (s).
interface BurstOpts {
  type?: BiquadFilterType
  q?: number
  delay?: number
  attack?: number
  sweep?: number // the filter's pitch at the end, as a multiple of the start (a rising or falling swish)
}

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
  // Footstep voices have their own smaller budget so a crowd never starves the fight's sounds.
  private footVoices = 0
  private footMode = false
  // How many of each sound were asked for (test hook mixInfo().sounds).
  readonly tally: Record<string, number> = {}
  private tapBound = false
  private levels: MixVolumes = { masterVolume: 1, musicVolume: 0.7, sfxVolume: 1, ambienceVolume: 0.8, voiceVolume: 1 }
  private ear: Ear = { x: 0, y: 1.6, z: 0, yaw: 0 }
  private groundAt: ((x: number, z: number) => number) | null = null
  // The place and group of the sound being played right now (set by `play`, read by tone / burst).
  private spot: Falloff | null = null
  private group: MixGroup = 'effects'
  // Share of the next voices sent to the mixer's reverb tail (MASTER_PLAN 4.3).
  private wet = 0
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
  private route(node: AudioNode, amp: GainNode, gain: number, t: number, attack = 0): void {
    const ctx = this.ctx!
    const bus = this.mixer ? this.mixer.input(this.group) : ctx.destination
    const f = this.spot
    const g = gain * (f ? f.gain : 1)
    if (attack > 0) {
      amp.gain.setValueAtTime(0.0001, t)
      amp.gain.linearRampToValueAtTime(g, t + attack)
    } else {
      amp.gain.setValueAtTime(g, t)
    }
    if (!f) {
      node.connect(amp)
      amp.connect(bus)
      this.sendWet(amp, t)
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
    this.sendWet(amp, t)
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

  private sendWet(amp: GainNode, t: number): void {
    if (this.wet <= 0 || !this.mixer || !this.ctx) return
    const send = this.ctx.createGain()
    send.gain.setValueAtTime(this.wet, t)
    amp.connect(send)
    send.connect(this.mixer.reverbInput())
  }

  private acquire(): boolean {
    if (this.voices >= MAX_VOICES) return false
    if (this.footMode && this.footVoices >= FOOT.maxVoices) return false
    this.voices++
    if (this.footMode) this.footVoices++
    return true
  }

  private release(after: number): void {
    const ms = Math.max(0, after) * 1000 + 30
    const foot = this.footMode
    window.setTimeout(() => {
      this.voices = Math.max(0, this.voices - 1)
      if (foot) this.footVoices = Math.max(0, this.footVoices - 1)
    }, ms)
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slide = 0, delay = 0): void {
    if (!this.ctx || this.muted || !this.acquire()) return
    const t = this.ctx.currentTime + delay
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
    this.release(delay + dur + 0.02)
  }

  private burst(dur: number, gain: number, freq: number, o: BurstOpts = {}): void {
    if (!this.ctx || !this.noise || this.muted || !this.acquire()) return
    const delay = o.delay ?? 0
    const attack = o.attack ?? 0
    const t = this.ctx.currentTime + delay
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = o.type ?? 'bandpass'
    const f0 = freq * pitchVary(Math.random())
    filter.frequency.setValueAtTime(f0, t)
    if (o.sweep) filter.frequency.exponentialRampToValueAtTime(Math.max(30, f0 * o.sweep), t + attack + dur)
    filter.Q.value = o.q ?? 0.7
    src.playbackRate.value = pitchVary(Math.random())
    const amp = this.ctx.createGain()
    src.connect(filter)
    this.route(filter, amp, gain, t, attack)
    amp.gain.exponentialRampToValueAtTime(0.0008, t + attack + dur)
    // start somewhere different in the noise each time, so no two bursts are the same grain
    src.start(t, Math.random() * 0.2)
    src.stop(t + attack + dur)
    this.release(delay + attack + dur)
  }

  private count(key: string): void {
    this.tally[key] = (this.tally[key] ?? 0) + 1
  }

  // --- Footsteps, armour and cloth (MASTER_PLAN 4.2) ---

  // The ground layer of one step on each surface: a filtered noise scuff plus a low body thump.
  private ground(surface: Surface, k: number, wet: boolean): void {
    switch (surface) {
      case 'grass': // a soft, airy rustle of blades over a muffled thump
        this.burst(0.12, 0.05 * k, 2600, { type: 'highpass', q: 0.5, attack: 0.015 })
        this.tone(85, 0.06, 'sine', 0.022 * k, -25)
        break
      case 'dirt': // packed earth: dull and low, no highs at all
        this.burst(0.08, 0.09 * k, 700, { type: 'lowpass', q: 0.8 })
        this.tone(68, 0.08, 'sine', 0.04 * k, -20)
        break
      case 'stone': // a short, bright heel tick with a faint ring
        this.burst(0.025, 0.06 * k, 3200, { type: 'highpass', q: 0.7 })
        this.tone(1900, 0.035, 'triangle', 0.006 * k, -300)
        this.tone(130, 0.04, 'triangle', 0.018 * k, -30)
        break
      case 'wood': // a hollow deck knock: a low resonant boom and a dry tap
        this.tone(185, 0.12, 'triangle', 0.045 * k, -45)
        this.tone(370, 0.05, 'sine', 0.012 * k, -60)
        this.burst(0.02, 0.025 * k, 1500, { q: 1.2 })
        break
      case 'water': // a splash: a long mid wash, then a bright spray falling back
        this.burst(0.22, 0.06 * k, 850, { q: 0.9, attack: 0.02 })
        this.burst(0.12, 0.028 * k, 4200, { q: 1.2, delay: 0.04, attack: 0.01 })
        break
      case 'lavaRock': // gravel crunch: quick grainy bursts in the mid range
        this.burst(0.04, 0.075 * k, 1800, { q: 2.2 })
        this.burst(0.045, 0.065 * k, 1250, { q: 2.2, delay: 0.018 })
        this.burst(0.035, 0.05 * k, 2200, { q: 2.2, delay: 0.04 })
        break
    }
    if (wet && surface !== 'water') this.burst(0.06, 0.02 * k, 1600, { q: 3, delay: 0.01 }) // a wet squelch in the rain
  }

  // Lamellar plates and cords: a few high metallic chinks.
  private armourRattle(k: number): void {
    this.burst(0.05, 0.022 * k, 4600, { q: 9 })
    if (k > 0.5) this.burst(0.04, 0.016 * k, 3500, { q: 9, delay: 0.03 + Math.random() * 0.02 })
  }

  // The robe and hakama: a soft swish that swells in and out.
  private clothSwish(k: number): void {
    this.burst(0.14, 0.03 * k, 1100, { q: 0.8, attack: 0.05 })
  }

  // One footstep, landing or roll (footsteps.ts footSound says how loud each layer is).
  footstep(fs: FootSound, at?: SoundSpot): void {
    this.count(`step:${fs.surface}/${fs.pace}${at ? '' : '/me'}`)
    this.footMode = true
    this.play(at, 'effects', () => {
      if (fs.step > 0) this.ground(fs.surface, fs.step, fs.wet)
      if (fs.armour > 0.05) this.armourRattle(fs.armour)
      if (fs.cloth > 0.05) this.clothSwish(fs.cloth)
    })
    this.footMode = false
  }

  // World sounds: pass where it happened (`at`) for distance, pan and hill muffling; omit for "right here".

  // A plain swing (bots): a mid-speed diagonal cut.
  swing(at?: SoundSpot): void {
    this.cut('diagonal', 0.22, at)
  }

  // --- Sword and combat (MASTER_PLAN 4.3) ---

  // The swish of one cut: pitch rises with blade speed and sweeps up into the strike (combat-sfx.ts).
  cut(kind: StrikeKind, hitAt: number, at?: SoundSpot): void {
    this.count(`cut:${kind}${at ? '' : '/me'}`)
    const w = whooshFor(kind, hitAt)
    this.play(at, 'effects', () => {
      const swell = w.dur * 0.55
      this.burst(w.dur - swell, w.gain, w.freq, { q: 1.4, attack: swell, sweep: w.sweep })
      // the edge: a thin high hiss riding on top
      this.burst(w.dur * 0.6, w.gain * 0.35, w.freq * 3.2, { q: 2.5, attack: swell * 0.9, sweep: w.sweep })
      if (w.heavy) this.burst(w.dur * 0.9, w.gain * 0.9, 260, { type: 'lowpass', q: 0.7, attack: swell })
    })
  }

  // A sword hit on a fighter. clean: thump (plus a clank on an armoured captain); blocked: a clang;
  // parried: a bright ring with a short reverb tail. Plays at once, on the same frame as the hit-stop.
  impact(kind: Impact, armoured: boolean, heavy: boolean, at?: SoundSpot): void {
    this.count(`hit:${kind}${kind === 'clean' ? (armoured ? '/armour' : '/cloth') : ''}${at ? '' : '/me'}`)
    const L = impactLayers(kind, armoured, heavy)
    this.play(at, 'effects', () => {
      if (L.body > 0) {
        this.tone(heavy ? 92 : 115, heavy ? 0.13 : 0.09, 'sine', 0.06 * L.body, -55)
        this.burst(0.06, 0.06 * L.body, 900, { type: 'lowpass', q: 0.8 })
      }
      this.wet = L.reverb
      if (L.metal > 0) {
        this.burst(0.03, 0.055 * L.metal, 2600, { type: 'highpass', q: 0.7 })
        this.tone(1240, 0.12, 'triangle', 0.014 * L.metal, -40)
        this.tone(1870, 0.1, 'triangle', 0.011 * L.metal, -60)
        this.tone(2710, 0.08, 'sine', 0.009 * L.metal)
      }
      if (L.ring > 0) {
        const p = SWORD.ringPartials
        for (let i = 0; i < p.length; i++) {
          this.tone(p[i], SWORD.ringDecay * (1 - i * 0.18), 'sine', (0.022 / (1 + i * 0.6)) * L.ring)
        }
      }
      this.wet = 0
    })
  }

  // A finisher landing: a heavy, very low thud you feel more than hear.
  finisher(strength = 1, at?: SoundSpot): void {
    this.count('finisher')
    const k = Math.min(1.3, Math.max(0.4, strength))
    this.play(at, 'effects', () => {
      this.tone(SWORD.thudHz, 0.38, 'sine', 0.06 * k, -SWORD.thudDrop)
      this.tone(SWORD.thudHz * 0.66, 0.45, 'sine', 0.035 * k, -12)
      this.burst(0.3, 0.045 * k, 220, { type: 'lowpass', q: 0.7 })
      this.burst(0.12, 0.03 * k, 1200, { q: 0.8, delay: 0.01 })
    })
  }

  // Drawing the katana: a rising scrape along the scabbard mouth, then the blade rings free.
  drawSword(at?: SoundSpot): void {
    this.count('draw')
    this.play(at, 'effects', () => {
      this.burst(0.22, 0.022, 3200, { type: 'highpass', q: 0.8, attack: 0.12, sweep: 1.7 })
      this.burst(0.25, 0.012, 6000, { q: 3, attack: 0.1, sweep: 1.3 })
      this.wet = 0.3
      const p = SWORD.ringPartials
      for (let i = 0; i < p.length; i++) this.tone(p[i] * 0.8, 0.8 * (1 - i * 0.15), 'sine', 0.012 / (1 + i * 0.5), 0, 0.31)
      this.wet = 0
    })
  }

  jump(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.08, 0.03, 1500))
  }

  dodge(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.2, 0.045, 520))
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
