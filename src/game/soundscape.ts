// Plays the ambience (MASTER_PLAN 4.5) on the mixer's Ambience bus: looping layers (wind, cicadas, lagoon
// lapping, waterfall, lava rumble, rain) whose levels follow ambience.ts, plus one-shots (bird chirps, lava
// bubbles, flag flaps). All synthesized from one noise buffer. `update` every frame; it eases levels at 5 Hz.
import { type AmbLayer, type AmbPlace, ambienceAt, oneShotChance } from './ambience.ts'
import { gustAt } from './wind.ts'

type LoopLayer = Exclude<AmbLayer, 'birds' | 'flags'>
const LOOPS: LoopLayer[] = ['wind', 'cicadas', 'water', 'falls', 'lava', 'rain']

// Loop loudness at layer level 1.
const LOOP_GAIN: Record<LoopLayer, number> = { wind: 0.1, cicadas: 0.04, water: 0.09, falls: 0.16, lava: 0.22, rain: 0.12 }
const MAX_SHOTS = 6

interface Loop {
  src: AudioBufferSourceNode
  filt: BiquadFilterNode
  gain: GainNode
  extra: AudioNode[]
}

export class Soundscape {
  private ctx: BaseAudioContext | null = null
  private bus: GainNode | null = null
  private noise: AudioBuffer | null = null
  private loops: Partial<Record<LoopLayer, Loop>> = {}
  private levels: Record<AmbLayer, number> = { wind: 0, birds: 0, cicadas: 0, water: 0, falls: 0, lava: 0, flags: 0, rain: 0 }
  private easeT = 0
  private time = 0
  private shots = 0
  private running = false
  private rand: () => number
  /** One-shots played since start, per kind (for checks). */
  readonly played = { chirp: 0, bubble: 0, flap: 0 }

  constructor(rand: () => number = Math.random) {
    this.rand = rand
  }

  start(ctx: BaseAudioContext, out: AudioNode): void {
    this.stop()
    this.ctx = ctx
    const now = ctx.currentTime
    const bus = ctx.createGain()
    bus.gain.setValueAtTime(0.0001, now)
    bus.gain.exponentialRampToValueAtTime(1, now + 1.5)
    bus.connect(out)
    this.bus = bus
    this.noise = makeNoise(ctx)
    for (const l of LOOPS) this.loops[l] = this.makeLoop(l)
    this.running = true
    this.easeT = 1 // set levels on the first update
  }

  stop(fade = 1): void {
    const ctx = this.ctx
    const bus = this.bus
    this.running = false
    if (!ctx || !bus) return
    const now = ctx.currentTime
    bus.gain.cancelScheduledValues(now)
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now)
    bus.gain.exponentialRampToValueAtTime(0.0001, now + fade)
    const loops = Object.values(this.loops)
    for (const lp of loops) {
      try {
        lp.src.stop(now + fade + 0.05)
      } catch {
        // already stopped
      }
    }
    setTimeout(() => {
      for (const lp of loops) for (const n of [lp.src, lp.filt, lp.gain, ...lp.extra]) safeDisconnect(n)
      safeDisconnect(bus)
    }, fade * 1000 + 150)
    this.loops = {}
    this.bus = null
  }

  getLevels(): Record<AmbLayer, number> {
    return { ...this.levels }
  }

  /** Each frame: where the ear is, time of day and weather. */
  update(dt: number, place: AmbPlace): void {
    if (!this.running || !this.ctx) return
    this.time += dt
    this.easeT += dt
    const ctx = this.ctx
    const now = ctx.currentTime
    if (this.easeT >= 0.2) {
      this.easeT = 0
      this.levels = ambienceAt(place)
      const gust = gustAt(place.x, place.z, this.time) // 0..1
      for (const l of LOOPS) {
        const lp = this.loops[l]
        if (!lp) continue
        let g = this.levels[l] * LOOP_GAIN[l]
        if (l === 'wind') {
          g *= 0.55 + 0.7 * gust
          lp.filt.frequency.setTargetAtTime(380 + 900 * gust, now, 0.4)
        }
        if (l === 'water') g *= 0.75 + 0.25 * Math.sin(this.time * 0.9) // lapping swell
        lp.gain.gain.setTargetAtTime(Math.max(0.0001, g), now, 0.35)
      }
    }
    if (this.rand() < oneShotChance('birds', this.levels.birds, dt)) this.chirp(now)
    if (this.rand() < oneShotChance('lava', this.levels.lava, dt)) this.bubble(now)
    if (this.rand() < oneShotChance('flags', this.levels.flags, dt)) this.flap(now)
  }

  private makeLoop(l: LoopLayer): Loop {
    const ctx = this.ctx!
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filt = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    const extra: AudioNode[] = []
    let tail: AudioNode = filt
    switch (l) {
      case 'wind':
        filt.type = 'bandpass'
        filt.frequency.setValueAtTime(600, now)
        filt.Q.setValueAtTime(0.7, now)
        break
      case 'cicadas': {
        // a high band pulsed by a fast tremolo
        filt.type = 'bandpass'
        filt.frequency.setValueAtTime(5200, now)
        filt.Q.setValueAtTime(6, now)
        const trem = ctx.createGain()
        trem.gain.setValueAtTime(0.5, now)
        const lfo = ctx.createOscillator()
        lfo.frequency.setValueAtTime(38, now)
        const depth = ctx.createGain()
        depth.gain.setValueAtTime(0.5, now)
        lfo.connect(depth)
        depth.connect(trem.gain)
        lfo.start(now)
        filt.connect(trem)
        tail = trem
        extra.push(trem, lfo, depth)
        break
      }
      case 'water':
        filt.type = 'lowpass'
        filt.frequency.setValueAtTime(520, now)
        filt.Q.setValueAtTime(0.8, now)
        break
      case 'falls':
        filt.type = 'bandpass'
        filt.frequency.setValueAtTime(1100, now)
        filt.Q.setValueAtTime(0.35, now)
        break
      case 'lava':
        filt.type = 'lowpass'
        filt.frequency.setValueAtTime(140, now)
        filt.Q.setValueAtTime(1.2, now)
        break
      case 'rain':
        filt.type = 'highpass'
        filt.frequency.setValueAtTime(2200, now)
        filt.Q.setValueAtTime(0.4, now)
        break
    }
    src.connect(filt)
    tail.connect(gain)
    gain.connect(this.bus!)
    // start each loop at a different point in the noise so layers never line up
    src.start(now, this.rand() * 1.5)
    return { src, filt, gain, extra }
  }

  // a bird: two to four quick whistles sweeping between 2.5 and 5 kHz
  private chirp(now: number): void {
    const ctx = this.ctx
    if (!ctx || !this.bus || this.shots >= MAX_SHOTS) return
    this.played.chirp++
    const notes = 2 + Math.floor(this.rand() * 3)
    const base = 2600 + this.rand() * 1800
    const pan = this.rand() * 1.6 - 0.8
    const peak = 0.035 * this.levels.birds * (0.5 + this.rand() * 0.5)
    const o = ctx.createOscillator()
    o.type = 'sine'
    const g = ctx.createGain()
    let t = now + 0.01
    g.gain.setValueAtTime(0, t)
    for (let i = 0; i < notes; i++) {
      const len = 0.05 + this.rand() * 0.07
      const up = this.rand() < 0.5
      o.frequency.setValueAtTime(base * (up ? 0.8 : 1.25), t)
      o.frequency.exponentialRampToValueAtTime(base * (up ? 1.25 : 0.8), t + len)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(peak, t + 0.01)
      g.gain.linearRampToValueAtTime(0, t + len)
      t += len + 0.03 + this.rand() * 0.05
    }
    this.shot(o, g, pan, t + 0.05)
  }

  // lava: a low blip that rises as the bubble pops
  private bubble(now: number): void {
    const ctx = this.ctx
    if (!ctx || !this.bus || this.shots >= MAX_SHOTS) return
    this.played.bubble++
    const t = now + 0.01
    const f = 70 + this.rand() * 90
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(f, t)
    o.frequency.exponentialRampToValueAtTime(f * 2.6, t + 0.09)
    const g = ctx.createGain()
    const peak = 0.18 * this.levels.lava * (0.5 + this.rand() * 0.5)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14)
    this.shot(o, g, this.rand() * 1.2 - 0.6, t + 0.16)
  }

  // cloth snapping in the wind: a band of noise with a fast flutter
  private flap(now: number): void {
    const ctx = this.ctx
    if (!ctx || !this.bus || !this.noise || this.shots >= MAX_SHOTS) return
    this.played.flap++
    const t = now + 0.01
    const len = 0.25 + this.rand() * 0.3
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(500 + this.rand() * 500, t)
    bp.Q.setValueAtTime(1.2, t)
    const g = ctx.createGain()
    const peak = 0.12 * this.levels.flags
    g.gain.setValueAtTime(0, t)
    const flutter = 10 + this.rand() * 6
    for (let k = 0; k < len * flutter; k++) {
      const tk = t + k / flutter
      g.gain.linearRampToValueAtTime(peak * (k === 0 ? 1 : 0.55), tk + 0.012)
      g.gain.linearRampToValueAtTime(peak * 0.1, tk + 0.6 / flutter)
    }
    g.gain.linearRampToValueAtTime(0, t + len + 0.05)
    src.connect(bp)
    this.shot(src, g, this.rand() * 1.2 - 0.6, t + len + 0.08, bp, this.rand() * 1.2)
  }

  private shot(src: AudioScheduledSourceNode, g: GainNode, pan: number, end: number, mid?: AudioNode, offset?: number): void {
    const ctx = this.ctx!
    const t = ctx.currentTime
    // silent until each one-shot's own envelope starts (a new gain node starts at full level)
    g.gain.setValueAtTime(0, t)
    ;(mid ?? src).connect(g)
    let tail: AudioNode = g
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner()
      p.pan.setValueAtTime(pan, t)
      g.connect(p)
      tail = p
    }
    tail.connect(this.bus!)
    this.shots++
    if (src instanceof AudioBufferSourceNode) src.start(t, offset ?? 0)
    else src.start(t)
    src.stop(end)
    src.onended = () => {
      this.shots--
      for (const n of [src, mid, g, tail]) if (n) safeDisconnect(n)
    }
  }
}

function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 2)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return buf
}

function safeDisconnect(n: AudioNode): void {
  try {
    n.disconnect()
  } catch {
    // already disconnected
  }
}
