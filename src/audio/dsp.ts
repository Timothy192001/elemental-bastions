// The small synthesizer behind the combat sound pack: writes sound into plain arrays, no Web Audio and no files.
// A `Clip` is a mono sound being built up from layers: filtered noise that flutters, gliding tones, struck
// resonances (stone, ice, metal) and scattered grains (debris, sparks). Seeded, so a sound is the same every time.

/** Samples a second. 32 kHz keeps everything a phone speaker can play at a third less work and memory. */
export const RATE = 32000

/** A small seeded random number generator, 0..1 (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Loudness over a layer's life. `u` 0..1. A linear rise, a held part, then a fall that is steeper the higher `fall`. */
export function envelope(u: number, attack: number, hold: number, fall: number): number {
  if (u < 0 || u >= 1) return 0
  if (u < attack) return u / attack
  if (u < attack + hold) return 1
  const v = 1 - (u - attack - hold) / (1 - attack - hold)
  return Math.pow(v, fall)
}

interface Shape {
  /** when it starts, how long it lasts (s), how loud */
  at?: number
  dur: number
  gain: number
  /** share of `dur` spent rising / held; how steeply it dies away (1 = straight, 3 = a hit) */
  attack?: number
  hold?: number
  fall?: number
}

export interface NoiseLayer extends Shape {
  filter: 'low' | 'band' | 'high'
  /** cutoff at the start, and at the end if it sweeps (Hz) */
  from: number
  to?: number
  q?: number
  /** turbulence: how fast (Hz) and how much (0..1) the loudness and the cutoff wander */
  flutter?: { hz: number; depth: number }
  /** overdrive before mixing: gives low layers the overtones a phone speaker can play */
  drive?: number
}

export interface ToneLayer extends Shape {
  from: number
  to?: number
  /** the glide's share of the length (a drum's pitch falls fast, then stays) */
  glide?: number
  drive?: number
  /** a second oscillator bending the first: its pitch ratio and strength (hums, metal, electricity) */
  fm?: { ratio: number; index: number }
  /** a steady wobble in loudness */
  beat?: { hz: number; depth: number }
}

export interface StrikeLayer {
  at?: number
  gain: number
  /** resonances struck at once: pitch (Hz), seconds to die away, loudness */
  modes: readonly (readonly [number, number, number])[]
}

export interface GrainLayer extends Shape {
  count: number
  /** each grain: pitch range (Hz), length range (s), resonance */
  pitch: readonly [number, number]
  len: readonly [number, number]
  q?: number
}

export class Clip {
  readonly data: Float32Array
  readonly rnd: () => number

  constructor(seconds: number, seed: number) {
    this.data = new Float32Array(Math.ceil(seconds * RATE))
    this.rnd = seeded(seed)
  }

  /** A random number round 1, for variation between takes. */
  vary(by: number): number {
    return 1 + (this.rnd() * 2 - 1) * by
  }

  noise(l: NoiseLayer): this {
    const { data, rnd } = this
    const start = Math.round((l.at ?? 0) * RATE)
    const n = Math.min(Math.round(l.dur * RATE), data.length - start)
    const attack = l.attack ?? 0.01
    const hold = l.hold ?? 0
    const fall = l.fall ?? 2
    const damp = 1 / Math.max(0.3, l.q ?? 0.7)
    const ratio = (l.to ?? l.from) / l.from
    const drive = l.drive ?? 0
    // a narrow band lets less noise through: make up for it so `gain` means about the same everywhere
    const makeup = l.filter === 'band' ? Math.sqrt(1 + (l.q ?? 0.7) * 2) : l.filter === 'low' ? Math.min(6, Math.sqrt(RATE / 2 / l.from)) : 1
    let ic1 = 0
    let ic2 = 0
    let g = 0
    let a1 = 0
    let wander = 0
    let next = 0
    let step = 0
    for (let i = 0; i < n; i++) {
      const u = i / n
      if ((i & 15) === 0) {
        if (l.flutter) {
          // smooth random wander: head for a new random level `hz` times a second
          if (--step <= 0) {
            step = Math.max(1, Math.round(RATE / 16 / l.flutter.hz))
            next = rnd() * 2 - 1
          }
          wander += (next - wander) * Math.min(1, 2.5 / step + 0.02)
        }
        const f = l.from * Math.pow(ratio, u) * (1 + wander * (l.flutter?.depth ?? 0) * 0.5)
        g = Math.tan((Math.PI * Math.min(RATE * 0.45, Math.max(20, f))) / RATE)
        a1 = 1 / (1 + g * (g + damp))
      }
      // state-variable filter (Simper): stays stable while the cutoff sweeps
      const x = rnd() * 2 - 1
      const v3 = x - ic2
      const v1 = a1 * ic1 + g * a1 * v3
      const v2 = ic2 + g * v1
      ic1 = 2 * v1 - ic1
      ic2 = 2 * v2 - ic2
      let y = l.filter === 'low' ? v2 : l.filter === 'band' ? v1 * damp : x - damp * v1 - v2
      y *= makeup * envelope(u, attack, hold, fall) * (1 + wander * (l.flutter?.depth ?? 0))
      if (drive > 0) y = Math.tanh(y * (1 + drive)) / Math.tanh(1 + drive)
      data[start + i] += y * l.gain
    }
    return this
  }

  tone(l: ToneLayer): this {
    const { data } = this
    const start = Math.round((l.at ?? 0) * RATE)
    const n = Math.min(Math.round(l.dur * RATE), data.length - start)
    const attack = l.attack ?? 0.004
    const ratio = (l.to ?? l.from) / l.from
    const glide = l.glide ?? 1
    const drive = l.drive ?? 0
    let phase = 0
    let mod = 0
    for (let i = 0; i < n; i++) {
      const u = i / n
      const f = l.from * Math.pow(ratio, Math.min(1, u / glide))
      phase += (2 * Math.PI * f) / RATE
      let bend = 0
      if (l.fm) {
        mod += (2 * Math.PI * f * l.fm.ratio) / RATE
        bend = Math.sin(mod) * l.fm.index * (1 - u)
      }
      let y = Math.sin(phase + bend) * envelope(u, attack, l.hold ?? 0, l.fall ?? 2)
      if (l.beat) y *= 1 - l.beat.depth * (0.5 + 0.5 * Math.sin((2 * Math.PI * l.beat.hz * i) / RATE))
      if (drive > 0) y = Math.tanh(y * (1 + drive)) / Math.tanh(1 + drive)
      data[start + i] += y * l.gain
    }
    return this
  }

  /** Something solid is struck: each resonance rings and dies away on its own. */
  strike(l: StrikeLayer): this {
    const { data } = this
    const start = Math.round((l.at ?? 0) * RATE)
    for (const [hz, decay, loud] of l.modes) {
      const w = (2 * Math.PI * hz) / RATE
      const n = Math.min(Math.round(decay * RATE), data.length - start)
      const k = Math.exp(-6.9 / (decay * RATE)) // down 60 dB at the end
      // a rotating pair: a sine without calling Math.sin for every sample
      const c = Math.cos(w)
      const s = Math.sin(w)
      let re = 1
      let im = 0
      let e = l.gain * loud
      for (let i = 0; i < n; i++) {
        const soft = i < 32 ? i / 32 : 1
        data[start + i] += im * e * soft
        const t = re * c - im * s
        im = re * s + im * c
        re = t
        e *= k
      }
    }
    return this
  }

  /** Many small pieces: gravel, glass, sparks. They come thick at first and thin out. */
  grains(l: GrainLayer): this {
    const { rnd } = this
    for (let i = 0; i < l.count; i++) {
      const u = Math.pow(rnd(), l.fall ?? 1.6)
      const len = l.len[0] + rnd() * (l.len[1] - l.len[0])
      const from = l.pitch[0] * Math.pow(l.pitch[1] / l.pitch[0], rnd())
      this.noise({
        at: (l.at ?? 0) + u * l.dur, dur: len, gain: 2.1 * l.gain * (0.35 + 0.65 * rnd()) * (1 - 0.6 * u), // (so short a sound is heard as quieter than it is)
        filter: 'band', from, to: from * 0.8, q: l.q ?? 3, attack: 0.03, fall: 3,
      })
    }
    return this
  }

  /** Evens the sound out (soft saturation), takes away any offset, and brings its peak to `peak`. */
  finish(drive = 0.6, peak = 0.95): Float32Array {
    const { data } = this
    let top = 0
    let lastIn = 0
    let lastOut = 0
    for (let i = 0; i < data.length; i++) {
      const x = data[i]
      const y = x - lastIn + 0.9985 * lastOut // under 8 Hz: only an offset
      lastIn = x
      lastOut = y
      data[i] = y
      top = Math.max(top, Math.abs(y))
    }
    if (top === 0) return data
    const k = (1 + drive) / top
    const full = Math.tanh(1 + drive)
    const tail = Math.round(0.02 * RATE)
    for (let i = 0; i < data.length; i++) {
      const left = data.length - 1 - i
      data[i] = (Math.tanh(data[i] * k) / full) * peak * (left < tail ? left / tail : 1)
    }
    return data
  }
}
