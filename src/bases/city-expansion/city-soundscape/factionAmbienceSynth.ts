// The air of each faction's city. A bed of filtered noise and low tones that breathes with a wind (or a swell) of its
// own, and small sounds scattered over it. Changing city lets one bed fade into the other.
//   Tide: icy surf, wind chimes.   Stone: canyon breeze, a far, low resonance.
//   Flame: forge rumble, crackle.  Gale: alpine wind, wooden flutter.

import type { FactionId } from '../../core/index.ts'
import type { Shot, Synth } from './synth.ts'
import { pickBetween } from './types.ts'

export const AMBIENCE = {
  /** s for one city's bed to give way to another's */
  cross: 2.5,
  /** s between two moves of the wind in the filters, and how smoothly they follow */
  tick: 0.1,
  follow: 0.18,
} as const

/** What makes a layer rise and fall: gusts (never quite the same), a surf's swell, or nothing. */
type Breath = 'gust' | 'swell' | 'still'

export interface NoiseBed {
  filter: BiquadFilterType
  hz: number
  q: number
  gain: number
  by: Breath
  /** share of the loudness that comes and goes (0..1), and how far the pitch goes with it (x hz at the top) */
  depth: number
  sweep: number
}

export interface ToneBed {
  hz: number
  gain: number
  /** Hz between its two halves: a slow beating */
  beat: number
  by: Breath
  depth: number
}

/** A small sound over the bed. `wind` is how strong the breath is now (0..1). */
export interface Speck {
  id: string
  /** s between two of them */
  every: readonly [number, number]
  /** in still air it comes this much more seldom (1 = the wind is all the same to it) */
  calm: number
  gain: number
  echo: number
  build: (s: Shot, rnd: () => number, wind: number) => void
}

export interface CityAir {
  /** evens the four out */
  trim: number
  noise: readonly NoiseBed[]
  tones: readonly ToneBed[]
  specks: readonly Speck[]
}

const TAU = Math.PI * 2
/** Glass and ice ring in ratios no string has. */
const GLASS: readonly (readonly [number, number, number])[] = [[1, 2.4, 1], [2.76, 1.3, 0.42], [5.4, 0.6, 0.18]]
const WOOD: readonly (readonly [number, number, number])[] = [[1, 0.11, 1], [2.57, 0.06, 0.5], [4.6, 0.03, 0.25]]
const CHIME_STEPS = [0, 2, 5, 7, 10, 14] as const
const step = (hz: number, semitones: number): number => hz * Math.pow(2, semitones / 12)

function ring(s: Shot, of: typeof GLASS, hz: number, gain: number, at = 0): void {
  s.strike(of.map(([r, d, g]) => [hz * r, d, g] as const), gain, at)
}

export const CITY_AIR: Readonly<Record<FactionId, CityAir>> = {
  tide: {
    trim: 1,
    noise: [
      { filter: 'lowpass', hz: 420, q: 0.5, gain: 0.2, by: 'swell', depth: 0.75, sweep: 2.1 }, // the wave's body
      { filter: 'bandpass', hz: 2600, q: 0.5, gain: 0.075, by: 'swell', depth: 0.94, sweep: 1.5 }, // its foam
      { filter: 'highpass', hz: 6200, q: 0.6, gain: 0.011, by: 'gust', depth: 0.7, sweep: 1.2 }, // frost in the air
    ],
    tones: [],
    specks: [
      {
        id: 'chimes', every: [2.2, 6.5], calm: 2.2, gain: 0.05, echo: 0.5,
        build: (s, rnd, wind) => {
          const n = 1 + Math.floor(rnd() * (1.5 + wind * 3))
          let at = 0
          for (let i = 0; i < n; i++) {
            ring(s, GLASS, step(1174, CHIME_STEPS[Math.floor(rnd() * CHIME_STEPS.length)]), 0.5 + rnd() * 0.5, at)
            at += 0.09 + rnd() * 0.32
          }
        },
      },
      {
        id: 'ice', every: [9, 22], calm: 1, gain: 0.07, echo: 0.6,
        build: (s, rnd) => {
          const hz = 240 + rnd() * 160
          s.tone({ wave: 'triangle', from: hz, to: hz * 0.62, attack: 0.05, fall: 0.9, gain: 0.6 })
          s.burst({ filter: 'bandpass', from: 1900, to: 700, q: 6, attack: 0.02, fall: 0.5, gain: 0.7 })
        },
      },
    ],
  },
  stone: {
    trim: 1,
    noise: [
      { filter: 'bandpass', hz: 340, q: 0.55, gain: 0.17, by: 'gust', depth: 0.65, sweep: 1.7 }, // breeze between walls
      { filter: 'bandpass', hz: 880, q: 3.2, gain: 0.05, by: 'gust', depth: 0.9, sweep: 1.35 }, // the canyon's mouth
      { filter: 'highpass', hz: 3600, q: 0.5, gain: 0.006, by: 'gust', depth: 0.8, sweep: 1 }, // sand
    ],
    tones: [
      { hz: 55, gain: 0.03, beat: 0.23, by: 'still', depth: 0 },
      { hz: 110.4, gain: 0.012, beat: 0.31, by: 'gust', depth: 0.6 },
    ],
    specks: [
      {
        id: 'resonance', every: [8, 18], calm: 1, gain: 0.1, echo: 0.8,
        build: (s, rnd) => {
          const hz = step(65, [0, 3, 5][Math.floor(rnd() * 3)])
          for (const [r, g] of [[1, 1], [2.01, 0.5], [3.02, 0.22]]) s.tone({ from: hz * r, attack: 1.3, hold: 0.4, fall: 2.8, gain: g })
        },
      },
      {
        id: 'pebbles', every: [6, 15], calm: 1.5, gain: 0.045, echo: 0.7,
        build: (s, rnd) => {
          let at = 0
          let gap = 0.2 + rnd() * 0.12
          for (let i = 0, n = 3 + Math.floor(rnd() * 4); i < n; i++) {
            ring(s, WOOD, 900 + rnd() * 900, 1 - i / (n + 1), at)
            at += gap
            gap *= 0.74 // it bounces quicker and quicker
          }
        },
      },
    ],
  },
  flame: {
    trim: 1,
    noise: [
      { filter: 'lowpass', hz: 95, q: 0.9, gain: 0.62, by: 'gust', depth: 0.35, sweep: 1.25 }, // the furnaces below
      { filter: 'bandpass', hz: 420, q: 0.6, gain: 0.1, by: 'swell', depth: 0.7, sweep: 1.4 }, // their draught
      { filter: 'bandpass', hz: 1500, q: 0.7, gain: 0.018, by: 'gust', depth: 0.5, sweep: 1.2 }, // hiss
    ],
    tones: [{ hz: 48, gain: 0.034, beat: 0.4, by: 'gust', depth: 0.4 }],
    specks: [
      {
        id: 'crackle', every: [0.12, 0.7], calm: 1.4, gain: 0.085, echo: 0.1,
        build: (s, rnd) => {
          let at = 0
          for (let i = 0, n = 1 + Math.floor(rnd() * 4); i < n; i++) {
            const hz = 1100 + rnd() * rnd() * 4200
            s.burst({ filter: 'bandpass', from: hz, q: 2.5, at, attack: 0.001, fall: 0.012 + rnd() * 0.035, gain: 0.3 + rnd() * rnd() })
            at += 0.012 + rnd() * 0.07
          }
        },
      },
      {
        id: 'log', every: [5, 13], calm: 1, gain: 0.1, echo: 0.3,
        build: (s, rnd) => {
          s.tone({ from: 150 + rnd() * 50, to: 62, glide: 0.09, fall: 0.3, gain: 0.8 })
          s.burst({ filter: 'bandpass', from: 1700, to: 600, q: 1, attack: 0.002, fall: 0.35, gain: 0.5 })
        },
      },
    ],
  },
  gale: {
    trim: 1,
    noise: [
      { filter: 'bandpass', hz: 520, q: 0.5, gain: 0.15, by: 'gust', depth: 0.82, sweep: 2 }, // wind on the heights
      { filter: 'bandpass', hz: 1050, q: 9, gain: 0.05, by: 'gust', depth: 0.97, sweep: 1.7 }, // whistling in the eaves
      { filter: 'highpass', hz: 3000, q: 0.5, gain: 0.014, by: 'gust', depth: 0.9, sweep: 1.3 }, // its thin edge
    ],
    tones: [],
    specks: [
      {
        // slats and prayer boards rattling on their cords: quicker and longer the harder it blows
        id: 'flutter', every: [1.4, 4], calm: 2, gain: 0.07, echo: 0.25,
        build: (s, rnd, wind) => {
          const hz = 380 + rnd() * 320
          const n = 4 + Math.floor(wind * 7 + rnd() * 2)
          let at = 0
          for (let i = 0; i < n; i++) {
            const swell = Math.sin(((i + 1) / (n + 1)) * Math.PI)
            s.strike(WOOD.slice(0, 2).map(([r, d, g]) => [hz * r, d, g] as const), (0.35 + 0.65 * swell) * (0.7 + rnd() * 0.3), at, 0.97 + rnd() * 0.06)
            at += (0.13 - wind * 0.06) * (0.8 + rnd() * 0.4)
          }
        },
      },
      {
        id: 'bamboo', every: [4, 10], calm: 2.5, gain: 0.08, echo: 0.5,
        build: (s, rnd) => {
          let at = 0
          for (let i = 0, n = 1 + Math.floor(rnd() * 3); i < n; i++) {
            const hz = step(294, CHIME_STEPS[Math.floor(rnd() * CHIME_STEPS.length)])
            s.strike([[hz, 0.34, 1], [hz * 2.7, 0.12, 0.3]], 0.6 + rnd() * 0.4, at)
            at += 0.14 + rnd() * 0.3
          }
        },
      },
    ],
  },
}

/** The wind at `t` seconds, 0..1. Three waves that never line up the same way twice. */
export function gustAt(t: number, phase = 0): number {
  const w = Math.sin((t / 13.1) * TAU + phase) * 0.5 + Math.sin((t / 7.3) * TAU + phase * 2.3) * 0.32 + Math.sin((t / 3.1) * TAU + phase * 4.1) * 0.18
  return 0.5 + 0.5 * w
}

/** The surf at `t` seconds, 0..1: a wave gathers, breaks, and draws back slowly. Every wave has its own height. */
export function swellAt(t: number, phase = 0): number {
  const at = t / 8.6 + phase
  const n = Math.floor(at)
  const u = at - n
  const size = 0.72 + 0.28 * Math.sin(n * 2.4 + phase)
  const k = u < 0.32 ? Math.sin((u / 0.32) * (Math.PI / 2)) ** 2 : Math.cos(((u - 0.32) / 0.68) * (Math.PI / 2)) ** 1.6
  return size * k
}

const breathAt = (by: Breath, t: number, phase: number): number => (by === 'still' ? 1 : by === 'gust' ? gustAt(t, phase) : swellAt(t, phase))

/** How loud a layer is at a breath of `b` (0..1): `gain` at the top. */
export const layerGain = (gain: number, depth: number, b: number): number => gain * (1 - depth * (1 - b))

/** One city's air while it is heard. */
class Bed {
  readonly faction: FactionId
  private readonly air: CityAir
  private readonly synth: Synth
  private readonly out: GainNode
  private readonly sources: AudioScheduledSourceNode[] = []
  private readonly nodes: AudioNode[] = []
  private readonly moved: { by: Breath; gain: AudioParam; loud: number; depth: number; hz?: AudioParam; base: number; sweep: number }[] = []
  private readonly due: number[]
  private readonly phase: number
  private tickAt = -Infinity
  /** audio clock: when it has faded out (Infinity while wanted) */
  gone = Infinity

  constructor(synth: Synth, dest: AudioNode, faction: FactionId, now: number) {
    this.synth = synth
    this.faction = faction
    this.air = CITY_AIR[faction]
    const { ctx, rnd } = synth
    this.phase = rnd() * TAU
    this.out = ctx.createGain()
    this.out.gain.setValueAtTime(0, now)
    this.out.gain.linearRampToValueAtTime(this.air.trim, now + AMBIENCE.cross)
    this.out.connect(dest)
    for (const l of this.air.noise) {
      const src = ctx.createBufferSource()
      src.buffer = synth.noise
      src.loop = true
      const f = ctx.createBiquadFilter()
      f.type = l.filter
      f.frequency.value = l.hz
      f.Q.value = l.q
      const amp = ctx.createGain()
      amp.gain.value = 0
      src.connect(f)
      f.connect(amp)
      amp.connect(this.out)
      src.start(now, rnd() * (synth.noise.duration - 0.1))
      this.sources.push(src)
      this.nodes.push(f, amp)
      this.moved.push({ by: l.by, gain: amp.gain, loud: l.gain, depth: l.depth, hz: f.frequency, base: l.hz, sweep: l.sweep })
    }
    for (const l of this.air.tones) {
      const amp = ctx.createGain()
      amp.gain.value = 0
      amp.connect(this.out)
      for (const side of [-0.5, 0.5]) {
        const osc = ctx.createOscillator()
        osc.frequency.value = l.hz + side * l.beat
        osc.connect(amp)
        osc.start(now)
        this.sources.push(osc)
      }
      this.nodes.push(amp)
      this.moved.push({ by: l.by, gain: amp.gain, loud: l.gain / 2, depth: l.depth, base: l.hz, sweep: 1 })
    }
    this.due = this.air.specks.map((s) => now + 0.5 + rnd() * s.every[1])
  }

  step(now: number, silent: boolean): void {
    if (now - this.tickAt >= AMBIENCE.tick) {
      this.tickAt = now
      for (const m of this.moved) {
        const b = breathAt(m.by, now, this.phase)
        m.gain.setTargetAtTime(layerGain(m.loud, m.depth, b), now, AMBIENCE.follow)
        if (m.hz && m.sweep !== 1) m.hz.setTargetAtTime(m.base * (1 + (m.sweep - 1) * b), now, AMBIENCE.follow)
      }
    }
    if (this.gone !== Infinity) return
    const { rnd } = this.synth
    const wind = gustAt(now, this.phase)
    this.air.specks.forEach((s, i) => {
      if (now < this.due[i]) return
      this.due[i] = now + pickBetween(rnd, s.every) * (s.calm + (1 - s.calm) * wind)
      if (silent) return
      this.synth.shot(this.out, { gain: s.gain * (0.55 + rnd() * 0.45), pan: rnd() * 1.5 - 0.75, echo: s.echo, bus: 'ambience' }, (shot) => s.build(shot, rnd, wind))
    })
  }

  fade(now: number): void {
    this.gone = now + AMBIENCE.cross
    const p = this.out.gain
    // (from where a fade-in may have got to)
    const at = p.value
    p.cancelScheduledValues(now)
    p.setValueAtTime(at, now)
    p.linearRampToValueAtTime(0, this.gone)
  }

  dispose(): void {
    for (const s of this.sources) {
      s.stop()
      s.disconnect()
    }
    for (const n of this.nodes) n.disconnect()
    this.out.disconnect()
  }
}

/** The bed of the city one walks in, and whichever is fading out behind it. */
export class FactionAmbience {
  private readonly synth: Synth
  private readonly dest: AudioNode
  private beds: Bed[] = []

  constructor(synth: Synth, dest: AudioNode) {
    this.synth = synth
    this.dest = dest
  }

  get sounding(): FactionId[] {
    return this.beds.map((b) => b.faction)
  }

  /** Each tick: whose city it is (null: none), and whether small sounds may be left out (muted). */
  step(faction: FactionId | null, now: number, silent: boolean): void {
    let here = this.beds.find((b) => b.gone === Infinity)
    if (here && here.faction !== faction) {
      here.fade(now)
      here = undefined
    }
    if (!here && faction) this.beds.push(new Bed(this.synth, this.dest, faction, now))
    this.beds = this.beds.filter((b) => {
      if (now > b.gone) {
        b.dispose()
        return false
      }
      b.step(now, silent)
      return true
    })
  }

  dispose(): void {
    for (const b of this.beds) b.dispose()
    this.beds = []
  }
}
