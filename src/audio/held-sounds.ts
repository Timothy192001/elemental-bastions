// Sounds that last as long as what makes them: a breath of fire, a jet of water, a wall that stands, a stone that is
// ridden, the wind under a glide. Pure: each is a loop without a seam, built with dsp.ts like the rest of the pack.
// held-events.ts says what sounds when, held-audio.ts keeps the loops going.

import { takeSeed } from './combat-sounds.ts'
import { Clip, RATE } from './dsp.ts'
import { seamless } from './score-sounds.ts'

/** s before a loop comes round, how long its end melts into its start, and how loud every loop is made (RMS). */
export const HELD_LOOP = { seconds: 2.8, melt: 0.5, rms: 0.2 } as const

const LONG = HELD_LOOP.seconds + HELD_LOOP.melt
/** Even all the way: a layer that neither comes nor goes. */
const even = { dur: LONG, attack: 0.002, hold: 0.997, fall: 1 } as const

const LOOPS = {
  /** a standing roar of flame: a torn low body, its hiss, and embers cracking in it */
  'loop-flame': (c: Clip): Clip => {
    c.noise({ ...even, gain: 0.95, filter: 'low', from: 420, q: 0.8, flutter: { hz: 13, depth: 0.75 }, drive: 1.5 })
      .noise({ ...even, gain: 0.42, filter: 'band', from: 950, q: 0.7, flutter: { hz: 21, depth: 0.8 } })
      .noise({ ...even, gain: 0.1, filter: 'high', from: 3800, flutter: { hz: 30, depth: 0.9 } })
    for (let i = 0; i < 70; i++) c.grains({ at: c.rnd() * (LONG - 0.05), dur: 0.02, count: 1, gain: 0.25 + 0.6 * c.rnd() * c.rnd(), pitch: [1700, 6200], len: [0.003, 0.012], q: 1.2 })
    return c
  },
  /** an arc that will not let go: a mains-low buzz, torn by small hard snaps */
  'loop-arc': (c: Clip): Clip => {
    c.tone({ ...even, gain: 0.4, from: 100, fm: { ratio: 7.03, index: 0 }, drive: 6, beat: { hz: 50, depth: 0.7 } })
      .noise({ ...even, gain: 0.4, filter: 'band', from: 3000, q: 0.8, flutter: { hz: 55, depth: 1 }, drive: 2 })
    let at = 0
    while (at < LONG - 0.05) {
      c.noise({ at, dur: 0.006 + c.rnd() * 0.02, gain: 0.35 + 0.8 * c.rnd() * c.rnd(), filter: 'high', from: 1500 + c.rnd() * 3000, q: 1.2, attack: 0.02, fall: 3, drive: 3 })
      // (bursts of snaps with short rests between them)
      at += c.rnd() < 0.12 ? 0.09 + c.rnd() * 0.1 : 0.008 + c.rnd() * 0.034
    }
    return c
  },
  /** water forced through a narrow place: hard, bright, spitting, with a weight of water behind it */
  'loop-jet': (c: Clip): Clip => c
    .noise({ ...even, gain: 0.6, filter: 'band', from: 2500, q: 1.3, flutter: { hz: 62, depth: 0.45 } })
    .noise({ ...even, gain: 0.26, filter: 'high', from: 5200, flutter: { hz: 85, depth: 0.6 } })
    .noise({ ...even, gain: 0.6, filter: 'low', from: 480, q: 1.2, flutter: { hz: 24, depth: 0.6 }, drive: 1 }),
  /** a stream running: a broad wash, and bubbles let go in it */
  'loop-flow': (c: Clip): Clip => {
    c.noise({ ...even, gain: 0.6, filter: 'band', from: 720, q: 0.7, flutter: { hz: 9, depth: 0.6 } })
      .noise({ ...even, gain: 0.24, filter: 'band', from: 2200, q: 0.8, flutter: { hz: 17, depth: 0.8 } })
      .noise({ ...even, gain: 0.35, filter: 'low', from: 260, q: 0.9, flutter: { hz: 5, depth: 0.6 } })
    for (let i = 0; i < 55; i++) {
      const hz = 340 + c.rnd() * 900
      c.tone({ at: c.rnd() * (LONG - 0.12), dur: 0.035 + c.rnd() * 0.06, gain: 0.08 + 0.2 * c.rnd(), from: hz, to: hz * (1.3 + 0.5 * c.rnd()), attack: 0.2, fall: 2 })
    }
    return c
  },
  /** ice under strain: a thin cold air, ticks and small creaks that ring */
  'loop-frost': (c: Clip): Clip => {
    c.noise({ ...even, gain: 0.12, filter: 'band', from: 5200, q: 2, flutter: { hz: 6, depth: 0.8 } })
      .noise({ ...even, gain: 0.12, filter: 'low', from: 300, flutter: { hz: 3, depth: 0.6 } })
    for (let i = 0; i < 44; i++) {
      const at = c.rnd() * (LONG - 0.4)
      const hz = 1300 + c.rnd() * 3300
      const g = 0.1 + 0.35 * c.rnd() * c.rnd()
      c.noise({ at, dur: 0.006, gain: g * 1.6, filter: 'high', from: 2600, attack: 0.05, fall: 3 })
        .strike({ at, gain: g, modes: [[hz, 0.05 + c.rnd() * 0.25, 1], [hz * 1.51, 0.1, 0.5], [hz * 2.33, 0.06, 0.3]] })
    }
    return c
  },
  /** a boulder dragged over rock: it sticks, slips and grinds, and drops chips */
  'loop-scrape': (c: Clip): Clip => {
    c.noise({ ...even, gain: 0.9, filter: 'low', from: 190, q: 1.1, flutter: { hz: 11, depth: 0.7 }, drive: 2 })
      .noise({ ...even, gain: 0.5, filter: 'band', from: 560, q: 1.3, flutter: { hz: 34, depth: 1 }, drive: 1.5 })
      .noise({ ...even, gain: 0.14, filter: 'band', from: 1900, q: 1.1, flutter: { hz: 48, depth: 1 } })
    let at = 0
    while (at < LONG - 0.1) {
      c.noise({ at, dur: 0.03 + c.rnd() * 0.05, gain: 0.3 + 0.4 * c.rnd(), filter: 'band', from: 380 + c.rnd() * 700, q: 1.8, attack: 0.1, fall: 2.4, drive: 2 })
      at += 0.03 + c.rnd() * 0.09
    }
    return c.grains({ dur: LONG - 0.1, count: 40, gain: 0.35, pitch: [700, 3000], len: [0.008, 0.03], fall: 1 })
  },
  /** air streaming over a body that lies on it: soft, wide, without a whistle */
  'loop-rush': (c: Clip): Clip => c
    .noise({ ...even, gain: 0.6, filter: 'band', from: 520, q: 0.6, flutter: { hz: 1.6, depth: 0.45 } })
    .noise({ ...even, gain: 0.34, filter: 'band', from: 1500, q: 0.6, flutter: { hz: 2.3, depth: 0.5 } })
    .noise({ ...even, gain: 0.05, filter: 'high', from: 4500, flutter: { hz: 3, depth: 0.6 } })
    .noise({ ...even, gain: 0.4, filter: 'low', from: 210, q: 0.7, flutter: { hz: 2, depth: 0.5 } }),
  /** wind wound tight: hollow notes that come round and round */
  'loop-vortex': (c: Clip): Clip => c
    .noise({ ...even, gain: 0.6, filter: 'band', from: 360, q: 4.5, flutter: { hz: 5, depth: 0.7 } })
    .noise({ ...even, gain: 0.5, filter: 'band', from: 820, q: 3.6, flutter: { hz: 7, depth: 0.85 } })
    .noise({ ...even, gain: 0.2, filter: 'band', from: 2100, q: 2, flutter: { hz: 6, depth: 0.95 } })
    .noise({ ...even, gain: 0.5, filter: 'low', from: 230, flutter: { hz: 6, depth: 0.7 }, drive: 1 }),
} satisfies Record<string, (c: Clip) => Clip>

export type HeldSound = keyof typeof LOOPS
export const HELD_IDS = Object.keys(LOOPS) as HeldSound[]

export function isHeldSound(id: string): id is HeldSound {
  return Object.prototype.hasOwnProperty.call(LOOPS, id)
}

/** One loop, as samples at dsp.ts's RATE: sample n-1 runs on into sample 0. All are equally loud, whatever their peaks. */
export function bakeHeld(id: HeldSound, take = 0): Float32Array {
  const d = seamless(LOOPS[id](new Clip(LONG, takeSeed(id, take))).finish(1.4), Math.round(HELD_LOOP.seconds * RATE))
  let sum = 0
  let top = 0
  for (const x of d) {
    sum += x * x
    top = Math.max(top, Math.abs(x))
  }
  const k = Math.min(0.98 / top, HELD_LOOP.rms / Math.sqrt(sum / d.length))
  for (let i = 0; i < d.length; i++) d[i] *= k
  return d
}
