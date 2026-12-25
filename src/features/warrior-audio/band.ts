// Plays voices.ts through the game's own mixer: its Music and Effects buses, so the mute button, every slider and switch in
// Settings, the ducking and the limiter hold, and its first-touch unlock is ours too. Audio nodes are made only when
// something begins to sound, never because a frame has passed.
import { RATE } from '../../audio/dsp.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { HOLD } from '../../game/hold-charge.ts'
import { inWorker, type Bake } from './bake.ts'
import type { Voice } from './voices.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'music' | 'effects'): AudioNode | null
}

export type Cue = `impact-${FactionId}` | 'parry' | 'cannon' | 'horn' | 'victory'

/** Loudness before the mixer. The game has sounds of its own for blows and parries, so those only lie under them. */
export const TRIM = {
  low: 0.075, frame: 0.03, bed: 0.022, hum: 0.055,
  accent: { gale: 0.026, stone: 0.05, tide: 0.03, flame: 0.03 } as Readonly<Record<FactionId, number>>,
  impact: 0.12, parry: 0.06, cannon: 0.17, horn: 0.075, victory: 0.09,
} as const

/** Notes and cues at once, and the seconds one kind of cue rests before it is heard again. */
export const CAP = { notes: 8, cues: 5, gap: { impact: 0.12, parry: 0.12, cannon: 0.16, horn: 4, victory: 4 } } as const
type Kind = keyof typeof CAP.gap
const KINDS = Object.keys(CAP.gap) as Kind[]
const kindOf = (cue: Cue): Kind => (cue.startsWith('impact') ? 'impact' : (cue as Kind))

/** Each faction's hum: how high it starts. */
const HUM_RATE: Readonly<Record<FactionId, number>> = { stone: 0.75, flame: 1, tide: 1.12, gale: 1.33 }
/** One blow never sounds quite like the last. (The horn and the win stay in tune with the music.) */
const VARY = [1, 0.965, 1.03, 0.985, 1.015] as const

/** A handful of places that are free again once their sound has ended. */
class Places {
  private readonly ends: Float64Array
  constructor(n: number) {
    this.ends = new Float64Array(n)
  }
  take(now: number, end: number): boolean {
    const { ends } = this
    for (let i = 0; i < ends.length; i++) {
      if (ends[i] > now) continue
      ends[i] = end
      return true
    }
    return false
  }
}

interface Held { src: AudioBufferSourceNode; amp: GainNode }

export class Band {
  /** what has been started, per sound; and audio nodes made in all (for checks) */
  readonly played: Partial<Record<Voice, number>> = {}
  nodes = 0
  private readonly bus: Bus
  private readonly bake: Bake
  private readonly buffers = new Map<Voice, AudioBuffer>()
  private readonly asked = new Set<Voice>()
  private readonly stops: (() => void)[] = []
  private readonly notes = new Places(CAP.notes)
  private readonly cues = new Places(CAP.cues)
  private readonly last = new Float64Array(KINDS.length).fill(-1e9)
  private ctx: AudioContext | null = null
  private pulse: GainNode | null = null
  private pulseOn = false
  private turn = 0
  private bedOf: FactionId | null = null
  private bed: Held | null = null
  private bedAt = 0
  private humming: Held | null = null

  constructor(bus: Bus, bake: Bake = inWorker) {
    this.bus = bus
    this.bake = bake
  }

  /** Every frame until the first touch has opened the game's sound; then it costs one look. */
  open(): boolean {
    if (this.ctx) return true
    const ctx = this.bus.getContext()
    const music = ctx && this.bus.output('music')
    if (!ctx || !music) return false
    this.ctx = ctx
    this.pulse = ctx.createGain()
    this.pulse.gain.value = 0
    this.pulse.connect(music)
    this.nodes++
    this.want('parry', 'low-drum', 'frame-drum', 'hum', 'horn', 'cannon', ...FACTION_IDS.map((f) => `impact-${f}` as const), 'victory')
    return true
  }

  /** Sound can be heard now. A clock that stands still gets nothing, or all of it would come out at once later. */
  private get live(): AudioContext | null {
    const { ctx } = this
    return ctx && ctx.state === 'running' && !this.bus.muted ? ctx : null
  }

  private want(...ids: Voice[]): void {
    const { ctx } = this
    const list = ids.filter((id) => !this.asked.has(id))
    if (!ctx || !list.length) return
    for (const id of list) this.asked.add(id)
    this.stops.push(this.bake(list, (id, data) => {
      const buf = ctx.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      this.buffers.set(id, buf)
    }))
  }

  private start(id: Voice, into: AudioNode, gain: number, rate: number, at: number, loop = false): Held | null {
    const buf = this.buffers.get(id)
    if (!buf || !this.ctx) return null
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.loop = loop
    src.playbackRate.value = rate
    const amp = this.ctx.createGain()
    amp.gain.value = gain
    src.connect(amp)
    amp.connect(into)
    src.onended = () => amp.disconnect()
    src.start(at)
    this.nodes += 2
    this.played[id] = (this.played[id] ?? 0) + 1
    return { src, amp }
  }

  // ---- the pulse ----

  /** Opens or closes the pulse. What was planned a moment ahead goes silent with it. */
  setPulse(on: boolean): void {
    if (on === this.pulseOn || !this.ctx || !this.pulse) return
    this.pulseOn = on
    this.pulse.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 0.02 : 0.05)
  }

  /** One note of the pulse at `at` on the audio clock. */
  note(id: 'low-drum' | 'frame-drum' | `accent-${FactionId}`, gain: number, rate: number, at: number): void {
    const ctx = this.live
    const buf = this.buffers.get(id)
    if (!ctx || !buf || !this.pulse) return
    const t = Math.max(ctx.currentTime, at)
    // (the places are counted by when a note sounds: a step is planned up to 0.3 s ahead)
    if (this.notes.take(t, t + buf.duration / rate)) this.start(id, this.pulse, gain, rate, t)
  }

  // ---- the bed ----

  /** Which faction's bed lies under everything, and how loud (0..1). Call it now and then, not every frame. */
  setBed(faction: FactionId, level: number): void {
    const { ctx } = this
    const into = ctx && this.bus.output('music')
    if (!ctx || !into) return
    const id = `bed-${faction}` as const
    this.want(id, `accent-${faction}`)
    if (this.bedOf !== faction) {
      this.letGo(this.bed, 0.6)
      this.bed = null
      this.bedOf = faction
    }
    if (!this.bed) {
      if (level <= 0) return
      this.bed = this.start(id, into, 0, 1, ctx.currentTime, true)
      this.bedAt = 0
      if (!this.bed) return
    }
    if (Math.abs(level - this.bedAt) < 0.04 && (level > 0 || this.bedAt === 0)) return
    this.bedAt = level
    this.bed.amp.gain.setTargetAtTime(TRIM.bed * level, ctx.currentTime, 0.9)
  }

  /** Fades out over about three times `tau` seconds, then ends. */
  private letGo(h: Held | null, tau: number): void {
    if (!h || !this.ctx) return
    const now = this.ctx.currentTime
    h.amp.gain.cancelScheduledValues(now)
    h.amp.gain.setTargetAtTime(0, now, tau)
    h.src.stop(now + tau * 6)
  }

  // ---- the fight ----

  /** A charge begins: the hum climbs by itself to where a full charge is, planned once. */
  humOn(faction: FactionId): void {
    const ctx = this.live
    const into = ctx && this.bus.output('effects')
    if (this.humming || !ctx || !into) return
    const low = HUM_RATE[faction]
    const h = (this.humming = this.start('hum', into, 0, low, ctx.currentTime, true))
    if (!h) return
    const t = ctx.currentTime
    const full = t + HOLD.full
    h.amp.gain.setValueAtTime(0, t)
    h.amp.gain.linearRampToValueAtTime(TRIM.hum * 0.35, t + 0.08)
    h.amp.gain.linearRampToValueAtTime(TRIM.hum, full)
    h.src.playbackRate.setValueAtTime(low, t)
    h.src.playbackRate.linearRampToValueAtTime(low * 1.6, full)
  }

  humOff(): void {
    this.letGo(this.humming, 0.035)
    this.humming = null
  }

  /** True when it sounds. `rate` under 1 is bigger and lower. */
  cue(id: Cue, gain = 1, rate = 1): boolean {
    const ctx = this.live
    const into = ctx && this.bus.output('effects')
    const buf = this.buffers.get(id)
    if (!ctx || !into || !buf || !(gain > 0.02)) return false
    const now = ctx.currentTime
    const kind = kindOf(id)
    const k = KINDS.indexOf(kind)
    if (now - this.last[k] < CAP.gap[kind]) return false
    if (!this.cues.take(now, now + buf.duration / rate)) return false
    this.last[k] = now
    const vary = kind === 'horn' || kind === 'victory' ? 1 : VARY[this.turn++ % VARY.length]
    this.start(id, into, TRIM[kind] * Math.min(1, gain), rate * vary, now)
    return true
  }

  dispose(): void {
    for (const stop of this.stops) stop()
    this.stops.length = 0
    this.humOff()
    this.letGo(this.bed, 0.1)
    this.bed = null
    this.pulse?.disconnect()
    this.pulse = null
    this.ctx = null
    this.buffers.clear()
    this.asked.clear()
  }

  info() {
    return {
      open: !!this.ctx, state: this.ctx?.state ?? null, made: [...this.buffers.keys()], played: { ...this.played }, nodes: this.nodes,
      bed: this.bed ? this.bedOf : null, bedLevel: this.bedAt, hum: !!this.humming, pulse: this.pulseOn,
    }
  }
}
