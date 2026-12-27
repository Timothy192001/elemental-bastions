// The beat of the feet under the footsteps the game already has: what a body's weight does to the ground. Made on the device
// (src/audio/dsp.ts), played on the game's one AudioContext through its Effects bus, so its sliders, its mute and its limiter
// hold. Kept low: it is felt more than heard, and never more than `PULSE.voices` at once.
import { Clip, RATE } from '../../audio/dsp.ts'
import type { Beat } from './rules.ts'

/** As much of the game's `AudioBus` as is used. */
export interface Bus {
  readonly muted: boolean
  getContext(): AudioContext | null
  output(group: 'effects'): AudioNode | null
}

export const PULSE = { voices: 3, takes: 3, gain: 0.05 } as const
export const BEATS: readonly Beat[] = ['walk', 'plant', 'drive']

const RECIPES: Readonly<Record<Beat, { seconds: number; level: number; make(c: Clip): Clip }>> = {
  /** a heel set down at ease: round, no edge */
  walk: { seconds: 0.12, level: 0.7, make: (c) => c
    .tone({ dur: 0.11, gain: 0.7, from: 84 * c.vary(0.05), to: 56, attack: 0.3, fall: 2.4 })
    .noise({ dur: 0.08, gain: 0.12, filter: 'band', from: 480 * c.vary(0.1), to: 300, q: 0.6, attack: 0.4, fall: 2.4 }) },
  /** a running foot: a short knock from the ground up */
  plant: { seconds: 0.09, level: 0.9, make: (c) => c
    .tone({ dur: 0.08, gain: 0.9, from: 128 * c.vary(0.05), to: 54, glide: 0.4, attack: 0.03, fall: 3, drive: 1 })
    .noise({ dur: 0.02, gain: 0.25, filter: 'band', from: 900 * c.vary(0.1), to: 420, q: 0.7, attack: 0.05, fall: 3 }) },
  /** the push into the air: it swells and is let go */
  drive: { seconds: 0.11, level: 1, make: (c) => c
    .tone({ dur: 0.1, gain: 0.7, from: 62 * c.vary(0.05), to: 104, attack: 0.4, fall: 3 })
    .noise({ dur: 0.09, gain: 0.35, filter: 'band', from: 520 * c.vary(0.1), to: 1700, q: 0.7, attack: 0.45, fall: 3 }) },
}

export function bakeBeat(beat: Beat, take: number): Float32Array {
  const { seconds, make } = RECIPES[beat]
  return make(new Clip(seconds, 7103 + take * 419 + BEATS.indexOf(beat) * 83)).finish(0.5, 0.9)
}

export class StepPulse {
  /** for checks */
  readonly made = { walk: 0, plant: 0, drive: 0, dropped: 0 }
  private readonly bus: Bus
  private readonly takes: AudioBuffer[] = []
  private readonly ends = new Float64Array(PULSE.voices).fill(-1)
  private turn = 0

  constructor(bus: Bus) {
    this.bus = bus
  }

  /** Makes one more once the game's sound is open: one a frame until all are there. */
  prepare(): void {
    const n = this.takes.length
    if (n === BEATS.length * PULSE.takes) return
    const ctx = this.bus.getContext()
    if (!ctx) return
    const data = bakeBeat(BEATS[Math.floor(n / PULSE.takes)], n % PULSE.takes)
    const buf = ctx.createBuffer(1, data.length, RATE)
    buf.getChannelData(0).set(data)
    this.takes.push(buf)
  }

  /** A clock that stands still gets nothing: all of it would come out at once when it runs again. */
  play(beat: Beat, loud: number): boolean {
    const { bus, ends } = this
    const ctx = bus.getContext()
    if (!ctx || ctx.state !== 'running' || bus.muted) return false
    const buf = this.takes[BEATS.indexOf(beat) * PULSE.takes + (this.turn % PULSE.takes)]
    const into = bus.output('effects')
    if (!buf || !into) return false
    const now = ctx.currentTime
    let slot = -1
    for (let i = 0; i < ends.length; i++) if (ends[i] <= now) slot = i
    if (slot < 0) {
      this.made.dropped++
      return false
    }
    this.turn++
    this.made[beat]++
    ends[slot] = now + buf.duration
    const src = ctx.createBufferSource()
    src.buffer = buf
    const amp = ctx.createGain()
    amp.gain.value = PULSE.gain * RECIPES[beat].level * Math.min(1, loud)
    src.connect(amp).connect(into)
    src.onended = () => amp.disconnect()
    src.start(now)
    return true
  }
}
