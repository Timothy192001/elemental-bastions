// The city's sound, played: three standing layers of air on one noise loop, a voice for each district, and the short
// sounds on their beats. All levels move on the audio thread; a frame costs a few comparisons. Rules are elsewhere.
//
//   air layers -> tone (zone) --\
//   passing sounds --/           +--> master (volume, mute) --> the game's Ambience bus, or a limiter of our own
//   market / forge / drill: lowpass -> pan -> gain --/
import { RATE } from '../../../audio/dsp.ts'
import { audioContextClass, unlockOnGesture } from '../../../audio/unlock.ts'
import { FACTION_IDS, clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { CITY_AIR, DISTRICTS, soundsOf, tuneOf, type AirLayer, type Passing } from './presets.ts'
import { gust, type Beat, type Rhythm } from './rhythm.ts'
import { SoundMaker, type Job } from './maker.ts'
import { airNoise, loops, takesOf, type CitySound } from './sounds.ts'
import { SILENT, heardFrom, nearestPlace, starterPlaces, zoneEar, zoneMix, type Heard } from './space.ts'
import { CUE_IDS, type CityAudioOptions, type CityAudioZone, type CityEar, type CueId, type CuePlace } from './types.ts'

export const ENGINE = {
  /** s of sound planned ahead: a slow frame shorter than this is not heard */
  ahead: 0.25,
  /** s between two looks at the levels */
  every: 0.1,
  /** s for a level to settle: walking about, and a zone entered */
  follow: 0.12,
  /** s to come in at the start and to go at the end */
  fadeIn: 1.5,
  fadeOut: 0.3,
  /** quieter than this is not played */
  floor: 0.004,
  /** a sound quieter than this may only have this share of the voices: far boots never cost a near hammer its blow */
  faint: 0.02,
  faintShare: 0.6,
  /** a gust weaker than this moves no chime */
  still: 0.35,
  noise: 5,
  /** loudness of the city as a whole */
  level: 1.5,
} as const

interface Air {
  layer: AirLayer
  filter: BiquadFilterNode
  gain: GainNode
  phase: number
}

interface District {
  cue: CueId
  lowpass: BiquadFilterNode
  pan: StereoPannerNode | null
  gain: GainNode
  heard: Heard
}

interface Track {
  part: Passing
  cue: CueId | null
  rnd: Rng
  rhythm: Rhythm
  beat: Beat | null
  at: number
}

interface Graph {
  ctx: BaseAudioContext
  master: GainNode
  tone: BiquadFilterNode
  city: GainNode
  passing: GainNode
  air: Air[]
  districts: Record<CueId, District>
  /** everything that plays without end */
  endless: AudioScheduledSourceNode[]
  nodes: AudioNode[]
}

export interface PlayOptions {
  /** 0..1, default 1 */
  gain?: number
}

export interface CityAudioInfo {
  faction: FactionId
  zone: CityAudioZone
  playing: boolean
  volume: number
  muted: boolean
  /** sounds made of all this city needs */
  ready: number
  wanted: number
  voices: number
  played: Partial<Record<CitySound, number>>
  districts: Record<CueId, number>
}

const live = new Set<CityAudioEngine>()

export class CityAudioEngine {
  readonly faction: FactionId
  readonly seed: number
  private readonly askOutput: (() => AudioNode | null) | null
  private places: readonly CuePlace[]
  private readonly maxVoices: number
  private readonly outside: ReadonlySet<CueId>
  private level: number
  private quiet: boolean
  private zone: CityAudioZone = null
  private ear: CityEar | null = null
  private graph: Graph | null = null
  private ownCtx: AudioContext | null = null
  private stopListening: (() => void) | null = null
  private readonly sounds = new Map<CitySound, AudioBuffer[]>()
  private readonly wanted: Job[]
  private maker: SoundMaker | null = null
  private made = 0
  private tracks: Track[] = []
  private readonly rnd: Rng
  private readonly phase: number
  private readonly voices = new Set<AudioBufferSourceNode>()
  private readonly played: Partial<Record<CitySound, number>> = {}
  private lookT = 0
  private gone = false

  constructor(options: CityAudioOptions) {
    if (!FACTION_IDS.includes(options.faction)) throw new Error(`city audio: no faction '${String(options.faction)}'`)
    this.faction = options.faction
    this.seed = Number.isFinite(options.seed) ? Math.trunc(options.seed as number) : 1
    this.askOutput = options.output ?? null
    this.places = options.places ?? starterPlaces(this.faction, this.seed)
    this.maxVoices = options.maxVoices ?? (isTouch() ? 8 : 12)
    this.outside = new Set(options.timedOutside ?? [])
    this.level = share(options.volume ?? 1, 1)
    this.quiet = options.muted ?? false
    this.rnd = makeRng(Math.imul(this.seed, 31) + FACTION_IDS.indexOf(this.faction))
    this.phase = this.rnd() * 40
    // a first take of everything, then the others
    const ids = soundsOf(this.faction)
    this.wanted = []
    for (let take = 0; take < Math.max(...ids.map(takesOf)); take++) {
      for (const id of ids) if (take < takesOf(id)) this.wanted.push({ id, take })
    }
    this.tracks = this.makeTracks()
    if (!this.askOutput) this.openOwn()
    live.add(this)
  }

  /** Every frame. `ear` is where the player stands (or the camera) and which way it looks; without one the city is
   *  heard from the middle of the zone last set. */
  update(dt: number, ear?: CityEar): void {
    if (this.gone) return
    if (ear) this.ear = this.ear ? Object.assign(this.ear, { x: ear.x, z: ear.z, yaw: ear.yaw }) : { ...ear }
    if (!this.graph && !this.plugIn()) return
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0
    this.maker?.update(step)
    this.lookT += step
    if (this.lookT >= ENGINE.every) {
      this.lookT = 0
      this.setLevels(ENGINE.follow)
    }
    if (!this.quiet && this.level > 0) this.keepTime()
  }

  setZone(zone: CityAudioZone): void {
    if (this.zone === zone) return
    this.zone = zone
    this.setLevels(ENGINE.follow * 3)
  }

  /** The districts have moved (the city grew, or was laid out anew). */
  setPlaces(places: readonly CuePlace[]): void {
    this.places = places
    this.setLevels(ENGINE.follow)
  }

  setVolume(volume: number): void {
    this.level = share(volume, this.level)
    this.setMaster()
  }

  getVolume(): number {
    return this.level
  }

  setMuted(muted: boolean): void {
    this.quiet = muted
    this.setMaster()
  }

  isMuted(): boolean {
    return this.quiet
  }

  toggleMute(): boolean {
    this.setMuted(!this.quiet)
    return this.quiet
  }

  /** Strike a district's sound now, for something that is drawn: `play('forge', 'anvil')` on the smith's blow. */
  play(cue: CueId, sound: CitySound, options: PlayOptions = {}): boolean {
    if (this.gone || !this.graph || this.quiet || loops(sound)) return false
    const part = DISTRICTS[cue].beats[0]
    return this.sound(sound, part.gain * share(options.gain ?? 1, 1), 1, this.graph.ctx.currentTime, cue)
  }

  info(): CityAudioInfo {
    const districts = { market: 0, forge: 0, drill: 0 }
    if (this.graph) for (const c of CUE_IDS) districts[c] = this.graph.districts[c].heard.gain
    return {
      faction: this.faction, zone: this.zone, playing: this.graph !== null && !this.gone,
      volume: this.level, muted: this.quiet, ready: this.made, wanted: this.wanted.length,
      voices: this.voices.size, played: { ...this.played }, districts,
    }
  }

  /** Fades out and gives everything back. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    live.delete(this)
    this.stopListening?.()
    this.stopListening = null
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onHide)
    const g = this.graph
    const own = this.ownCtx
    const voices = [...this.voices]
    this.graph = null
    this.ownCtx = null
    this.maker?.stop()
    this.maker = null
    this.tracks = []
    this.sounds.clear()
    this.voices.clear()
    if (g) {
      const now = g.ctx.currentTime
      g.master.gain.cancelScheduledValues(now)
      g.master.gain.setTargetAtTime(0, now, ENGINE.fadeOut / 4)
      for (const s of [...g.endless, ...voices]) quietly(() => s.stop(now + ENGINE.fadeOut))
    }
    setTimeout(() => {
      if (g) for (const n of [...g.nodes, ...voices]) quietly(() => n.disconnect())
      if (own && own.state !== 'closed') void own.close().catch(() => undefined)
    }, ENGINE.fadeOut * 1000 + 100)
  }

  // ── getting a way out ──

  /** No game to plug into: an AudioContext of our own, at the first gesture (no browser allows it sooner). */
  private openOwn(): void {
    if (typeof window === 'undefined') return
    const Ctx = audioContextClass()
    if (!Ctx) return
    this.stopListening = unlockOnGesture(window, () => (this.ownCtx ??= new Ctx()), () => this.ownCtx)
    document.addEventListener('visibilitychange', this.onHide)
    // the page has been touched already (this is not the first city): most browsers let it sound at once
    if (navigator.userActivation?.hasBeenActive) {
      this.ownCtx = new Ctx()
      void this.ownCtx.resume().catch(() => undefined)
    }
  }

  // (unlock.ts wakes it when the page is back)
  private readonly onHide = (): void => {
    if (document.hidden && this.ownCtx?.state === 'running') void this.ownCtx.suspend().catch(() => undefined)
  }

  private plugIn(): boolean {
    if (this.askOutput) {
      const out = this.askOutput()
      if (!out) return false
      this.build(out.context, out, [])
      return true
    }
    const ctx = this.ownCtx
    if (!ctx || ctx.state !== 'running') return false
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.setValueAtTime(-8, ctx.currentTime)
    limiter.ratio.setValueAtTime(12, ctx.currentTime)
    limiter.connect(ctx.destination)
    this.build(ctx, limiter, [limiter])
    return true
  }

  private build(ctx: BaseAudioContext, out: AudioNode, nodes: AudioNode[]): void {
    const now = ctx.currentTime
    const endless: AudioScheduledSourceNode[] = []
    const keep = <T extends AudioNode>(n: T): T => {
      nodes.push(n)
      return n
    }
    const gainOf = (v: number, to: AudioNode): GainNode => {
      const n = keep(ctx.createGain())
      n.gain.setValueAtTime(v, now)
      n.connect(to)
      return n
    }
    const filterOf = (type: BiquadFilterType, hz: number, q: number, to: AudioNode): BiquadFilterNode => {
      const n = keep(ctx.createBiquadFilter())
      n.type = type
      n.frequency.setValueAtTime(hz, now)
      n.Q.setValueAtTime(q, now)
      n.connect(to)
      return n
    }
    const master = gainOf(0, out)
    const tone = filterOf('lowpass', zoneMix(this.zone).tone, 0.5, master)
    const city = gainOf(zoneMix(this.zone).air, tone)
    const passing = gainOf(1, city)

    const preset = CITY_AIR[this.faction]
    const noise = keep(ctx.createBufferSource())
    noise.buffer = bufferOf(ctx, airNoise(ENGINE.noise, this.seed + 7))
    noise.loop = true
    const air = preset.air.map((layer): Air => {
      const gain = gainOf(0, city)
      const filter = filterOf(layer.filter, layer.hz[0], layer.q, gain)
      noise.connect(filter)
      return { layer, filter, gain, phase: this.phase + this.rnd() * 20 }
    })
    noise.start(now)
    endless.push(noise)

    if (preset.hum) {
      const hum = gainOf(preset.hum.gain, city)
      const pitch = 1 + (this.rnd() - 0.5) * 0.05
      preset.hum.tones.forEach(([hz, loud], i) => {
        const g = gainOf(loud * 0.5, hum)
        // (each pitch beats at its own pace, so the hum never stops as a whole)
        for (const apart of [-0.06 - 0.023 * i, 0.07 + 0.031 * i]) {
          const o = keep(ctx.createOscillator())
          o.type = 'sine'
          o.frequency.setValueAtTime(hz * pitch + apart, now)
          o.connect(g)
          o.start(now)
          endless.push(o)
        }
      })
    }

    const district = (cue: CueId): District => {
      const gain = gainOf(0, master)
      // (older Safari has no stereo panner)
      const pan = typeof ctx.createStereoPanner === 'function' ? keep(ctx.createStereoPanner()) : null
      pan?.connect(gain)
      const lowpass = filterOf('lowpass', SILENT.lowpass, 0.5, pan ?? gain)
      return { cue, lowpass, pan, gain, heard: SILENT }
    }
    this.graph = {
      ctx, master, tone, city, passing, air, endless, nodes,
      districts: { market: district('market'), forge: district('forge'), drill: district('drill') },
    }
    for (const t of this.tracks) t.at = now + 0.3
    // (only now: a city nobody can hear yet costs nothing)
    this.maker = new SoundMaker(this.wanted, this.seed, (id, _take, data) => this.keep(id, data))
    this.setLevels(0.01)
    master.gain.setTargetAtTime(this.masterLevel(), now, ENGINE.fadeIn / 3)
  }

  // ── levels ──

  private masterLevel(): number {
    // squared: half way on a slider sounds about half as loud
    return this.quiet ? 0 : this.level * this.level * ENGINE.level
  }

  private setMaster(): void {
    const g = this.graph
    if (!g) return
    const now = g.ctx.currentTime
    g.master.gain.cancelScheduledValues(now)
    g.master.gain.setTargetAtTime(this.masterLevel(), now, 0.05)
  }

  private setLevels(settle: number): void {
    const g = this.graph
    if (!g) return
    const now = g.ctx.currentTime
    const mix = zoneMix(this.zone)
    g.city.gain.setTargetAtTime(mix.air, now, settle)
    g.tone.frequency.setTargetAtTime(mix.tone, now, settle)
    for (const a of g.air) {
      const k = gust(now * a.layer.pace, a.phase)
      a.filter.frequency.setTargetAtTime(a.layer.hz[0] * Math.pow(a.layer.hz[1] / a.layer.hz[0], k), now, 0.3)
      a.gain.gain.setTargetAtTime(a.layer.gain * (1 - a.layer.swell * (1 - k)), now, 0.3)
    }
    const ear = this.ear ?? zoneEar(this.zone, this.places, this.faction, this.seed)
    for (const cue of CUE_IDS) {
      const d = g.districts[cue]
      const at = nearestPlace(this.places, cue, ear)
      const h = at ? heardFrom(ear, at.x, at.z) : SILENT
      d.heard = { ...h, gain: h.gain * mix[cue] }
      d.gain.gain.setTargetAtTime(d.heard.gain, now, settle)
      d.lowpass.frequency.setTargetAtTime(h.lowpass, now, settle)
      d.pan?.pan.setTargetAtTime(h.pan, now, settle)
    }
  }

  // ── the sounds ──

  private makeTracks(): Track[] {
    const track = (part: Passing, cue: CueId | null): Track => {
      const rnd = makeRng(Math.floor(this.rnd() * 0xffffffff))
      return { part, cue, rnd, rhythm: part.rhythm(rnd), beat: null, at: 0 }
    }
    const out = CITY_AIR[this.faction].passing.map((p) => track(p, null))
    // (made even when timed outside, so the rest of the city sounds the same either way)
    for (const cue of CUE_IDS) for (const p of DISTRICTS[cue].beats) out.push(track(p, cue))
    return out.filter((t) => !t.cue || !this.outside.has(t.cue))
  }

  private keep(id: CitySound, data: Float32Array): void {
    const g = this.graph
    if (!g) return
    this.made++
    const buffer = bufferOf(g.ctx, data)
    if (loops(id)) return this.startBed(g, id, buffer)
    const takes = this.sounds.get(id)
    if (takes) takes.push(buffer)
    else this.sounds.set(id, [buffer])
  }

  private startBed(g: Graph, id: CitySound, buffer: AudioBuffer): void {
    for (const cue of CUE_IDS) {
      const bed = DISTRICTS[cue].bed
      if (bed?.sound !== id) continue
      const now = g.ctx.currentTime
      const gain = g.ctx.createGain()
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(bed.gain, now + 1)
      gain.connect(g.districts[cue].lowpass)
      const src = g.ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true
      src.connect(gain)
      src.start(now, this.rnd() * buffer.duration)
      g.endless.push(src)
      g.nodes.push(src, gain)
    }
  }

  private keepTime(): void {
    const g = this.graph!
    const now = g.ctx.currentTime
    for (const t of this.tracks) {
      // after a pause (a hidden page, a mute) go on from here; never catch up
      if (t.at < now - 0.5) {
        t.at = now
        t.beat = null
      }
      while (t.at < now + ENGINE.ahead) {
        if (t.beat) this.beat(t, t.beat, Math.max(now, t.at))
        const next = t.rhythm.next()
        if (next.done) break
        t.beat = next.value
        t.at += Math.max(0.004, next.value.wait)
      }
    }
  }

  private beat(t: Track, b: Beat, at: number): void {
    let gain = t.part.gain * b.gain
    if (t.part.windy) {
      const k = gust(at, this.phase)
      if (k < ENGINE.still) return
      gain *= 0.4 + 0.6 * k
    }
    this.sound(b.sound, gain, b.rate, at, t.cue)
  }

  private sound(id: CitySound, gain: number, rate: number, at: number, cue: CueId | null): boolean {
    const g = this.graph
    const takes = this.sounds.get(id)
    if (!g || !takes || this.voices.size >= this.maxVoices) return false
    const loud = gain * (cue ? g.districts[cue].heard.gain : 1)
    if (loud < ENGINE.floor || (loud < ENGINE.faint && this.voices.size >= this.maxVoices * ENGINE.faintShare)) return false
    const { ctx } = g
    const src = ctx.createBufferSource()
    src.buffer = takes[Math.floor(this.rnd() * takes.length)]
    src.playbackRate.setValueAtTime(rate * tuneOf(this.faction, id), at)
    const vol = ctx.createGain()
    vol.gain.setValueAtTime(gain, at)
    src.connect(vol)
    const chain: AudioNode[] = [src, vol]
    if (cue) vol.connect(g.districts[cue].lowpass)
    else if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner()
      pan.pan.setValueAtTime((this.rnd() * 2 - 1) * 0.75, at)
      vol.connect(pan)
      pan.connect(g.passing)
      chain.push(pan)
    } else vol.connect(g.passing)
    this.voices.add(src)
    src.onended = () => {
      this.voices.delete(src)
      for (const n of chain) quietly(() => n.disconnect())
    }
    src.start(at)
    this.played[id] = (this.played[id] ?? 0) + 1
    return true
  }
}

export function createCityAudio(options: CityAudioOptions): CityAudioEngine {
  return new CityAudioEngine(options)
}

/** Tells the city where the player is; without an engine, every city that is up. */
export function setCityAudioZone(zone: CityAudioZone, engine?: CityAudioEngine): void {
  for (const e of engine ? [engine] : live) e.setZone(zone)
}

/** Takes a city's sound down; without an engine, every city's. */
export function dispose(engine?: CityAudioEngine): void {
  for (const e of engine ? [engine] : [...live]) e.dispose()
}

function share(v: number, otherwise: number): number {
  return Number.isFinite(v) ? clamp(v, 0, 1) : otherwise
}

function isTouch(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
}

function bufferOf(ctx: BaseAudioContext, data: Float32Array): AudioBuffer {
  const b = ctx.createBuffer(1, data.length, RATE)
  b.getChannelData(0).set(data)
  return b
}

function quietly(fn: () => void): void {
  try {
    fn()
  } catch {
    // stopped or taken off before
  }
}
