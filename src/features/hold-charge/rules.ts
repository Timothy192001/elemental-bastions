// The numbers of the charge's looks, and what the bar shows (pure).
import type { ChargeElement } from '../../game/hold-charge.ts'

/** The pale and the deep colour of each element's gathering. */
export const GLOW_COLORS: Readonly<Record<ChargeElement, readonly [number, number]>> = {
  stone: [0xe2bd80, 0x7a5230],
  flame: [0xffdf9a, 0xff4f14],
  tide: [0xdcf8ff, 0x2a94de],
  gale: [0xffffff, 0x9fd6dc],
}

export const GLOW = {
  /** how many motes, by quality */
  motes: { low: 36, medium: 72, high: 120 },
  /** the ring's square on the ground (m) */
  ring: 4.4,
  /** to come, to go, and the front as the charge is full (s) */
  into: 0.16,
  out: 0.22,
  burst: 0.38,
} as const

/** Four numbers 0..1 a mote, the same every time. */
export function seeds(n: number): Float32Array {
  let s = 0x51a9e3
  return Float32Array.from({ length: n * 4 }, () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  })
}

export const BAR = {
  /** after the throw it shows what went into it for a moment, then it is gone (s) */
  linger: 0.18,
} as const

export interface BarLook {
  show: boolean
  percent: number
  full: boolean
}

/** What the bar shows: nothing at all unless a move charges, or has just been let go. `past`: seconds since then. */
export function barLook(on: boolean, level: number, past: number, last: number): BarLook {
  if (!on && past >= BAR.linger) return { show: false, percent: 0, full: false }
  const percent = Math.floor(Math.min(1, Math.max(0, on ? level : last)) * 100 + 1e-6)
  return { show: true, percent, full: percent >= 100 }
}
