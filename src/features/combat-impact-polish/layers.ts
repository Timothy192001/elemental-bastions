// The sounds themselves, made on the device by the game's own small synthesizer (src/audio/dsp.ts): no files. The game's
// blows have their weight low down, where a phone's speaker has none (measured: 16 dB less from 2.5 kHz up than at 200 Hz),
// and its flame and wind moves swell instead of starting. So a hit gets three thin layers on top, each its own source:
//   snap   the first 15 ms, high and dry: that it lands, and in which element
//   knock  60 ms in the middle, where a phone still speaks: how hard
//   tail   a quarter of a second of what comes off it: grit, drops, embers, air
import { Clip } from '../../audio/dsp.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { StackId } from './rules.ts'

export type LayerId = `snap-${FactionId}` | 'knock' | `tail-${FactionId}`

interface Recipe {
  readonly seconds: number
  /** how strong it is taken: measured over the game's own blows, so that no faction hits harder than another to the ear */
  readonly level?: number
  readonly make: (c: Clip) => Clip
}
export const RECIPES: Readonly<Record<LayerId, Recipe>> = {
  /** a stone splits */
  'snap-stone': { seconds: 0.06, make: (c) => c
    .noise({ dur: 0.009, gain: 1, filter: 'high', from: 2600, attack: 0.02, fall: 2.6, drive: 1 })
    .strike({ gain: 0.42, modes: [[2150 * c.vary(0.06), 0.035, 1], [3480 * c.vary(0.06), 0.024, 0.8], [5200, 0.014, 0.5]] })
    .noise({ at: 0.013, dur: 0.008, gain: 0.45, filter: 'band', from: 3200 * c.vary(0.15), q: 1, attack: 0.05, fall: 3 }) },
  /** a hand on water, and the drop that jumps from it */
  'snap-tide': { seconds: 0.07, level: 0.66, make: (c) => c
    .noise({ dur: 0.016, gain: 1, filter: 'band', from: 5200 * c.vary(0.08), to: 2100, q: 0.6, attack: 0.03, fall: 2.4, drive: 1 })
    .tone({ at: 0.016, dur: 0.035, gain: 0.3, from: 1900 * c.vary(0.1), to: 3900, attack: 0.1, fall: 2.4 }) },
  /** a spit of flame */
  'snap-flame': { seconds: 0.07, level: 0.72, make: (c) => c
    .noise({ dur: 0.011, gain: 1, filter: 'high', from: 3000, attack: 0.02, fall: 2.4, drive: 2 })
    .grains({ at: 0.012, dur: 0.045, count: 4, gain: 0.6, pitch: [3000, 7200], len: [0.003, 0.006], q: 1.2 }) },
  /** a whip of air: it cracks twice */
  'snap-gale': { seconds: 0.06, level: 0.8, make: (c) => c
    .noise({ dur: 0.01, gain: 1, filter: 'band', from: 6800 * c.vary(0.08), to: 3000, q: 0.8, attack: 0.03, fall: 2.4, drive: 1 })
    .noise({ at: 0.012, dur: 0.02, gain: 0.55, filter: 'band', from: 5200, to: 2400, q: 1.6, attack: 0.05, fall: 2.8 }) },
  knock: { seconds: 0.1, make: (c) => c
    .tone({ dur: 0.075, gain: 1, from: 590 * c.vary(0.06), to: 215, glide: 0.35, attack: 0.02, fall: 2.8, drive: 2.5 })
    .noise({ dur: 0.022, gain: 0.7, filter: 'band', from: 1300 * c.vary(0.1), to: 620, q: 0.7, attack: 0.02, fall: 2.8, drive: 1 }) },
  'tail-stone': { seconds: 0.34, make: (c) => c
    .grains({ dur: 0.27, count: 13, gain: 0.8, pitch: [900, 3800], len: [0.006, 0.022], fall: 1.5, q: 2 })
    .noise({ dur: 0.2, gain: 0.3, filter: 'band', from: 900, to: 420, q: 0.8, attack: 0.08, fall: 2.4 }) },
  'tail-tide': { seconds: 0.32, level: 0.66, make: (c) => c
    .noise({ dur: 0.22, gain: 0.5, filter: 'band', from: 3000 * c.vary(0.08), to: 1100, q: 0.7, attack: 0.08, fall: 2.2, flutter: { hz: 24, depth: 0.5 } })
    .grains({ at: 0.02, dur: 0.24, count: 12, gain: 0.55, pitch: [1700, 5600], len: [0.005, 0.014], fall: 1.4, q: 5 }) },
  'tail-flame': { seconds: 0.36, level: 0.6, make: (c) => c
    .noise({ dur: 0.3, gain: 0.6, filter: 'band', from: 1700 * c.vary(0.08), to: 620, q: 0.6, attack: 0.07, fall: 2, flutter: { hz: 17, depth: 0.6 } })
    .grains({ at: 0.015, dur: 0.3, count: 12, gain: 0.5, pitch: [2600, 7000], len: [0.003, 0.008], fall: 1.4, q: 1.4 }) },
  'tail-gale': { seconds: 0.34, level: 0.46, make: (c) => c
    .noise({ dur: 0.3, gain: 0.8, filter: 'band', from: 3300 * c.vary(0.08), to: 950, q: 2.4, attack: 0.1, fall: 2, flutter: { hz: 13, depth: 0.45 } })
    .noise({ at: 0.03, dur: 0.22, gain: 0.3, filter: 'high', from: 4200, attack: 0.2, fall: 2.2 }) },
}
export const LAYER_IDS = Object.keys(RECIPES) as LayerId[]
/** Each is made this many times, a little different, and never plays the same one twice running. */
export const TAKES = 2

export interface Layer {
  readonly of: 'snap' | 'knock' | 'tail'
  readonly gain: number
  /** seconds after the blow */
  readonly at: number
}
/** What is put together for what, the one that matters most first: when places run short the later ones are left out. */
export const STACKS: Readonly<Record<StackId, readonly Layer[]>> = {
  tick: [{ of: 'snap', gain: 0.6, at: 0 }],
  heavy: [{ of: 'snap', gain: 1, at: 0 }, { of: 'knock', gain: 0.62, at: 0.002 }, { of: 'tail', gain: 0.65, at: 0.022 }],
  landing: [{ of: 'knock', gain: 0.8, at: 0 }, { of: 'tail', gain: 0.9, at: 0.008 }, { of: 'snap', gain: 0.55, at: 0 }],
  bolt: [{ of: 'snap', gain: 0.55, at: 0 }, { of: 'tail', gain: 0.4, at: 0.01 }],
  cast: [{ of: 'snap', gain: 0.6, at: 0 }, { of: 'tail', gain: 0.4, at: 0.025 }],
}
export const layerOf = (l: Layer, f: FactionId): LayerId => (l.of === 'knock' ? 'knock' : `${l.of}-${f}`)

/** One take, as samples at `RATE`. */
export function bakeLayer(id: LayerId, take: number): Float32Array {
  const { seconds, level = 1, make } = RECIPES[id]
  return make(new Clip(seconds, 4001 + take * 613 + LAYER_IDS.indexOf(id) * 97)).finish(0.4, 0.9 * level)
}
