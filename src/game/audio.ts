import { CombatAudio, type PlayOptions, type WhipDir } from '../audio/combat-audio.ts'
import { BED, BLOCK_SOUND, BOOST_SOUND, BREAK_SOUND, CUE_BED, FINISH_SOUND, FLIP_SOUND, PARRY_SOUND, WITH_SOUND } from '../audio/combat-events.ts'
import { COMBAT_SOUNDS, isCombatSound, type CombatSound } from '../audio/combat-sounds.ts'
import { FightSound } from '../audio/fight-sound.ts'
import { unlockOnGesture, wake } from '../audio/unlock.ts'
import { SIEGE_SFX, siegeScale, type SiegeCue } from './siege-sfx.ts'
import { SWORD, impactLayers, whooshFor, type Impact } from './combat-sfx.ts'
import type { Cue, CueAt, FlightLoop } from './element-sfx.ts'
import { FOOT, type FootSound, type Surface } from './footsteps.ts'
import type { StrikeKind } from './rig.ts'
import { MIX, falloff, hillBetween, muffled, pitchVary, type Ear, type Falloff, type MixGroup, type MixVolumes } from './mix.ts'
import { Mixer } from './mixer.ts'
import type { ElementId } from './elements.ts'
import { VOICE, barkSound, bedLevel, gruntSound, type BattleBed, type BattleEvent, type GruntKind, type Speaker, type VoiceLine, type VoiceSound } from './voice-lines.ts'
import { BANK, CHARGE_LAYERS, CUE_LAYERS, GUARD_LAYERS, LOAD_ORDER, SOUND_FILES, cueScale, pickVariant, soundPath, spreadRate, stepKey, type Layer, type SoundKey } from './sound-bank.ts'

const MUTE_KEY = 'eb_muted'
const MAX_VOICES = 24
/** Distant sounds that may start in one 1/30 s (smoothness pass); fewer on a phone. */
const SPOT_BURST = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 4 : 8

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
  // The player's flight sound, looping while the flight lasts (MASTER_PLAN 4.4).
  private loop: { kind: FlightLoop; nodes: AudioNode[]; src: AudioScheduledSourceNode[]; gain: GainNode } | null = null
  muted = false
  /** the synthesized combat sound pack (src/audio), played through this mixer's effects bus */
  readonly combat = new CombatAudio()
  /** the fight's drums, motifs and element beds, by how hot the fight is */
  readonly fight = new FightSound()
  // Recorded sounds (sound-bank.ts): loaded after the first tap, by key; the last variation played per key.
  private buffers = new Map<SoundKey, AudioBuffer[]>()
  private lastPick = new Map<SoundKey, number>()
  private loading = false
  /** recordings loaded / asked for, and recordings played (test hook) */
  readonly recorded = { loaded: 0, wanted: 0, played: 0, failed: 0 }
  /** the last battle bed given (sound plan Step 5) */
  bed: BattleBed = { near: 0, far: 0 }
  private bedLoop: { src: AudioBufferSourceNode; lp: BiquadFilterNode; amp: GainNode } | null = null
  // when each voice now sounding ends, and each speaker's (by seed)
  private voiceEnds: number[] = []
  private speaking = new Map<number, number>()
  // the length in seconds of the last recording `sample` started
  private lastLen = 0

  constructor() {
    this.muted = readMute()
    this.combat.setMuted(this.muted)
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
  private burstAt = 0
  private burstN = 0

  private play(at: SoundSpot | undefined, group: MixGroup, body: () => void): void {
    if (!this.ctx || this.muted) return
    let f: Falloff | null = null
    if (at) {
      const y = at.y ?? this.ear.y - 1
      f = falloff(this.ear, at.x, y, at.z)
      if (f.gain < MIX.falloff.cull) return
      // smoothness pass: a big fight started dozens of distant sounds in one frame, each a handful of new
      // Web Audio nodes (a stutter on phones). Only a few start in each 1/30 s; past that, only close ones.
      const now = performance.now()
      if (now - this.burstAt > 33) {
        this.burstAt = now
        this.burstN = 0
      }
      if (this.burstN >= SPOT_BURST && f.gain < 0.6) return
      this.burstN++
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
      this.combat.attach(this.ctx, this.mixer.input('effects'), this.mixer.reverbInput())
      this.fight.attach(this.ctx, this.mixer.input('music'), this.mixer.input('ambience'))
      this.applyLevels()
    }
    this.loadRecordings()
    wake(this.ctx)
  }

  bindFirstTapUnlock(): void {
    if (this.tapBound || typeof window === 'undefined') return
    this.tapBound = true
    // Every gesture until the sound runs, and again after a call or a locked screen took it away: iPhone Safari does
    // not accept the start of a touch, so listening for one gesture only could leave the game silent.
    const open = (): AudioContext | null => {
      if (!this.ctx) this.unlock()
      return this.ctx
    }
    unlockOnGesture(window, open, () => this.ctx)
  }

  toggle(): boolean {
    this.muted = !this.muted
    writeMute(this.muted)
    this.combat.setMuted(this.muted)
    this.applyLevels()
    return this.muted
  }

  // One sound of the combat pack at the place `play` is set to. False until it has been made (a second or so after the
  // first tap), so the caller can fall back on its older layers.
  private pack(id: CombatSound, o: PlayOptions = {}): boolean {
    return this.combat.play(id, { ...o, place: this.spot })
  }

  /** A blow caught on an element guard: the element answers, or throws it back (the clang is `impact`'s). */
  blockElement(el: ElementId, at?: SoundSpot, parried = false): void {
    this.count(`${parried ? 'parry' : 'block'}:${el}`)
    this.play(at, 'effects', () => void this.pack((parried ? PARRY_SOUND : BLOCK_SOUND)[el], { wet: parried ? 0.3 : 0 }))
  }

  /** A guard gives way: it cracks, and goes to pieces as its element does. */
  guardBreak(el: ElementId, at?: SoundSpot): void {
    this.count(`break:${el}${at ? '' : '/me'}`)
    if (!at) this.fight.heard('big')
    this.play(at, 'effects', () => {
      if (!this.pack('guard-break', { wet: 0.25 })) this.burst(0.2, 0.06, 700)
      this.pack(BREAK_SOUND[el], { size: 0.8, gain: 0.6, delay: 0.05 })
    })
  }

  /** The second jump: the element throws the player upward. */
  boost(el: ElementId): void {
    this.count(`boost:${el}`)
    this.play(undefined, 'effects', () => {
      if (!this.pack(BOOST_SOUND[el])) this.burst(0.08, 0.03, 1500)
    })
  }

  /** The third: a somersault, a whip of air (and of their element) that goes the way the body does. */
  flip(dir: WhipDir, el: ElementId): void {
    this.count(`flip:${dir}`)
    this.play(undefined, 'effects', () => {
      if (!this.pack('flip-whip', { whip: dir })) this.burst(0.08, 0.03, 1500)
      this.pack(FLIP_SOUND[el], { whip: dir })
    })
  }

  /** The fifth blow of a chain: the element's own full stop, over the blow. */
  comboFinish(el: ElementId, at?: SoundSpot): void {
    this.count(`finish:${el}${at ? '' : '/me'}`)
    if (!at) this.fight.heard('big')
    this.play(at, 'effects', () => void this.pack(FINISH_SOUND[el], { wet: 0.2 }))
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

  // Fetches and decodes every recording, the fight's first, a few at a time (never blocks the game).
  private loadRecordings(): void {
    const ctx = this.ctx
    if (!ctx || this.loading || typeof fetch !== 'function') return
    this.loading = true
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'
    const jobs: { key: SoundKey; i: number }[] = []
    for (const key of LOAD_ORDER) for (let i = 0; i < SOUND_FILES[key]; i++) jobs.push({ key, i })
    this.recorded.wanted = jobs.length
    const decode = (data: ArrayBuffer): Promise<AudioBuffer> =>
      new Promise((ok, fail) => {
        // the callback form too: older Safari has no promise from decodeAudioData
        const p = ctx.decodeAudioData(data, ok, fail) as Promise<AudioBuffer> | undefined
        if (p && typeof p.then === 'function') p.then(ok, fail)
      })
    const one = async (job: { key: SoundKey; i: number }): Promise<void> => {
      try {
        const res = await fetch(base + soundPath(job.key, job.i))
        if (!res.ok) throw new Error(String(res.status))
        const buf = await decode(await res.arrayBuffer())
        // kept at its own index (a spoken order's voice is its variation number); holes until loaded
        const list = this.buffers.get(job.key) ?? []
        list[job.i] = buf
        this.buffers.set(job.key, list)
        this.recorded.loaded++
      } catch {
        this.recorded.failed++
      }
    }
    let next = 0
    const lane = async (): Promise<void> => {
      while (next < jobs.length) await one(jobs[next++])
    }
    for (let i = 0; i < 4; i++) void lane()
  }

  /** One recording at a place (or here), e.g. the Lightning's crack or the Healing Water's shimmer. */
  recording(key: SoundKey, gain = 0.2, at?: SoundSpot, rate = 1, delay = 0): void {
    this.count(`rec:${key}${at ? '' : '/me'}`)
    this.play(at, 'effects', () => void this.sample(key, gain, rate, delay))
  }

  // ── Voices in battle (sound plan Step 4; contract in voice-lines.ts). Chat A's barks.ts decides who
  // shouts what; these play it, on the Voices bus, at most VOICE.most at once, one sound per speaker.

  /** A fighter shouts a line. False when nothing was played (not loaded yet, too far, too many voices,
   *  that speaker still shouting), so the caller may try someone else. */
  bark(line: VoiceLine, who: Speaker, at?: SoundSpot): boolean {
    this.count(`bark:${line}:${who.kind}`)
    const v = barkSound(line, who)
    return v ? this.voice(v, who, at) : false
  }

  /** A wordless body sound: the effort of a strike, a cry of pain, a death cry, a winded breath.
   *  `weight` 0..1 (a light jab to a finisher, a scratch to a killing blow). */
  grunt(kind: GruntKind, weight: number, who: Speaker, at?: SoundSpot): boolean {
    this.count(`grunt:${kind}`)
    const v = gruntSound(kind, weight, who)
    return v ? this.voice(v, who, at, kind === 'cry') : false
  }

  /** The battle's crowd bed, once a frame: how many fight near the listener and further off. */
  battleBed(bed: BattleBed): void {
    this.bed = bed
    const ctx = this.ctx
    if (!ctx) return
    const lv = bedLevel(bed)
    if (!this.bedLoop) {
      if (lv.gain <= 0.001 || !this.hasRecording('crowd-loop') || !this.mixer) return
      const src = ctx.createBufferSource()
      src.buffer = this.buffers.get('crowd-loop')![0]
      src.loop = true
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.Q.value = 0.5
      const amp = ctx.createGain()
      amp.gain.value = 0
      src.connect(lp)
      lp.connect(amp)
      amp.connect(this.mixer.input('ambience'))
      src.start(ctx.currentTime, Math.random() * src.buffer.duration * 0.9)
      this.bedLoop = { src, lp, amp }
    }
    const t = ctx.currentTime
    const ease = VOICE.bed.ease
    this.bedLoop.amp.gain.setTargetAtTime(this.muted ? 0 : lv.gain, t, ease / 3)
    this.bedLoop.lp.frequency.setTargetAtTime(lv.lowpass, t, ease / 3)
  }

  /** A one-off the whole field hears: a horn, war drums, a cheer, a groan, a volley of arrows. */
  event(kind: BattleEvent, at?: SoundSpot): void {
    this.count(`event:${kind}`)
    switch (kind) {
      case 'horn':
        return this.play(at, 'effects', () => void this.sample('horn', 0.34))
      case 'conch':
        return this.play(at, 'effects', () => void this.sample('horn', 0.3, 0.8))
      case 'drums':
        return this.play(at, 'music', () => void this.sample('drums', 0.5))
      case 'cheer':
        return this.play(at, 'voice', () => void this.sample('crowd', 0.3, 1.04))
      case 'groan':
        return this.play(at, 'voice', () => void this.sample('crowd', 0.24, 0.82, 0, 1400))
      case 'volley':
        return this.play(at, 'effects', () => {
          for (let i = 0; i < 5; i++) this.sample('swish', 0.07, 1.25 + i * 0.05, i * 0.045 + Math.random() * 0.03)
        })
      case 'bell':
        return this.gong()
    }
  }

  // Plays a voice sound for a speaker on the Voices bus, inside the voice budget.
  private voice(v: VoiceSound, who: Speaker, at: SoundSpot | undefined, always = false): boolean {
    if (!this.ctx || this.muted || !this.hasRecording(v.key)) return false
    const now = this.ctx.currentTime
    this.voiceEnds = this.voiceEnds.filter((e) => e > now)
    const mine = !at
    if (!mine && !always && this.voiceEnds.length >= VOICE.most) return false
    const busy = this.speaking.get(who.seed)
    if (busy !== undefined && busy > now && !always) return false
    let played = false
    this.play(at, 'voice', () => {
      played = this.sample(v.key, v.gain, v.rate, 0, v.lowpass, v.pick ?? -1)
    })
    if (!played) return false
    const len = this.lastLen
    this.voiceEnds.push(now + len)
    this.speaking.set(who.seed, now + len)
    if (this.speaking.size > 200) for (const [k, e] of this.speaking) if (e <= now) this.speaking.delete(k)
    return true
  }

  /** Has `key` any recording loaded? */
  hasRecording(key: SoundKey): boolean {
    return (this.buffers.get(key)?.length ?? 0) > 0
  }

  // Plays one recording of `key` through the current place's falloff (call inside `play`). Returns false
  // when none is loaded, so the caller plays its synthesized version instead.
  private sample(key: SoundKey, gain: number, rate = 1, delay = 0, lowpass = 0, pick = -1): boolean {
    const all = this.buffers.get(key)
    const list = all ? all.filter((b) => b) : null
    if (!this.ctx || this.muted || !list || list.length === 0) return false
    if (!this.acquire()) return true
    let buf = pick >= 0 ? all![pick] : undefined
    if (!buf) {
      const i = pickVariant(list.length, this.lastPick.get(key) ?? -1, Math.random())
      this.lastPick.set(key, i)
      buf = list[i]
    }
    const t = this.ctx.currentTime + delay
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    const r = spreadRate(rate, Math.random())
    src.playbackRate.value = r
    const amp = this.ctx.createGain()
    let head: AudioNode = src
    if (lowpass > 0) {
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = lowpass
      lp.Q.value = 0.6
      src.connect(lp)
      head = lp
    }
    this.route(head, amp, gain, t)
    src.start(t)
    this.lastLen = buf.duration / r
    this.release(delay + buf.duration / r)
    this.recorded.played++
    return true
  }

  // Several layers; true if the first played.
  private layers(list: readonly Layer[], k = 1, rate = 1, delay = 0): boolean {
    let ok = false
    for (let i = 0; i < list.length; i++) {
      const l = list[i]
      const played = this.sample(l.key, l.gain * k, (l.rate ?? 1) * rate, delay + (l.delay ?? 0))
      if (i === 0) ok = played
    }
    return ok
  }

  private count(key: string): void {
    this.tally[key] = (this.tally[key] ?? 0) + 1
  }

  // --- Footsteps, armour and cloth (MASTER_PLAN 4.2) ---

  // The ground layer of one step on each surface: a filtered noise scuff plus a low body thump.
  private ground(surface: Surface, k: number, wet: boolean): void {
    const rec = stepKey(surface)
    if (rec && this.sample(rec.key, rec.gain * k, surface === 'grass' ? 1.08 : surface === 'lavaRock' ? 0.9 : 1)) {
      if (wet && surface !== 'water') this.burst(0.06, 0.02 * k, 1600, { q: 3, delay: 0.01 })
      return
    }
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
    if (!at) this.fight.heard('swing')
    this.play(at, 'effects', () => {
      // bare-handed bending (MASTER_PLAN 8.1): a fist or a kick moves air lower and rounder than a
      // blade, with no thin edge hiss; a short low push of air under it
      const swell = w.dur * 0.5
      // recorded: a swish (light) or a heavier swoosh, pitched by how fast the limb moves
      const rec = this.sample(w.heavy ? 'swoosh' : 'swish', w.gain * BANK.whoosh, Math.min(1.25, Math.max(0.8, w.freq / 1400)), swell * 0.6)
      if (this.pack(w.heavy ? 'kick-swish' : 'punch-swish', { gain: rec ? 0.7 : 1, delay: swell * 0.4 })) return
      if (!rec) this.burst(w.dur - swell, w.gain * 1.1, w.freq * 0.55, { q: 1.1, attack: swell, sweep: w.sweep })
      this.burst(w.dur * 0.7, w.gain * (rec ? 0.35 : 0.6), 320, { type: 'lowpass', q: 0.7, attack: swell * 0.8 })
      if (w.heavy) this.burst(w.dur * 0.9, w.gain * 0.9, 200, { type: 'lowpass', q: 0.7, attack: swell })
    })
  }

  // A sword hit on a fighter. clean: thump (plus a clank on an armoured captain); blocked: a clang;
  // parried: a bright ring with a short reverb tail. Plays at once, on the same frame as the hit-stop.
  impact(kind: Impact, armoured: boolean, heavy: boolean, at?: SoundSpot): void {
    this.count(`hit:${kind}${kind === 'clean' ? (armoured ? '/armour' : '/cloth') : ''}${at ? '' : '/me'}`)
    const L = impactLayers(kind, armoured, heavy)
    if (!at) this.fight.heard(kind === 'parried' ? 'parry' : kind === 'blocked' ? 'block' : 'hit')
    this.play(at, 'effects', () => {
      if (L.body > 0) {
        // recorded: a fist landing on a body; the synthesized low thump stays under it, quieter
        const rec = this.sample(heavy ? 'hit-heavy' : 'hit-light', (heavy ? BANK.hit.heavy : BANK.hit.light) * L.body)
        if (!this.pack(heavy ? 'hit-heavy' : 'hit-thud', { gain: (rec ? 0.8 : 1) * L.body })) {
          this.tone(heavy ? 92 : 115, heavy ? 0.13 : 0.09, 'sine', (rec ? 0.03 : 0.06) * L.body, -55)
          if (!rec) this.burst(0.06, 0.06 * L.body, 900, { type: 'lowpass', q: 0.8 })
        }
      }
      if (kind === 'blocked') this.sample('block', BANK.block * (heavy ? 1.2 : 1), heavy ? 0.85 : 1)
      if (kind === 'parried') this.sample('clink', BANK.parry)
      if (kind !== 'clean') this.pack('deflect-clang', { size: heavy ? 1.3 : 1, gain: kind === 'parried' ? 1 : 0.55, wet: L.reverb })
      this.wet = L.reverb
      if (L.metal > 0) {
        // a fist on lacquered armour or a guarding forearm (8.1): a dull clack, not a sword's clang
        const m = L.metal * 0.45
        if (kind === 'clean') this.sample('clink', BANK.hit.armour * L.metal, 0.8)
        this.burst(0.03, 0.05 * m, 1900, { type: 'bandpass', q: 1.2 })
        this.tone(520, 0.06, 'triangle', 0.016 * m, -30)
        this.tone(780, 0.05, 'triangle', 0.01 * m, -40)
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
      this.sample('hit-heavy', BANK.hit.heavy * 1.2 * k, 0.82)
      this.sample('blast', 0.08 * k, 1, 0.01)
      this.tone(SWORD.thudHz, 0.38, 'sine', 0.06 * k, -SWORD.thudDrop)
      this.tone(SWORD.thudHz * 0.66, 0.45, 'sine', 0.035 * k, -12)
      this.burst(0.3, 0.045 * k, 220, { type: 'lowpass', q: 0.7 })
      this.burst(0.12, 0.03 * k, 1200, { q: 0.8, delay: 0.01 })
    })
  }

  // Into the bending stance (MASTER_PLAN 8.1; the sword draw is gone): a deep breath of air pulled
  // in, then both fists closing with a soft leather creak and a low settle.
  drawSword(at?: SoundSpot): void {
    this.count('draw')
    this.play(at, 'effects', () => {
      this.burst(0.3, 0.03, 700, { q: 0.9, attack: 0.22, sweep: 1.5 })
      this.burst(0.06, 0.02, 2400, { type: 'bandpass', q: 2, delay: 0.3 })
      this.burst(0.06, 0.016, 2100, { type: 'bandpass', q: 2, delay: 0.36 })
      this.wet = 0.2
      this.tone(98, 0.35, 'sine', 0.04, -20, 0.32)
      this.wet = 0
    })
  }

  // Staggered by a big hit (MASTER_PLAN 8.4): a body-blow thump in the chest, the breath knocked out in
  // a short rough gasp, and a dull ring in the ears.
  staggered(at?: SoundSpot): void {
    this.count('staggered')
    this.play(at, 'effects', () => {
      this.sample('thwack', 0.16, 0.8)
      this.tone(62, 0.3, 'sine', 0.075, -30)
      this.burst(0.09, 0.04, 380, { type: 'lowpass', q: 0.8 })
      this.burst(0.16, 0.03, 900, { type: 'bandpass', q: 1.4, delay: 0.04, sweep: 0.6 })
      this.tone(2900, 0.6, 'sine', 0.006, -0.5, 0.05)
    })
  }

  jump(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.08, 0.03, 1500))
  }

  dodge(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      if (!this.sample('swoosh', BANK.dodge, 0.75)) this.burst(0.2, 0.045, 520)
    })
  }



  land(heavy: boolean, at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      const rec = this.sample('thud', heavy ? BANK.land.heavy : BANK.land.soft, heavy ? 0.8 : 1)
      if (heavy) this.sample('stones', 0.06, 1, 0.03)
      this.tone(heavy ? 70 : 110, heavy ? 0.16 : 0.08, 'sine', (heavy ? 0.07 : 0.035) * (rec ? 0.6 : 1), -40)
    })
  }

  hit(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      if (!this.sample('block', 0.12, 0.75)) this.tone(160, 0.09, 'square', 0.03, -80)
    })
  }

  burn(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.burst(0.08, 0.02, 1800))
  }

  core(at?: SoundSpot): void {
    this.play(at, 'effects', () => this.tone(240, 0.18, 'sine', 0.04, -60))
  }

  shatter(at?: SoundSpot): void {
    this.play(at, 'effects', () => {
      if (this.sample('stones', 0.18, 0.85)) {
        this.sample('earth-hit', 0.1, 0.8, 0.02)
        return
      }
      this.tone(180, 0.4, 'sawtooth', 0.04, -120)
      this.burst(0.3, 0.05, 400)
    })
  }





  // --- Fortress Siege sounds (10.9; the layers are in siege-sfx.ts) ---

  // One siege cue (the ram's boom, timber creaking, a wall collapsing, ...). size 1 = normal.
  siege(cue: SiegeCue, size = 1, at?: SoundSpot): void {
    this.count(`siege:${cue}${at ? '' : '/me'}`)
    const k = siegeScale(size)
    this.play(at, 'effects', () => {
      for (const l of SIEGE_SFX[cue]) {
        const n = l.count ?? 1
        for (let i = 0; i < n; i++) {
          const d = (l.delay ?? 0) + (n > 1 ? Math.random() * (l.spread ?? 0) * k.dur : 0)
          const g = l.gain * k.gain
          if (l.kind === 'tone') this.tone(l.freq * k.pitch, l.dur * k.dur, l.wave ?? 'sine', g, (l.slide ?? 0) * k.pitch, d)
          else this.burst(l.dur * k.dur, g, l.freq * k.pitch, { type: l.filter, q: l.q, attack: l.attack, sweep: l.sweep, delay: d })
        }
      }
    })
  }

  // --- Element sounds (MASTER_PLAN 4.4; which cue plays when is in element-sfx.ts) ---

  // A list of cues (cast / fly / land) at one place.
  elementCues(list: readonly CueAt[], scale = 1, at?: SoundSpot): void {
    for (const x of list) this.element(x.cue, x.size * scale, at, x.delay ?? 0)
  }

  // One element cue. size 1 = normal; bigger is louder, longer and lower.
  /** An Element Charge setting off (recordings; the element's synth cues until they load). */
  charge(el: ElementId, at?: SoundSpot): void {
    this.count(`charge:${el}${at ? '' : '/me'}`)
    const c = CHARGE_LAYERS[el]
    let rec = false
    this.play(at, 'effects', () => {
      rec = this.layers(c.layers, BANK.cue * 1.1)
    })
    if (!rec) for (const cue of c.cues) this.element(cue, 1, at)
  }

  /** An element guard wall going up as a block starts. */
  guardWall(el: ElementId, at?: SoundSpot): void {
    this.count(`guard:${el}${at ? '' : '/me'}`)
    const c = GUARD_LAYERS[el]
    let rec = false
    this.play(at, 'effects', () => {
      rec = this.layers(c.layers, BANK.cue)
    })
    if (!rec) this.element(c.cues[0], 0.6, at)
  }

  element(cue: Cue, size = 1, at?: SoundSpot, delay = 0): void {
    this.count(`el:${cue}${at ? '' : '/me'}`)
    const k = Math.min(2, Math.max(0.3, size))
    const g = Math.sqrt(k) // loudness
    const low = 1 / (0.75 + 0.25 * k) // bigger is lower
    const d = delay
    if (!at && size >= BED.minSize) this.fight.heard(cue === 'ground-pound' ? 'big' : 'move')
    if (isCombatSound(cue)) {
      const more = WITH_SOUND[cue]
      return this.play(at, 'effects', () => {
        this.pack(cue, { size, delay })
        if (more) this.pack(more.id, { size, delay: delay + more.delay })
      })
    }
    this.play(at, 'effects', () => {
      const bed = size >= BED.minSize ? CUE_BED[cue] : undefined
      if (bed && !this.combat.heard(COMBAT_SOUNDS[bed].family)) this.pack(bed, { size, delay, gain: BED.gain })
      const rec = CUE_LAYERS[cue]
      if (rec) {
        const c = cueScale(size)
        if (this.layers(rec.layers, BANK.cue * c.gain, c.rate, d) && !rec.keepSynth) return
      }
      switch (cue) {
        case 'ignite': // whoomp: air sucked in, then the flame catching
          this.burst(0.22 * k, 0.07 * g, 260 * low, { type: 'lowpass', q: 1.2, attack: 0.08, sweep: 3.5, delay: d })
          this.tone(95 * low, 0.25, 'sine', 0.05 * g, -45, d + 0.05)
          this.burst(0.18, 0.025 * g, 2400, { q: 0.7, delay: d + 0.07, attack: 0.03 })
          break
        case 'flame': // crackling flame body: a soft roar with pops in it
          this.burst(0.45 * k, 0.035 * g, 520 * low, { type: 'lowpass', q: 0.8, attack: 0.08, delay: d })
          for (let i = 0; i < 5; i++) this.burst(0.012, 0.03 * g, 2800 + Math.random() * 3200, { type: 'highpass', q: 0.7, delay: d + Math.random() * 0.45 * k })
          break
        case 'fireHit': // a fireball bursting
          this.burst(0.3 * k, 0.07 * g, 420 * low, { type: 'lowpass', q: 0.9, sweep: 0.5, delay: d })
          this.tone(70 * low, 0.22, 'sine', 0.05 * g, -30, d)
          for (let i = 0; i < 4; i++) this.burst(0.012, 0.025 * g, 3500 + Math.random() * 2500, { type: 'highpass', delay: d + 0.04 + Math.random() * 0.3 })
          break
        case 'boom': // the meteor: a deep blast that rolls on
          this.tone(48 * low, 0.7 * k, 'sine', 0.09 * g, -22, d)
          this.burst(0.8 * k, 0.08 * g, 180 * low, { type: 'lowpass', q: 0.7, sweep: 0.6, delay: d })
          this.burst(0.12, 0.05 * g, 1600, { q: 0.6, delay: d })
          for (let i = 0; i < 4; i++) this.burst(0.015, 0.02 * g, 3000 + Math.random() * 3000, { type: 'highpass', delay: d + 0.1 + Math.random() * 0.6 })
          break
        case 'sizzle': // fire hitting water: a hissing steam that dies away
          this.burst(0.55 * k, 0.04 * g, 5200, { type: 'highpass', q: 0.6, attack: 0.02, delay: d })
          this.burst(0.35 * k, 0.025 * g, 2600, { q: 4, attack: 0.03, sweep: 0.7, delay: d })
          break
        case 'pull': // rushing water drawn up: a falling wash
          this.burst(0.32 * k, 0.085 * g, 1600 * low, { q: 0.8, attack: 0.12, sweep: 0.35, delay: d })
          this.burst(0.25 * k, 0.02 * g, 4200, { q: 1, attack: 0.1, delay: d })
          break
        case 'splash': // scales with size: a wash, a slap and a spray falling back
          this.burst(0.08, 0.05 * g, 450 * low, { type: 'lowpass', q: 0.8, delay: d })
          this.burst(0.22 * k, 0.06 * g, 1000 * low, { q: 0.8, attack: 0.015, delay: d })
          this.burst(0.18 * k, 0.03 * g, 4200, { q: 1, attack: 0.02, delay: d + 0.05 })
          break
        case 'hiss': // the high-pressure jet: a narrow, hard hiss
          this.burst(0.5 * k, 0.035 * g, 4800, { type: 'highpass', q: 0.8, attack: 0.03, delay: d })
          this.burst(0.5 * k, 0.025 * g, 2500, { q: 5, attack: 0.03, delay: d })
          break
        case 'wave': // a tidal wave: rising roar, then the crash
          this.burst(0.5 * k, 0.06 * g, 380 * low, { type: 'lowpass', q: 0.8, attack: 0.35 * k, sweep: 2.4, delay: d })
          this.burst(0.6 * k, 0.07 * g, 900 * low, { q: 0.6, delay: d + 0.38 * k })
          this.burst(0.45 * k, 0.035 * g, 4000, { q: 0.8, delay: d + 0.42 * k })
          this.tone(60 * low, 0.4, 'sine', 0.05 * g, -20, d + 0.38 * k)
          break
        case 'crack': // ice forming: sharp cracks with a cold ring
          this.burst(0.02, 0.06 * g, 3600, { type: 'highpass', delay: d })
          this.burst(0.02, 0.045 * g, 2600, { type: 'highpass', delay: d + 0.05 })
          this.tone(3100, 0.15, 'sine', 0.012 * g, -900, d)
          break
        case 'shatter': // ice breaking: a crack, then a spray of glassy tinkles
          this.burst(0.03, 0.07 * g, 3000, { type: 'highpass', delay: d })
          this.burst(0.2, 0.03 * g, 6500, { type: 'highpass', q: 0.6, delay: d + 0.01 })
          for (let i = 0; i < 6; i++) this.tone(4200 + Math.random() * 4000, 0.06 + Math.random() * 0.1, 'sine', 0.012 * g, 0, d + 0.02 + Math.random() * 0.25)
          break
        case 'groan': // rock tearing out of the ground: a low grinding groan
          this.tone(44 * low, 0.45 * k, 'sawtooth', 0.035 * g, 18, d)
          this.burst(0.4 * k, 0.11 * g, 240 * low, { type: 'lowpass', q: 1.5, attack: 0.15, sweep: 1.6, delay: d })
          this.burst(0.15, 0.05 * g, 900, { q: 1.5, delay: d + 0.2 * k })
          break
        case 'grind': // the rolling boulder: a long rumbling grind that comes in waves
          for (let i = 0; i < 4; i++) this.burst(0.35 * k, 0.09 * g, 170 * low + i * 30, { type: 'lowpass', q: 1.2, attack: 0.1, delay: d + i * 0.3 * k })
          for (let i = 0; i < 4; i++) this.burst(0.03, 0.035 * g, 900 + Math.random() * 700, { q: 2, delay: d + Math.random() * 1.2 * k })
          break
        case 'crumble': // debris: stones and grit falling and settling
          for (let i = 0; i < 6; i++) {
            const t = d + Math.random() * 0.45 * k
            this.burst(0.03 + Math.random() * 0.04, (0.035 + Math.random() * 0.04) * g, 500 + Math.random() * 1500, { q: 1.6, delay: t })
          }
          break
        case 'quake': // sub-bass impact
          this.tone(40 * low, 0.5 * k, 'sine', 0.1 * g, -14, d)
          this.burst(0.25, 0.08 * g, 160, { type: 'lowpass', q: 0.8, delay: d })
          this.burst(0.06, 0.04 * g, 1100, { q: 0.8, delay: d })
          break
        case 'blade': // wind blade: a whoosh rising in pitch as it cuts away
          this.burst(0.28 * k, 0.12 * g, 600, { q: 2.2, attack: 0.06, sweep: 4, delay: d })
          this.burst(0.2 * k, 0.05 * g, 2400, { q: 3, attack: 0.05, sweep: 2.5, delay: d })
          break
        case 'thump': // a pressure blast: a hard push of air
          this.tone(68 * low, 0.14, 'sine', 0.08 * g, -30, d)
          this.burst(0.09, 0.07 * g, 300 * low, { type: 'lowpass', q: 0.8, delay: d })
          this.burst(0.3 * k, 0.03 * g, 900, { q: 0.6, attack: 0.02, sweep: 1.8, delay: d + 0.02 })
          break
        case 'rustle': // leaves and grass rustling in the wake
          for (let i = 0; i < 5; i++) this.burst(0.06 + Math.random() * 0.06, 0.018 * g, 3500 + Math.random() * 3500, { q: 1.2, attack: 0.02, delay: d + Math.random() * 0.5 * k })
          break
      }
    })
  }

  // The player's flight sound: one loop at a time, faded in and out (null stops it).
  flightLoop(kind: FlightLoop | null): void {
    if ((this.loop?.kind ?? null) === kind) return
    const ctx = this.ctx
    if (this.loop && ctx) {
      const old = this.loop
      const now = ctx.currentTime
      old.gain.gain.cancelScheduledValues(now)
      old.gain.gain.setValueAtTime(old.gain.gain.value, now)
      old.gain.gain.linearRampToValueAtTime(0.0001, now + 0.3)
      window.setTimeout(() => {
        for (const s of old.src) {
          try {
            s.stop()
          } catch {
            /* already stopped */
          }
        }
        for (const n of old.nodes) n.disconnect()
      }, 400)
    }
    this.loop = null
    if (!kind || !ctx || !this.noise || !this.mixer || this.muted) return
    this.count(`loop:${kind}`)
    const now = ctx.currentTime
    const nodes: AudioNode[] = []
    const src: AudioScheduledSourceNode[] = []
    const out = ctx.createGain()
    out.gain.setValueAtTime(0.0001, now)
    out.gain.linearRampToValueAtTime(1, now + 0.18)
    out.connect(this.mixer.input('effects'))
    nodes.push(out)
    // one looping noise layer through a filter, with an LFO on the filter or the level
    const layer = (type: BiquadFilterType, freq: number, q: number, gain: number, lfoHz: number, lfoOnFreq: number, lfoOnGain: number): void => {
      const n = ctx.createBufferSource()
      n.buffer = this.noise
      n.loop = true
      n.playbackRate.value = 0.9 + Math.random() * 0.2
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const a = ctx.createGain()
      a.gain.value = gain
      n.connect(f)
      f.connect(a)
      a.connect(out)
      if (lfoHz > 0) {
        const lfo = ctx.createOscillator()
        lfo.frequency.value = lfoHz
        if (lfoOnFreq > 0) {
          const depth = ctx.createGain()
          depth.gain.value = lfoOnFreq
          lfo.connect(depth)
          depth.connect(f.frequency)
          nodes.push(depth)
        }
        if (lfoOnGain > 0) {
          const depth = ctx.createGain()
          depth.gain.value = gain * lfoOnGain
          lfo.connect(depth)
          depth.connect(a.gain)
          nodes.push(depth)
        }
        lfo.start(now)
        src.push(lfo)
        nodes.push(lfo)
      }
      n.start(now, Math.random() * 0.3)
      src.push(n)
      nodes.push(n, f, a)
    }
    switch (kind) {
      case 'jet': // a roaring flame jet: low roar, flickering, with a hissing top
        layer('lowpass', 700, 1, 0.06, 11, 0, 0.35)
        layer('highpass', 3500, 0.7, 0.015, 17, 0, 0.5)
        break
      case 'spout': // a column of rushing water
        layer('bandpass', 750, 0.7, 0.05, 0.8, 220, 0)
        layer('highpass', 4000, 0.7, 0.012, 3, 0, 0.4)
        break
      case 'surf': // riding a stone slab: a grinding rumble
        layer('lowpass', 240, 1.2, 0.07, 7, 0, 0.45)
        layer('bandpass', 900, 2, 0.012, 5, 300, 0.5)
        break
      case 'glide': // gliding: a wind whistle that wavers, over a soft rush
        layer('bandpass', 1800, 16, 0.09, 0.45, 280, 0)
        layer('bandpass', 700, 0.8, 0.02, 0.3, 0, 0.3)
        break
    }
    this.loop = { kind, nodes, src, gain: out }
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

  /** The announcer's gong (Last Stand, 9.7): a low struck bronze, inharmonic partials ringing out slowly. */
  gong(): void {
    this.play(undefined, 'ui', () => {
      this.tone(98, 2.4, 'sine', 0.07, -6)
      this.tone(98 * 2.41, 1.8, 'sine', 0.035, -10)
      this.tone(98 * 3.9, 1.2, 'sine', 0.02, -14)
      this.tone(98 * 5.43, 0.8, 'triangle', 0.01)
      this.burst(0.08, 0.05, 900, { type: 'bandpass' })
    })
  }

  /** combat-depth 6: the perfect parry's chime, a short bright bell over the parry ring. */
  chime(): void {
    this.count('chime')
    this.play(undefined, 'effects', () => {
      this.tone(1568, 0.55, 'sine', 0.03, -4)
      this.tone(1568 * 2.76, 0.32, 'sine', 0.012)
      this.tone(2349, 0.4, 'triangle', 0.01)
    })
  }

  /** combat-depth 31: the peril warning: a sharp two-note chime (high, then a fourth lower) */
  peril(at?: SoundSpot): void {
    this.count('peril')
    this.play(at, 'effects', () => {
      this.tone(1760, 0.14, 'square', 0.022)
      this.tone(2637, 0.08, 'sine', 0.012)
      this.tone(1318, 0.22, 'square', 0.022, 0, 0.12)
    })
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
