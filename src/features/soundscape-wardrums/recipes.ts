// Every sound of this feature as plain numbers (pure): layers of gliding tones and swept noise that engine.ts plays with
// Web Audio nodes. All of it was written for this game; there is no file, sample or borrowed tune in it.
import type { ElementId } from '../../game/elements.ts'

interface Layer {
  /** s after the sound begins, and how long it lasts */
  at?: number
  dur: number
  /** loudness at its top, and s to get there; from there it dies away to the end */
  gain: number
  attack?: number
}

export interface ToneLayer extends Layer {
  wave?: OscillatorType
  /** Hz at the start and the end; `glide`: s until the end's is reached (the whole length if left out) */
  from: number
  to?: number
  glide?: number
}

export interface NoiseLayer extends Layer {
  /** 'air': even noise. 'grit': single snaps with silence between them (embers, gravel, twigs) */
  source?: 'air' | 'grit'
  filter: BiquadFilterType
  /** Hz: start, highest or lowest point on the way (at `turn`, a share of the length), end */
  from: number
  via?: number
  turn?: number
  to?: number
  q?: number
}

export interface Recipe {
  tones?: readonly ToneLayer[]
  noises?: readonly NoiseLayer[]
}

/** s from the first to the last moment of a sound. */
export function lengthOf(r: Recipe): number {
  let end = 0
  for (const l of [...(r.tones ?? []), ...(r.noises ?? [])]) end = Math.max(end, (l.at ?? 0) + l.dur)
  return end
}

export type Drum = 'great' | 'frame' | 'stick'

/** The three drums: a barrel as tall as a man, a hand-held frame drum, two sticks on a rim. */
export const DRUMS: Readonly<Record<Drum, Recipe>> = {
  great: {
    tones: [
      { from: 118, to: 49, glide: 0.09, dur: 0.75, gain: 0.95, attack: 0.003 },
      // (what a phone's speaker can play of it)
      { wave: 'triangle', from: 212, to: 104, glide: 0.06, dur: 0.26, gain: 0.4, attack: 0.002 },
    ],
    noises: [{ filter: 'lowpass', from: 1300, to: 240, dur: 0.09, gain: 0.5, attack: 0.001 }],
  },
  frame: {
    tones: [{ from: 246, to: 141, glide: 0.05, dur: 0.3, gain: 0.55, attack: 0.002 }],
    noises: [{ filter: 'bandpass', from: 1100, to: 700, q: 0.9, dur: 0.07, gain: 0.45, attack: 0.001 }],
  },
  stick: {
    tones: [{ wave: 'triangle', from: 905, to: 860, dur: 0.05, gain: 0.3, attack: 0.001 }],
    noises: [{ filter: 'bandpass', from: 2900, q: 1.6, dur: 0.035, gain: 0.5, attack: 0.001 }],
  },
}

/** The faction's own skins: how high its drums are tuned against the others'. */
export const SKIN: Readonly<Record<ElementId, number>> = { earth: 0.88, water: 0.98, fire: 1.04, air: 1.16 }

/** What goes past as an element is thrown. */
export const WHOOSH: Readonly<Record<ElementId, Recipe>> = {
  // a sheet of flame, and embers snapping after it
  fire: {
    noises: [
      { filter: 'bandpass', from: 280, via: 1500, turn: 0.3, to: 420, q: 0.7, dur: 0.6, gain: 0.6, attack: 0.07 },
      { filter: 'lowpass', from: 190, to: 90, dur: 0.45, gain: 0.55, attack: 0.05 },
      { source: 'grit', filter: 'highpass', from: 2100, at: 0.08, dur: 0.75, gain: 0.5, attack: 0.1 },
    ],
  },
  // the tide coming in: it swells, turns over, and runs out with a few bubbles
  water: {
    noises: [
      { filter: 'lowpass', from: 260, via: 1700, turn: 0.45, to: 380, q: 0.6, dur: 0.85, gain: 0.65, attack: 0.3 },
      { filter: 'bandpass', from: 2600, to: 5200, q: 0.5, at: 0.28, dur: 0.55, gain: 0.16, attack: 0.12 },
    ],
    tones: [
      { from: 330, to: 720, at: 0.34, dur: 0.07, gain: 0.12, attack: 0.015 },
      { from: 410, to: 930, at: 0.47, dur: 0.06, gain: 0.1, attack: 0.012 },
      { from: 290, to: 610, at: 0.58, dur: 0.08, gain: 0.09, attack: 0.015 },
    ],
  },
  // a boulder set down hard, and the gravel that follows
  earth: {
    tones: [
      { from: 96, to: 39, glide: 0.12, dur: 0.5, gain: 0.9, attack: 0.004 },
      { wave: 'triangle', from: 187, to: 88, glide: 0.08, dur: 0.2, gain: 0.35, attack: 0.003 },
    ],
    noises: [
      { filter: 'lowpass', from: 720, to: 130, dur: 0.28, gain: 0.7, attack: 0.004 },
      { source: 'grit', filter: 'bandpass', from: 1250, to: 640, q: 0.8, at: 0.09, dur: 0.6, gain: 0.85, attack: 0.02 },
    ],
  },
  // wind through a pass: two whistles that bend, never quite together
  air: {
    noises: [
      { filter: 'bandpass', from: 760, via: 1720, turn: 0.4, to: 980, q: 11, dur: 0.75, gain: 0.95, attack: 0.16 },
      { filter: 'bandpass', from: 1180, via: 2540, turn: 0.52, to: 1420, q: 14, at: 0.05, dur: 0.7, gain: 0.6, attack: 0.18 },
      { filter: 'highpass', from: 3200, to: 5200, dur: 0.5, gain: 0.06, attack: 0.12 },
    ],
  },
}

/** A parry: a bar of metal struck once. Its overtones are no whole multiples, which is what makes it metal. */
export const RING: Recipe = {
  tones: [
    { from: 1244, dur: 1.15, gain: 0.3, attack: 0.002 },
    { from: 1249.5, dur: 1.05, gain: 0.2, attack: 0.002 }, // (a hair beside the first: the ring slowly beats)
    { from: 3429, dur: 0.7, gain: 0.2, attack: 0.001 },
    { from: 6722, dur: 0.32, gain: 0.1, attack: 0.001 },
  ],
  noises: [{ filter: 'highpass', from: 4200, dur: 0.03, gain: 0.35, attack: 0.001 }],
}

export type Foley = 'cart' | 'broom' | 'bucket' | 'shutter' | 'cloth' | 'latch'

/** Somebody busy a street away, never near and never twice the same after another. */
export const FOLEY: Readonly<Record<Foley, Recipe>> = {
  // a handcart over cobbles
  cart: {
    noises: [
      { source: 'grit', filter: 'bandpass', from: 420, via: 620, to: 380, q: 1, dur: 2.4, gain: 0.8, attack: 0.9 },
      { filter: 'lowpass', from: 130, via: 190, to: 110, dur: 2.4, gain: 0.35, attack: 1 },
    ],
    tones: [
      { wave: 'triangle', from: 540, to: 610, at: 0.7, dur: 0.16, gain: 0.035, attack: 0.06 },
      { wave: 'triangle', from: 550, to: 625, at: 1.5, dur: 0.16, gain: 0.03, attack: 0.06 },
    ],
  },
  // three strokes of twigs
  broom: {
    noises: [0, 0.62, 1.2].map((at, i) => ({ filter: 'bandpass' as const, from: 2100, via: 3400, to: 1700, q: 0.8, at, dur: 0.42, gain: 0.3 - i * 0.05, attack: 0.16 })),
  },
  // a pail set down, and what is in it
  bucket: {
    tones: [
      { from: 318, to: 296, dur: 0.22, gain: 0.3, attack: 0.002 },
      { from: 851, dur: 0.12, gain: 0.12, attack: 0.002 },
    ],
    noises: [{ filter: 'lowpass', from: 500, via: 1300, to: 420, at: 0.12, dur: 0.6, gain: 0.2, attack: 0.14 }],
  },
  // a hinge, then wood on wood
  shutter: {
    tones: [
      { wave: 'triangle', from: 390, to: 520, dur: 0.38, gain: 0.05, attack: 0.12 },
      { from: 205, to: 150, at: 0.46, dur: 0.14, gain: 0.25, attack: 0.002 },
    ],
    noises: [{ filter: 'bandpass', from: 900, to: 500, q: 1, at: 0.46, dur: 0.08, gain: 0.35, attack: 0.001 }],
  },
  // washing shaken out
  cloth: {
    noises: [0, 0.24].map((at) => ({ filter: 'bandpass' as const, from: 480, via: 1150, to: 520, q: 0.7, at, dur: 0.2, gain: 0.35, attack: 0.03 })),
  },
  // an iron latch
  latch: {
    tones: [
      { from: 1510, dur: 0.05, gain: 0.12, attack: 0.001 },
      { from: 1130, at: 0.11, dur: 0.08, gain: 0.14, attack: 0.001 },
    ],
    noises: [0, 0.11].map((at) => ({ filter: 'bandpass' as const, from: 2300, q: 1.4, at, dur: 0.03, gain: 0.25, attack: 0.001 })),
  },
}
