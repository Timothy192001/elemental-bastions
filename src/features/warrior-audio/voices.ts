// Every sound of the warrior score as numbers (pure): two drums, one voice and one bed for each faction, and the cues of a
// fight. Written with the small synthesizer in src/audio/dsp.ts; no recordings and no borrowed tunes. Tuned to D, like
// the game's own music.
import { Clip, RATE } from '../../audio/dsp.ts'
import { seamless } from '../../audio/score-sounds.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** Hz */
const D2 = 73.42
const A2 = 110
const D3 = 146.83
const G3 = 196
const A3 = 220
const D4 = 293.66

/** s before a bed comes round again, and how long its end melts into its start */
export const BED = { seconds: 5, melt: 0.7 } as const
/** The hum's loop is short: it is one held note. */
export const HUM = { seconds: 1.2, melt: 0.3 } as const

export type Voice =
  | 'low-drum' | 'frame-drum' | `accent-${FactionId}` | `bed-${FactionId}`
  | 'hum' | `impact-${FactionId}` | 'parry' | 'cannon' | 'horn' | 'victory'

interface Recipe {
  seconds: number
  make: (c: Clip) => unknown
  /** saturation, and the peak it is brought to */
  drive?: number
  peak?: number
  /** a loop: the length that comes round (s); the rest of `seconds` melts into its start */
  loop?: number
}

const whole = (o: { seconds: number; melt: number }) => ({ dur: o.seconds + o.melt, attack: 0.002, hold: 0.997, fall: 1 })
const bed = (make: (c: Clip, all: ReturnType<typeof whole>) => unknown): Recipe => ({
  seconds: BED.seconds + BED.melt, loop: BED.seconds, drive: 0.8, peak: 0.6, make: (c) => make(c, whole(BED)),
})

/** A reed of brass: a note whose overtones open and close with it. */
const brass = (c: Clip, at: number, dur: number, hz: number, gain: number, from = hz): void => {
  c.tone({ at, dur, gain, from, to: hz, glide: 0.12, attack: 0.09, hold: 0.45, fall: 1.6, fm: { ratio: 1, index: 2.2 }, drive: 1.2 })
    .tone({ at: at + 0.012, dur: dur - 0.012, gain: gain * 0.5, from: from * 1.004, to: hz * 1.004, glide: 0.16, attack: 0.14, hold: 0.4, fall: 1.8, fm: { ratio: 2, index: 1.1 } })
}

/** The great skin: a deep fall in pitch, driven so that a phone's small speaker has overtones to play, and the stick on it. */
const skin = (c: Clip, at: number, hz: number, gain: number, dur: number): void => {
  c.tone({ at, dur, gain, from: hz * 2.1, to: hz, glide: 0.09, attack: 0.004, fall: 3.2, drive: 2.4 })
    .tone({ at, dur: dur * 0.45, gain: gain * 0.35, from: hz * 3.4, to: hz * 2.3, glide: 0.2, attack: 0.004, fall: 3 })
    .noise({ at, dur: 0.05, gain: gain * 0.5, filter: 'low', from: 1100, to: 300, attack: 0.02, fall: 3 })
}

/** What every heavy blow has under its element. */
const blow = (c: Clip): Clip => c
  .tone({ dur: 0.34, gain: 1, from: 175, to: 46, glide: 0.3, attack: 0.004, fall: 2.6, drive: 2.2 })
  .noise({ dur: 0.03, gain: 0.7, filter: 'band', from: 1900, to: 900, q: 0.8, attack: 0.02, fall: 3 })

export const VOICES: Readonly<Record<Voice, Recipe>> = {
  'low-drum': { seconds: 1.3, drive: 0.9, make: (c) => skin(c, 0, 54, 1, 1.25) },
  'frame-drum': {
    seconds: 0.4,
    make: (c) => c.tone({ dur: 0.34, gain: 0.8, from: 235, to: 152, glide: 0.14, attack: 0.004, fall: 3.4, drive: 1 })
      .noise({ dur: 0.07, gain: 0.45, filter: 'band', from: 1500, to: 800, q: 1.1, attack: 0.02, fall: 3 }),
  },

  // ---- each faction's voice in the pulse, on D (the pattern moves it) ----

  /** a breath over the mouth of a long flute */
  'accent-gale': {
    seconds: 1.3, drive: 0.2,
    make: (c) => c.tone({ dur: 1.25, gain: 0.7, from: D4 * 0.95, to: D4, glide: 0.1, attack: 0.16, hold: 0.3, fall: 1.7, beat: { hz: 5.1, depth: 0.16 } })
      .tone({ dur: 1.2, gain: 0.13, from: D4 * 1.91, to: D4 * 2, glide: 0.1, attack: 0.2, hold: 0.2, fall: 2 })
      .noise({ dur: 1.2, gain: 0.17, filter: 'band', from: D4 * 2, q: 4, attack: 0.05, hold: 0.25, fall: 2, flutter: { hz: 9, depth: 0.5 } }),
  },
  /** a standing stone that is struck, and hums */
  'accent-stone': {
    seconds: 1.8, drive: 1,
    make: (c) => c.tone({ dur: 1.75, gain: 0.8, from: D2, attack: 0.03, hold: 0.15, fall: 2, drive: 1.8, beat: { hz: 3.4, depth: 0.35 } })
      .strike({ gain: 0.4, modes: [[312, 0.16, 1], [547, 0.1, 0.6], [905, 0.06, 0.4]] }),
  },
  /** a bronze bowl half full of water, and the drop that rang it */
  'accent-tide': {
    seconds: 2, drive: 0.2,
    make: (c) => c.strike({ gain: 0.6, modes: [[D4, 1.9, 1], [D4 * 1.006, 1.7, 0.7], [D4 * 2.71, 0.8, 0.28], [D4 * 5.15, 0.35, 0.1]] })
      .tone({ dur: 0.09, gain: 0.35, from: 620, to: 1250, attack: 0.15, fall: 2.4 }),
  },
  /** a short stab of low brass with sparks off it */
  'accent-flame': {
    seconds: 0.6, drive: 0.7,
    make: (c) => {
      brass(c, 0, 0.5, D3, 0.8, D3 * 0.96)
      c.grains({ at: 0.03, dur: 0.45, count: 9, gain: 0.3, pitch: [2000, 5600], len: [0.003, 0.011], q: 1.4 })
    },
  },

  // ---- each faction's bed: always there, hardly noticed ----

  /** wind in a high place, whistling faintly on the scale */
  'bed-gale': bed((c, all) => c
    .noise({ ...all, gain: 0.6, filter: 'band', from: 330, q: 1.1, flutter: { hz: 1.1, depth: 0.9 } })
    .noise({ ...all, gain: 0.2, filter: 'band', from: A3 * 4, q: 14, flutter: { hz: 0.7, depth: 0.12 } })
    .noise({ ...all, gain: 0.12, filter: 'band', from: D4 * 4, q: 16, flutter: { hz: 0.9, depth: 0.1 } })),
  /** the ground itself: two low notes that lean on each other, and rubble settling */
  'bed-stone': bed((c, all) => c
    .tone({ ...all, gain: 0.5, from: D2, drive: 1.4, beat: { hz: 0.8, depth: 0.45 } })
    .tone({ ...all, gain: 0.26, from: A2 * 1.003, drive: 1, beat: { hz: 0.6, depth: 0.6 } })
    .noise({ ...all, gain: 0.3, filter: 'low', from: 150, q: 0.9, flutter: { hz: 1.6, depth: 0.7 } })
    .grains({ dur: BED.seconds, count: 14, gain: 0.1, pitch: [260, 900], len: [0.02, 0.06], q: 3, fall: 1 })),
  /** a hall under water: a glassy fifth, a slow swell, drops */
  'bed-tide': bed((c, all) => {
    c.tone({ ...all, gain: 0.2, from: D3, beat: { hz: 0.6, depth: 0.7 } })
      .tone({ ...all, gain: 0.14, from: A3 * 1.002, beat: { hz: 0.4, depth: 0.8 } })
      .noise({ ...all, gain: 0.45, filter: 'low', from: 420, q: 1.3, flutter: { hz: 0.9, depth: 0.9 } })
    for (let i = 0; i < 9; i++) {
      const hz = 420 + c.rnd() * 700
      c.tone({ at: c.rnd() * (BED.seconds - 0.2), dur: 0.08 + c.rnd() * 0.06, gain: 0.05 + 0.09 * c.rnd(), from: hz, to: hz * 1.7, attack: 0.2, fall: 2.2 })
    }
  }),
  /** a bed of embers: a low draught and wood that cracks */
  'bed-flame': bed((c, all) => {
    c.noise({ ...all, gain: 0.55, filter: 'low', from: 240, q: 0.8, flutter: { hz: 5, depth: 0.7 }, drive: 1 })
      .tone({ ...all, gain: 0.16, from: D2, drive: 2, beat: { hz: 1.2, depth: 0.5 } })
    for (let i = 0; i < 46; i++)
      c.grains({ at: c.rnd() * (BED.seconds - 0.05), dur: 0.02, count: 1, gain: 0.12 + 0.6 * c.rnd() ** 3, pitch: [1300, 5200], len: [0.003, 0.014], q: 1.3 })
  }),

  // ---- the fight ----

  /** power gathering: a fifth that beats; the band raises it as the charge climbs */
  hum: {
    seconds: HUM.seconds + HUM.melt, loop: HUM.seconds, drive: 0.6, peak: 0.6,
    make: (c) => c.tone({ ...whole(HUM), gain: 0.6, from: A2, drive: 2, beat: { hz: 10, depth: 0.4 } })
      .tone({ ...whole(HUM), gain: 0.34, from: A2 * 1.5, drive: 1.4, beat: { hz: 15, depth: 0.5 } })
      .noise({ ...whole(HUM), gain: 0.12, filter: 'band', from: 1300, q: 2.4, flutter: { hz: 18, depth: 0.8 } }),
  },
  'impact-stone': {
    seconds: 0.62, drive: 1.6,
    make: (c) => blow(c).strike({ gain: 0.4, modes: [[196, 0.2, 1], [431, 0.12, 0.6]] })
      .grains({ at: 0.03, dur: 0.45, count: 16, gain: 0.4, pitch: [340, 1700], len: [0.01, 0.045], q: 3 }),
  },
  'impact-flame': {
    seconds: 0.62, drive: 1.6,
    make: (c) => blow(c).noise({ at: 0.01, dur: 0.5, gain: 0.7, filter: 'low', from: 1500, to: 220, q: 0.8, attack: 0.04, fall: 2.2, drive: 1.6, flutter: { hz: 24, depth: 0.6 } })
      .grains({ at: 0.04, dur: 0.5, count: 14, gain: 0.3, pitch: [1900, 6000], len: [0.003, 0.012], q: 1.4 }),
  },
  'impact-tide': {
    seconds: 0.62, drive: 1.4,
    make: (c) => blow(c).noise({ at: 0.008, dur: 0.42, gain: 0.55, filter: 'band', from: 2600, to: 480, q: 0.8, attack: 0.03, fall: 2.2, flutter: { hz: 30, depth: 0.5 } })
      .tone({ at: 0.12, dur: 0.1, gain: 0.2, from: 460, to: 980, attack: 0.2, fall: 2 }),
  },
  'impact-gale': {
    seconds: 0.62, drive: 1.3,
    make: (c) => blow(c).noise({ dur: 0.07, gain: 0.7, filter: 'high', from: 2400, attack: 0.02, fall: 3 })
      .noise({ at: 0.03, dur: 0.5, gain: 0.5, filter: 'band', from: 900, to: 260, q: 1.6, attack: 0.1, fall: 2 }),
  },
  /** two blades that meet and slide: hard edge, uneven bright partials, a low ring under them */
  parry: {
    seconds: 1.1, drive: 0.4,
    make: (c) => c.noise({ dur: 0.016, gain: 0.9, filter: 'high', from: 3000, attack: 0.02, fall: 3 })
      .strike({ gain: 0.5, modes: [[587, 0.5, 0.5], [1417, 0.95, 1], [2263, 0.7, 0.75], [3391, 0.42, 0.5], [5087, 0.22, 0.3]] })
      .strike({ at: 0.035, gain: 0.2, modes: [[1433, 0.8, 1], [2311, 0.5, 0.7]] }),
  },
  /** a great gun on a wall: the crack, the body, and the air coming back */
  cannon: {
    seconds: 1.7, drive: 2,
    make: (c) => c.noise({ dur: 0.05, gain: 1, filter: 'high', from: 1500, attack: 0.01, fall: 3 })
      .tone({ dur: 0.75, gain: 1, from: 128, to: 34, glide: 0.35, attack: 0.004, fall: 2.4, drive: 3 })
      .noise({ dur: 1.6, gain: 0.8, filter: 'low', from: 1700, to: 90, q: 0.7, attack: 0.006, fall: 3, drive: 1.6, flutter: { hz: 11, depth: 0.5 } })
      .noise({ at: 0.3, dur: 1.3, gain: 0.2, filter: 'band', from: 260, q: 0.8, attack: 0.25, fall: 2, flutter: { hz: 5, depth: 0.6 } }),
  },
  /** the call to the walls: a low note, and the fifth over it */
  horn: {
    seconds: 2.1, drive: 0.6,
    make: (c) => {
      brass(c, 0, 0.8, D3, 0.7, D3 * 0.94)
      brass(c, 0.62, 1.4, A3, 0.8, D3 * 1.3)
    },
  },
  /** held: three steps up, the drums under the last, the chord left standing */
  victory: {
    seconds: 3.4, drive: 0.7,
    make: (c) => {
      brass(c, 0, 0.42, D3, 0.6)
      brass(c, 0.3, 0.42, G3, 0.62)
      brass(c, 0.6, 0.5, A3, 0.66)
      brass(c, 1, 2.2, D4, 0.62, A3)
      brass(c, 1.02, 2.2, A3, 0.42)
      brass(c, 1.04, 2.2, D3, 0.42)
      for (const [at, gain] of [[0, 0.5], [0.6, 0.5], [0.8, 0.6], [1, 1]] as const) skin(c, at, 54, gain, 1.1)
    },
  },
}

export const VOICE_IDS = Object.keys(VOICES) as Voice[]

/** One sound as samples at dsp.ts's RATE; the same every time. */
export function makeVoice(id: Voice): Float32Array {
  const r = VOICES[id]
  const c = new Clip(r.seconds, 7919 + VOICE_IDS.indexOf(id) * 104729)
  r.make(c)
  const d = c.finish(r.drive ?? 0.6, r.peak ?? 0.95)
  return r.loop ? seamless(d, Math.round(r.loop * RATE)) : d
}
