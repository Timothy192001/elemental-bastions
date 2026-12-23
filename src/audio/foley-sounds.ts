// The body and the ground it stands on: footsteps for every surface, the push of a jump, landings, the bass under a
// hit's held moment, and two sounds from further off (thunder answering a lightning strike, the crack of a gust).
// Pure, built like the rest of the pack (dsp.ts) and part of it: combat-sounds.ts takes these recipes in.
//
// A step is two touches: the heel comes down (a short knock, what the ground is made of) and the ball of the foot
// rolls off after it (a scuff, what lies on the ground).

import type { Recipe } from './combat-sounds.ts'
import type { Clip } from './dsp.ts'

/** The heel's knock: the weight of a body through a boot. */
const heel = (c: Clip, hz: number, gain: number): Clip =>
  c.tone({ dur: 0.075, gain, from: hz * c.vary(0.08), to: hz * 0.5, glide: 0.4, attack: 0.03, fall: 2.8, drive: 1 })

/** When the ball of the foot follows the heel. */
const roll = (c: Clip): number => 0.055 + c.rnd() * 0.02

export const FOLEY = {
  // ── Footsteps ──
  /** turf: a muffled heel, blades bending and brushing */
  'step-grass': { family: 'step', level: 0.3, takes: 4, seconds: 0.24, make: (c) => {
    const at = roll(c)
    return heel(c, 120, 0.7)
      .noise({ dur: 0.1, gain: 0.5, filter: 'band', from: 1500, to: 2600, q: 0.7, attack: 0.25, fall: 2.2, flutter: { hz: 70, depth: 0.7 } })
      .noise({ at, dur: 0.15, gain: 0.36, filter: 'high', from: 3600, attack: 0.25, fall: 2.2, flutter: { hz: 90, depth: 0.9 } })
      .grains({ at, dur: 0.13, count: 7, gain: 0.2, pitch: [2600, 6000], len: [0.004, 0.014], q: 1.4 })
  } },
  /** packed earth: a dull thump and a little grit */
  'step-dirt': { family: 'step', level: 0.34, takes: 4, seconds: 0.22, make: (c) => {
    const at = roll(c)
    return heel(c, 135, 1)
      .noise({ dur: 0.07, gain: 0.7, filter: 'low', from: 800, to: 300, q: 0.8, attack: 0.04, fall: 2.6, drive: 1 })
      .noise({ at, dur: 0.12, gain: 0.3, filter: 'band', from: 1300, to: 800, q: 0.8, attack: 0.2, fall: 2.2, flutter: { hz: 60, depth: 0.8 } })
      .grains({ at, dur: 0.13, count: 9, gain: 0.24, pitch: [900, 3200], len: [0.005, 0.018] })
  } },
  /** flagstones: a hard heel, a dry scrape of sand under the sole */
  'step-stone': { family: 'step', level: 0.32, takes: 4, seconds: 0.2, make: (c) => {
    const at = roll(c)
    return heel(c, 190, 0.6)
      .noise({ dur: 0.012, gain: 0.8, filter: 'band', from: 2600 * c.vary(0.12), to: 1500, q: 0.8, attack: 0.03, fall: 2.6 })
      .strike({ gain: 0.3, modes: [[640 * c.vary(0.06), 0.045, 1], [1380 * c.vary(0.06), 0.03, 0.6], [2350 * c.vary(0.06), 0.02, 0.35]] })
      .noise({ at, dur: 0.09, gain: 0.26, filter: 'band', from: 3400, to: 2300, q: 0.9, attack: 0.15, fall: 2.3, flutter: { hz: 110, depth: 0.9 } })
  } },
  /** a deck: the boards ring hollow under the heel, one of them gives */
  'step-wood': { family: 'step', level: 0.36, takes: 4, seconds: 0.26, make: (c) => {
    const at = roll(c)
    const k = c.vary(0.08)
    return heel(c, 165, 0.7)
      .noise({ dur: 0.01, gain: 0.5, filter: 'band', from: 1800, q: 0.8, attack: 0.04, fall: 2.6 })
      .strike({ gain: 0.6, modes: [[178 * k, 0.15, 1], [318 * k, 0.1, 0.7], [560 * k, 0.06, 0.4], [905 * k, 0.04, 0.2]] })
      .strike({ at, gain: 0.2, modes: [[225 * k, 0.09, 1], [470 * k, 0.05, 0.6]] })
  } },
  /** wading: the slap of the sole, the splash it throws, drops coming back */
  'step-water': { family: 'step', level: 0.34, takes: 4, seconds: 0.34, make: (c) => {
    c.noise({ dur: 0.05, gain: 0.7, filter: 'band', from: 700, to: 420, q: 0.7, attack: 0.08, fall: 2.4 })
      .noise({ at: 0.02, dur: 0.24, gain: 0.6, filter: 'band', from: 1100, to: 2400, q: 0.7, attack: 0.18, fall: 2.2, flutter: { hz: 45, depth: 0.7 } })
      .noise({ at: 0.05, dur: 0.24, gain: 0.2, filter: 'high', from: 4600, attack: 0.2, fall: 2.2, flutter: { hz: 70, depth: 0.8 } })
    for (let i = 0; i < 5; i++) {
      const hz = 600 + c.rnd() * 900
      c.tone({ at: 0.1 + c.rnd() * 0.14, dur: 0.035 + c.rnd() * 0.03, gain: 0.16, from: hz, to: hz * 1.6, attack: 0.15, fall: 2 })
    }
    return c
  } },
  /** cinders: brittle rock crunching and rolling away */
  'step-lavaRock': { family: 'step', level: 0.36, takes: 4, seconds: 0.28, make: (c) => heel(c, 150, 0.6)
    .noise({ dur: 0.09, gain: 0.45, filter: 'band', from: 1500, to: 900, q: 0.8, attack: 0.08, fall: 2.2, flutter: { hz: 120, depth: 1 }, drive: 1 })
    .grains({ dur: 0.24, count: 22, gain: 0.5, pitch: [900, 3800], len: [0.004, 0.016], q: 2, fall: 1.3 }) },

  // ── Off the ground and back on it ──
  /** the push: the soles bite, the legs drive, the clothes snap taut */
  'jump-off': { family: 'body', level: 0.42, takes: 3, seconds: 0.3, make: (c) => c
    .tone({ dur: 0.12, gain: 0.8, from: 95 * c.vary(0.06), to: 150, attack: 0.1, fall: 2.4, drive: 1.5 })
    .noise({ dur: 0.1, gain: 0.6, filter: 'band', from: 900, to: 1900, q: 0.8, attack: 0.12, fall: 2.4, flutter: { hz: 80, depth: 0.7 } })
    .noise({ at: 0.03, dur: 0.24, gain: 0.45, filter: 'band', from: 420, to: 1300, q: 0.9, attack: 0.4, fall: 2 })
    .noise({ at: 0.12, dur: 0.035, gain: 0.4, filter: 'band', from: 2500 * c.vary(0.1), q: 0.8, attack: 0.08, fall: 2.8 }) },
  /** both feet, knees giving: two soft thuds almost together */
  'land-soft': { family: 'body', level: 0.55, takes: 3, seconds: 0.3, make: (c) => c
    .tone({ dur: 0.14, gain: 0.9, from: 145 * c.vary(0.06), to: 58, glide: 0.35, fall: 2.8, drive: 1.5 })
    .tone({ at: 0.028 + c.rnd() * 0.012, dur: 0.12, gain: 0.6, from: 160, to: 66, glide: 0.35, fall: 2.8, drive: 1 })
    .noise({ dur: 0.1, gain: 0.55, filter: 'low', from: 900, to: 260, q: 0.7, attack: 0.03, fall: 2.6 })
    .noise({ at: 0.05, dur: 0.2, gain: 0.22, filter: 'band', from: 1500, to: 700, q: 0.7, attack: 0.15, fall: 2.2, flutter: { hz: 50, depth: 0.7 } }) },
  /** a fall from high up: the ground takes the whole weight, grit jumps, the armour comes down after */
  'land-heavy': { family: 'body', level: 0.9, takes: 2, seconds: 0.65, make: (c) => c
    .noise({ dur: 0.025, gain: 0.9, filter: 'band', from: 1500 * c.vary(0.1), to: 600, q: 0.7, attack: 0.02, fall: 2.6, drive: 2 })
    .tone({ dur: 0.42, gain: 1.2, from: 130 * c.vary(0.05), to: 40, glide: 0.25, fall: 2.5, drive: 2.5 })
    .noise({ dur: 0.2, gain: 0.8, filter: 'low', from: 700, to: 170, q: 0.8, fall: 2.4, drive: 1.5 })
    .grains({ at: 0.04, dur: 0.5, count: 18, gain: 0.28, pitch: [600, 2800], len: [0.008, 0.035], fall: 1.4 })
    .strike({ at: 0.05, gain: 0.07, modes: [[1720, 0.09, 1], [2540, 0.07, 0.7], [3610, 0.05, 0.5]] }) },

  /** what is felt while a hit holds the picture: no attack of its own, only weight dropping away under the blow */
  'hit-bass': { family: 'bass', level: 0.8, takes: 2, seconds: 0.34, max: 2, make: (c) => c
    .tone({ dur: 0.34, gain: 1, from: 88 * c.vary(0.04), to: 38, glide: 0.4, attack: 0.03, fall: 2.2, drive: 2 })
    .tone({ dur: 0.14, gain: 0.35, from: 176, to: 80, glide: 0.4, attack: 0.05, fall: 2.8, drive: 1 }) },

  // ── From further off ──
  /** thunder miles away, answering a strike: no crack left, only the roll coming in waves */
  'thunder-far': { family: 'thunder', level: 0.75, takes: 2, seconds: 2.9, gap: 2.5, max: 1, make: (c) => {
    c.tone({ at: 0.1, dur: 2.2, gain: 0.5, from: 58, to: 34, attack: 0.15, hold: 0.15, fall: 2, drive: 2, beat: { hz: 6.5, depth: 0.6 } })
    for (let i = 0; i < 6; i++) {
      c.noise({ at: i * 0.34 + c.rnd() * 0.16, dur: 0.75, gain: (0.9 - i * 0.11) * c.vary(0.25), filter: 'low', from: 260 - i * 26, to: 95, q: 0.8, attack: 0.22, fall: 1.9, flutter: { hz: 13, depth: 0.8 }, drive: 1.5 })
    }
    return c
  } },
  /** the tip of a gust passes the speed of sound: a dry whip-crack, and the air closing behind it */
  'whip-crack': { family: 'whip', level: 0.5, takes: 3, seconds: 0.3, make: (c) => c
    .noise({ dur: 0.009, gain: 1.4, filter: 'high', from: 1600 * c.vary(0.12), attack: 0.02, fall: 2, drive: 3 })
    .noise({ at: 0.007, dur: 0.05, gain: 0.6, filter: 'band', from: 3800, to: 1300, q: 0.7, attack: 0.03, fall: 2.8, drive: 1 })
    .noise({ at: 0.02, dur: 0.26, gain: 0.35, filter: 'band', from: 2600, to: 700, q: 1.4, attack: 0.08, fall: 2.4 }) },
} satisfies Record<string, Recipe>
