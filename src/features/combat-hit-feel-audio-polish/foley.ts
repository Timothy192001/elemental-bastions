// What a step has beside the game's own sound of it (src/audio/foley-sounds.ts): the sole rolling off after the heel of a
// slow walk, the hard edge of a running foot, the toes that drive a sprint. Made on the device (src/audio/dsp.ts), played
// through the game's mixer, and never more than `FOLEY.voices` at once.
import { Clip, RATE } from '../../audio/dsp.ts'
import type { Surface } from '../../game/footsteps.ts'
import { ring, type Bus } from './sound.ts'

export type FoleyId = 'roll-soft' | 'roll-hard' | 'tap-soft' | 'tap-hard' | 'push'
export const FOLEY_IDS: readonly FoleyId[] = ['roll-soft', 'roll-hard', 'tap-soft', 'tap-hard', 'push']

export const FOLEY = { voices: 3, takes: 3, gain: 0.05 } as const

/** Paving and planks answer a boot; everything else gives under it. */
export const isHard = (on: Surface): boolean => on === 'stone' || on === 'wood'

interface Recipe { seconds: number; level: number; make(c: Clip): Clip }
export const FOLEY_RECIPES: Readonly<Record<FoleyId, Recipe>> = {
  /** earth pressed flat, a few grains turning */
  'roll-soft': { seconds: 0.17, level: 0.8, make: (c) => c
    .noise({ dur: 0.16, gain: 0.7, filter: 'band', from: 620 * c.vary(0.12), to: 1250, q: 0.6, attack: 0.4, fall: 2.2, flutter: { hz: 48, depth: 0.7 } })
    .tone({ dur: 0.08, gain: 0.35, from: 96 * c.vary(0.06), to: 62, attack: 0.25, fall: 2.6 })
    .grains({ at: 0.03, dur: 0.1, count: 5, gain: 0.2, pitch: [1100, 2900], len: [0.004, 0.012] }) },
  /** leather on flagstones: a dry brush, a small tick as the ball comes down */
  'roll-hard': { seconds: 0.15, level: 0.7, make: (c) => c
    .noise({ dur: 0.13, gain: 0.6, filter: 'band', from: 1700 * c.vary(0.1), to: 2700, q: 0.8, attack: 0.35, fall: 2.3, flutter: { hz: 95, depth: 0.8 } })
    .strike({ at: 0.03, gain: 0.22, modes: [[720 * c.vary(0.06), 0.04, 1], [1490, 0.025, 0.5]] }) },
  'tap-soft': { seconds: 0.07, level: 1, make: (c) => c
    .noise({ dur: 0.018, gain: 0.8, filter: 'band', from: 1500 * c.vary(0.1), to: 700, q: 0.7, attack: 0.05, fall: 3, drive: 1 })
    .tone({ dur: 0.055, gain: 0.7, from: 155 * c.vary(0.06), to: 72, glide: 0.4, attack: 0.03, fall: 3, drive: 1 }) },
  'tap-hard': { seconds: 0.06, level: 0.85, make: (c) => c
    .noise({ dur: 0.008, gain: 0.9, filter: 'band', from: 3100 * c.vary(0.1), to: 1900, q: 0.7, attack: 0.04, fall: 3 })
    .strike({ gain: 0.4, modes: [[980 * c.vary(0.05), 0.035, 1], [2140 * c.vary(0.05), 0.02, 0.6]] })
    .tone({ dur: 0.04, gain: 0.5, from: 190, to: 95, attack: 0.03, fall: 3 }) },
  /** a scuff that tears off backwards */
  push: { seconds: 0.11, level: 0.75, make: (c) => c
    .noise({ dur: 0.1, gain: 0.8, filter: 'band', from: 850 * c.vary(0.1), to: 2300, q: 0.7, attack: 0.3, fall: 2.8, flutter: { hz: 75, depth: 0.6 } }) },
}

export function bakeFoley(id: FoleyId, take: number): Float32Array {
  const { seconds, make } = FOLEY_RECIPES[id]
  return make(new Clip(seconds, 4001 + take * 613 + FOLEY_IDS.indexOf(id) * 97)).finish(0.5, 0.9)
}

export class FoleySound {
  readonly made = { played: 0, dropped: 0 }
  private readonly bus: Bus
  private readonly takes: AudioBuffer[] = []
  private readonly ends = new Float64Array(FOLEY.voices).fill(-1)
  private turn = 0

  constructor(bus: Bus) {
    this.bus = bus
  }

  get ready(): boolean {
    return this.takes.length === FOLEY_IDS.length * FOLEY.takes
  }

  /** Makes one more, once the game's sound is open: once a frame until all are there. */
  prepare(): void {
    if (this.ready) return
    const ctx = this.bus.getContext()
    if (!ctx) return
    const n = this.takes.length
    const data = bakeFoley(FOLEY_IDS[Math.floor(n / FOLEY.takes)], n % FOLEY.takes)
    const buf = ctx.createBuffer(1, data.length, RATE)
    buf.getChannelData(0).set(data)
    this.takes.push(buf)
  }

  /** `after` seconds from now, on the sound's own clock. A clock that stands still gets nothing. */
  play(id: FoleyId, gain: number, after = 0): boolean {
    const { bus, ends } = this
    const ctx = bus.getContext()
    if (!ctx || ctx.state !== 'running' || bus.muted || !(gain > 0.03)) return false
    const buf = this.takes[FOLEY_IDS.indexOf(id) * FOLEY.takes + (this.turn % FOLEY.takes)]
    const into = bus.output('effects')
    if (!buf || !into) return false
    const now = ctx.currentTime
    let free = -1
    for (let i = 0; i < ends.length; i++) if (ends[i] <= now) free = i
    if (free < 0) {
      this.made.dropped++
      return false
    }
    this.turn++
    this.made.played++
    ends[free] = now + after + buf.duration
    ring(ctx, into, buf, FOLEY.gain * FOLEY_RECIPES[id].level * Math.min(1, gain), now + after)
    return true
  }

  clear(): void {
    this.ends.fill(-1)
  }
}
