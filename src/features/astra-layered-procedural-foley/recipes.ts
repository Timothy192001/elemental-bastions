// Every layer of the Foley as a recipe on the game's small synthesizer (src/audio/dsp.ts): seeded noise, tones, struck
// resonances and grains written into plain arrays on the device. No files, no Web Audio here (pure). Each take of a
// sound differs a little from the others, the same every time.
import { Clip, RATE } from '../../audio/dsp.ts'
import { SOUND_INDEX, type SoundId } from './rules.ts'

interface Recipe {
  /** seconds of sound */
  seconds: number
  /** loudness of it next to the others, at the same gain */
  level: number
  make(c: Clip): Clip
}

/** Lamellar plates knocking: a few small, out-of-tune pieces of lacquered iron in a run. */
function plates(c: Clip, at: number, n: number, spread: number, gain: number): Clip {
  for (let i = 0; i < n; i++) {
    const f = 2900 * c.vary(0.18)
    c.strike({ at: at + (i / n) * spread * c.vary(0.3), gain: gain * c.vary(0.3), modes: [[f, 0.05, 1], [f * 1.37, 0.034, 0.6], [f * 1.93, 0.02, 0.35]] })
  }
  return c
}

export const RECIPES: Readonly<Record<SoundId, Recipe>> = {
  // ---- steps: the strike, the rest of the foot, the ground's own texture ----
  /** a leather heel on flagstones: a bright click, the knock of the stone and a short ring */
  'heel-stone': { seconds: 0.1, level: 0.9, make: (c) => c
    .noise({ dur: 0.012, gain: 0.9, filter: 'band', from: 2600 * c.vary(0.1), to: 1700, q: 0.8, attack: 0.05, fall: 3 })
    .strike({ gain: 0.32, modes: [[640 * c.vary(0.07), 0.03, 1], [1530 * c.vary(0.05), 0.02, 0.4], [3100, 0.012, 0.25]] })
    .tone({ dur: 0.055, gain: 0.55, from: 150 * c.vary(0.06), to: 84, glide: 0.4, attack: 0.03, fall: 3, drive: 1 }) },
  'toe-stone': { seconds: 0.065, level: 0.7, make: (c) => c
    .noise({ dur: 0.03, gain: 0.55, filter: 'band', from: 1900 * c.vary(0.12), to: 1400, q: 0.9, attack: 0.15, fall: 2.5, flutter: { hz: 110, depth: 0.7 } })
    .strike({ at: 0.004, gain: 0.15, modes: [[880 * c.vary(0.08), 0.02, 1]] }) },
  /** grit ground between the sole and the stone */
  'grit-stone': { seconds: 0.13, level: 0.55, make: (c) => c
    .grains({ dur: 0.09, count: 9, gain: 0.35, pitch: [2200, 6500], len: [0.002, 0.007], q: 3 })
    .noise({ dur: 0.08, gain: 0.22, filter: 'high', from: 4200 * c.vary(0.1), attack: 0.2, fall: 2.5, flutter: { hz: 120, depth: 0.9 } }) },
  /** packed earth: a dull low thump, no highs to speak of */
  'heel-dirt': { seconds: 0.12, level: 1, make: (c) => c
    .tone({ dur: 0.09, gain: 0.9, from: 110 * c.vary(0.07), to: 58, glide: 0.5, attack: 0.03, fall: 2.6, drive: 1.5 })
    .noise({ dur: 0.07, gain: 0.7, filter: 'low', from: 520 * c.vary(0.1), to: 300, q: 0.8, fall: 2.5, drive: 0.8 })
    .noise({ dur: 0.03, gain: 0.2, filter: 'band', from: 1100, q: 0.7, fall: 3 }) },
  'toe-dirt': { seconds: 0.075, level: 0.75, make: (c) => c
    .noise({ dur: 0.05, gain: 0.55, filter: 'low', from: 760 * c.vary(0.12), q: 0.7, attack: 0.2, fall: 2.4 })
    .tone({ dur: 0.04, gain: 0.3, from: 92 * c.vary(0.06), to: 70, attack: 0.08, fall: 2.8 }) },
  /** a few clods breaking and settling under the sole */
  'crumble-dirt': { seconds: 0.2, level: 0.6, make: (c) => c
    .grains({ dur: 0.16, count: 7, gain: 0.4, pitch: [500, 1900], len: [0.005, 0.016], q: 2 })
    .noise({ dur: 0.14, gain: 0.25, filter: 'band', from: 900 * c.vary(0.1), to: 600, q: 0.7, attack: 0.3, fall: 2, flutter: { hz: 40, depth: 0.8 } }) },
  'heel-grass': { seconds: 0.1, level: 0.75, make: (c) => c
    .tone({ dur: 0.07, gain: 0.55, from: 95 * c.vary(0.06), to: 60, glide: 0.5, attack: 0.04, fall: 2.6, drive: 1 })
    .noise({ dur: 0.05, gain: 0.5, filter: 'low', from: 450 * c.vary(0.1), q: 0.7, attack: 0.1, fall: 2.4 }) },
  /** blades pressed flat and springing back round the boot */
  'swish-grass': { seconds: 0.2, level: 0.6, make: (c) => c
    .noise({ dur: 0.16, gain: 0.5, filter: 'high', from: 3200 * c.vary(0.1), to: 4800, attack: 0.25, fall: 2, flutter: { hz: 60, depth: 0.9 } })
    .grains({ dur: 0.14, count: 6, gain: 0.2, pitch: [3000, 7000], len: [0.003, 0.01], q: 2 }) },
  /** a hollow plank: its own low ring, a dry tap */
  'heel-wood': { seconds: 0.17, level: 0.85, make: (c) => c
    .strike({ gain: 0.55, modes: [[190 * c.vary(0.08), 0.12, 1], [420 * c.vary(0.06), 0.06, 0.5], [760, 0.03, 0.3]] })
    .noise({ dur: 0.015, gain: 0.5, filter: 'band', from: 1400 * c.vary(0.1), q: 1.1, fall: 3 })
    .tone({ dur: 0.08, gain: 0.3, from: 120, to: 95, attack: 0.04, fall: 2.6 }) },
  /** the plank giving under the weight */
  'creak-wood': { seconds: 0.18, level: 0.5, make: (c) => c
    .tone({ dur: 0.15, gain: 0.25, from: 310 * c.vary(0.1), to: 280, attack: 0.3, fall: 1.8, fm: { ratio: 0.51, index: 2.5 }, beat: { hz: 34, depth: 0.7 } }) },
  /** water closing over a boot: a wash, a slap, drops falling back */
  'slosh-water': { seconds: 0.32, level: 0.85, make: (c) => c
    .noise({ dur: 0.2, gain: 0.7, filter: 'band', from: 700 * c.vary(0.1), to: 1300, q: 0.8, attack: 0.1, fall: 2, flutter: { hz: 22, depth: 0.8 } })
    .noise({ at: 0.05, dur: 0.15, gain: 0.3, filter: 'high', from: 3800, attack: 0.1, fall: 2.2 })
    .grains({ at: 0.03, dur: 0.22, count: 8, gain: 0.25, pitch: [900, 2600], len: [0.004, 0.012], q: 6 }) },
  /** loose stones turning over */
  'crunch-gravel': { seconds: 0.16, level: 0.75, make: (c) => c
    .grains({ dur: 0.12, count: 16, gain: 0.5, pitch: [700, 3600], len: [0.003, 0.012], q: 2.2 })
    .noise({ dur: 0.1, gain: 0.25, filter: 'band', from: 1500 * c.vary(0.1), q: 0.9, fall: 2.4, flutter: { hz: 90, depth: 0.9 } }) },
  /** the sole dragged round in the stance */
  scuff: { seconds: 0.17, level: 0.6, make: (c) => c
    .noise({ dur: 0.14, gain: 0.6, filter: 'band', from: 900 * c.vary(0.12), to: 2200, q: 0.7, attack: 0.35, fall: 2, flutter: { hz: 70, depth: 0.8 } })
    .grains({ dur: 0.12, count: 4, gain: 0.15, pitch: [1800, 4500], len: [0.002, 0.006] }) },

  // ---- what is worn ----
  jingle: { seconds: 0.15, level: 0.55, make: (c) => plates(c, 0, 4, 0.07, 0.32)
    .noise({ dur: 0.03, gain: 0.1, filter: 'high', from: 6000, fall: 3 }) },
  /** leather lacing and cords pulled tight */
  strap: { seconds: 0.12, level: 0.45, make: (c) => c
    .tone({ dur: 0.09, gain: 0.25, from: 180 * c.vary(0.1), to: 160, attack: 0.3, fall: 2, fm: { ratio: 2.3, index: 3 }, beat: { hz: 55, depth: 0.8 } })
    .noise({ dur: 0.07, gain: 0.2, filter: 'band', from: 1300 * c.vary(0.1), q: 1.2, fall: 2.2, flutter: { hz: 140, depth: 0.9 } }) },
  /** a sleeve thrown out and snapping straight */
  flap: { seconds: 0.15, level: 0.7, make: (c) => c
    .noise({ dur: 0.1, gain: 0.7, filter: 'band', from: 700 * c.vary(0.1), to: 1900, q: 0.7, attack: 0.5, fall: 3, flutter: { hz: 35, depth: 0.6 } })
    .noise({ at: 0.065, dur: 0.025, gain: 0.5, filter: 'band', from: 2600 * c.vary(0.1), q: 1, attack: 0.1, fall: 3 }) },
  /** a roll over the ground: cloth turning, grit, two bumps of the body */
  tumble: { seconds: 0.5, level: 0.8, make: (c) => c
    .noise({ dur: 0.45, gain: 0.5, filter: 'band', from: 500 * c.vary(0.1), to: 900, q: 0.6, attack: 0.2, hold: 0.3, fall: 2, flutter: { hz: 9, depth: 0.9 } })
    .grains({ dur: 0.4, count: 10, gain: 0.25, pitch: [600, 2400], len: [0.004, 0.012], q: 2 })
    .tone({ at: 0.05, dur: 0.12, gain: 0.3, from: 70, to: 55, attack: 0.05, fall: 2.5, drive: 1 })
    .tone({ at: 0.26, dur: 0.12, gain: 0.25, from: 64, to: 50, attack: 0.05, fall: 2.5, drive: 1 }) },

  // ---- a move thrown: the air the arms push, with the element's own grain in it ----
  'whoosh-flame': { seconds: 0.38, level: 0.85, make: (c) => c
    .noise({ dur: 0.32, gain: 0.8, filter: 'band', from: 260 * c.vary(0.1), to: 900, q: 0.8, attack: 0.35, fall: 2.2, flutter: { hz: 18, depth: 0.6 } })
    .noise({ dur: 0.3, gain: 0.5, filter: 'low', from: 300, to: 180, q: 0.7, attack: 0.3, fall: 2, drive: 1.5 })
    .grains({ at: 0.08, dur: 0.24, count: 7, gain: 0.25, pitch: [2500, 6000], len: [0.002, 0.006] }) },
  'whoosh-tide': { seconds: 0.36, level: 0.85, make: (c) => c
    .noise({ dur: 0.3, gain: 0.75, filter: 'band', from: 500 * c.vary(0.1), to: 1700, q: 0.8, attack: 0.45, fall: 2.2, flutter: { hz: 14, depth: 0.8 } })
    .noise({ at: 0.05, dur: 0.22, gain: 0.3, filter: 'band', from: 2400, to: 3600, q: 2, attack: 0.3, fall: 2, flutter: { hz: 26, depth: 0.7 } })
    .grains({ at: 0.12, dur: 0.2, count: 6, gain: 0.2, pitch: [1200, 3000], len: [0.006, 0.015], q: 8 }) },
  'whoosh-stone': { seconds: 0.36, level: 0.95, make: (c) => c
    .noise({ dur: 0.3, gain: 0.9, filter: 'low', from: 180 * c.vary(0.1), to: 420, q: 0.8, attack: 0.4, fall: 2, drive: 2, flutter: { hz: 11, depth: 0.7 } })
    .tone({ dur: 0.28, gain: 0.45, from: 62 * c.vary(0.05), to: 48, attack: 0.35, fall: 2, drive: 1.5 })
    .grains({ at: 0.06, dur: 0.25, count: 10, gain: 0.25, pitch: [700, 2600], len: [0.003, 0.01], q: 2 }) },
  'whoosh-gale': { seconds: 0.34, level: 0.8, make: (c) => c
    .noise({ dur: 0.3, gain: 0.8, filter: 'band', from: 900 * c.vary(0.1), to: 3400, q: 1.6, attack: 0.45, fall: 2.4 })
    .noise({ dur: 0.26, gain: 0.3, filter: 'high', from: 5200, attack: 0.5, fall: 2, flutter: { hz: 30, depth: 0.5 } })
    .tone({ dur: 0.25, gain: 0.06, from: 1400 * c.vary(0.08), to: 2300, attack: 0.5, fall: 2 }) },

  // ---- a blow ----
  /** the ground and the chest answering a heavy blow: a long drop far under the game's own bass */
  'sub-boom': { seconds: 0.66, level: 1, make: (c) => c
    .tone({ dur: 0.62, gain: 1, from: 54 * c.vary(0.04), to: 27, glide: 0.55, attack: 0.015, fall: 1.7, drive: 1.2 })
    .tone({ dur: 0.12, gain: 0.3, from: 108, to: 54, glide: 0.5, attack: 0.02, fall: 2.6, drive: 1 })
    .noise({ dur: 0.18, gain: 0.3, filter: 'low', from: 140, q: 0.7, fall: 2.5 }) },
  /** flesh and quilted cloth taking it */
  'thud-body': { seconds: 0.14, level: 0.9, make: (c) => c
    .tone({ dur: 0.1, gain: 0.8, from: 135 * c.vary(0.06), to: 70, glide: 0.4, attack: 0.02, fall: 2.6, drive: 1.8 })
    .noise({ dur: 0.08, gain: 0.7, filter: 'low', from: 380, to: 220, q: 0.8, fall: 2.8 })
    .noise({ dur: 0.02, gain: 0.25, filter: 'band', from: 1300 * c.vary(0.1), q: 0.9, fall: 3 }) },
  /** chips of stone thrown up by a landing, coming down round the feet */
  'debris-stone': { seconds: 0.5, level: 0.6, make: (c) => c
    .grains({ dur: 0.45, count: 14, gain: 0.45, pitch: [1500, 5200], len: [0.003, 0.012], q: 4, fall: 2.2 })
    .noise({ dur: 0.25, gain: 0.15, filter: 'band', from: 2400, q: 0.8, fall: 2, flutter: { hz: 50, depth: 0.8 } })
    .strike({ at: 0.1, gain: 0.12, modes: [[1200 * c.vary(0.1), 0.04, 1], [2900, 0.02, 0.5]] })
    .strike({ at: 0.23, gain: 0.08, modes: [[1700 * c.vary(0.1), 0.03, 1]] }) },
  'debris-dirt': { seconds: 0.5, level: 0.65, make: (c) => c
    .grains({ dur: 0.45, count: 10, gain: 0.5, pitch: [400, 1600], len: [0.006, 0.02], q: 1.8 })
    .noise({ dur: 0.35, gain: 0.3, filter: 'low', from: 600, q: 0.7, attack: 0.2, fall: 2, flutter: { hz: 20, depth: 0.8 } }) },
}

/** One take of a one-shot, ready for a buffer at `RATE`. */
export function bakeSound(id: SoundId, take: number): Float32Array {
  const r = RECIPES[id]
  return r.make(new Clip(r.seconds, 7103 + take * 769 + SOUND_INDEX[id] * 131)).finish(0.5, 0.92)
}

/** Seconds of the cloth loop. */
export const LOOP_SECONDS = 2

/** The cloth: a seamless loop of folds rubbing and crinkling, heard through a band that follows the limbs (engine.ts).
 *  Made a little longer, its end laid over its start, so it never clicks where it goes round. */
export function bakeRustle(): Float32Array {
  const fade = 0.3
  const c = new Clip(LOOP_SECONDS + fade, 9011)
  c.noise({ dur: LOOP_SECONDS + fade, gain: 0.8, filter: 'band', from: 1400, q: 0.35, attack: 0.001, hold: 0.998, fall: 1, flutter: { hz: 7, depth: 0.9 } })
  c.noise({ dur: LOOP_SECONDS + fade, gain: 0.35, filter: 'low', from: 520, q: 0.6, attack: 0.001, hold: 0.998, fall: 1, flutter: { hz: 3.5, depth: 0.9 } })
  c.grains({ dur: LOOP_SECONDS + fade, count: 70, gain: 0.16, pitch: [2000, 6000], len: [0.002, 0.006], q: 2, fall: 1 })
  const all = c.data
  const n = Math.round(LOOP_SECONDS * RATE)
  const f = all.length - n
  const out = new Float32Array(n)
  let top = 0
  for (let i = 0; i < n; i++) {
    // (the start blends in what ran on past the end, so the two sides meet)
    const k = i < f ? i / f : 1
    const v = all[i] * k + (i < f ? all[n + i] * (1 - k) : 0)
    out[i] = v
    const a = v < 0 ? -v : v
    if (a > top) top = a
  }
  if (top > 0) for (let i = 0; i < n; i++) out[i] *= 0.8 / top
  return out
}

/** The level a recipe was written at. */
export const levelOf = (id: SoundId): number => RECIPES[id].level

/** A pitch for the `turn`th play: always a little different, never random (and never twice the same in a row). */
export function pitchOf(turn: number, spread: number): number {
  return 1 + spread * (((turn * 0.618034) % 1) * 2 - 1)
}

/** For checks: how loud a baked take is at its peak. */
export function peakOf(data: Float32Array): number {
  let top = 0
  for (let i = 0; i < data.length; i++) top = Math.max(top, Math.abs(data[i]))
  return top
}
