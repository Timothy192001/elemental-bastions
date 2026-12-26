// Plays recipes.ts with Web Audio, on the game's own AudioContext and through its one limiter: a second context beside it
// would add up with it past full scale, and be one more for an iPhone to put to sleep. A gain per group follows the
// game's sliders, switches and mute through the game's own rule (mix.ts); the city's sound mixer gives the drums a level
// that is not the Music slider's, so they join the mixer behind its groups.
import { groupLevel, type MixVolumes } from '../../game/mix.ts'
import type { Mixer } from '../../game/mixer.ts'
import { lengthOf, type Recipe } from './recipes.ts'

export type Group = 'music' | 'effects' | 'ambience'
const GROUPS: readonly Group[] = ['music', 'effects', 'ambience']

/** Loudness of each group before the player's slider: all of it lies under the game's own sound. */
export const TRIM: Readonly<Record<Group, number>> = { music: 0.096, effects: 0.158, ambience: 0.114 }
/** Sounds at once; one more is left out. */
export const MOST = 18

export interface Shot {
  /** s on the engine's clock; now if left out */
  at?: number
  gain?: number
  /** pitch and pace against the recipe */
  rate?: number
  pan?: number
}

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  getContext(): AudioContext | null
  getMixer(): Mixer | null
}

interface Graph {
  ctx: AudioContext
  groups: Record<Group, GainNode>
  air: AudioBuffer
  grit: AudioBuffer
}

const SILENT = 0.0001

export class DrumEngine {
  private graph: Graph | null = null
  private level: Record<Group, number> = { music: 0, effects: 0, ambience: 0 }
  private voices = 0
  private readonly bus: Bus
  private gone = false
  /** sounds played (for checks) */
  readonly played: Record<string, number> = {}

  constructor(bus: Bus) {
    this.bus = bus
  }

  /** The game opens its sound at the first tap; from then on this has a place in it. */
  private open(): Graph | null {
    if (this.graph || this.gone) return this.graph
    const ctx = this.bus.getContext()
    const mixer = ctx && this.bus.getMixer()
    if (!mixer) return null
    const groups = {} as Record<Group, GainNode>
    for (const g of GROUPS) {
      groups[g] = ctx.createGain()
      groups[g].gain.value = this.level[g] * TRIM[g]
      // (where the mixer's own groups meet, ahead of the limiter)
      groups[g].connect(mixer['pre'])
    }
    return (this.graph = { ctx, groups, air: noise(ctx, false), grit: noise(ctx, true) })
  }

  /** The player's sliders, switches and mute. */
  setLevels(v: MixVolumes, muted: boolean): void {
    for (const g of GROUPS) {
      const to = groupLevel(v, g, muted)
      if (to === this.level[g]) continue
      this.level[g] = to
      const p = this.graph?.groups[g].gain
      p?.setTargetAtTime(to * TRIM[g], this.graph!.ctx.currentTime, 0.04)
    }
  }

  get running(): boolean {
    return this.open()?.ctx.state === 'running'
  }

  get now(): number {
    return this.graph?.ctx.currentTime ?? 0
  }

  /** False when nothing was played: no tap yet, that group is off, or too much sounds already. */
  play(id: string, r: Recipe, group: Group, shot: Shot = {}): boolean {
    const { graph } = this
    if (!graph || !this.running || this.level[group] <= 0 || this.voices >= MOST) return false
    const { ctx } = graph
    const t = Math.max(ctx.currentTime, shot.at ?? 0)
    const rate = shot.rate ?? 1
    const out = ctx.createGain()
    out.gain.value = shot.gain ?? 1
    let last: AudioNode = out
    if (shot.pan && typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner()
      pan.pan.value = shot.pan
      last = out.connect(pan)
    }
    last.connect(graph.groups[group])

    const begin = (src: AudioScheduledSourceNode, l: { at?: number; dur: number; gain: number; attack?: number }, tail: AudioNode): void => {
      const from = t + (l.at ?? 0) / rate
      const end = from + l.dur / rate
      const amp = ctx.createGain()
      amp.gain.setValueAtTime(SILENT, from)
      amp.gain.linearRampToValueAtTime(l.gain, from + Math.min(l.attack ?? 0.005, l.dur * 0.9) / rate)
      amp.gain.exponentialRampToValueAtTime(SILENT, end)
      tail.connect(amp).connect(out)
      src.stop(end + 0.01)
    }
    for (const l of r.tones ?? []) {
      const o = ctx.createOscillator()
      const from = t + (l.at ?? 0) / rate
      o.type = l.wave ?? 'sine'
      o.frequency.setValueAtTime(l.from * rate, from)
      if (l.to) o.frequency.exponentialRampToValueAtTime(l.to * rate, from + (l.glide ?? l.dur) / rate)
      o.start(from)
      begin(o, l, o)
    }
    for (const l of r.noises ?? []) {
      const src = ctx.createBufferSource()
      const from = t + (l.at ?? 0) / rate
      const len = l.dur / rate
      src.buffer = l.source === 'grit' ? graph.grit : graph.air
      src.loop = true
      const f = ctx.createBiquadFilter()
      f.type = l.filter
      f.Q.value = l.q ?? 0.7
      f.frequency.setValueAtTime(l.from * rate, from)
      if (l.via) f.frequency.exponentialRampToValueAtTime(l.via * rate, from + len * (l.turn ?? 0.5))
      if (l.to) f.frequency.exponentialRampToValueAtTime(l.to * rate, from + len)
      src.connect(f)
      src.start(from, Math.random() * src.buffer.duration) // (another stretch of noise each time)
      begin(src, l, f)
    }
    // one silent node lives as long as the whole sound, and clears it away
    const end = ctx.createOscillator()
    this.voices++
    end.onended = () => {
      this.voices--
      last.disconnect()
    }
    end.start(t)
    end.stop(t + lengthOf(r) / rate + 0.03)
    this.played[id] = (this.played[id] ?? 0) + 1
    return true
  }

  info() {
    return { state: this.graph?.ctx.state ?? 'none', voices: this.voices, levels: { ...this.level }, played: { ...this.played } }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const g of GROUPS) this.graph?.groups[g].disconnect()
    this.graph = null
  }
}

/** Two seconds of noise. `grit`: some fifty snaps a second, each dying away at once. */
function noise(ctx: BaseAudioContext, grit: boolean): AudioBuffer {
  const n = Math.round(ctx.sampleRate * 2)
  const buf = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = buf.getChannelData(0)
  const snap = 50 / ctx.sampleRate
  const fade = Math.exp(-1 / (ctx.sampleRate * 0.0012))
  let e = 0
  for (let i = 0; i < n; i++) {
    if (!grit) e = 1
    else if (Math.random() < snap) e = 0.3 + 0.7 * Math.random()
    else e *= fade
    d[i] = e * (Math.random() * 2 - 1)
  }
  return buf
}
