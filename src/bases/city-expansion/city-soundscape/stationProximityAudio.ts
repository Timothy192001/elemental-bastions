// What one hears walking up to a station: the smith's anvil, the market's murmur, blades in the training yard.
// Loudness, side and dullness follow the distance all the time, so a ring that began behind you moves as you turn.
// Only the nearest station of a kind sounds: ten markets cost as much as one.

import { starterBaseLayout, zoneOf } from '../../layout/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { Shot, Synth } from './synth.ts'
import { STATION_KINDS, pickBetween, unit, type Listener, type Station, type StationKind } from './types.ts'

export const STATION = {
  /** m: full loudness within `near`, silent from `far` on */
  near: 3.5,
  far: { blacksmith: 48, marketplace: 34, training: 42 } as Record<StationKind, number>,
  loud: { blacksmith: 1, marketplace: 1, training: 1.5 } as Record<StationKind, number>,
  /** how much of it goes on while the city is besieged: the stalls close, the forge works through */
  siege: { blacksmith: 0.75, marketplace: 0, training: 0.3 } as Record<StationKind, number>,
  /** Hz: what is left of the highs close by and at the edge of hearing */
  bright: 16000,
  dull: 900,
  pan: 0.8,
  /** s to follow the listener */
  follow: 0.08,
  /** talkers in the market's murmur, s of it, its sample rate, and its loudness (RMS): under everything else */
  murmur: { talkers: 7, seconds: 11, rate: 16000, rms: 0.028 },
} as const

export interface Heard {
  gain: number
  lowpass: number
  pan: number
}

/** Loudness (0..1), dullness and side of a station for a listener. */
export function hearStation(ear: Listener, s: Station): Heard {
  const dx = s.x - ear.x
  const dz = s.z - ear.z
  const d = Math.hypot(dx, dz)
  const far = STATION.far[s.kind]
  const t = unit((d - STATION.near) / (far - STATION.near))
  const side = d > 0.01 ? (-Math.cos(ear.yaw) * dx + Math.sin(ear.yaw) * dz) / d : 0
  return {
    gain: (1 - t) ** 2 / (1 + 2.5 * t),
    lowpass: STATION.bright * Math.pow(STATION.dull / STATION.bright, Math.sqrt(t)),
    // standing at it, it is all round you
    pan: side * STATION.pan * unit(d / 6),
  }
}

export function nearestStation(stations: readonly Station[], kind: StationKind, ear: Listener): Station | null {
  let best: Station | null = null
  let least = Infinity
  for (const s of stations) {
    const d = s.kind === kind ? Math.hypot(s.x - ear.x, s.z - ear.z) : Infinity
    if (d < least) {
      least = d
      best = s
    }
  }
  return best
}

/** The three stations of a starter base. A larger city, or another hub, hands in its own list. */
export function starterStations(faction: FactionId, seed: number): Station[] {
  const layout = starterBaseLayout(faction, seed)
  const at = (kind: StationKind, zone: 'workshop' | 'marketplace' | 'training-ground'): Station => {
    const c = zoneOf(layout, zone).centre
    return { kind, x: c.x, z: c.z }
  }
  return [at('blacksmith', 'workshop'), at('marketplace', 'marketplace'), at('training', 'training-ground')]
}

export type StationSound = 'clang' | 'tap' | 'quench' | 'coin' | 'crate' | 'clack' | 'blade' | 'swish'

export interface Beat {
  /** s from the start of the round */
  at: number
  sound: StationSound
  gain: number
}

/** One round of a station's work, and how long until the next begins. */
export function stationRound(kind: StationKind, rnd: () => number): { beats: Beat[]; seconds: number } {
  const beats: Beat[] = []
  let at = 0
  if (kind === 'blacksmith') {
    const pace = 0.56 + rnd() * 0.12
    const n = 4 + Math.floor(rnd() * 4)
    for (let i = 0; i < n; i++) {
      beats.push({ at, sound: 'clang', gain: 0.75 + rnd() * 0.25 })
      // the hammer bounces on the anvil's face between two blows
      if (rnd() < 0.45) beats.push({ at: at + pace * 0.42, sound: 'tap', gain: 0.25 + rnd() * 0.15 })
      at += pace * (0.96 + rnd() * 0.08)
    }
    if (rnd() < 0.3) beats.push({ at: (at += 0.5), sound: 'quench', gain: 0.7 })
    return { beats, seconds: at + 2 + rnd() * 3.5 }
  }
  if (kind === 'marketplace') {
    const n = 1 + Math.floor(rnd() * 3)
    if (rnd() < 0.3) beats.push({ at: 0, sound: 'crate', gain: 0.6 + rnd() * 0.4 })
    else for (let i = 0; i < n; i++, at += 0.07 + rnd() * 0.16) beats.push({ at, sound: 'coin', gain: 0.4 + rnd() * 0.6 })
    return { beats, seconds: at + 1.2 + rnd() * 3.5 }
  }
  // two of them trade blows, wood or steel, then step apart
  const hit: StationSound = rnd() < 0.62 ? 'clack' : 'blade'
  for (let i = 0, n = 3 + Math.floor(rnd() * 4); i < n; i++) {
    beats.push({ at, sound: 'swish', gain: 0.5 + rnd() * 0.3 })
    beats.push({ at: at + 0.13, sound: hit, gain: 0.65 + rnd() * 0.35 })
    at += pickBetween(rnd, [0.34, 0.72])
  }
  return { beats, seconds: at + 0.8 + rnd() * 2 }
}

const BUILD: Record<StationSound, (s: Shot, g: number, rnd: () => number) => void> = {
  clang: (s, g, rnd) => {
    const k = 0.97 + rnd() * 0.06
    s.strike([[742, 0.9, 0.5], [1563, 1.15, 0.55], [2417, 0.7, 0.4], [3890, 0.42, 0.28], [5630, 0.2, 0.16]], g * 0.2, 0, k)
    s.burst({ filter: 'bandpass', from: 3200, q: 0.8, attack: 0.001, fall: 0.03, gain: g * 0.5 })
    s.tone({ from: 190, to: 95, glide: 0.04, fall: 0.09, gain: g * 0.3 })
  },
  tap: (s, g) => void s.strike([[1610, 0.35, 0.6], [2480, 0.25, 0.4]], g * 0.22),
  quench: (s, g) => {
    s.burst({ filter: 'highpass', from: 5200, to: 2400, attack: 0.03, hold: 0.15, fall: 1.3, gain: g * 0.12 })
    s.burst({ filter: 'bandpass', from: 700, to: 320, q: 3, attack: 0.05, fall: 0.9, gain: g * 0.18 })
  },
  coin: (s, g, rnd) => {
    const hz = 3900 + rnd() * 1300
    s.strike([[hz, 0.16, 0.6], [hz * 1.47, 0.1, 0.4]], g * 0.07)
  },
  crate: (s, g, rnd) => {
    s.tone({ from: 170 + rnd() * 50, to: 78, glide: 0.05, fall: 0.14, gain: g * 0.4 })
    s.burst({ filter: 'bandpass', from: 850, to: 420, q: 1.2, attack: 0.002, fall: 0.11, gain: g * 0.35 })
  },
  clack: (s, g, rnd) => {
    const hz = 560 + rnd() * 200
    s.strike([[hz, 0.09, 0.7], [hz * 2.36, 0.05, 0.4]], g * 0.42)
    s.burst({ filter: 'bandpass', from: 1900, q: 0.9, attack: 0.001, fall: 0.025, gain: g * 0.5 })
  },
  blade: (s, g, rnd) => {
    const k = 0.94 + rnd() * 0.12
    s.strike([[2210, 0.5, 0.4], [3340, 0.62, 0.4], [4970, 0.35, 0.3], [6900, 0.2, 0.15]], g * 0.13, 0, k)
    s.burst({ filter: 'highpass', from: 3000, attack: 0.001, fall: 0.05, gain: g * 0.22 })
  },
  swish: (s, g) => void s.burst({ filter: 'bandpass', from: 700, to: 1900, q: 1.4, attack: 0.07, fall: 0.08, gain: g * 0.16 }),
}

/** Vowels: two formants (Hz). No words, only the shape of talk. */
const VOWELS: readonly (readonly [number, number])[] = [[700, 1150], [480, 1850], [330, 2200], [520, 900], [360, 780]]

/** One person talking, added into a loop so that its end runs on into its beginning. Pure. */
export function addTalker(data: Float32Array, rate: number, rnd: () => number): void {
  const pitch = 95 + rnd() * 130
  const loud = 0.4 + rnd() * 0.6
  const first = Math.floor(rnd() * data.length)
  let at = 0
  let words = 0
  for (;;) {
    const n = Math.floor((0.09 + rnd() * 0.15) * rate)
    if (at + n > data.length) return
    const [f1, f2] = VOWELS[Math.floor(rnd() * VOWELS.length)]
    const from = pitch * (0.9 + rnd() * 0.28)
    const fall = 0.82 + rnd() * 0.22
    // two resonators on a buzzing source
    const c1 = 2 * Math.cos((2 * Math.PI * f1) / rate) * 0.965
    const c2 = 2 * Math.cos((2 * Math.PI * f2) / rate) * 0.95
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, phase = 0
    for (let i = 0; i < n; i++) {
      const u = i / n
      phase += (from * (1 + (fall - 1) * u)) / rate
      phase -= Math.floor(phase)
      const x = (phase * 2 - 1 + (rnd() - 0.5) * 0.35) * 0.04
      const a = x + c1 * a1 - 0.965 * 0.965 * a2
      const b = x + c2 * b1 - 0.95 * 0.95 * b2
      a2 = a1
      a1 = a
      b2 = b1
      b1 = b
      data[(first + at + i) % data.length] += (a + b * 0.6) * Math.sin(Math.PI * u) ** 1.3 * loud
    }
    at += n
    if (++words > 3 + rnd() * 8) {
      words = 0
      at += Math.floor((0.35 + rnd() * 1.1) * rate) // a breath, or listening
    } else at += Math.floor(rnd() * 0.05 * rate)
  }
}

/** Brings a sound to a loudness (RMS), however many voices were added into it. */
export function levelTo(data: Float32Array, rms: number): void {
  let sum = 0
  for (const v of data) sum += v * v
  const k = sum > 0 ? rms / Math.sqrt(sum / data.length) : 0
  for (let i = 0; i < data.length; i++) data[i] *= k
}

interface Channel {
  kind: StationKind
  input: GainNode
  nodes: AudioNode[]
  gain: AudioParam
  hz: AudioParam
  pan: AudioParam | null
  /** the round being worked through */
  queue: Beat[]
  from: number
  next: number
  level: number
}

/** The stations' sounds, on three channels that follow the listener. */
export class StationProximityAudio {
  private readonly synth: Synth
  private readonly channels: Channel[]
  private stations: readonly Station[] = []
  private murmur: { data: Float32Array<ArrayBuffer>; talkers: number } | null = null
  private crowd: AudioBufferSourceNode | null = null

  constructor(synth: Synth, dest: AudioNode, now: number) {
    this.synth = synth
    const { ctx } = synth
    this.channels = STATION_KINDS.map((kind, i) => {
      const input = ctx.createGain()
      input.gain.value = 0
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = STATION.dull
      input.connect(f)
      const nodes: AudioNode[] = [input, f]
      let pan: AudioParam | null = null
      if (typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner()
        f.connect(p)
        p.connect(dest)
        nodes.push(p)
        pan = p.pan
      } else f.connect(dest)
      return { kind, input, nodes, gain: input.gain, hz: f.frequency, pan, queue: [], from: 0, next: now + 0.3 + i * 0.4, level: 0 }
    })
  }

  set(stations: readonly Station[]): void {
    this.stations = stations.map((s) => ({ ...s }))
  }

  /** How loud each kind is where the listener stands (0..1). */
  get levels(): Record<StationKind, number> {
    const out = { blacksmith: 0, marketplace: 0, training: 0 }
    for (const c of this.channels) out[c.kind] = c.level
    return out
  }

  /** Each tick. `siege` 0..1: how far the city has gone over to war. */
  step(ear: Listener, now: number, siege: number, silent: boolean): void {
    const { synth } = this
    for (const c of this.channels) {
      const s = nearestStation(this.stations, c.kind, ear)
      const h = s && hearStation(ear, s)
      c.level = h ? h.gain * (1 - siege * (1 - STATION.siege[c.kind])) : 0
      c.gain.setTargetAtTime(c.level * STATION.loud[c.kind], now, STATION.follow)
      if (h) {
        c.hz.setTargetAtTime(h.lowpass, now, STATION.follow)
        c.pan?.setTargetAtTime(h.pan, now, STATION.follow)
      }
      if (c.kind === 'marketplace') this.talk(c, now, silent)
      if (now >= c.next) {
        const round = stationRound(c.kind, synth.rnd)
        c.queue = round.beats
        c.from = now
        c.next = now + round.seconds
      }
      while (c.queue.length && now >= c.from + c.queue[0].at) {
        const b = c.queue.shift()!
        // out of earshot the work goes on, unheard; and what was missed (a page asleep) is not made up for
        if (silent || c.level < 0.008 || now - c.from - b.at > 0.25) continue
        synth.shot(c.input, { echo: 0.12 * c.level }, (shot) => BUILD[b.sound](shot, b.gain, synth.rnd))
      }
    }
  }

  /** The murmur is made the first time a market is in earshot, one talker a tick, so no frame waits for it. */
  private talk(c: Channel, now: number, silent: boolean): void {
    if (c.level < 0.004 || silent) {
      if (this.crowd && c.level === 0) {
        this.crowd.stop(now + 0.6)
        const src = this.crowd
        src.onended = () => src.disconnect()
        this.crowd = null
      }
      return
    }
    const M = STATION.murmur
    const m = (this.murmur ??= { data: new Float32Array(M.seconds * M.rate), talkers: 0 })
    if (m.talkers < M.talkers) {
      addTalker(m.data, M.rate, this.synth.rnd)
      if (++m.talkers === M.talkers) levelTo(m.data, M.rms)
      return
    }
    if (this.crowd) return
    const { ctx } = this.synth
    const buf = ctx.createBuffer(1, m.data.length, M.rate)
    buf.getChannelData(0).set(m.data)
    this.crowd = ctx.createBufferSource()
    this.crowd.buffer = buf
    this.crowd.loop = true
    this.crowd.connect(c.input)
    this.crowd.start(now)
  }

  dispose(): void {
    if (this.crowd) {
      this.crowd.stop()
      this.crowd.disconnect()
      this.crowd = null
    }
    for (const c of this.channels) for (const n of c.nodes) n.disconnect()
  }
}
