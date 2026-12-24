// The city soundscape as one thing to hold: ambience, stations and war on two buses, with volumes, mute, unlocking and
// an end. Give it the game's mixer to play through, or let it open (and unlock, and close) a context of its own.

import { audioContextClass, unlockOnGesture, wake, type GesturePage } from '../../../audio/unlock.ts'
import type { FactionId } from '../../core/index.ts'
import { FactionAmbience } from './factionAmbienceSynth.ts'
import { SiegeWarDrums, crossfade, waveTension } from './siegeWarDrums.ts'
import { StationProximityAudio, starterStations } from './stationProximityAudio.ts'
import { Synth } from './synth.ts'
import { unit, type Listener, type SoundscapeBus, type SoundscapeVolumes, type Station } from './types.ts'

export interface CitySoundscapeOptions {
  faction: FactionId
  /** the city's seed: the same places and the same scatter each visit (1 if left out) */
  seed?: number
  /** where the stations are; the starter base's if left out, none with [] */
  stations?: readonly Station[]
  /** false: no ambient bed (something else plays one) */
  ambience?: boolean
  /** The host's buses. Asked for until it has both: a mixer may only exist after the first tap. Left out, the
   *  soundscape opens its own AudioContext on the first gesture. */
  output?: (bus: SoundscapeBus) => AudioNode | null
  volumes?: Partial<SoundscapeVolumes>
  muted?: boolean
  /** fewer voices on a phone (found out by itself if left out) */
  touch?: boolean
  /** for tests: the page whose gestures unlock sound, and the context to open */
  page?: GesturePage
  openContext?: () => AudioContext | null
}

export interface SiegeStart {
  /** 1 = the first: each further wave is fiercer */
  wave?: number
  /** 0..1, in place of the wave's own */
  intensity?: number
  /** whose horn is heard: the attackers' to warn of them, the city's own if left out */
  horn?: FactionId | null
}

interface Graph {
  ctx: BaseAudioContext
  ambience: GainNode
  /** under the ambience's volume: sinks as the drums come up */
  under: GainNode
  sfx: GainNode
  limiter: AudioNode | null
  synth: Synth
  air: FactionAmbience
  stations: StationProximityAudio
  war: SiegeWarDrums
}

/** s for a volume, a mute and the end to take effect without a click */
const SMOOTH = 0.05
const LEAVE = 0.4

export class CitySoundscape {
  private readonly o: CitySoundscapeOptions
  private readonly seed: number
  private readonly volumes: SoundscapeVolumes
  private faction: FactionId
  private stations: readonly Station[]
  private isMuted: boolean
  private own: AudioContext | null = null
  private g: Graph | null = null
  private last = -1
  private siege = { on: false, tension: 0 }
  private horn: { by: FactionId; force: boolean } | null = null
  private forget: (() => void)[] = []
  private over = false

  constructor(o: CitySoundscapeOptions) {
    this.o = o
    this.seed = o.seed ?? 1
    this.faction = o.faction
    this.stations = o.stations ?? starterStations(o.faction, this.seed)
    this.volumes = { master: unit(o.volumes?.master ?? 1), ambience: unit(o.volumes?.ambience ?? 1), sfx: unit(o.volumes?.sfx ?? 1) }
    this.isMuted = o.muted ?? false
    if (o.output) return // the host unlocks its own context
    const page = o.page ?? (typeof window === 'undefined' ? null : window)
    if (page) this.forget.push(unlockOnGesture(page, () => this.open(), () => this.own))
    if (typeof document !== 'undefined') {
      // a page out of sight is silent; unlockOnGesture wakes it when it comes back
      const hide = (): void => {
        if (document.hidden && this.own?.state === 'running') void this.own.suspend().catch(() => undefined)
      }
      document.addEventListener('visibilitychange', hide)
      this.forget.push(() => document.removeEventListener('visibilitychange', hide))
    }
  }

  /** Inside a tap or a key press: lets sound begin at once. Not needed otherwise, for every gesture is listened to
   *  (and never with `output`: that context is the host's). True once it runs. */
  unlock(): boolean {
    if (this.over || this.o.output) return !this.over && this.g !== null
    const ctx = this.open()
    return ctx ? wake(ctx) : false
  }

  /** Each frame while the player is in the city. */
  update(ear: Listener): void {
    if (this.over) return
    const g = (this.g ??= this.build())
    if (!g) return
    const now = g.ctx.currentTime
    // a context that sleeps keeps its clock still: nothing may pile up on that one moment
    if (now === this.last) return
    const dt = this.last < 0 ? 0 : Math.min(0.25, now - this.last)
    this.last = now
    const silent = this.isMuted || this.volumes.master === 0
    if (this.horn) {
      g.war.horn(this.horn.by, this.horn.force)
      this.horn = null
    }
    g.war.set(this.siege.on, this.siege.tension, this.faction)
    g.war.advance(now, dt, silent || this.volumes.sfx === 0)
    g.under.gain.setTargetAtTime(crossfade(g.war.k).bed, now, SMOOTH)
    g.air.step(this.o.ambience === false ? null : this.faction, now, silent || this.volumes.ambience === 0)
    g.stations.step(ear, now, g.war.k, silent || this.volumes.sfx === 0)
  }

  /** Into another faction's city: one bed fades into the other. Its stations, too, if they are given. */
  setFaction(faction: FactionId, stations?: readonly Station[]): void {
    this.faction = faction
    if (stations) this.setStations(stations)
  }

  /** The city has grown or been rebuilt. */
  setStations(stations: readonly Station[]): void {
    this.stations = stations
    this.g?.stations.set(stations)
  }

  /** A siege begins, or its next wave comes: the horn, and the drums rise under it. */
  startSiege(s: SiegeStart = {}): void {
    this.siege = { on: true, tension: s.intensity === undefined ? waveTension(s.wave ?? 1) : unit(s.intensity) }
    if (s.horn !== null) this.horn = { by: s.horn ?? this.faction, force: false }
  }

  /** How fierce it is now, 0..1: more drums, more notes, a quicker beat. */
  setSiegeIntensity(v: number): void {
    this.siege.tension = unit(v)
  }

  /** The drums die away and the city breathes again. */
  endSiege(): void {
    this.siege.on = false
  }

  /** One horn call, with or without a siege. */
  blowHorn(by: FactionId = this.faction): void {
    this.horn = { by, force: true }
  }

  setVolumes(v: Partial<SoundscapeVolumes>): void {
    for (const k of ['master', 'ambience', 'sfx'] as const) if (v[k] !== undefined) this.volumes[k] = unit(v[k])
    this.level()
  }

  getVolumes(): SoundscapeVolumes {
    return { ...this.volumes }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted
    this.level()
  }

  get muted(): boolean {
    return this.isMuted
  }

  /** Fades out, takes every node away, stops listening and closes a context of its own. Can be called twice.
   *  `fade` 0: at once. */
  dispose(fade = LEAVE): void {
    if (this.over) return
    this.over = true
    for (const f of this.forget) f()
    this.forget = []
    const { g, own } = this
    this.g = this.own = null
    const end = (): void => {
      if (g) {
        g.air.dispose()
        g.stations.dispose()
        g.war.dispose()
        g.synth.dispose()
        for (const n of [g.under, g.ambience, g.sfx, g.limiter]) n?.disconnect()
      }
      if (own && own.state !== 'closed') void own.close().catch(() => undefined)
    }
    if (!g || fade <= 0) return end()
    for (const p of [g.ambience.gain, g.sfx.gain]) p.setTargetAtTime(0, g.ctx.currentTime, fade / 5)
    setTimeout(end, fade * 1000)
  }

  /** What is going on (for a lab, or a test hook). */
  info() {
    const g = this.g
    return {
      ready: g !== null,
      state: g?.ctx.state ?? 'none',
      faction: this.faction,
      beds: g?.air.sounding ?? [],
      stations: g?.stations.levels ?? { blacksmith: 0, marketplace: 0, training: 0 },
      siege: { on: this.siege.on, level: g?.war.k ?? 0, tension: g?.war.tension ?? 0, strokes: g?.war.strokes ?? 0, horns: g?.war.horns ?? 0 },
      voices: { live: g?.synth.live() ?? 0, played: g?.synth.played ?? 0, dropped: g?.synth.dropped ?? 0 },
    }
  }

  private open(): AudioContext | null {
    if (this.over || this.own) return this.own
    if (this.o.openContext) this.own = this.o.openContext()
    else {
      const AC = audioContextClass()
      if (AC) this.own = new AC()
    }
    return this.own
  }

  private level(): void {
    const g = this.g
    if (!g) return
    const { master, ambience, sfx } = this.volumes
    const k = this.isMuted ? 0 : master
    g.ambience.gain.setTargetAtTime(k * ambience, g.ctx.currentTime, SMOOTH)
    g.sfx.gain.setTargetAtTime(k * sfx, g.ctx.currentTime, SMOOTH)
  }

  private build(): Graph | null {
    let ambienceOut: AudioNode
    let sfxOut: AudioNode
    let limiter: DynamicsCompressorNode | null = null
    if (this.o.output) {
      const a = this.o.output('ambience')
      const s = this.o.output('sfx')
      if (!a || !s) return null
      ambienceOut = a
      sfxOut = s
    } else {
      if (!this.own) return null
      limiter = this.own.createDynamicsCompressor()
      limiter.threshold.value = -8
      limiter.ratio.value = 12
      limiter.connect(this.own.destination)
      ambienceOut = sfxOut = limiter
    }
    const ctx = ambienceOut.context
    const ambience = ctx.createGain()
    const under = ctx.createGain()
    const sfx = ctx.createGain()
    // both come up from nothing
    ambience.gain.value = sfx.gain.value = 0
    under.connect(ambience)
    ambience.connect(ambienceOut)
    sfx.connect(sfxOut)
    const touch = this.o.touch ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)
    const synth = new Synth(ctx, { ambience: under, sfx }, this.seed, touch)
    const stations = new StationProximityAudio(synth, sfx, ctx.currentTime)
    stations.set(this.stations)
    this.g = { ctx, ambience, under, sfx, limiter, synth, air: new FactionAmbience(synth, under), stations, war: new SiegeWarDrums(synth, sfx, this.faction) }
    this.level()
    return this.g
  }
}

export function createCitySoundscape(o: CitySoundscapeOptions): CitySoundscape {
  return new CitySoundscape(o)
}
