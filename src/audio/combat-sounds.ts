// The combat sound pack's sounds: how each one is built (dsp.ts), pure. Every sound is made from nothing on the
// device: no recordings, no downloads. A hit has three parts wherever it makes sense: the snap (what you locate),
// the body (what you feel) and the tail (debris, steam, spray). Low parts are overdriven a little so that a phone's
// speaker, which plays nothing under ~200 Hz, still gives their weight.

import { Clip } from './dsp.ts'
import { FOLEY } from './foley-sounds.ts'

export type SoundFamily = 'earth' | 'water' | 'fire' | 'air' | 'body' | 'move' | 'slam' | 'parry' | 'break' | 'finish' | 'step' | 'bass' | 'thunder' | 'whip'

export interface Recipe {
  family: SoundFamily
  /** loudness next to the others (the clip itself always peaks near full scale) */
  level: number
  /** how many different takes are made, so a repeated blow is not the same sound twice */
  takes: number
  seconds: number
  /** how many of it may sound at once (combat-audio.ts PACK.each if left out); the oldest makes room */
  max?: number
  /** s before it may start again (else PACK.gap) */
  gap?: number
  make: (c: Clip) => Clip
}

/** Resonances of a struck slab of rock: dull, low, gone at once. */
const stone = (c: Clip, hz: number, ring: number): [number, number, number][] => [
  [hz * c.vary(0.05), ring, 1],
  [hz * 1.72 * c.vary(0.05), ring * 0.7, 0.7],
  [hz * 2.63 * c.vary(0.05), ring * 0.5, 0.45],
  [hz * 4.1 * c.vary(0.05), ring * 0.3, 0.3],
]

/** Resonances of a struck piece of ice or glass: high, thin, ringing. */
const glass = (c: Clip, hz: number, ring: number): [number, number, number][] => [
  [hz * c.vary(0.08), ring, 0.8],
  [hz * 1.51 * c.vary(0.05), ring * 0.8, 0.6],
  [hz * 2.33 * c.vary(0.05), ring * 0.55, 0.45],
  [hz * 3.18 * c.vary(0.03), ring * 0.4, 0.25],
]

/** One jagged electric snap. */
const snap = (c: Clip, at: number, gain: number): Clip =>
  c.noise({ at, dur: 0.018 + c.rnd() * 0.02, gain, filter: 'high', from: 1800 + c.rnd() * 2500, q: 1.2, attack: 0.01, fall: 4, drive: 3 })

/** What every blocked blow shares: the knock of a forearm guard taking it. */
const guard = (c: Clip): Clip =>
  c.tone({ dur: 0.16, gain: 0.7, from: 210, to: 85, glide: 0.3, fall: 3, drive: 1 })
    .noise({ dur: 0.03, gain: 0.6, filter: 'band', from: 2200, q: 1, fall: 3 })

const RECIPES = {
  // ── Earth and stone ──
  /** the ground itself moving, deep under everything */
  'earth-rumble': { family: 'earth', level: 0.95, takes: 2, seconds: 1.3, make: (c) => c
    .noise({ dur: 1.3, gain: 0.9, filter: 'low', from: 130, to: 70, q: 0.9, attack: 0.12, hold: 0.2, fall: 1.8, flutter: { hz: 13, depth: 0.7 }, drive: 2 })
    .tone({ dur: 1.1, gain: 0.55, from: 52, to: 36, attack: 0.08, hold: 0.2, drive: 2, beat: { hz: 9, depth: 0.5 } })
    .grains({ at: 0.05, dur: 1, count: 16, gain: 0.3, pitch: [300, 1100], len: [0.02, 0.07], fall: 1 }) },
  /** a pillar tears out of the ground: the crack, the grind upward, the thud as it stops, falling chips */
  'earth-pillar': { family: 'earth', level: 1, takes: 2, seconds: 1.15, make: (c) => c
    .noise({ dur: 0.05, gain: 0.9, filter: 'band', from: 1500, to: 500, q: 0.8, fall: 3, drive: 2 })
    .strike({ gain: 0.4, modes: stone(c, 260, 0.13) })
    .noise({ at: 0.02, dur: 0.42, gain: 0.75, filter: 'low', from: 260, to: 620, q: 1.6, attack: 0.15, hold: 0.45, fall: 1.4, flutter: { hz: 38, depth: 0.85 }, drive: 2 })
    .grains({ at: 0.03, dur: 0.35, count: 14, gain: 0.5, pitch: [500, 2400], len: [0.012, 0.04], fall: 1 })
    .tone({ at: 0.24, dur: 0.5, gain: 1, from: 88, to: 38, glide: 0.35, fall: 2.2, drive: 2 })
    .noise({ at: 0.24, dur: 0.16, gain: 0.6, filter: 'low', from: 900, to: 200, fall: 3 })
    .grains({ at: 0.34, dur: 0.7, count: 22, gain: 0.32, pitch: [700, 3200], len: [0.01, 0.045], fall: 1.5 }) },
  /** a stone slab lands on something */
  'earth-slab': { family: 'earth', level: 1, takes: 3, seconds: 0.8, make: (c) => c
    .noise({ dur: 0.022, gain: 1, filter: 'band', from: 2600, to: 900, q: 0.7, attack: 0.02, fall: 3, drive: 2 })
    .strike({ gain: 0.6, modes: stone(c, 185, 0.2) })
    .tone({ dur: 0.4, gain: 1.1, from: 120, to: 42, glide: 0.25, fall: 2.6, drive: 2 })
    .noise({ dur: 0.22, gain: 0.8, filter: 'low', from: 700, to: 160, q: 0.8, fall: 2.5, drive: 1 })
    .grains({ at: 0.06, dur: 0.6, count: 18, gain: 0.3, pitch: [600, 2800], len: [0.01, 0.04] }) },
  /** a row of spikes: three stabs of rock, each a little higher */
  'earth-spikes': { family: 'earth', level: 0.95, takes: 2, seconds: 0.85, make: (c) => {
    for (let i = 0; i < 3; i++) {
      const at = i * 0.075 + c.rnd() * 0.012
      const k = 1 + i * 0.22
      c.noise({ at, dur: 0.035, gain: 0.8, filter: 'band', from: 1700 * k, to: 700 * k, q: 0.9, attack: 0.02, fall: 3, drive: 2 })
        .strike({ at, gain: 0.42, modes: stone(c, 330 * k, 0.1) })
        .noise({ at, dur: 0.13, gain: 0.5, filter: 'low', from: 500 * k, to: 1300, q: 1.4, attack: 0.1, fall: 2, flutter: { hz: 60, depth: 0.8 }, drive: 1 })
        .tone({ at, dur: 0.22, gain: 0.75, from: 105 * k, to: 48, glide: 0.3, fall: 2.4, drive: 2 })
    }
    return c.grains({ at: 0.18, dur: 0.6, count: 20, gain: 0.32, pitch: [900, 3800], len: [0.008, 0.035] })
  } },
  /** a boulder bursts: a split, then a heap of pieces coming down */
  'earth-shatter': { family: 'earth', level: 0.95, takes: 3, seconds: 1.15, make: (c) => {
    c.noise({ dur: 0.03, gain: 1, filter: 'band', from: 2100, to: 800, q: 0.7, attack: 0.01, fall: 3, drive: 3 })
      .noise({ at: 0.028, dur: 0.05, gain: 0.7, filter: 'band', from: 1300, to: 500, q: 0.8, fall: 3, drive: 2 })
      .tone({ dur: 0.35, gain: 0.6, from: 110, to: 44, glide: 0.3, fall: 2.4, drive: 2 })
      .noise({ dur: 0.4, gain: 0.55, filter: 'low', from: 900, to: 220, fall: 2.2, flutter: { hz: 30, depth: 0.6 } })
      .grains({ at: 0.03, dur: 1, count: 54, gain: 0.7, pitch: [450, 3000], len: [0.01, 0.055], fall: 1.7 })
    // a few big lumps knock on the ground among them
    for (let i = 0; i < 5; i++) c.strike({ at: 0.12 + c.rnd() * 0.65, gain: 0.3 * (1 - i * 0.12), modes: stone(c, 240 + c.rnd() * 260, 0.07) })
    return c
  } },

  // ── Water and ice ──
  /** a wave gathers, rushes past and breaks */
  'water-wave': { family: 'water', level: 0.85, takes: 2, seconds: 1.35, make: (c) => c
    .noise({ dur: 0.75, gain: 0.7, filter: 'band', from: 320, to: 1250, q: 0.7, attack: 0.55, hold: 0.1, fall: 1.3, flutter: { hz: 17, depth: 0.45 } })
    .noise({ dur: 0.9, gain: 0.5, filter: 'low', from: 240, to: 420, q: 0.8, attack: 0.5, hold: 0.1, fall: 1.6, flutter: { hz: 8, depth: 0.5 }, drive: 1 })
    .noise({ at: 0.46, dur: 0.85, gain: 0.75, filter: 'band', from: 1900, to: 600, q: 0.5, attack: 0.05, fall: 2, flutter: { hz: 34, depth: 0.5 } })
    .noise({ at: 0.5, dur: 0.8, gain: 0.22, filter: 'high', from: 5200, attack: 0.08, fall: 2, flutter: { hz: 45, depth: 0.7 } })
    .tone({ at: 0.46, dur: 0.3, gain: 0.5, from: 95, to: 50, glide: 0.4, drive: 1 }) },
  /** water under pressure: a hard, narrow, spitting stream */
  'water-jet': { family: 'water', level: 0.6, takes: 2, seconds: 0.75, make: (c) => c
    .noise({ dur: 0.05, gain: 0.7, filter: 'band', from: 900, to: 2600, q: 0.8, attack: 0.3, fall: 2 })
    .noise({ dur: 0.72, gain: 0.65, filter: 'band', from: 2900, to: 2200, q: 1.6, attack: 0.05, hold: 0.5, fall: 1.6, flutter: { hz: 70, depth: 0.45 } })
    .noise({ dur: 0.72, gain: 0.35, filter: 'high', from: 5500, attack: 0.05, hold: 0.45, fall: 1.8, flutter: { hz: 90, depth: 0.6 } })
    .noise({ dur: 0.68, gain: 0.45, filter: 'low', from: 520, to: 380, q: 1.2, attack: 0.06, hold: 0.5, flutter: { hz: 26, depth: 0.6 }, drive: 1 }) },
  /** water turns to ice: creaking cracks run through it and it rings as it sets */
  'ice-freeze': { family: 'water', level: 0.7, takes: 2, seconds: 1.05, make: (c) => {
    c.noise({ dur: 0.4, gain: 0.3, filter: 'band', from: 1500, to: 6500, q: 1.4, attack: 0.35, fall: 1.6, flutter: { hz: 80, depth: 0.7 } })
    // cracks come faster and higher until it is solid
    let at = 0
    for (let i = 0; i < 11; i++) {
      snap(c, at, 0.28 + 0.03 * i)
      c.strike({ at, gain: 0.13, modes: glass(c, 1500 + i * 190, 0.12) })
      at += 0.055 * Math.pow(0.86, i) + c.rnd() * 0.012
    }
    return c.noise({ at, dur: 0.05, gain: 0.7, filter: 'band', from: 3200, to: 1300, q: 0.8, fall: 3, drive: 1 })
      .tone({ at, dur: 0.2, gain: 0.45, from: 190, to: 90, glide: 0.3, fall: 2.5, drive: 1 })
      .strike({ at, gain: 0.3, modes: glass(c, 2350, 0.6) })
  } },
  /** ice flies apart: a sharp break and a spray of ringing shards */
  'ice-shatter': { family: 'water', level: 0.7, takes: 3, seconds: 1.1, make: (c) => {
    c.noise({ dur: 0.03, gain: 1, filter: 'high', from: 2300, attack: 0.01, fall: 3, drive: 2 })
      .tone({ dur: 0.14, gain: 0.5, from: 260, to: 110, glide: 0.4, fall: 3, drive: 1 })
      .noise({ dur: 0.3, gain: 0.32, filter: 'high', from: 5200, fall: 2.4, flutter: { hz: 60, depth: 0.8 } })
    for (let i = 0; i < 26; i++) {
      const u = Math.pow(c.rnd(), 1.7)
      c.strike({ at: 0.008 + u * 0.75, gain: 0.2 * (1 - 0.7 * u), modes: glass(c, 2100 + c.rnd() * 3400, 0.05 + c.rnd() * 0.22) })
    }
    return c
  } },

  // ── Fire and lightning ──
  /** a flame bursts: the whoomp of it catching, a tearing roar, crackle as it dies */
  'fire-burst': { family: 'fire', level: 0.9, takes: 3, seconds: 1.05, make: (c) => c
    .noise({ dur: 0.3, gain: 0.9, filter: 'low', from: 180, to: 900, q: 0.9, attack: 0.3, fall: 1.8, drive: 2 })
    .tone({ at: 0.04, dur: 0.35, gain: 0.7, from: 105, to: 46, glide: 0.4, attack: 0.06, drive: 1.5 })
    .noise({ at: 0.06, dur: 0.95, gain: 0.75, filter: 'low', from: 1500, to: 320, q: 0.7, attack: 0.08, hold: 0.12, fall: 1.7, flutter: { hz: 24, depth: 0.8 }, drive: 1 })
    .noise({ at: 0.06, dur: 0.6, gain: 0.2, filter: 'band', from: 3400, to: 1700, q: 0.6, attack: 0.1, fall: 2, flutter: { hz: 40, depth: 0.8 } })
    .grains({ at: 0.15, dur: 0.85, count: 26, gain: 0.4, pitch: [1800, 6500], len: [0.003, 0.012], q: 1.2, fall: 1.1 }) },
  /** a crescent of fire cut through the air: it swells, passes and trails flame */
  'fire-crescent': { family: 'fire', level: 0.75, takes: 2, seconds: 0.7, make: (c) => c
    .noise({ dur: 0.34, gain: 0.8, filter: 'band', from: 480, to: 2300, q: 1.3, attack: 0.5, fall: 1.7, flutter: { hz: 30, depth: 0.4 } })
    .noise({ at: 0.04, dur: 0.6, gain: 0.75, filter: 'low', from: 420, to: 950, q: 0.8, attack: 0.28, fall: 1.7, flutter: { hz: 28, depth: 0.8 }, drive: 1.5 })
    .noise({ at: 0.14, dur: 0.4, gain: 0.2, filter: 'high', from: 4200, attack: 0.15, fall: 2.2, flutter: { hz: 50, depth: 0.8 } })
    .grains({ at: 0.2, dur: 0.45, count: 12, gain: 0.32, pitch: [2200, 6500], len: [0.003, 0.01], q: 1.2, fall: 1 }) },
  /** an electric arc: a whip-hard crack, then a stuttering buzz */
  'lightning-crack': { family: 'fire', level: 0.75, takes: 3, seconds: 0.6, make: (c) => {
    c.noise({ dur: 0.012, gain: 1.4, filter: 'high', from: 900, attack: 0.01, fall: 2, drive: 4 })
      .noise({ at: 0.008, dur: 0.12, gain: 0.7, filter: 'band', from: 5200, to: 1500, q: 0.6, fall: 3, drive: 2 })
    let at = 0.02
    while (at < 0.42) {
      snap(c, at, 0.75 * (1 - at * 1.7))
      at += 0.009 + c.rnd() * 0.045
    }
    return c.tone({ at: 0.01, dur: 0.45, gain: 0.22, from: 118, to: 96, fm: { ratio: 7.03, index: 5 }, beat: { hz: 47, depth: 0.9 }, fall: 1.6, drive: 2 })
  } },
  /** the thunderbolt: the crack right on top of you, then the boom rolling away */
  'thunderbolt': { family: 'fire', level: 1.1, takes: 2, seconds: 1.9, make: (c) => {
    c.noise({ dur: 0.016, gain: 1.5, filter: 'high', from: 700, attack: 0.01, fall: 2, drive: 4 })
    for (let i = 0; i < 7; i++) snap(c, 0.01 + i * 0.016 + c.rnd() * 0.01, 0.8 - i * 0.08)
    c.noise({ at: 0.02, dur: 0.3, gain: 0.8, filter: 'low', from: 2600, to: 320, q: 0.7, fall: 2, flutter: { hz: 45, depth: 0.7 }, drive: 2 })
      .tone({ at: 0.03, dur: 0.8, gain: 1.1, from: 92, to: 32, glide: 0.3, fall: 2, drive: 2 })
    // the roll: separate swells of low noise, each further away
    for (let i = 0; i < 4; i++) {
      c.noise({ at: 0.12 + i * 0.3 + c.rnd() * 0.08, dur: 0.6, gain: 0.7 - i * 0.14, filter: 'low', from: 300 - i * 45, to: 110, q: 0.8, attack: 0.2, fall: 1.8, flutter: { hz: 15, depth: 0.7 }, drive: 1.5 })
    }
    return c
  } },

  // ── Air and sky ──
  /** a blade of wind: thin, fast, gone past you */
  'air-blade': { family: 'air', level: 0.6, takes: 3, seconds: 0.45, make: (c) => c
    .noise({ dur: 0.26, gain: 0.8, filter: 'band', from: 1100, to: 5200, q: 3.2, attack: 0.42, fall: 2.2 })
    .noise({ dur: 0.3, gain: 0.55, filter: 'band', from: 600, to: 2100, q: 1.2, attack: 0.42, fall: 2 })
    .noise({ at: 0.11, dur: 0.26, gain: 0.26, filter: 'high', from: 6200, attack: 0.05, fall: 3 })
    .tone({ at: 0.04, dur: 0.22, gain: 0.06, from: 1700, to: 3100, attack: 0.4, fm: { ratio: 1.41, index: 0.8 } }) },
  /** a cyclone turning: a hollow hum that comes round and round */
  'air-cyclone': { family: 'air', level: 0.7, takes: 2, seconds: 1.8, make: (c) => c
    .noise({ dur: 1.8, gain: 0.7, filter: 'band', from: 300, to: 420, q: 5, attack: 0.18, hold: 0.4, fall: 1.4, flutter: { hz: 5, depth: 0.7 } })
    .noise({ dur: 1.8, gain: 0.5, filter: 'band', from: 760, to: 980, q: 4, attack: 0.22, hold: 0.35, fall: 1.4, flutter: { hz: 7, depth: 0.85 } })
    .noise({ dur: 1.7, gain: 0.45, filter: 'low', from: 260, to: 190, attack: 0.15, hold: 0.4, fall: 1.5, flutter: { hz: 6, depth: 0.7 }, drive: 1 })
    .tone({ dur: 1.7, gain: 0.2, from: 96, to: 118, attack: 0.2, hold: 0.35, beat: { hz: 5.5, depth: 0.8 }, drive: 1.5 })
    .noise({ dur: 1.6, gain: 0.1, filter: 'high', from: 4600, attack: 0.25, hold: 0.3, flutter: { hz: 6, depth: 0.95 } }) },
  /** an updraft lifts you: a push, then a rush that climbs */
  'air-updraft': { family: 'air', level: 0.7, takes: 2, seconds: 0.95, make: (c) => c
    .tone({ dur: 0.22, gain: 0.6, from: 120, to: 55, glide: 0.4, fall: 2.4, drive: 1 })
    .noise({ dur: 0.9, gain: 0.8, filter: 'band', from: 260, to: 2100, q: 1.1, attack: 0.3, hold: 0.1, fall: 1.7, flutter: { hz: 14, depth: 0.4 } })
    .noise({ dur: 0.75, gain: 0.45, filter: 'low', from: 300, to: 900, attack: 0.2, fall: 1.8, flutter: { hz: 10, depth: 0.5 }, drive: 1 })
    .noise({ at: 0.2, dur: 0.7, gain: 0.14, filter: 'high', from: 5000, attack: 0.35, fall: 2, flutter: { hz: 20, depth: 0.6 } }) },

  // ── The body: punches, kicks, blocks, flips, the ground pound ──
  /** a fist cuts the air, with the snap of the sleeve at the end of it */
  'punch-swish': { family: 'body', level: 0.5, takes: 3, seconds: 0.2, make: (c) => c
    .noise({ dur: 0.13, gain: 0.8, filter: 'band', from: 700, to: 2100, q: 1.3, attack: 0.55, fall: 2.4 })
    .noise({ dur: 0.13, gain: 0.4, filter: 'low', from: 420, attack: 0.5, fall: 2 })
    .noise({ at: 0.075, dur: 0.03, gain: 0.55, filter: 'band', from: 3100 * c.vary(0.1), q: 0.8, attack: 0.05, fall: 3 }) },
  /** a leg is longer and heavier: lower, wider, more air */
  'kick-swish': { family: 'body', level: 0.6, takes: 3, seconds: 0.34, make: (c) => c
    .noise({ dur: 0.26, gain: 0.8, filter: 'band', from: 330, to: 1350, q: 1.1, attack: 0.55, fall: 2.2 })
    .noise({ dur: 0.28, gain: 0.6, filter: 'low', from: 240, to: 380, attack: 0.5, fall: 2, drive: 1 })
    .noise({ at: 0.15, dur: 0.045, gain: 0.5, filter: 'band', from: 2300 * c.vary(0.1), q: 0.7, attack: 0.05, fall: 3 }) },
  /** a fist lands on a body: a slap and a short thud */
  'hit-thud': { family: 'body', level: 0.75, takes: 3, seconds: 0.26, make: (c) => c
    .noise({ dur: 0.018, gain: 0.8, filter: 'band', from: 1900 * c.vary(0.12), to: 900, q: 0.7, attack: 0.02, fall: 2.5, drive: 1 })
    .tone({ dur: 0.18, gain: 1, from: 190 * c.vary(0.06), to: 62, glide: 0.28, fall: 3, drive: 1.5 })
    .noise({ dur: 0.09, gain: 0.7, filter: 'low', from: 620, to: 240, q: 0.8, fall: 3, drive: 1 }) },
  /** a heavy blow: meat, bone and the air going out of it */
  'hit-heavy': { family: 'body', level: 1, takes: 3, seconds: 0.5, make: (c) => c
    .noise({ dur: 0.028, gain: 1, filter: 'band', from: 1500 * c.vary(0.1), to: 600, q: 0.7, attack: 0.01, fall: 2.5, drive: 2 })
    .tone({ dur: 0.36, gain: 1.2, from: 165 * c.vary(0.05), to: 44, glide: 0.25, fall: 2.6, drive: 2.5 })
    .noise({ dur: 0.16, gain: 0.9, filter: 'low', from: 520, to: 170, q: 0.9, fall: 2.6, drive: 1.5 })
    .noise({ at: 0.02, dur: 0.04, gain: 0.4, filter: 'band', from: 900, to: 420, q: 1.8, fall: 3 })
    .noise({ at: 0.05, dur: 0.3, gain: 0.16, filter: 'band', from: 700, to: 350, q: 0.7, attack: 0.1, fall: 2.4 }) },
  /** blocks: the same knock, answered by what the guard is made of */
  'block-earth': { family: 'body', level: 0.8, takes: 2, seconds: 0.5, make: (c) => guard(c)
    .strike({ gain: 0.6, modes: stone(c, 340, 0.16) })
    .grains({ at: 0.03, dur: 0.4, count: 10, gain: 0.35, pitch: [900, 3200], len: [0.008, 0.03] }) },
  'block-water': { family: 'body', level: 0.75, takes: 2, seconds: 0.55, make: (c) => guard(c)
    .noise({ dur: 0.12, gain: 0.7, filter: 'band', from: 1500, to: 600, q: 0.6, fall: 2.4 })
    .noise({ at: 0.03, dur: 0.45, gain: 0.35, filter: 'band', from: 3600, to: 1900, q: 0.8, attack: 0.06, fall: 2.2, flutter: { hz: 60, depth: 0.7 } })
    .strike({ gain: 0.14, modes: glass(c, 1250, 0.2) }) },
  'block-fire': { family: 'body', level: 0.75, takes: 2, seconds: 0.5, make: (c) => guard(c)
    .noise({ dur: 0.45, gain: 0.7, filter: 'low', from: 1400, to: 380, attack: 0.05, fall: 2, flutter: { hz: 34, depth: 0.8 }, drive: 1 })
    .grains({ at: 0.02, dur: 0.4, count: 12, gain: 0.45, pitch: [2200, 6500], len: [0.003, 0.01], q: 1.2 }) },
  'block-air': { family: 'body', level: 0.7, takes: 2, seconds: 0.5, make: (c) => guard(c)
    .noise({ dur: 0.4, gain: 0.7, filter: 'band', from: 2400, to: 520, q: 1.6, attack: 0.04, fall: 1.9 })
    .strike({ gain: 0.16, modes: [[610, 0.3, 1], [925, 0.22, 0.6], [1480, 0.15, 0.35]] }) },
  /** the clang every element shares: the blow is turned aside (a perfect block rings longest) */
  'deflect-clang': { family: 'body', level: 0.7, takes: 3, seconds: 0.9, make: (c) => {
    const k = c.vary(0.05)
    return c.noise({ dur: 0.012, gain: 0.9, filter: 'high', from: 2600, attack: 0.01, fall: 2.5, drive: 1 })
      .strike({ gain: 0.42, modes: [[523 * k, 0.4, 0.8], [1187 * k, 0.8, 1], [1964 * k, 0.6, 0.7], [2893 * k, 0.45, 0.6], [4210 * k, 0.3, 0.4], [5630 * k, 0.18, 0.25]] })
      .tone({ dur: 0.12, gain: 0.5, from: 240, to: 110, glide: 0.3, fall: 3, drive: 1 })
  } },
  /** a somersault: the air whipped once round you (the direction is added when it plays) */
  'flip-whip': { family: 'body', level: 0.6, takes: 3, seconds: 0.46, make: (c) => c
    .noise({ dur: 0.22, gain: 0.55, filter: 'band', from: 420, to: 1100, q: 1.3, attack: 0.5, fall: 1.8 })
    .noise({ at: 0.13, dur: 0.24, gain: 0.85, filter: 'band', from: 650, to: 2400, q: 1.5, attack: 0.5, fall: 2.4 })
    .noise({ at: 0.24, dur: 0.05, gain: 0.5, filter: 'band', from: 2900, q: 0.8, attack: 0.05, fall: 3 })
    .noise({ dur: 0.42, gain: 0.35, filter: 'low', from: 260, to: 420, attack: 0.4, fall: 2 }) },
  /** the ground pound: the blow, the sub-bass drop, the shockwave running outward, the dust coming down */
  'ground-pound': { family: 'body', level: 1.2, takes: 2, seconds: 1.6, make: (c) => c
    .noise({ dur: 0.03, gain: 1.1, filter: 'band', from: 1700, to: 600, q: 0.7, attack: 0.01, fall: 2.5, drive: 3 })
    .tone({ dur: 1, gain: 1.3, from: 135, to: 31, glide: 0.3, fall: 2, drive: 2.5 })
    .noise({ dur: 0.35, gain: 0.95, filter: 'low', from: 850, to: 150, q: 0.8, fall: 2.2, drive: 2 })
    .noise({ at: 0.05, dur: 0.75, gain: 0.45, filter: 'band', from: 260, to: 1500, q: 0.7, attack: 0.18, fall: 2, flutter: { hz: 26, depth: 0.6 } })
    .noise({ at: 0.1, dur: 1.4, gain: 0.5, filter: 'low', from: 190, to: 80, attack: 0.1, fall: 1.7, flutter: { hz: 14, depth: 0.7 }, drive: 1.5 })
    .grains({ at: 0.18, dur: 1.2, count: 28, gain: 0.3, pitch: [450, 2600], len: [0.01, 0.05], fall: 1.4 }) },

  // ── The second jump: the element throws you upward. All climb; what climbs is the element ──
  /** a stone column punches up under the feet: thud, grind going up, grit falling back */
  'boost-earth': { family: 'move', level: 0.85, takes: 2, seconds: 0.7, make: (c) => c
    .tone({ dur: 0.3, gain: 1, from: 72, to: 128, glide: 0.8, fall: 2, drive: 2 })
    .strike({ gain: 0.4, modes: stone(c, 290, 0.12) })
    .noise({ dur: 0.34, gain: 0.7, filter: 'low', from: 280, to: 1100, q: 1.5, attack: 0.08, hold: 0.25, fall: 1.8, flutter: { hz: 42, depth: 0.8 }, drive: 2 })
    .grains({ at: 0.12, dur: 0.5, count: 16, gain: 0.32, pitch: [800, 3000], len: [0.01, 0.035], fall: 1.2 }) },
  /** a column of water: a gulp, then a rising rush and drops */
  'boost-water': { family: 'move', level: 0.75, takes: 2, seconds: 0.75, make: (c) => {
    c.tone({ dur: 0.16, gain: 0.7, from: 150, to: 420, attack: 0.1, fall: 1.6 })
      .noise({ dur: 0.5, gain: 0.8, filter: 'band', from: 480, to: 2600, q: 1, attack: 0.18, hold: 0.1, fall: 1.8, flutter: { hz: 30, depth: 0.5 } })
      .noise({ at: 0.06, dur: 0.6, gain: 0.2, filter: 'high', from: 4800, attack: 0.2, fall: 2, flutter: { hz: 50, depth: 0.7 } })
    // drops let go at the top: each a small chirp upward
    for (let i = 0; i < 6; i++) {
      const hz = 700 + c.rnd() * 900
      c.tone({ at: 0.3 + c.rnd() * 0.36, dur: 0.05, gain: 0.22, from: hz, to: hz * 1.7, attack: 0.1, fall: 2 })
    }
    return c
  } },
  /** a jet under the feet: it catches with a pop and roars away upward */
  'boost-fire': { family: 'move', level: 0.8, takes: 2, seconds: 0.7, make: (c) => c
    .noise({ dur: 0.02, gain: 0.8, filter: 'band', from: 1500, q: 0.7, attack: 0.02, fall: 3, drive: 2 })
    .tone({ dur: 0.24, gain: 0.8, from: 125, to: 58, glide: 0.5, fall: 2.2, drive: 2 })
    .noise({ dur: 0.62, gain: 0.85, filter: 'low', from: 420, to: 1900, q: 0.9, attack: 0.08, hold: 0.2, fall: 1.7, flutter: { hz: 36, depth: 0.75 }, drive: 1.5 })
    .noise({ at: 0.04, dur: 0.45, gain: 0.2, filter: 'high', from: 3800, attack: 0.1, fall: 2, flutter: { hz: 60, depth: 0.8 } })
    .grains({ at: 0.15, dur: 0.5, count: 12, gain: 0.35, pitch: [2400, 6500], len: [0.003, 0.01], q: 1.2, fall: 1 }) },
  /** a spring of air: a soft push and a whistle sliding up */
  'boost-air': { family: 'move', level: 0.65, takes: 2, seconds: 0.65, make: (c) => c
    .tone({ dur: 0.12, gain: 0.45, from: 130, to: 70, fall: 2.4 })
    .noise({ dur: 0.5, gain: 0.8, filter: 'band', from: 420, to: 3400, q: 2.2, attack: 0.22, fall: 1.9, flutter: { hz: 16, depth: 0.3 } })
    .noise({ at: 0.04, dur: 0.45, gain: 0.3, filter: 'band', from: 900, to: 5200, q: 7, attack: 0.3, fall: 2 })
    .noise({ at: 0.1, dur: 0.5, gain: 0.16, filter: 'high', from: 5400, attack: 0.3, fall: 2 }) },

  // ── The third jump: what the flip drags round with it (over 'flip-whip', and panned the way it goes) ──
  'flip-earth': { family: 'move', level: 0.5, takes: 2, seconds: 0.5, make: (c) => c
    .noise({ dur: 0.36, gain: 0.7, filter: 'low', from: 300, to: 760, q: 1.4, attack: 0.35, fall: 2, flutter: { hz: 34, depth: 0.8 }, drive: 1.5 })
    .grains({ at: 0.06, dur: 0.4, count: 20, gain: 0.5, pitch: [700, 2600], len: [0.01, 0.03], fall: 0.9 }) },
  'flip-water': { family: 'move', level: 0.5, takes: 2, seconds: 0.5, make: (c) => c
    .noise({ dur: 0.4, gain: 0.7, filter: 'band', from: 800, to: 2400, q: 0.9, attack: 0.4, fall: 2, flutter: { hz: 38, depth: 0.6 } })
    .noise({ at: 0.1, dur: 0.38, gain: 0.25, filter: 'high', from: 5000, attack: 0.25, fall: 2, flutter: { hz: 55, depth: 0.8 } })
    .tone({ at: 0.22, dur: 0.07, gain: 0.22, from: 620, to: 1150, attack: 0.1 })
    .tone({ at: 0.32, dur: 0.06, gain: 0.18, from: 880, to: 1500, attack: 0.1 }) },
  'flip-fire': { family: 'move', level: 0.55, takes: 2, seconds: 0.5, make: (c) => c
    .noise({ dur: 0.44, gain: 0.85, filter: 'low', from: 380, to: 1250, q: 0.9, attack: 0.4, fall: 1.9, flutter: { hz: 32, depth: 0.85 }, drive: 1.5 })
    .grains({ at: 0.12, dur: 0.35, count: 14, gain: 0.4, pitch: [2200, 6000], len: [0.003, 0.01], q: 1.2, fall: 1 }) },
  'flip-air': { family: 'move', level: 0.45, takes: 2, seconds: 0.5, make: (c) => c
    .noise({ dur: 0.44, gain: 0.8, filter: 'band', from: 1300, to: 3600, q: 5, attack: 0.45, fall: 2 })
    .noise({ at: 0.05, dur: 0.4, gain: 0.35, filter: 'band', from: 2100, to: 5600, q: 6, attack: 0.45, fall: 2.2 }) },

  /** under every Ground Slam ('ground-pound'): the crust splitting outward and the ground going on shaking */
  'slam-quake': { family: 'slam', level: 1.05, takes: 2, seconds: 2.4, make: (c) => {
    c.noise({ dur: 2.4, gain: 0.95, filter: 'low', from: 150, to: 62, q: 1, attack: 0.03, hold: 0.15, fall: 1.9, flutter: { hz: 11, depth: 0.75 }, drive: 2.5 })
      .tone({ dur: 2, gain: 0.7, from: 58, to: 30, attack: 0.02, hold: 0.1, fall: 1.8, drive: 2.5, beat: { hz: 7.5, depth: 0.55 } })
    // cracks race away: each fainter, duller and later than the last
    let at = 0.02
    for (let i = 0; i < 9; i++) {
      const k = 1 - i * 0.09
      c.noise({ at, dur: 0.03, gain: 0.8 * k, filter: 'band', from: 2300 * k * c.vary(0.15), to: 700 * k, q: 0.8, attack: 0.02, fall: 3, drive: 3 })
        .strike({ at, gain: 0.28 * k, modes: stone(c, 210 + c.rnd() * 190, 0.1) })
      at += 0.035 + i * 0.014 + c.rnd() * 0.02
    }
    return c.grains({ at: 0.12, dur: 1.7, count: 60, gain: 0.4, pitch: [380, 2400], len: [0.012, 0.06], fall: 1.6 })
  } },

  // ── A parry: the element thrown back at them. Short and bright, over the clang ──
  'parry-earth': { family: 'parry', level: 0.75, takes: 2, seconds: 0.55, make: (c) => c
    .noise({ dur: 0.016, gain: 0.9, filter: 'band', from: 3000, to: 1400, q: 0.7, attack: 0.02, fall: 3, drive: 2 })
    .strike({ gain: 0.7, modes: stone(c, 620, 0.26) })
    .strike({ at: 0.045, gain: 0.35, modes: stone(c, 930, 0.2) })
    .grains({ at: 0.04, dur: 0.4, count: 9, gain: 0.28, pitch: [1400, 3800], len: [0.006, 0.02] }) },
  'parry-water': { family: 'parry', level: 0.65, takes: 2, seconds: 0.6, make: (c) => c
    .noise({ dur: 0.02, gain: 0.7, filter: 'high', from: 2600, attack: 0.02, fall: 3 })
    .strike({ gain: 0.4, modes: glass(c, 1480, 0.4) })
    .noise({ dur: 0.32, gain: 0.5, filter: 'band', from: 1300, to: 4200, q: 1.1, attack: 0.06, fall: 2.2, flutter: { hz: 60, depth: 0.6 } })
    .tone({ at: 0.02, dur: 0.12, gain: 0.3, from: 480, to: 1250, attack: 0.05, fall: 2 }) },
  'parry-fire': { family: 'parry', level: 0.7, takes: 2, seconds: 0.5, make: (c) => c
    .noise({ dur: 0.018, gain: 1, filter: 'high', from: 1800, attack: 0.01, fall: 2.5, drive: 3 })
    .noise({ dur: 0.32, gain: 0.75, filter: 'band', from: 3600, to: 900, q: 0.7, attack: 0.02, fall: 2.4, flutter: { hz: 48, depth: 0.7 }, drive: 1 })
    .tone({ dur: 0.1, gain: 0.45, from: 330, to: 150, fall: 2.6, drive: 1.5 })
    .grains({ at: 0.02, dur: 0.4, count: 18, gain: 0.5, pitch: [2600, 6500], len: [0.003, 0.009], q: 1.2 }) },
  'parry-air': { family: 'parry', level: 0.65, takes: 2, seconds: 0.55, make: (c) => c
    .noise({ dur: 0.02, gain: 0.8, filter: 'band', from: 2400, q: 0.7, attack: 0.02, fall: 3 })
    .noise({ dur: 0.36, gain: 0.8, filter: 'band', from: 3400, to: 620, q: 2.4, attack: 0.03, fall: 2 })
    .strike({ gain: 0.26, modes: [[784, 0.4, 1], [1174, 0.3, 0.6], [1760, 0.22, 0.4]] }) },

  /** a guard gives way: the crack, the sag of it falling open, and a low blow to the stomach
   *  (the element's own ruin plays with it: combat-events.ts BREAK_SOUND) */
  'guard-break': { family: 'break', level: 0.95, takes: 2, seconds: 0.85, make: (c) => {
    c.noise({ dur: 0.03, gain: 1.1, filter: 'band', from: 3200, to: 1000, q: 0.6, attack: 0.01, fall: 2.5, drive: 3 })
      .noise({ at: 0.05, dur: 0.04, gain: 0.8, filter: 'band', from: 2100, to: 700, q: 0.7, attack: 0.02, fall: 2.5, drive: 3 })
      .tone({ dur: 0.5, gain: 1, from: 300, to: 48, glide: 0.7, fall: 1.9, drive: 2 })
      .noise({ at: 0.05, dur: 0.5, gain: 0.5, filter: 'low', from: 1500, to: 180, q: 0.9, fall: 2, flutter: { hz: 26, depth: 0.6 }, drive: 1 })
    // a struck plate, its pitch bent apart: nothing else in a fight is out of tune
    const k = c.vary(0.04)
    return c.strike({ gain: 0.32, modes: [[392 * k, 0.5, 1], [415 * k, 0.55, 0.9], [1130 * k, 0.35, 0.6], [1207 * k, 0.3, 0.5]] })
  } },

  // ── The fifth blow of a chain: the element's own full stop, over the thud of the blow ──
  /** the ground answers: two slabs clap together and the pieces rain */
  'finish-earth': { family: 'finish', level: 1, takes: 2, seconds: 1.2, make: (c) => c
    .noise({ dur: 0.03, gain: 1, filter: 'band', from: 2200, to: 700, q: 0.7, attack: 0.01, fall: 2.5, drive: 3 })
    .strike({ gain: 0.55, modes: stone(c, 160, 0.3) })
    .tone({ dur: 0.75, gain: 1.2, from: 128, to: 36, glide: 0.3, fall: 2.1, drive: 2.5 })
    .strike({ at: 0.085, gain: 0.5, modes: stone(c, 235, 0.22) })
    .noise({ at: 0.085, dur: 0.3, gain: 0.7, filter: 'low', from: 800, to: 180, fall: 2.2, drive: 2 })
    .grains({ at: 0.12, dur: 1, count: 34, gain: 0.42, pitch: [500, 2800], len: [0.01, 0.05], fall: 1.4 }) },
  /** a breaker slams down: a slap, the boom under it, foam running out */
  'finish-water': { family: 'finish', level: 0.9, takes: 2, seconds: 1.25, make: (c) => c
    .noise({ dur: 0.06, gain: 1, filter: 'band', from: 1400, to: 600, q: 0.6, attack: 0.02, fall: 2.4, drive: 2 })
    .tone({ dur: 0.5, gain: 1, from: 112, to: 42, glide: 0.35, fall: 2.2, drive: 2 })
    .noise({ at: 0.02, dur: 0.8, gain: 0.8, filter: 'band', from: 2300, to: 520, q: 0.5, attack: 0.04, fall: 2, flutter: { hz: 30, depth: 0.5 } })
    .noise({ at: 0.1, dur: 1.1, gain: 0.28, filter: 'high', from: 4600, attack: 0.1, fall: 2, flutter: { hz: 42, depth: 0.75 } })
    .strike({ at: 0.03, gain: 0.12, modes: glass(c, 980, 0.5) }) },
  /** a blast: the pop, the fireball, sparks thrown wide */
  'finish-fire': { family: 'finish', level: 0.95, takes: 2, seconds: 1.15, make: (c) => c
    .noise({ dur: 0.02, gain: 1.2, filter: 'high', from: 900, attack: 0.01, fall: 2, drive: 4 })
    .tone({ dur: 0.6, gain: 1.1, from: 140, to: 40, glide: 0.3, fall: 2.2, drive: 2.5 })
    .noise({ at: 0.01, dur: 0.9, gain: 0.95, filter: 'low', from: 2600, to: 280, q: 0.7, attack: 0.03, hold: 0.06, fall: 2, flutter: { hz: 26, depth: 0.8 }, drive: 2 })
    .grains({ at: 0.06, dur: 1, count: 36, gain: 0.45, pitch: [1900, 6500], len: [0.003, 0.012], q: 1.2, fall: 1.3 }) },
  /** the air itself snaps: a clap of pressure, the hole it leaves pulled shut, a gust away */
  'finish-air': { family: 'finish', level: 0.85, takes: 2, seconds: 1.1, make: (c) => c
    .noise({ dur: 0.024, gain: 1.1, filter: 'band', from: 2800, to: 1300, q: 0.6, attack: 0.01, fall: 2.4, drive: 2 })
    .tone({ dur: 0.34, gain: 0.9, from: 150, to: 52, glide: 0.35, fall: 2.4, drive: 2 })
    .noise({ at: 0.03, dur: 0.95, gain: 0.85, filter: 'band', from: 3000, to: 420, q: 1.3, attack: 0.05, fall: 1.8, flutter: { hz: 12, depth: 0.5 } })
    .noise({ at: 0.06, dur: 0.6, gain: 0.35, filter: 'band', from: 5400, to: 1600, q: 5, attack: 0.08, fall: 2 }) },

  // ── Footsteps, jumps, landings, the bass of a hit, distant thunder (foley-sounds.ts) ──
  ...FOLEY,
} satisfies Record<string, Recipe>

export type CombatSound = keyof typeof RECIPES

export const COMBAT_SOUNDS: Readonly<Record<CombatSound, Recipe>> = RECIPES

export const COMBAT_SOUND_IDS = Object.keys(RECIPES) as CombatSound[]

export function isCombatSound(id: string): id is CombatSound {
  return Object.prototype.hasOwnProperty.call(RECIPES, id)
}

/** One take of a sound, as samples at dsp.ts's RATE. The same take is the same sound every time. */
export function bakeSound(id: CombatSound, take: number): Float32Array {
  const r = COMBAT_SOUNDS[id]
  return r.make(new Clip(r.seconds, takeSeed(id, take))).finish()
}

/** The dice of one take of a sound. */
export function takeSeed(id: string, take: number): number {
  let seed = 7919 * (take + 1)
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619)
  return seed
}
