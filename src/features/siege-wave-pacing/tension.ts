// The raid's tension (pure): how hard pressed the city is now, against how hard it should be by this point of the raid. It
// moves seconds only: between two squads of a wave, and between two waves.
import { clamp } from '../../bases/core/index.ts'

export const TENSION = {
  /** What presses: this many raiders near the gate, the gate's and the garrison's losses. */
  crowd: 12,
  weight: { near: 0.45, gate: 0.8, men: 0.4 },
  /** It is up in about this many seconds, and lets go slowly. */
  rise: 1.5,
  fall: 7,
  /** What the raid aims for: the first wave, how much more by the last, and from a wave's start to its end. */
  goal: { first: 0.22, waves: 0.36, within: 0.14 },
  /** A squad comes sooner than planned at the least, later at the most (times its beat). */
  beat: { low: 0.7, high: 1.8, steep: 1.3 },
  /** Seconds of rest: never under or over these; `easy` less after a wave that cost nothing, up to so many more for losses. */
  rest: { low: 18, high: 45, easy: 3, gate: 12, men: 10 },
} as const

export interface CityState {
  /** 0-1: the gate's health, and of the garrison who still stand */
  gate: number
  men: number
  /** raiders close to the gate */
  near: number
}

export function pressure(c: CityState): number {
  const w = TENSION.weight
  return clamp(w.near * Math.min(1, c.near / TENSION.crowd) + w.gate * (1 - c.gate) + w.men * (1 - c.men), 0, 1)
}

/** `k`: 0-1 of the way through the wave. */
export function goal(wave: number, waves: number, k: number): number {
  const g = TENSION.goal
  return g.first + g.waves * clamp((wave - 1) / Math.max(1, waves - 1), 0, 1) + g.within * clamp(k, 0, 1)
}

/** What a squad's beat is multiplied by. */
export function stretch(tension: number, aim: number): number {
  const b = TENSION.beat
  return clamp(1 + (tension - aim) * b.steep, b.low, b.high)
}

/** The rest after a wave: `planned` s as the raid has it, `cost` what the wave took of the gate and the garrison together. */
export function restFor(planned: number, c: CityState, cost: number): number {
  const r = TENSION.rest
  const more = cost < 0.04 ? -r.easy : r.gate * (1 - c.gate) + r.men * (1 - c.men)
  // (somebody who gives a longer or shorter one than these is not overruled, only not pushed further)
  return clamp(planned + more, Math.min(planned, r.low), Math.max(planned, r.high))
}

export class Tension {
  value = 0

  step(dt: number, c: CityState): number {
    const to = pressure(c)
    const s = to > this.value ? TENSION.rise : TENSION.fall
    this.value += (to - this.value) * (1 - Math.exp(-dt / s))
    return this.value
  }
}
