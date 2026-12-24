// The city's short sounds and its market's murmur, made in code on the game's own small synthesizer: no files. Pure.
import { Clip, RATE, seeded } from '../../../audio/dsp.ts'
import { VOWELS, syllable } from './voices.ts'

interface Recipe {
  seconds: number
  /** different versions of it */
  takes: number
  loop?: boolean
  /** Built in steps, so no frame of the game has to carry a whole sound. */
  steps: readonly ((c: Clip) => void)[]
}

const pick = <T>(c: Clip, from: readonly T[]): T => from[Math.floor(c.rnd() * from.length)]

const MURMUR = 6
const babble = (c: Clip): void => {
  for (let person = 0; person < 3; person++) {
    // one person says a few syllables, then listens
    const pitch = 95 + c.rnd() * c.rnd() * 170
    const far = 0.35 + 0.65 * c.rnd()
    let at = c.rnd() * MURMUR
    for (let i = 0; i < 9; i++) {
      const dur = 0.09 + c.rnd() * 0.15
      const from = pitch * (0.9 + 0.35 * c.rnd())
      syllable(c, { at, dur, gain: far, from, to: from * (0.82 + 0.25 * c.rnd()), mouth: pick(c, VOWELS), breath: 0.12 + 0.2 * c.rnd() })
      at += dur * (0.8 + c.rnd() * 0.5) + (c.rnd() < 0.2 ? 0.35 : 0)
    }
  }
}

const RECIPES = {
  // ── Tide ──
  /** ice under strain: a slow groan that slips, with ticks where it gives */
  'ice-creak': {
    seconds: 1.9, takes: 3,
    steps: [(c) => {
      let at = 0
      const hz = 210 * c.vary(0.25)
      for (let i = 0; i < 26; i++) {
        // stick and slip: many tiny breaks, closer together as the strain grows
        const u = i / 26
        const f = hz * (1 + 0.9 * Math.sin(u * 2.6)) * c.vary(0.03)
        c.strike({ at, gain: 0.5 * Math.sin(Math.PI * (u * 0.9 + 0.08)), modes: [[f, 0.12, 1], [f * 2.76, 0.07, 0.6], [f * 5.4, 0.04, 0.35]] })
        at += (0.075 - 0.045 * u) * c.vary(0.3)
      }
      c.noise({ at: at * 0.8, dur: 0.05, gain: 0.35, filter: 'high', from: 3200, fall: 3 })
      c.strike({ at: at * 0.8, gain: 0.35, modes: [[1870 * c.vary(0.1), 0.5, 1], [3120 * c.vary(0.1), 0.3, 0.5]] })
    }],
  },
  /** water against a canal's stone lip */
  lap: {
    seconds: 1.3, takes: 3,
    steps: [(c) => {
      c.noise({ dur: 1.2, gain: 0.5, filter: 'band', from: 420, to: 900 * c.vary(0.2), q: 0.8, attack: 0.35, fall: 1.6, flutter: { hz: 11, depth: 0.7 } })
    }, (c) => {
      for (let i = 0; i < 9; i++) {
        const f = 380 + 700 * c.rnd()
        c.tone({ at: 0.15 + c.rnd() * 0.8, dur: 0.05 + 0.06 * c.rnd(), gain: 0.1 + 0.16 * c.rnd(), from: f, to: f * 1.5, attack: 0.2 })
      }
    }],
  },
  /** meltwater dripping into a basin */
  drip: {
    seconds: 0.5, takes: 3,
    steps: [(c) => {
      const f = 900 * c.vary(0.3)
      c.tone({ dur: 0.09, gain: 0.8, from: f, to: f * 1.9, attack: 0.06, fall: 2.5 })
        .tone({ at: 0.11, dur: 0.12, gain: 0.35, from: f * 1.3, to: f * 2.2, attack: 0.1, fall: 2.5 })
        .noise({ dur: 0.03, gain: 0.16, filter: 'high', from: 4000 })
    }],
  },
  // ── Stone ──
  /** a mason's chisel, some way off */
  chisel: {
    seconds: 0.35, takes: 4,
    steps: [(c) => {
      const f = 1450 * c.vary(0.1)
      c.strike({ gain: 0.7, modes: [[f, 0.16, 1], [f * 1.73, 0.1, 0.7], [f * 3.1, 0.05, 0.4]] })
        .noise({ dur: 0.03, gain: 0.8, filter: 'band', from: 2300, q: 1, fall: 3 })
        .grains({ at: 0.03, dur: 0.22, count: 7, gain: 0.14, pitch: [1500, 4200], len: [0.006, 0.02] })
    }],
  },
  /** a great drum behind the walls: more air than skin */
  'far-drum': {
    seconds: 1.5, takes: 2,
    steps: [(c) => {
      c.tone({ dur: 1.4, gain: 0.9, from: 128 * c.vary(0.03), to: 74, glide: 0.12, fall: 3.2, drive: 1.2 })
    }, (c) => {
      c.tone({ dur: 0.6, gain: 0.3, from: 210, to: 160, glide: 0.2, fall: 3 })
        .noise({ dur: 0.09, gain: 0.3, filter: 'low', from: 700, fall: 3 })
        .noise({ at: 0.06, dur: 1.3, gain: 0.16, filter: 'low', from: 260, attack: 0.1, fall: 2.4 })
    }],
  },
  /** a cut block let down onto its bed */
  block: {
    seconds: 1.4, takes: 2,
    steps: [(c) => {
      c.noise({ dur: 0.75, gain: 0.35, filter: 'band', from: 520, to: 380, q: 0.9, attack: 0.3, hold: 0.4, fall: 1.2, flutter: { hz: 38, depth: 0.9 }, drive: 1 })
        .tone({ at: 0.74, dur: 0.4, gain: 0.9, from: 130, to: 68, glide: 0.3, fall: 3, drive: 2 })
        .strike({ at: 0.74, gain: 0.3, modes: [[310, 0.16, 1], [545, 0.1, 0.8], [980, 0.06, 0.6]] })
        .grains({ at: 0.78, dur: 0.5, count: 16, gain: 0.16, pitch: [700, 2800], len: [0.008, 0.03] })
    }],
  },
  // ── Flame ──
  /** a brazier's coals cracking */
  crackle: {
    seconds: 1.5, takes: 4,
    steps: [(c) => {
      for (let i = 0; i < 26; i++) {
        const loud = Math.pow(c.rnd(), 2.4)
        c.noise({ at: c.rnd() * 1.4, dur: 0.004 + 0.016 * c.rnd(), gain: 0.12 + 1.1 * loud, filter: 'band', from: 1100 + 4200 * c.rnd(), q: 1.1, attack: 0.02, fall: 3, drive: 1 })
      }
      const at = c.rnd() * 1.1
      c.noise({ at, dur: 0.09, gain: 0.7, filter: 'band', from: 850, q: 1.3, attack: 0.01, fall: 4 })
    }],
  },
  /** one stroke of a forge's bellows: leather creaks, air goes out, air comes in */
  bellows: {
    seconds: 2.3, takes: 2,
    steps: [(c) => {
      c.noise({ dur: 1.15, gain: 0.8, filter: 'band', from: 300, to: 620, q: 0.8, attack: 0.3, hold: 0.25, fall: 1.4, flutter: { hz: 16, depth: 0.5 } })
    }, (c) => {
      c.noise({ at: 0.1, dur: 1, gain: 0.5, filter: 'low', from: 190, attack: 0.3, hold: 0.2, fall: 1.4, flutter: { hz: 12, depth: 0.7 }, drive: 1 })
        .noise({ at: 1.25, dur: 0.95, gain: 0.26, filter: 'band', from: 900, to: 480, q: 1, attack: 0.4, fall: 1.5 })
      for (let i = 0; i < 7; i++) c.strike({ at: 1.12 + i * 0.028 * c.vary(0.3), gain: 0.05, modes: [[420 + i * 16, 0.04, 1], [1130, 0.03, 0.5]] })
    }],
  },
  /** the mountain turning over: felt more than heard, with overtones a phone can play */
  tremor: {
    seconds: 2.8, takes: 2,
    // three swells rolling over one another
    steps: [0, 0.75, 1.5].map((at, i) => (c: Clip): void => {
      const k = [0.7, 1, 0.6][i] * c.vary(0.15)
      c.noise({ at, dur: 1.25, gain: 0.8 * k, filter: 'low', from: 105 * c.vary(0.15), q: 1.1, attack: 0.4, hold: 0.1, fall: 1.7, flutter: { hz: 7, depth: 0.8 }, drive: 3 })
        .tone({ at, dur: 1.25, gain: 0.3 * k, from: 62 * c.vary(0.1), to: 47, attack: 0.4, fall: 1.7, drive: 3, beat: { hz: 5.3, depth: 0.6 } })
    }),
  },
  // ── Gale ──
  /** bamboo tubes knocking: hollow, short, almost a note */
  bamboo: {
    seconds: 0.6, takes: 5,
    steps: [(c) => {
      const f = pick(c, [392, 440, 523, 587, 698]) * c.vary(0.01)
      c.strike({ gain: 0.8, modes: [[f, 0.26, 1], [f * 2.71, 0.09, 0.45], [f * 5.1, 0.04, 0.25]] })
        .noise({ dur: 0.04, gain: 0.3, filter: 'band', from: f * 2, q: 1.5, fall: 3 })
    }],
  },
  /** a small brass chime, long in dying */
  brass: {
    seconds: 3.4, takes: 5,
    steps: [(c) => {
      const f = pick(c, [1047, 1175, 1397, 1568, 1760]) * c.vary(0.004)
      // each partial is a close pair, so the ring shimmers
      c.strike({ gain: 0.5, modes: [[f, 3.2, 1], [f * 1.0025, 3, 0.7], [f * 2.756, 1.5, 0.42], [f * 2.763, 1.3, 0.3], [f * 5.404, 0.5, 0.2]] })
        .noise({ dur: 0.012, gain: 0.12, filter: 'high', from: 5000, fall: 3 })
    }],
  },
  /** a prayer flag snapping */
  flag: {
    seconds: 0.8, takes: 3,
    steps: [(c) => {
      let at = 0
      for (let i = 0; i < 6; i++) {
        c.noise({ at, dur: 0.09, gain: 0.75 * (1 - i * 0.12) * c.vary(0.3), filter: 'band', from: 700 * c.vary(0.3), to: 420, q: 0.8, attack: 0.08, fall: 2.6 })
        at += 0.1 * c.vary(0.25)
      }
    }],
  },
  // ── Marketplace ──
  /** a square full of talk, with no words in it */
  murmur: { seconds: MURMUR, takes: 1, loop: true, steps: [babble, babble, babble, babble, babble, babble, babble] },
  /** coins counted onto a board */
  coins: {
    seconds: 0.9, takes: 3,
    steps: [(c) => {
      let at = 0
      const count = 3 + Math.floor(c.rnd() * 4)
      for (let i = 0; i < count; i++) {
        const f = 3300 * c.vary(0.18)
        c.strike({ at, gain: 0.45 * c.vary(0.3), modes: [[f, 0.22, 1], [f * 1.47, 0.16, 0.8], [f * 2.09, 0.08, 0.5]] })
        at += 0.07 + 0.09 * c.rnd()
      }
    }],
  },
  /** a crate put down */
  crate: {
    seconds: 0.6, takes: 3,
    steps: [(c) => {
      const f = 185 * c.vary(0.2)
      for (const [at, g] of [[0, 1], [0.09 * c.vary(0.3), 0.55]] as const) {
        c.strike({ at, gain: 0.6 * g, modes: [[f, 0.13, 1], [f * 2.3, 0.08, 0.8], [f * 4.2, 0.05, 0.5]] })
          .noise({ at, dur: 0.06, gain: 0.55 * g, filter: 'low', from: 900, fall: 3 })
      }
      c.grains({ at: 0.1, dur: 0.3, count: 8, gain: 0.08, pitch: [500, 1800], len: [0.01, 0.03] })
    }],
  },
  // ── Blacksmith ──
  /** the hammer's full blow on hot iron: a dead thump, then the anvil sings */
  anvil: {
    seconds: 1.5, takes: 4,
    steps: [(c) => {
      const f = 1240 * c.vary(0.012)
      const d = c.vary(0.12)
      c.strike({ gain: 0.42, modes: [[f, 1.15 * d, 1], [f * 1.004, 1.05 * d, 0.6], [f * 2.31, 0.8 * d, 0.7], [f * 3.76, 0.6, 0.5], [f * 5.2, 0.3, 0.35], [f * 0.41, 0.2, 0.7]] })
        .noise({ dur: 0.03, gain: 0.9, filter: 'band', from: 2600, q: 0.8, fall: 3, drive: 1 })
        .tone({ dur: 0.1, gain: 0.5, from: 230, to: 120, fall: 3 })
        .grains({ at: 0.02, dur: 0.35, count: 9, gain: 0.07, pitch: [3500, 8000], len: [0.003, 0.01] })
    }],
  },
  /** the hammer let fall on the bare face between two blows */
  tap: {
    seconds: 1, takes: 3,
    steps: [(c) => {
      const f = 1240 * c.vary(0.012)
      c.strike({ gain: 0.5, modes: [[f, 0.45, 0.8], [f * 2.31, 0.5, 1], [f * 3.76, 0.35, 0.6]] })
        .noise({ dur: 0.012, gain: 0.5, filter: 'high', from: 3000, fall: 3 })
    }],
  },
  /** the iron goes into the trough */
  quench: {
    seconds: 2.1, takes: 2,
    steps: [(c) => {
      c.noise({ dur: 2, gain: 0.8, filter: 'high', from: 2400, to: 5200, attack: 0.03, hold: 0.15, fall: 2.2, flutter: { hz: 26, depth: 0.6 } })
        .noise({ dur: 1.3, gain: 0.7, filter: 'band', from: 480, to: 900, q: 0.8, attack: 0.05, fall: 2, flutter: { hz: 19, depth: 0.9 } })
    }],
  },
  // ── Training Ground ──
  /** a squad's boots coming down together, near enough */
  march: {
    seconds: 0.42, takes: 5,
    steps: [(c) => {
      for (let i = 0; i < 9; i++) {
        const at = 0.03 + 0.045 * (c.rnd() + c.rnd() - 1) * 0.6 + 0.02
        const g = 0.5 + 0.5 * c.rnd()
        c.tone({ at, dur: 0.09, gain: 0.3 * g, from: 170 * c.vary(0.2), to: 80, fall: 3 })
          .noise({ at, dur: 0.07, gain: 0.34 * g, filter: 'band', from: 480 * c.vary(0.35), q: 0.7, fall: 3 })
          .noise({ at: at + 0.03, dur: 0.12, gain: 0.1 * g, filter: 'band', from: 2100 * c.vary(0.3), q: 0.8, fall: 2 })
      }
    }],
  },
  /** the drill's drum, close by */
  drum: {
    seconds: 0.7, takes: 2,
    steps: [(c) => {
      c.tone({ dur: 0.6, gain: 0.9, from: 205 * c.vary(0.02), to: 112, glide: 0.1, fall: 3.4, drive: 1 })
        .strike({ gain: 0.2, modes: [[286, 0.2, 1], [402, 0.13, 0.7]] })
        .noise({ dur: 0.05, gain: 0.5, filter: 'band', from: 1500, q: 0.7, fall: 3 })
    }],
  },
  /** a dozen throats: "Hah!" */
  shout: {
    seconds: 0.6, takes: 3,
    steps: [(c) => {
      for (let i = 0; i < 12; i++) {
        const f = 135 * c.vary(0.24)
        syllable(c, { at: 0.02 + 0.05 * c.rnd(), dur: 0.26 + 0.12 * c.rnd(), gain: 1, from: f * 1.35, to: f * 0.8, mouth: [700 * c.vary(0.1), 1180 * c.vary(0.1)], breath: 0.3 })
      }
    }],
  },
  /** staves meeting on the count */
  staves: {
    seconds: 0.35, takes: 3,
    steps: [(c) => {
      for (let i = 0; i < 6; i++) {
        const f = 760 * c.vary(0.25)
        c.strike({ at: 0.035 * c.rnd(), gain: 0.32, modes: [[f, 0.09, 1], [f * 2.6, 0.05, 0.6], [f * 4.9, 0.03, 0.3]] })
      }
      c.noise({ dur: 0.04, gain: 0.4, filter: 'band', from: 1700, q: 0.8, fall: 3 })
    }],
  },
} satisfies Record<string, Recipe>

export type CitySound = keyof typeof RECIPES
export const CITY_SOUND_IDS = Object.keys(RECIPES) as CitySound[]

export function takesOf(id: CitySound): number {
  return RECIPES[id].takes
}

export function loops(id: CitySound): boolean {
  return (RECIPES[id] as Recipe).loop === true
}

/** Makes one take, a step for each `next()`; the last one returns the samples (mono, `RATE` a second, peak 0.95). */
export function* makeSound(id: CitySound, take: number, seed: number): Generator<void, Float32Array, void> {
  const r: Recipe = RECIPES[id]
  const c = new Clip(r.seconds, soundSeed(id, take, seed))
  for (const step of r.steps) {
    step(c)
    yield
  }
  if (!r.loop) return c.finish()
  // a loop must not fade out at its end: only bring it to level
  let top = 0
  for (const v of c.data) top = Math.max(top, Math.abs(v))
  if (top > 0) for (let i = 0; i < c.data.length; i++) c.data[i] *= 0.95 / top
  return c.data
}

/** The same in one go. */
export function makeWhole(id: CitySound, take: number, seed: number): Float32Array {
  const g = makeSound(id, take, seed)
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}

function soundSeed(id: CitySound, take: number, seed: number): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(take + 1, 0x85ebca6b)
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** Noise for the standing layers of air; its end meets its start, for every sample stands alone. */
export function airNoise(seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed)
  const data = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1
  return data
}
