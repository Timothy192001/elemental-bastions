// What the things sound like, made on the spot: the bell is a handful of partials that die one after the other, a fire is
// noise, a bird is a few bent whistles or a caw. Under the game's mute button and its Effects slider.
import { audioContextClass, unlockOnGesture } from '../../audio/unlock.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { groupLevel } from '../../game/mix.ts'
import { getSettings } from '../../game/settings.ts'

/** What was asked for, for checks: also where there is no sound. */
export type Cue = 'bell' | 'rope' | 'flint' | 'catch' | 'all-lit' | 'bird' | 'sit' | 'rise'

function muted(): boolean {
  try {
    return localStorage.getItem('eb_muted') === '1'
  } catch {
    return false
  }
}

/** The bell's lowest note (Hz): each city has its own. */
export const NOTE: Readonly<Record<FactionId, number>> = { flame: 196, tide: 261.6, stone: 146.8, gale: 329.6 }
/** Hum, prime, tierce, quint, nominal and two above: against the prime, how loud, and how long (s). */
const PARTIALS = [[0.5, 0.34, 4.2], [1, 0.4, 3], [1.19, 0.26, 2.3], [1.5, 0.16, 1.7], [2, 0.3, 1.5], [2.74, 0.12, 0.8], [3.76, 0.08, 0.45]] as const

/** Per call: [from Hz, to Hz, begins at (s), lasts (s), how rough 0..1]. */
type Call = readonly (readonly [number, number, number, number, number])[]
export const CALLS: Readonly<Record<FactionId, Call>> = {
  // a crow's soft rattle, a gull's falling cry, a hawk's thin whistle, a swift's twitter
  flame: [[520, 400, 0, 0.16, 0.8], [500, 370, 0.24, 0.2, 0.8]],
  tide: [[1150, 820, 0, 0.2, 0.35], [1250, 780, 0.26, 0.26, 0.35]],
  stone: [[2300, 1750, 0, 0.42, 0.12]],
  gale: [[3100, 4100, 0, 0.07, 0], [3900, 3200, 0.1, 0.07, 0], [3300, 4500, 0.2, 0.08, 0], [4200, 3100, 0.31, 0.12, 0]],
}

export class AmbientSound {
  readonly heard: Partial<Record<Cue, number>> = {}
  private readonly faction: FactionId
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private noise: AudioBuffer | null = null
  private off: (() => void) | null = null

  constructor(faction: FactionId) {
    this.faction = faction
    if (typeof window !== 'undefined') this.off = unlockOnGesture(window, () => (this.wanted ? this.open() : null), () => this.ctx)
  }

  /** Made with the first thing that is used: whoever only walks through never has it. */
  private wanted = false

  private open(): AudioContext | null {
    if (this.ctx) return this.ctx
    const Make = audioContextClass()
    if (!Make) return null
    try {
      this.ctx = new Make()
      this.out = this.ctx.createGain()
      this.out.connect(this.ctx.destination)
    } catch {
      this.ctx = this.out = null // (no sound on this device: the things work without)
    }
    return this.ctx
  }

  /** Somebody means to use a thing: from inside their tap or key press, where there is one. */
  ready(): void {
    this.wanted = true
    if (groupLevel(getSettings(), 'effects', muted()) > 0) void this.open()?.resume().catch(() => undefined)
  }

  cue(what: Cue): void {
    this.heard[what] = (this.heard[what] ?? 0) + 1
    const level = groupLevel(getSettings(), 'effects', muted())
    if (level <= 0 || this.ctx?.state !== 'running') return
    this.out!.gain.value = level * 0.5
    switch (what) {
      case 'bell':
        for (const [k, gain, time] of PARTIALS) {
          // (two a hair apart: a cast bell beats)
          this.tone(NOTE[this.faction] * k, NOTE[this.faction] * k, gain * 0.36, time)
          if (time > 2) this.tone(NOTE[this.faction] * k * 1.004, NOTE[this.faction] * k * 1.004, gain * 0.2, time)
        }
        return this.hiss(2400, 0.22, 0.05)
      case 'rope':
        return this.hiss(420, 0.1, 0.24, 0, 0.08)
      case 'flint':
        this.hiss(5200, 0.3, 0.035)
        return this.hiss(4300, 0.22, 0.03, 0.09)
      case 'catch':
        this.hiss(320, 0.6, 0.75, 0, 0.12)
        for (let i = 0; i < 6; i++) this.hiss(1900 + i * 420, 0.13, 0.03, 0.25 + i * 0.13 + (i % 2) * 0.05)
        return
      case 'all-lit':
        for (const [i, k] of [1, 1.5, 2, 3].entries()) this.tone(NOTE[this.faction] * k, NOTE[this.faction] * k, 0.13, 1.7, 0.45 + i * 0.13)
        return
      case 'bird':
        for (const [from, to, at, time, rough] of CALLS[this.faction]) {
          this.tone(from, to, 0.16 * (1 - rough * 0.5), time, at, rough > 0.5 ? 'sawtooth' : 'sine', from * 2.6)
          if (rough > 0) this.hiss(from * 2.2, rough * 0.2, time, at, 0.02)
        }
        return
      case 'sit':
      case 'rise':
        // wood under somebody
        this.tone(what === 'sit' ? 172 : 205, what === 'sit' ? 128 : 226, 0.07, 0.2, 0, 'triangle')
        return this.hiss(what === 'sit' ? 260 : 360, 0.14, 0.16, 0, 0.03)
    }
  }

  dispose(): void {
    this.off?.()
    this.off = null
    void this.ctx?.close().catch(() => undefined)
    this.ctx = this.out = this.noise = null
  }

  private envelope(gain: number, time: number, wait: number, rise: number): GainNode {
    const g = this.ctx!.createGain()
    const at = this.ctx!.currentTime + wait
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(gain, at + rise)
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(time, rise + 0.01))
    g.connect(this.out!)
    return g
  }

  private tone(from: number, to: number, gain: number, time: number, wait = 0, type: OscillatorType = 'sine', dull = 0): void {
    const ctx = this.ctx!
    const at = ctx.currentTime + wait
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(from, at)
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + time)
    const end = this.envelope(gain, time, wait, 0.006)
    if (dull && type !== 'sine') {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = dull
      o.connect(f).connect(end)
    } else o.connect(end)
    o.start(at)
    o.stop(at + time + 0.05)
  }

  private hiss(hz: number, gain: number, time: number, wait = 0, rise = 0.004): void {
    const ctx = this.ctx!
    if (!this.noise) {
      const rng = makeRng(7)
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
      const d = this.noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1
    }
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = hz
    f.Q.value = 0.8
    src.connect(f).connect(this.envelope(gain, time, wait, rise))
    src.start(ctx.currentTime + wait)
    src.stop(ctx.currentTime + wait + time + 0.05)
  }
}
