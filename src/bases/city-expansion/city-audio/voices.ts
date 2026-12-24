// People heard as a crowd: wordless syllables, a buzzing throat through two resonances. Pure.
import { RATE, type Clip } from '../../../audio/dsp.ts'

export interface Syllable {
  /** s from the clip's start; past its end it comes round to the start, so a clip full of them loops without a seam */
  at: number
  dur: number
  gain: number
  /** Hz: the voice's pitch, first and last */
  from: number
  to: number
  /** Hz: the mouth's two resonances */
  mouth: readonly [number, number]
  /** 0..1: how much breath is in it */
  breath: number
}

export const VOWELS: readonly (readonly [number, number])[] = [
  [730, 1150], [560, 1750], [420, 2050], [500, 900], [360, 820], [620, 1300],
]

export function syllable(c: Clip, s: Syllable): void {
  const { data, rnd } = c
  const n = Math.round(s.dur * RATE)
  const start = Math.round(s.at * RATE)
  let phase = rnd()
  let throat = -0.5
  // two resonators side by side
  const r = Math.exp((-Math.PI * 110) / RATE)
  const k1 = 2 * r * Math.cos((2 * Math.PI * s.mouth[0]) / RATE)
  const k2 = 2 * r * Math.cos((2 * Math.PI * s.mouth[1]) / RATE)
  const rr = r * r
  let a1 = 0, a2 = 0, b1 = 0, b2 = 0
  for (let i = 0; i < n; i++) {
    const u = i / n
    phase += (s.from + (s.to - s.from) * u) / RATE
    if (phase >= 1) phase -= 1
    // a throat: a slow opening and a quick close, softened
    const buzz = phase < 0.6 ? phase / 0.6 : (1 - phase) / 0.4
    const before = throat
    throat += (buzz - 0.5 - throat) * 0.45
    // what leaves the lips is the change of it: without this a voice is all hum and no vowel
    const x = (throat - before) * 9 * (1 - s.breath) + (rnd() - 0.5) * s.breath
    const a = x + k1 * a1 - rr * a2
    a2 = a1
    a1 = a
    const b = x + k2 * b1 - rr * b2
    b2 = b1
    b1 = b
    const env = u < 0.3 ? Math.sin((u / 0.3) * (Math.PI / 2)) : Math.cos(((u - 0.3) / 0.7) * (Math.PI / 2))
    data[(start + i) % data.length] += (a * 0.03 + b * 0.022) * env * s.gain
  }
}
