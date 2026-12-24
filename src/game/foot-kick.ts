// What a boot throws up out of the ground it treads on (pure, tested in foot-kick.test.ts; drawn by
// foot-kick-visuals.ts): a breath of dust on a run, dust and crumbs behind a sprinting foot, a spray thrown on past the
// feet in a hard stop or a sharp turn, a low ring round a landing. How much, how big and which way follows from the
// ground (soil, dry clay, grass, paving, ash, mud) and from how hard the foot came down. The body's weight, not its
// element: every fighter has it, and it stays small beside any move.
import type { CourtStone } from './arena-set.ts'
import type { Surface } from './footsteps.ts'

/** What is under the foot, as far as dust goes. `none`: nothing comes up (water has its own splash). */
export type Ground = 'soil' | 'clay' | 'grass' | 'stone' | 'ash' | 'mud' | 'none'
export type KickKind = 'run' | 'sprint' | 'start' | 'pivot' | 'land' | 'roll' | 'fall'
export type Tier = 'low' | 'medium' | 'high'

export const KICK = {
  /** only this near the camera (m) */
  near: 26,
  /** share of the counts per tier, and the most alive at once */
  share: { low: 0.5, medium: 0.8, high: 1 } as Record<Tier, number>,
  cap: { low: 72, medium: 150, high: 260 } as Record<Tier, number>,
  /** a fighter this far up (m) comes down with a landing; from `full` with all its weight */
  land: { from: 0.45, full: 4.5 },
  pivot: {
    /** the way it has been going is taken over this long (s) */
    slow: 0.13,
    /** it went at least this fast, and its speed is this far from that now (m/s) */
    speed: 4.6,
    change: 5,
    /** seconds until the next one */
    rest: 0.45,
  },
} as const

interface Throw {
  /** puffs of dust and pieces of ground, at full strength */
  dust: number
  bits: number
  /** size of a puff (m across when it is gone), how thick it is, how long it lasts (s) */
  size: number
  thick: number
  life: number
  /** how fast it leaves: along the way it is thrown, outward all round, up (m/s) */
  along: number
  round: number
  up: number
}

export const THROW: Record<KickKind, Throw> = {
  run: { dust: 1, bits: 0, size: 0.46, thick: 0.26, life: 0.55, along: 0.5, round: 0.2, up: 0.25 },
  sprint: { dust: 3, bits: 3, size: 0.75, thick: 0.5, life: 0.75, along: 1.5, round: 0.35, up: 0.6 },
  start: { dust: 5, bits: 5, size: 0.85, thick: 0.52, life: 0.85, along: 2.2, round: 0.5, up: 0.7 },
  pivot: { dust: 7, bits: 8, size: 0.95, thick: 0.6, life: 0.95, along: 2.6, round: 0.6, up: 0.75 },
  land: { dust: 12, bits: 9, size: 1.05, thick: 0.62, life: 1.05, along: 0, round: 2.3, up: 0.45 },
  roll: { dust: 5, bits: 3, size: 0.9, thick: 0.45, life: 0.9, along: 0.9, round: 0.9, up: 0.4 },
  fall: { dust: 9, bits: 5, size: 1.2, thick: 0.5, life: 1.1, along: 0, round: 1.7, up: 0.35 },
}

/** How each ground gives: its dust and its pieces beside bare soil's, the pieces' size (m), blades of grass among them. */
export const GIVES: Record<Ground, { dust: number; bits: number; bit: number; blades: number; light: number }> = {
  soil: { dust: 1, bits: 1, bit: 0.026, blades: 0, light: 1.45 },
  clay: { dust: 1, bits: 0.9, bit: 0.02, blades: 0, light: 1.3 },
  grass: { dust: 0.45, bits: 0.9, bit: 0.024, blades: 0.6, light: 1.35 },
  stone: { dust: 0.7, bits: 0.4, bit: 0.014, blades: 0, light: 1.7 },
  ash: { dust: 1.1, bits: 0.7, bit: 0.02, blades: 0, light: 1.1 },
  mud: { dust: 0, bits: 1.1, bit: 0.022, blades: 0, light: 0.7 },
  none: { dust: 0, bits: 0, bit: 0, blades: 0, light: 1 },
}

/** The ground at a spot: `surface` as the footstep sounds know it, the arena's paving and how much of it lies there. */
export function groundOf(surface: Surface, court: CourtStone | null, paved: number, raining: boolean): Ground {
  if (surface === 'water') return 'none'
  // (an arena's paving first: the sounds may take its middle for a city's floor)
  if (court && paved > 0.4) return court === 'cracked' ? (raining ? 'mud' : 'clay') : raining ? 'none' : 'stone'
  if (surface === 'wood') return 'none'
  if (surface === 'stone') return raining ? 'none' : 'stone'
  if (surface === 'lavaRock') return 'ash'
  if (raining) return 'mud'
  return surface === 'grass' ? 'grass' : 'soil'
}

export interface KickPlan {
  dust: number
  bits: number
}

/** How many of each for a kick of `strength` 0..1. Something always comes up where the ground gives at all. */
export function kickPlan(kind: KickKind, ground: Ground, strength: number, tier: Tier, out: KickPlan = { dust: 0, bits: 0 }): KickPlan {
  const t = THROW[kind]
  const g = GIVES[ground]
  const k = (0.35 + 0.65 * Math.max(0, Math.min(1, strength))) * KICK.share[tier]
  out.dust = t.dust * g.dust > 0 ? Math.max(1, Math.round(t.dust * g.dust * k)) : 0
  out.bits = Math.round(t.bits * g.bits * k)
  return out
}

/** How hard a fighter that was `high` m up comes down: 0 (not worth a puff) .. 1. */
export function landStrength(high: number): number {
  const { from, full } = KICK.land
  return high < from ? 0 : Math.min(1, 0.25 + (0.75 * (high - from)) / (full - from))
}

/** What the feet of one fighter have been doing. */
export interface Stance {
  /** the way it has been going (m/s), eased */
  vx: number
  vz: number
  rest: number
  /** the highest it has been since it left the ground (m) */
  high: number
  down: boolean
}

export const makeStance = (): Stance => ({ vx: 0, vz: 0, rest: 0, high: 0, down: false })

/**
 * One tick at velocity (vx, vz) with `firm` feet on the ground: 0, or how hard it digs in (0..1) when it stops dead or
 * turns sharply. The dirt goes on the way it was going: `s.vx`, `s.vz` still hold that way in the tick it happens.
 */
export function stepPivot(s: Stance, vx: number, vz: number, firm: boolean, dt: number): number {
  const P = KICK.pivot
  s.rest = Math.max(0, s.rest - dt)
  const was = Math.hypot(s.vx, s.vz)
  let hard = 0
  if (firm && s.rest <= 0 && was > P.speed) {
    const off = Math.hypot(vx - s.vx, vz - s.vz)
    // (no more than half of its old way is left: a curve or a slower run does not dig in)
    if (off > P.change * Math.min(1, was / 7) && vx * s.vx + vz * s.vz < was * was * 0.5) {
      hard = Math.min(1, 0.4 + (was - P.speed) / 8)
      s.rest = P.rest
      return hard
    }
  }
  const k = firm ? 1 - Math.exp(-dt / P.slow) : 1
  s.vx += (vx - s.vx) * k
  s.vz += (vz - s.vz) * k
  return hard
}

/** One tick `y` m over the ground: 0, or how hard it lands this tick. */
export function stepLanding(s: Stance, y: number, grounded: boolean): number {
  if (!grounded) {
    s.high = Math.max(s.high, y)
    return 0
  }
  const hard = landStrength(s.high)
  s.high = 0
  return hard
}
