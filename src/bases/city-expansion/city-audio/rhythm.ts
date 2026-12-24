// When things sound: the smith's rounds, the squad's drill, the wind in the chimes. Pure and seeded.
import type { Rng } from '../../core/index.ts'
import type { CitySound } from './sounds.ts'

export interface Beat {
  /** s after the beat before it */
  wait: number
  sound: CitySound
  /** 0..1 */
  gain: number
  /** playing speed, 1 = as made */
  rate: number
}

export type Rhythm = Iterator<Beat, void, void>

const between = (rnd: Rng, lo: number, hi: number): number => lo + (hi - lo) * rnd()
const near = (rnd: Rng, v: number, by: number): number => v * between(rnd, 1 - by, 1 + by)

/** One sound now and then. */
export function* nowAndThen(rnd: Rng, sound: CitySound, every: readonly [number, number], wobble = 0.06): Generator<Beat, void, void> {
  for (;;) yield { wait: between(rnd, every[0], every[1]), sound, gain: between(rnd, 0.55, 1), rate: near(rnd, 1, wobble) }
}

/** A handful close together, then a long rest: a chisel's taps, a chime's run in a gust, a bellows worked. */
export function* flurries(
  rnd: Rng, sound: CitySound, o: { count: readonly [number, number]; gap: readonly [number, number]; rest: readonly [number, number]; wobble?: number },
): Generator<Beat, void, void> {
  for (;;) {
    const count = Math.round(between(rnd, o.count[0], o.count[1]))
    for (let i = 0; i < count; i++) {
      yield {
        wait: i === 0 ? between(rnd, o.rest[0], o.rest[1]) : between(rnd, o.gap[0], o.gap[1]),
        sound, gain: between(rnd, 0.6, 1), rate: near(rnd, 1, o.wobble ?? 0.03),
      }
    }
  }
}

/** The smith: a round of full blows with the hammer dancing on the bare anvil between them, a look at the iron, on. */
export function* smithing(rnd: Rng): Generator<Beat, void, void> {
  const beat = between(rnd, 0.56, 0.68)
  let rest = between(rnd, 0.6, 2)
  for (let round = 1; ; round++) {
    const blows = 4 + Math.floor(rnd() * 5)
    for (let i = 0; i < blows; i++) {
      yield { wait: i === 0 ? rest : near(rnd, beat * 0.5, 0.05), sound: 'anvil', gain: between(rnd, 0.78, 1), rate: near(rnd, 1, 0.008) }
      if (i < blows - 1) yield { wait: beat * 0.5, sound: 'tap', gain: between(rnd, 0.2, 0.4), rate: near(rnd, 1, 0.008) }
    }
    // two light taps say the round is over
    yield { wait: beat * 0.6, sound: 'tap', gain: 0.4, rate: 1 }
    yield { wait: beat * 0.3, sound: 'tap', gain: 0.25, rate: 1 }
    rest = between(rnd, 2.2, 4.5)
    if (round % 4 === 0) {
      yield { wait: 1.2, sound: 'quench', gain: 0.6, rate: near(rnd, 1, 0.06) }
      rest += 2.5
    }
  }
}

/** The drill: march in step to the drum, halt, staves on the count, rest. */
export function* drilling(rnd: Rng): Generator<Beat, void, void> {
  const step = between(rnd, 0.52, 0.6) // about 108 paces a minute
  let rest = between(rnd, 0.5, 1.5)
  for (;;) {
    const bars = 3 + Math.floor(rnd() * 3)
    for (let i = 0; i < bars * 4; i++) {
      const wait = i === 0 ? rest : step
      if (i % 4 === 0) {
        yield { wait, sound: 'march', gain: 1, rate: near(rnd, 1, 0.04) }
        yield { wait: 0.008, sound: 'drum', gain: 0.8, rate: 1 }
      } else yield { wait: i % 4 === 1 ? wait - 0.008 : wait, sound: 'march', gain: i % 2 === 0 ? 0.95 : 0.8, rate: near(rnd, 1, 0.04) }
    }
    // halt: one, two
    yield { wait: step, sound: 'march', gain: 1, rate: 0.95 }
    yield { wait: step * 0.5, sound: 'march', gain: 1, rate: 0.92 }
    const counts = 3 + Math.floor(rnd() * 3)
    for (let i = 0; i < counts; i++) {
      yield { wait: step * 2.5, sound: 'shout', gain: between(rnd, 0.8, 1), rate: near(rnd, 1, 0.03) }
      yield { wait: 0.09, sound: 'staves', gain: between(rnd, 0.7, 1), rate: near(rnd, 1, 0.06) }
    }
    rest = between(rnd, 3, 6)
  }
}

/** A phrase on a far-off drum: long, short-short, long. */
export function* farDrums(rnd: Rng): Generator<Beat, void, void> {
  const pulse = between(rnd, 0.42, 0.5)
  for (;;) {
    let wait = between(rnd, 7, 15)
    const bars = 2 + Math.floor(rnd() * 2)
    for (let b = 0; b < bars; b++) {
      for (const [w, gain] of [[wait, 1], [pulse * 2, 0.55], [pulse, 0.65], [pulse, 0.9]] as const) {
        yield { wait: w, sound: 'far-drum', gain, rate: 1 }
      }
      wait = pulse * 4
    }
  }
}

/** How hard the wind blows, 0..1: slow swells with quicker gusts on them, never the same twice running. */
export function gust(time: number, phase: number): number {
  const slow = Math.sin(time * 0.21 + phase) + 0.6 * Math.sin(time * 0.34 + phase * 2.3)
  const quick = 0.45 * Math.sin(time * 0.83 + phase * 4.1) + 0.25 * Math.sin(time * 1.57 + phase * 6.7)
  return 0.5 + 0.5 * Math.tanh((slow + quick) * 0.8)
}
