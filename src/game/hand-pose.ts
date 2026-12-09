// Hand poses for the rigged captains (MASTER_PLAN 1.1): which shape each hand takes, and how much each
// finger joint curls in that shape. Pure (no Three), so the choices are node-testable; captain.ts turns
// the curls into bone rotations.
//
// Curls are radians of bend toward the palm at the knuckle (01), middle (02) and end (03) joint;
// `spread` fans the finger out (+) or in (-) at the knuckle. The thumb uses the same three numbers
// (base, middle, end) plus `oppose` (swinging it across the palm).
import type { FlightKind } from './move.ts'

export type HandShape = 'relaxed' | 'loose' | 'grip' | 'fist' | 'palm'
export type Finger = 'index' | 'middle' | 'ring' | 'pinky'
export const FINGERS: Finger[] = ['index', 'middle', 'ring', 'pinky']

export interface FingerCurl {
  c1: number
  c2: number
  c3: number
  spread: number
}
export interface ThumbCurl {
  c1: number
  c2: number
  c3: number
  oppose: number
}
export interface HandCurls {
  fingers: Record<Finger, FingerCurl>
  thumb: ThumbCurl
}

const f = (c1: number, c2: number, c3: number, spread = 0): FingerCurl => ({ c1, c2, c3, spread })

// Natural shapes. Outer fingers curl a little more than inner ones (the "cascade" a real resting hand
// has); the fist rolls the knuckles tight; the palm strike is flat with the fingers together and the
// tips held slightly back. `grip` is replaced per model by a fit to the katana handle (captain.ts).
export const SHAPES: Record<HandShape, HandCurls> = {
  relaxed: {
    fingers: { index: f(0.22, 0.32, 0.2, 0.03), middle: f(0.3, 0.4, 0.24), ring: f(0.38, 0.48, 0.28, -0.02), pinky: f(0.46, 0.55, 0.32, -0.05) },
    thumb: { c1: -0.15, c2: 0.35, c3: 0.25, oppose: 0.15 },
  },
  // Sprinting / fighting without a sword: a half-closed hand, not yet a fist.
  loose: {
    fingers: { index: f(0.7, 0.9, 0.5), middle: f(0.8, 1.0, 0.55), ring: f(0.9, 1.05, 0.6), pinky: f(1.0, 1.1, 0.65, -0.03) },
    thumb: { c1: -0.35, c2: 0.7, c3: 0.5, oppose: 0.05 },
  },
  grip: {
    fingers: { index: f(1.2, 1.4, 0.8), middle: f(1.3, 1.45, 0.8), ring: f(1.35, 1.5, 0.85), pinky: f(1.45, 1.5, 0.85) },
    thumb: { c1: -0.49, c2: 1.2, c3: 0.88, oppose: -0.37 },
  },
  fist: {
    fingers: { index: f(1.45, 1.75, 1.05), middle: f(1.5, 1.8, 1.05), ring: f(1.55, 1.8, 1.05, -0.02), pinky: f(1.6, 1.8, 1.0, -0.04) },
    // Thumb wrapped across the index and middle fingers (never tucked inside: that breaks it on impact).
    // Replaced per model by a fit (captain.ts); these are the Fire model's fitted numbers.
    thumb: { c1: -0.65, c2: 1.2, c3: 0.88, oppose: 0.1 },
  },
  palm: {
    fingers: { index: f(-0.05, 0.04, 0.02, 0.02), middle: f(-0.06, 0.04, 0.02), ring: f(-0.04, 0.05, 0.03, -0.02), pinky: f(-0.02, 0.06, 0.04, -0.04) },
    thumb: { c1: 0.0, c2: 0.05, c3: 0.05, oppose: 0.1 },
  },
}

export interface HandContext {
  alive: boolean
  /** The drawn katana is showing in the right hand. */
  swordDrawn: boolean
  /** A bend's kata clip is playing ('' = none), e.g. Kata_Punch. */
  kata: string
  charging: boolean
  grounded: boolean
  flying: FlightKind | ''
  speed: number
  blocking: boolean
}

// Which kata strike with a closed fist and which with an open hand.
const OPEN_KATA = new Set(['Kata_Palm', 'Spell_Simple_Shoot', 'shoot'])

/** The shape each hand should take right now. */
export function pickHandShapes(c: HandContext): { left: HandShape; right: HandShape } {
  if (!c.alive) return { left: 'relaxed', right: 'relaxed' }
  if (c.kata) {
    if (OPEN_KATA.has(c.kata)) return { left: 'palm', right: 'palm' }
    return { left: 'fist', right: 'fist' }
  }
  // Gathering a bend: open hands shaping the element (Avatar-style), in the air and on the ground.
  if (c.charging) return { left: 'palm', right: 'palm' }
  if (c.flying) {
    // Jets push from the palms; the glider and the spout balance on open hands; the slab surfer
    // keeps loose hands for balance.
    return c.flying === 'surf' ? { left: 'loose', right: 'loose' } : { left: 'palm', right: 'palm' }
  }
  if (c.swordDrawn) return { left: c.blocking ? 'fist' : 'loose', right: 'grip' }
  // Bare-handed guard (8.1): both fists up.
  if (c.blocking) return { left: 'fist', right: 'fist' }
  // Kamae (karate stance, standing still on the ground): fists up. Moving: relaxed, tighter at a sprint.
  if (c.grounded && c.speed < 0.3) return { left: 'fist', right: 'fist' }
  if (c.speed > 6) return { left: 'loose', right: 'loose' }
  return { left: 'relaxed', right: 'relaxed' }
}

/** Ease `cur` toward `to` in place (per joint), `k` = 0..1 share of the way this frame. */
export function blendCurls(cur: HandCurls, to: HandCurls, k: number): void {
  for (const name of FINGERS) {
    const a = cur.fingers[name]
    const b = to.fingers[name]
    a.c1 += (b.c1 - a.c1) * k
    a.c2 += (b.c2 - a.c2) * k
    a.c3 += (b.c3 - a.c3) * k
    a.spread += (b.spread - a.spread) * k
  }
  const t = cur.thumb
  const u = to.thumb
  t.c1 += (u.c1 - t.c1) * k
  t.c2 += (u.c2 - t.c2) * k
  t.c3 += (u.c3 - t.c3) * k
  t.oppose += (u.oppose - t.oppose) * k
}

export function copyCurls(c: HandCurls): HandCurls {
  return {
    fingers: {
      index: { ...c.fingers.index },
      middle: { ...c.fingers.middle },
      ring: { ...c.fingers.ring },
      pinky: { ...c.fingers.pinky },
    },
    thumb: { ...c.thumb },
  }
}
