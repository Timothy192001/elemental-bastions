// The sounds themselves, made on the device by the game's own small synthesizer (src/audio/dsp.ts): no files. Each is a
// short, clean transient, so it lies on top of the game's longer sounds without making them muddy.
import { Clip } from '../../audio/dsp.ts'
import type { CueId } from './rules.ts'

/** Each is made this many times, a little different, and never plays the same one twice running. */
export const TAKES = 2

interface Recipe {
  seconds: number
  level: number
  make(c: Clip): Clip
}

export const RECIPES: Readonly<Record<CueId, Recipe>> = {
  /** a dull knock and the crack of a split stone */
  stone: { seconds: 0.17, level: 1, make: (c) => c
    .noise({ dur: 0.014, gain: 0.8, filter: 'band', from: 1500 * c.vary(0.1), to: 700, q: 0.7, attack: 0.02, fall: 3, drive: 1 })
    .tone({ dur: 0.14, gain: 0.9, from: 175 * c.vary(0.06), to: 72, glide: 0.3, fall: 3, drive: 1 })
    .strike({ gain: 0.45, modes: [[410 * c.vary(0.05), 0.09, 1], [905 * c.vary(0.05), 0.06, 0.6], [1530, 0.04, 0.4]] }) },
  /** a slap of water with a bright drop in it */
  tide: { seconds: 0.18, level: 0.85, make: (c) => c
    .noise({ dur: 0.1, gain: 0.8, filter: 'band', from: 2100 * c.vary(0.1), to: 650, q: 0.7, attack: 0.02, fall: 2.8 })
    .tone({ dur: 0.09, gain: 0.5, from: 260, to: 120, fall: 3 })
    .tone({ at: 0.025, dur: 0.09, gain: 0.35, from: 640 * c.vary(0.08), to: 1350, attack: 0.06, fall: 2.4 }) },
  /** a snap and a puff of flame */
  flame: { seconds: 0.18, level: 0.9, make: (c) => c
    .noise({ dur: 0.012, gain: 0.9, filter: 'high', from: 2200, attack: 0.02, fall: 3, drive: 2 })
    .noise({ dur: 0.16, gain: 0.7, filter: 'band', from: 1300 * c.vary(0.1), to: 380, q: 0.6, attack: 0.05, fall: 2.6, drive: 1 })
    .grains({ at: 0.02, dur: 0.12, count: 5, gain: 0.35, pitch: [2600, 5800], len: [0.003, 0.007], q: 1.2 }) },
  /** a crack of air that closes again */
  gale: { seconds: 0.16, level: 0.8, make: (c) => c
    .noise({ dur: 0.012, gain: 0.8, filter: 'band', from: 3200, q: 0.7, attack: 0.02, fall: 3 })
    .noise({ dur: 0.13, gain: 0.8, filter: 'band', from: 2900 * c.vary(0.1), to: 560, q: 1.9, attack: 0.03, fall: 2.4 })
    .tone({ dur: 0.07, gain: 0.35, from: 230, to: 110, fall: 3 }) },
  /** a move let go: under a tenth of a second of weight with the element's own edge on it, below the game's longer sound */
  'cast-stone': { seconds: 0.15, level: 0.95, make: (c) => c
    .tone({ dur: 0.13, gain: 1, from: 150 * c.vary(0.05), to: 48, glide: 0.35, attack: 0.02, fall: 2.8, drive: 1.5 })
    .noise({ dur: 0.03, gain: 0.6, filter: 'low', from: 1100, to: 420, q: 0.7, attack: 0.03, fall: 2.8, drive: 1 }) },
  'cast-tide': { seconds: 0.15, level: 0.8, make: (c) => c
    .tone({ dur: 0.11, gain: 0.9, from: 205 * c.vary(0.05), to: 78, glide: 0.4, attack: 0.03, fall: 2.8, drive: 1 })
    .noise({ dur: 0.08, gain: 0.6, filter: 'band', from: 900 * c.vary(0.08), to: 2300, q: 0.7, attack: 0.06, fall: 2.8 }) },
  'cast-flame': { seconds: 0.14, level: 0.85, make: (c) => c
    .tone({ dur: 0.1, gain: 0.85, from: 185 * c.vary(0.05), to: 62, glide: 0.35, attack: 0.02, fall: 2.8, drive: 1.5 })
    .noise({ dur: 0.07, gain: 0.7, filter: 'band', from: 1900 * c.vary(0.08), to: 620, q: 0.6, attack: 0.03, fall: 2.8, drive: 1 }) },
  'cast-gale': { seconds: 0.13, level: 0.8, make: (c) => c
    .tone({ dur: 0.08, gain: 0.7, from: 240 * c.vary(0.05), to: 96, glide: 0.4, attack: 0.03, fall: 2.8 })
    .noise({ dur: 0.09, gain: 0.8, filter: 'band', from: 1500 * c.vary(0.08), to: 3400, q: 1.1, attack: 0.05, fall: 2.8 }) },
  /** caught: a short clack of metal, soon over */
  guard: { seconds: 0.2, level: 0.8, make: (c) => c
    .noise({ dur: 0.01, gain: 0.8, filter: 'band', from: 2300, q: 0.7, attack: 0.02, fall: 3, drive: 1 })
    .strike({ gain: 0.6, modes: [[690 * c.vary(0.03), 0.14, 1], [1410, 0.1, 0.7], [2320, 0.07, 0.45]] })
    .tone({ dur: 0.07, gain: 0.5, from: 210, to: 95, fall: 3 }) },
  /** turned aside: higher and clear, and it rings on */
  parry: { seconds: 0.36, level: 0.8, make: (c) => c
    .noise({ dur: 0.008, gain: 0.9, filter: 'high', from: 3000, attack: 0.02, fall: 3, drive: 1 })
    .strike({ gain: 0.6, modes: [[1320 * c.vary(0.02), 0.34, 1], [2110, 0.26, 0.6], [3170, 0.18, 0.45], [4480, 0.1, 0.25]] }) },
}

/** One take, as samples at `RATE`. */
export function bakeCue(id: CueId, take: number): Float32Array {
  const { seconds, make } = RECIPES[id]
  return make(new Clip(seconds, 9001 + take * 977 + id.length * 131 + id.charCodeAt(0))).finish(0.5, 0.9)
}
