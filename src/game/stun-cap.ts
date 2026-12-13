/**
 * Combat depth Step 39, pure: the stun-lock cap (Rule: nobody is held helpless for more than 3 s).
 * Whatever chains the stuns (a knockdown, a stagger, a grab, a freeze, an Ultimate's hold), once a fighter has
 * been held `max` seconds in a row they break free and cannot be stunned again for `immune` seconds.
 */
export const STUN_CAP = { max: 2.8, immune: 0.8 } as const

export type StunCap = { held: number; immune: number }

export function makeStunCap(): StunCap {
  return { held: 0, immune: 0 }
}

/** Step one fighter. `stunned` = their stun timer is running. Returns true when the stun must be cleared now. */
export function stepStunCap(s: StunCap, stunned: boolean, dt: number): boolean {
  if (s.immune > 0) {
    s.immune = Math.max(0, s.immune - dt)
    s.held = 0
    return stunned
  }
  if (!stunned) {
    s.held = 0
    return false
  }
  s.held += dt
  if (s.held >= STUN_CAP.max) {
    s.held = 0
    s.immune = STUN_CAP.immune
    return true
  }
  return false
}
