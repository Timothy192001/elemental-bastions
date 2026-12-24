// How the siege engines move and what a breach may spend. Pure: no Three, no DOM.
import { clamp, type FactionId } from '../../core/index.ts'

export type SiegeTier = 'low' | 'medium' | 'high'

/** The ram's log hangs on ropes: hauled back, let fall, it strikes and swings itself out. Angles from hanging straight. */
export const RAM_SWING = {
  rope: 1.35,
  back: -0.62,
  contact: 0.3,
  haul: 1.15,
  hold: 0.12,
  fall: 0.4,
  /** Swinging out after a blow: how fast it dies (1/s) and how fast it starts back (rad/s). */
  damp: 1.5,
  rebound: 0.9,
  settle: 3.2,
  /** How far a blow shoves the carriage back (m). */
  jolt: 0.17,
} as const

/** The arm's angle is measured up from lying straight back. */
export const CATAPULT_THROW = {
  cocked: 0.1,
  stop: 1.22,
  throw: 0.2,
  /** The arm shudders against the bar. */
  shudder: 0.11,
  /** Seconds it stands spent, is wound down, and has its shot laid in the bowl. */
  spent: 0.9,
  wind: 2.2,
  lay: 0.45,
  /** The carriage: pitch (rad) and slide back (m) at the peak of its recoil. */
  buck: 0.085,
  slide: 0.34,
} as const

const smooth = (t: number): number => {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}

export type RamPhase = 'rest' | 'haul' | 'fall' | 'rebound'
export interface RamState {
  phase: RamPhase
  t: number
  angle: number
  from: number
}

export const makeRam = (): RamState => ({ phase: 'rest', t: 0, angle: 0, from: 0 })

/** Haul the log back for a blow; false while one is already on its way. */
export function strikeRam(s: RamState): boolean {
  if (s.phase === 'haul' || s.phase === 'fall') return false
  s.phase = 'haul'
  s.t = 0
  s.from = s.angle
  return true
}

/** One tick. True on the tick the head lands. */
export function stepRamSwing(s: RamState, dt: number): boolean {
  const R = RAM_SWING
  if (s.phase === 'rest') return false
  s.t += dt
  let landed = false
  if (s.phase === 'haul' && s.t >= R.haul + R.hold) {
    s.phase = 'fall'
    s.t -= R.haul + R.hold
  }
  if (s.phase === 'fall' && s.t >= R.fall) {
    s.phase = 'rebound'
    s.t -= R.fall
    landed = true
  }
  if (s.phase === 'haul') s.angle = s.from + (R.back - s.from) * smooth(s.t / R.haul)
  else if (s.phase === 'fall') s.angle = R.back + (R.contact - R.back) * (s.t / R.fall) ** 2
  else {
    const w = Math.sqrt(9.81 / R.rope)
    s.angle = Math.exp(-R.damp * s.t) * (R.contact * Math.cos(w * s.t) - (R.rebound / w) * Math.sin(w * s.t))
    if (s.t >= R.settle) {
      s.phase = 'rest'
      s.angle = 0
    }
  }
  return landed
}

/** How far back the carriage stands `t` s after a blow (0..1): a knock, then it rolls home. */
export const joltAt = (t: number): number => (t < 0 || t > 1.4 ? 0 : t < 0.07 ? t / 0.07 : (1 - smooth((t - 0.07) / 1.33)) * (0.85 + 0.15 * Math.cos((t - 0.07) * 30)))

export type CatapultPhase = 'ready' | 'throw' | 'spent' | 'wind' | 'lay'
export interface CatapultState {
  phase: CatapultPhase
  t: number
  arm: number
  /** Seconds since the arm hit the bar; large once that is over. */
  since: number
  /** 0..1: how much of the shot lies in the bowl. */
  load: number
}

export const makeCatapult = (): CatapultState => ({ phase: 'ready', t: 0, arm: CATAPULT_THROW.cocked, since: 99, load: 1 })

export function fireCatapult(s: CatapultState): boolean {
  if (s.phase !== 'ready') return false
  s.phase = 'throw'
  s.t = 0
  return true
}

/** One tick. True on the tick the shot leaves the bowl. */
export function stepCatapult(s: CatapultState, dt: number): boolean {
  const C = CATAPULT_THROW
  s.t += dt
  s.since += dt
  let off = false
  if (s.phase === 'throw') {
    if (s.t >= C.throw) {
      s.phase = 'spent'
      s.t -= C.throw
      s.since = s.t
      s.load = 0
      off = true
    } else s.arm = C.cocked + (C.stop - C.cocked) * (s.t / C.throw) ** 1.8
  }
  if (s.phase === 'spent') {
    s.arm = C.stop - C.shudder * Math.exp(-5 * s.t) * Math.abs(Math.sin(s.t * 17))
    if (s.t >= C.spent) {
      s.phase = 'wind'
      s.t -= C.spent
    }
  }
  if (s.phase === 'wind') {
    s.arm = C.stop + (C.cocked - C.stop) * smooth(s.t / C.wind)
    if (s.t >= C.wind) {
      s.phase = 'lay'
      s.t -= C.wind
      s.arm = C.cocked
    }
  }
  if (s.phase === 'lay') {
    s.load = smooth(s.t / C.lay)
    if (s.t >= C.lay) {
      s.phase = 'ready'
      s.t = 0
      s.load = 1
    }
  }
  return off
}

/** The carriage after a throw, both -1..1: it bucks as the arm is stopped, and is driven back and rolls home. */
export function recoilAt(since: number, out: { buck: number; slide: number }): void {
  if (since > 2.2) {
    out.buck = out.slide = 0
    return
  }
  out.buck = Math.exp(-3.4 * since) * Math.sin(Math.min(since * 13, 40))
  out.slide = since < 0.12 ? smooth(since / 0.12) : 1 - smooth((since - 0.12) / 2.08)
}

/** What each quality level may spend on one breach. */
export const BREACH_BUDGET = {
  /** Pieces of wall that come down, chips thrown, stones heaped for good beside the gap, courses of broken edge. */
  chunks: { low: 20, medium: 36, high: 54 },
  chips: { low: 24, medium: 60, high: 120 },
  heap: { low: 14, medium: 26, high: 40 },
  courses: { low: 5, medium: 8, high: 9 },
  planks: { low: 9, medium: 14, high: 20 },
  /** Soft cards of dust and smoke: in the burst, and a second while the plume stands. */
  burst: { low: 14, medium: 30, high: 48 },
  plume: { low: 7, medium: 16, high: 28 },
} as const

/** Seconds the plume stands over a breach. */
export const PLUME_TIME = 9

/** How strongly the plume still rises, 1 at the fall and 0 at its end. */
export const plumeLevel = (t: number): number => (t < 0 || t >= PLUME_TIME ? 0 : (1 - t / PLUME_TIME) ** 1.1)

/**
 * When a piece of the wall lets go: first where it was struck, then outward, and what lies above follows what has gone
 * from under it. `u` -1..1 along the gap, `h` 0..1 up it.
 */
export const crumbleDelay = (u: number, h: number): number => 0.05 + Math.abs(u) * 0.22 + Math.max(0, h - 0.35) * 0.55

/** The heaps' height at `du` m from a gap's edge (inward) and `dv` m from the wall's middle line. */
export function heapHeight(du: number, dv: number, thickness: number): number {
  const r = Math.hypot(du / HEAP.wide, dv / (thickness / 2 + HEAP.spill))
  return r >= 1 ? 0 : HEAP.high * (1 - r ** 1.6)
}
export const HEAP = { wide: 1.9, spill: 1.3, high: 1.15 } as const

/** Dust by the wall's faction, and the colours of what the attacker's element mixes into it. */
export const DUST: Readonly<Record<FactionId, number>> = { stone: 0xc2baa8, flame: 0x7d736d, gale: 0xcfc9ba, tide: 0xc3cbcb }
export const SMOKE: Readonly<Record<FactionId, number>> = { stone: 0xb0a794, flame: 0x3f3936, gale: 0xc8c4b8, tide: 0xd9e8ee }
