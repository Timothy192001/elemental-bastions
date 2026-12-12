// Combat depth Step 13: juggles, damage scaling and the Bound (D3). Pure: no DOM, no Three. A launched foe is
// airborne until it lands; each hit on it keeps it up a little longer. Damage inside one combo scales down (hit 1
// 100%, 2 90%, ... never under 30%). After 1.6 s in the air or 8 hits it flips out with a moment of i-frames.
// One Bound per combo (an Earth slam or Water drag-down bounces it off the ground for one more launch).

export const JUGGLE = {
  /** each hit on an airborne foe keeps it up this long, with gravity x`lowGravity` for `lowGravityTime` s */
  keepUp: 0.35,
  lowGravity: 0.5,
  lowGravityTime: 0.25,
  /** damage share per hit in a combo: 100, 90, 80, 70, 60, then -10 each down to 30% */
  scaleStep: 0.1,
  scaleMin: 0.3,
  /** limits, then the flip-out */
  maxAir: 1.6,
  maxHits: 8,
  flipIframes: 0.3,
  /** a combo ends when the foe has not been hit for this long */
  comboGap: 1.0,
  /** knockback share on a foe in the air (so the next light still reaches it) */
  airKnock: 0.2,
  /** the Bound: height of the bounce */
  boundUp: 1.6,
}

/** Damage share of the `n`-th hit (1-based) of a combo. */
export function comboScale(n: number): number {
  return Math.max(JUGGLE.scaleMin, 1 - JUGGLE.scaleStep * Math.max(0, n - 1))
}

export interface JuggleState {
  /** hits in the current combo on this fighter and time since the last */
  hits: number
  since: number
  airborne: boolean
  airT: number
  airHits: number
  /** seconds of low gravity left */
  lowG: number
  bounded: boolean
  /** the Element Drop (Step 14) was used in this combo */
  dropped: boolean
  /** seconds of flip-out i-frames left */
  flipT: number
  /** one-tick event */
  flipped: boolean
}

export function makeJuggle(): JuggleState {
  return { hits: 0, since: 99, airborne: false, airT: 0, airHits: 0, lowG: 0, bounded: false, dropped: false, flipT: 0, flipped: false }
}

/** A hit lands: returns the damage share for it (and counts it). */
export function juggleHit(s: JuggleState): number {
  if (s.since > JUGGLE.comboGap && !s.airborne) {
    s.hits = 0
    s.bounded = false
    s.dropped = false
  }
  s.hits++
  s.since = 0
  if (s.airborne) {
    s.airHits++
    s.lowG = JUGGLE.lowGravityTime
  }
  return comboScale(s.hits)
}

/** The fighter was launched (a Rising ender, a Bound). */
export function juggleLaunch(s: JuggleState): void {
  if (!s.airborne) {
    s.airborne = true
    s.airT = 0
    s.airHits = 0
  }
}

/** One Bound per combo: true if allowed (and it is used). */
export function useBound(s: JuggleState): boolean {
  if (s.bounded) return false
  s.bounded = true
  return true
}

/** One Element Drop per combo (Step 14): true if allowed (and it is used). */
export function useDrop(s: JuggleState): boolean {
  if (s.dropped) return false
  s.dropped = true
  return true
}

/** Can the fighter be hit (not in flip-out i-frames)? */
export function juggleHittable(s: JuggleState): boolean {
  return s.flipT <= 0
}

/** One tick. `grounded`: the fighter is on the ground. */
export function stepJuggle(s: JuggleState, dt: number, grounded: boolean): void {
  s.flipped = false
  s.since += dt
  s.lowG = Math.max(0, s.lowG - dt)
  s.flipT = Math.max(0, s.flipT - dt)
  if (!s.airborne) return
  s.airT += dt
  if (grounded && s.airT > 0.1) {
    s.airborne = false
    return
  }
  if (s.airT >= JUGGLE.maxAir || s.airHits >= JUGGLE.maxHits) {
    s.airborne = false
    s.flipped = true
    s.flipT = JUGGLE.flipIframes
    s.hits = 0
  }
}

/** Gravity multiplier now (low just after a hit in the air). */
export function juggleGravity(s: JuggleState): number {
  return s.airborne && s.lowG > 0 ? JUGGLE.lowGravity : 1
}
