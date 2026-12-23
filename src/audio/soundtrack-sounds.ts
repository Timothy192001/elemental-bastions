// The soundtrack's instruments, pure: single notes built from nothing with dsp.ts, each with its own hall round it, so
// that a phone only has to play them back (no live synthesis, no reverb running).

import { takeSeed } from './combat-sounds.ts'
import { Clip, RATE } from './dsp.ts'

/** The note the tuned instruments are made at (Hz): D3 of the score's scale. The drone is made at D2. */
export const THEME_HZ = 146.83

interface Note {
  takes: number
  seconds: number
  /** how much hall is round it, 0..1 */
  hall: number
  make: (c: Clip) => Clip
}

const D = THEME_HZ
const LOW = 73.42

const NOTES = {
  /** the war drum, as wide as a man is tall: felt first, then heard */
  'war-drum': { takes: 2, seconds: 2.4, hall: 0.5, make: (c) => c
    .noise({ dur: 0.07, gain: 0.32, filter: 'low', from: 900, to: 260, q: 0.7, attack: 0.03, fall: 2.5, drive: 1 })
    .tone({ dur: 1.5, gain: 1.2, from: 104 * c.vary(0.02), to: 46, glide: 0.1, fall: 3, drive: 2.2 })
    .tone({ dur: 0.6, gain: 0.4, from: 168, to: 112, glide: 0.25, fall: 2.8, drive: 1 }) },
  /** a goatskin hand drum */
  'hand-drum': { takes: 2, seconds: 0.9, hall: 0.35, make: (c) => c
    .noise({ dur: 0.035, gain: 0.5, filter: 'band', from: 1300 * c.vary(0.1), to: 700, q: 0.8, attack: 0.03, fall: 2.6 })
    .tone({ dur: 0.36, gain: 0.9, from: 232 * c.vary(0.03), to: 158, glide: 0.2, fall: 2.8, drive: 1 }) },
  /** a hollowed log struck with a soft mallet */
  'log-drum': { takes: 2, seconds: 0.8, hall: 0.4, make: (c) => c
    .noise({ dur: 0.012, gain: 0.25, filter: 'band', from: 1100, q: 0.8, attack: 0.05, fall: 2.5 })
    .strike({ gain: 0.8, modes: [[D * 1.5, 0.3, 1], [D * 4.1 * c.vary(0.01), 0.1, 0.35], [D * 8.3, 0.04, 0.15]] }) },
  /** dry seeds in a gourd */
  rattle: { takes: 3, seconds: 0.16, hall: 0.1, make: (c) => c
    .grains({ dur: 0.05, count: 14, gain: 0.4, pitch: [3200, 7200], len: [0.006, 0.02], q: 1.2 })
    .noise({ dur: 0.09, gain: 0.25, filter: 'high', from: 4200, attack: 0.25, fall: 2.4 }) },
  /** bowed low strings and a breath of voices on D and A: overtones enough for a phone's speaker */
  drone: { takes: 1, seconds: 9.6, hall: 0.3, make: (c) => {
    const long = { dur: 9.2, attack: 0.22, hold: 0.45, fall: 1.4 }
    for (const [mul, gain] of [[1, 0.8], [1.004, 0.6], [1.5, 0.34], [2, 0.36], [2.007, 0.26], [3, 0.16], [4, 0.09], [6, 0.035]] as const) {
      c.tone({ ...long, gain, from: LOW * mul, drive: mul < 2 ? 1.2 : 0, beat: { hz: 0.11 + 0.05 * mul, depth: 0.35 } })
    }
    return c.noise({ ...long, gain: 0.05, filter: 'band', from: LOW * 6, q: 6, flutter: { hz: 0.8, depth: 0.5 } })
  } },
  /** a long zither, plucked near the bridge */
  zither: { takes: 2, seconds: 2.8, hall: 0.45, make: (c) => {
    c.noise({ dur: 0.012, gain: 0.35, filter: 'band', from: 2100, q: 0.7, attack: 0.03, fall: 2.5 })
    const modes: [number, number, number][] = []
    for (let h = 1; h <= 11; h++) modes.push([D * h * (1 + 0.00022 * h * h), 2.3 / Math.pow(h, 0.75), (Math.abs(Math.sin(h * 0.62 * c.vary(0.02))) + 0.12) / Math.pow(h, 0.85)])
    return c.strike({ gain: 0.45, modes })
  } },
  /** the bamboo flute: a held note that finds its pitch from below, with late vibrato and breath all through it */
  flute: { takes: 1, seconds: 4.6, hall: 0.6, make: (c) => bamboo(c, 3.6) },
  'flute-short': { takes: 1, seconds: 2.4, hall: 0.6, make: (c) => bamboo(c, 1.4) },
  /** wind across the mouths of empty pipes */
  wind: { takes: 1, seconds: 7, hall: 0.4, make: (c) => c
    .noise({ dur: 6.4, gain: 0.3, filter: 'band', from: D * 4, q: 14, attack: 0.4, hold: 0.1, fall: 1.6, flutter: { hz: 0.7, depth: 0.12 } })
    .noise({ dur: 5.6, at: 0.6, gain: 0.2, filter: 'band', from: D * 6, q: 18, attack: 0.45, hold: 0.05, fall: 1.6, flutter: { hz: 0.9, depth: 0.12 } })
    .noise({ dur: 6.4, gain: 0.16, filter: 'band', from: 420, to: 760, q: 0.8, attack: 0.5, fall: 1.5, flutter: { hz: 1.1, depth: 0.7 } }) },
} satisfies Record<string, Note>

function bamboo(c: Clip, dur: number): Clip {
  const life = { dur, attack: 0.09 / dur + 0.03, hold: 0.5, fall: 1.7 }
  c.tone({ ...life, gain: 0.75, from: D * 0.965, to: D, glide: 0.12 / dur, beat: { hz: 4.7, depth: 0.14 } })
    .tone({ ...life, gain: 0.2, from: D * 1.94, to: D * 2, glide: 0.12 / dur, beat: { hz: 4.7, depth: 0.3 } })
    .tone({ ...life, gain: 0.07, from: D * 3 })
  return c.noise({ dur: 0.18, gain: 0.3, filter: 'band', from: D * 5, to: D * 3, q: 1.5, attack: 0.15, fall: 2 })
    .noise({ ...life, gain: 0.16, filter: 'band', from: D * 2, q: 5, flutter: { hz: 11, depth: 0.5 } })
}

export type ThemeNote = keyof typeof NOTES
export const THEME_NOTES: Readonly<Record<ThemeNote, Note>> = NOTES
export const THEME_NOTE_IDS = Object.keys(NOTES) as ThemeNote[]
export const isThemeNote = (id: string): id is ThemeNote => Object.hasOwn(NOTES, id)

/** A wide stone hall round a sound: four echoes that feed themselves, darker each time, smeared by two more. */
export function hall(d: Float32Array, k: number): Float32Array {
  const wet = new Float32Array(d.length)
  for (const [ms, back] of [[43.7, 0.8], [53.3, 0.77], [61.1, 0.74], [71.9, 0.71]] as const) {
    const line = new Float32Array(Math.round((ms / 1000) * RATE))
    let dark = 0
    for (let i = 0, j = 0; i < d.length; i++, j = j + 1 === line.length ? 0 : j + 1) {
      const y = line[j]
      dark += (y - dark) * 0.42
      line[j] = d[i] + dark * back
      wet[i] += y * 0.25
    }
  }
  for (const ms of [11.3, 4.7]) {
    const line = new Float32Array(Math.round((ms / 1000) * RATE))
    for (let i = 0, j = 0; i < d.length; i++, j = j + 1 === line.length ? 0 : j + 1) {
      const y = line[j] - 0.6 * wet[i]
      line[j] = wet[i] + 0.6 * y
      wet[i] = y
    }
  }
  for (let i = 0; i < d.length; i++) d[i] += wet[i] * k
  return d
}

/** One note as samples at dsp.ts's RATE. */
export function bakeTheme(id: ThemeNote, take = 0): Float32Array {
  const n = THEME_NOTES[id]
  const c = n.make(new Clip(n.seconds, takeSeed(id, take)))
  hall(c.data, n.hall)
  // (the hall is cut at the note's end: let it go out gently)
  const from = Math.round(c.data.length * 0.7)
  for (let i = from; i < c.data.length; i++) c.data[i] *= 1 - (i - from) / (c.data.length - from)
  return c.finish(0.25)
}
