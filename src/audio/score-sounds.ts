// The fight music's own instruments and the elements' ambient beds, pure: built from nothing with dsp.ts, like the
// combat sounds. Drums and one motif voice per element are single notes (fight-music.ts plays them on the beat, the
// voices repitched from D4); a bed is a loop without a seam (element-beds.ts keeps it going, very quietly).

import { takeSeed } from './combat-sounds.ts'
import { Clip, RATE } from './dsp.ts'
import type { ElementId } from '../game/elements.ts'

/** The note every motif voice is made at (Hz): D4 of the score's scale. */
export const VOICE_HZ = 293.66

interface Note {
  takes: number
  seconds: number
  make: (c: Clip) => Clip
}

const D = VOICE_HZ

const NOTES = {
  /** the great drum: skin slap, a pitch that falls into the chest, the body of the barrel */
  odaiko: { takes: 2, seconds: 1.1, make: (c) => c
    .noise({ dur: 0.05, gain: 0.5, filter: 'low', from: 1500, to: 400, q: 0.7, attack: 0.02, fall: 2.5, drive: 1 })
    .tone({ dur: 1, gain: 1.2, from: 126, to: 54, glide: 0.12, fall: 2.6, drive: 2 })
    .tone({ dur: 0.35, gain: 0.35, from: 205, to: 148, glide: 0.3, fall: 2.6 }) },
  /** sticks on the drum's wooden rim: dry, high, gone */
  rim: { takes: 2, seconds: 0.14, make: (c) => c
    .noise({ dur: 0.012, gain: 0.7, filter: 'band', from: 3400, q: 0.8, attack: 0.02, fall: 2.5 })
    .strike({ gain: 0.7, modes: [[1180 * c.vary(0.03), 0.09, 1], [1910 * c.vary(0.03), 0.07, 0.7], [2870, 0.045, 0.4]] }) },
  /** the small rope-tuned drum: a tight knock */
  shime: { takes: 3, seconds: 0.18, make: (c) => c
    .noise({ dur: 0.05, gain: 0.55, filter: 'band', from: 2300 * c.vary(0.06), to: 1500, q: 1.2, attack: 0.02, fall: 3 })
    .tone({ dur: 0.13, gain: 0.8, from: 480 * c.vary(0.03), to: 372, glide: 0.3, fall: 2.8, drive: 1 }) },
  /** hand cymbals: a shimmer that opens and dies */
  chappa: { takes: 2, seconds: 1.3, make: (c) => c
    .noise({ dur: 1.2, gain: 0.5, filter: 'high', from: 5200, attack: 0.01, fall: 3.4, flutter: { hz: 9, depth: 0.3 } })
    .strike({ gain: 0.16, modes: [[2130, 0.9, 1], [3170, 0.8, 0.9], [4390, 0.7, 0.8], [5870, 0.5, 0.6], [7310, 0.4, 0.5]] }) },

  /** Earth: stone chimes, hollow and short */
  'voice-earth': { takes: 1, seconds: 0.8, make: (c) => c
    .noise({ dur: 0.012, gain: 0.35, filter: 'band', from: 1500, q: 0.8, attack: 0.02, fall: 2.5 })
    .strike({ gain: 0.8, modes: [[D, 0.7, 1], [D * 3.93, 0.16, 0.45], [D * 9.2, 0.06, 0.2]] })
    .tone({ dur: 0.45, gain: 0.35, from: D / 2, fall: 2.4, drive: 1 }) },
  /** Water: a glass bell with a second one beating beside it */
  'voice-water': { takes: 1, seconds: 1.5, make: (c) => c
    .strike({ gain: 0.6, modes: [[D, 1.3, 1], [D * 1.004, 1.3, 0.7], [D * 2.76, 0.55, 0.35], [D * 5.4, 0.2, 0.18]] })
    .tone({ dur: 0.09, gain: 0.14, from: D * 2, to: D * 3, attack: 0.1 }) },
  /** Fire: a biwa, struck hard with the plectrum: buzzing strings */
  'voice-fire': { takes: 1, seconds: 0.9, make: (c) => {
    c.noise({ dur: 0.016, gain: 0.8, filter: 'band', from: 2600, q: 0.7, attack: 0.02, fall: 2.5, drive: 2 })
    const modes: [number, number, number][] = []
    for (let n = 1; n <= 12; n++) modes.push([D * n * (1 + 0.0004 * n * n), 0.85 / Math.pow(n, 0.55), 1 / Math.pow(n, 0.75)])
    return c.strike({ gain: 0.4, modes })
  } },
  /** Air: a bamboo flute, more breath than tone */
  'voice-air': { takes: 1, seconds: 1.5, make: (c) => c
    .tone({ dur: 1.4, gain: 0.7, from: D * 0.985, to: D, glide: 0.1, attack: 0.09, hold: 0.35, fall: 1.6, beat: { hz: 5.1, depth: 0.16 } })
    .tone({ dur: 1.3, gain: 0.12, from: D * 2, attack: 0.1, hold: 0.3, fall: 1.8 })
    .noise({ dur: 1.4, gain: 0.3, filter: 'band', from: D * 2, q: 4, attack: 0.05, hold: 0.2, fall: 1.8, flutter: { hz: 20, depth: 0.4 } }) },
} satisfies Record<string, Note>

export type ScoreNote = keyof typeof NOTES
export const SCORE_NOTES: Readonly<Record<ScoreNote, Note>> = NOTES
export const SCORE_NOTE_IDS = Object.keys(NOTES) as ScoreNote[]

// ── beds ──

export type BedId = `bed-${ElementId}`

/** How long a bed is before it comes round, and how long its end melts into its start (s). */
export const BED_LOOP = { seconds: 6, melt: 1.2 } as const

const LONG = BED_LOOP.seconds + BED_LOOP.melt
/** Even all the way: a layer that neither comes nor goes. */
const even = { dur: LONG, attack: 0.002, hold: 0.997, fall: 1 } as const

const BEDS: Record<ElementId, (c: Clip) => Clip> = {
  /** the ground breathing: a low, slow rumble, and now and then a pebble finds a lower place */
  earth: (c) => {
    c.noise({ ...even, gain: 0.7, filter: 'low', from: 170, q: 0.8, flutter: { hz: 0.7, depth: 0.6 }, drive: 1.5 })
      .noise({ ...even, gain: 0.16, filter: 'band', from: 420, q: 1.2, flutter: { hz: 1.6, depth: 0.8 } })
    for (let i = 0; i < 26; i++) c.grains({ at: c.rnd() * (LONG - 0.2), dur: 0.12, count: 1 + Math.floor(c.rnd() * 3), gain: 0.05 + 0.1 * c.rnd(), pitch: [500, 1800], len: [0.012, 0.045] })
    return c
  },
  /** a brook close by */
  water: (c) => {
    c.noise({ ...even, gain: 0.34, filter: 'band', from: 760, q: 0.8, flutter: { hz: 3.2, depth: 0.6 } })
      .noise({ ...even, gain: 0.1, filter: 'band', from: 2300, q: 1, flutter: { hz: 6, depth: 0.8 } })
    for (let i = 0; i < 60; i++) {
      const hz = 380 + c.rnd() * 900
      c.tone({ at: c.rnd() * (LONG - 0.2), dur: 0.04 + c.rnd() * 0.07, gain: 0.03 + 0.11 * c.rnd(), from: hz, to: hz * (1.25 + 0.5 * c.rnd()), attack: 0.2, fall: 2 })
    }
    return c
  },
  /** embers: a soft roar and crackle */
  fire: (c) => {
    c.noise({ ...even, gain: 0.5, filter: 'low', from: 380, q: 0.7, flutter: { hz: 4.5, depth: 0.8 }, drive: 1 })
    for (let i = 0; i < 110; i++) c.grains({ at: c.rnd() * (LONG - 0.1), dur: 0.02, count: 1, gain: 0.08 + 0.34 * c.rnd() * c.rnd(), pitch: [1500, 5600], len: [0.003, 0.012], q: 1.2 })
    return c
  },
  /** high wind: two hollow notes that drift past each other over a breath */
  air: (c) => c
    .noise({ ...even, gain: 0.3, filter: 'band', from: 620, q: 1, flutter: { hz: 0.8, depth: 0.7 } })
    .noise({ ...even, gain: 0.22, filter: 'band', from: 1150, q: 9, flutter: { hz: 0.6, depth: 0.75 } })
    .noise({ ...even, gain: 0.12, filter: 'band', from: 1980, q: 11, flutter: { hz: 0.9, depth: 0.7 } }),
}

export const BED_IDS = (Object.keys(BEDS) as ElementId[]).map((e): BedId => `bed-${e}`)

const isBed = (id: string): id is BedId => (BED_IDS as string[]).includes(id)

/** Melts what lies past `n` samples into the start, so that sample n-1 runs on into sample 0. */
export function seamless(d: Float32Array, n: number): Float32Array {
  const out = d.slice(0, n)
  const m = d.length - n
  for (let i = 0; i < m; i++) out[i] = d[i] * Math.sqrt(i / m) + d[n + i] * Math.sqrt(1 - i / m)
  return out
}

/** One note, or a whole bed, as samples at dsp.ts's RATE. */
export function bakeScore(id: ScoreNote | BedId, take = 0): Float32Array {
  if (!isBed(id)) return SCORE_NOTES[id].make(new Clip(SCORE_NOTES[id].seconds, takeSeed(id, take))).finish(0.4)
  const c = BEDS[id.slice(4) as ElementId](new Clip(LONG, takeSeed(id, take)))
  return seamless(c.finish(1.2, 0.66), Math.round(BED_LOOP.seconds * RATE))
}
