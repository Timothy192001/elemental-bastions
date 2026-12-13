// Block and timed parry rules.
//
// Pure, like move.ts: no DOM, no three.js, no randomness. game.ts keeps one GuardState per fighter,
// calls stepGuard every sim tick with whether block is held, and asks resolveGuard when a hit
// lands. Holding block soaks most of a hit from the front. Pressing block just before a hit lands
// is a parry: no damage, and a melee attacker is staggered. Combat depth Step 6: the window has two
// parts, PERFECT (the first `perfectWindow` s) and NORMAL (to `parryWindow`); mashing shrinks it
// (each press soon after letting go takes `mashStep` off, down to `minWindow`), and a parry or a
// rest of `mashGap` s puts it back.

export const GUARD = {
  // Seconds after the block press during which a hit is parried.
  parryWindow: 0.18,
  // combat-depth 6: the first part of the window is a PERFECT parry
  perfectWindow: 0.067,
  // combat-depth 6: anti-mash (replaces the old 0.45 s parryRetry): a press within `mashGap` s of letting
  // go, with no parry since, shrinks the window by `mashStep` (never under `minWindow`; the perfect part
  // can shrink to nothing); a parry or `mashGap` s without a press resets it
  mashGap: 0.5,
  mashStep: 0.05,
  minWindow: 0.04,
  // a perfect parry staggers a melee attacker this long (a normal one `parryStagger`)
  perfectStagger: 0.9,
  // Blocks hits from within this angle of straight ahead (half-angle, radians). 65° each side.
  blockHalfAngle: (65 * Math.PI) / 180,
  // Share of damage and knockback that gets through a block.
  blockDamage: 0.2,
  blockKnock: 0.35,
  // Move speed while holding block.
  blockMoveSlow: 0.5,
  // How long a parried melee attacker is staggered (cannot move or swing).
  parryStagger: 0.75,
  // Bonus: a successful parry makes the next swing come out this much sooner (cooldown cut).
  parryRiposte: 0.5,
} as const

export interface GuardState {
  holding: boolean
  // Seconds left in the parry window (0 = closed).
  parryT: number
  // Seconds since the last parry window opened.
  sincePress: number
  // One-tick events for sound and effects. Cleared every stepGuard.
  blocked: boolean
  parried: boolean
  // combat-depth 6: the button as pressed (a dropped guard keeps it down), seconds since it was let go,
  // presses mashed in a row, this window's length and its perfect part, and the one-tick perfect event
  btn: boolean
  sinceRelease: number
  mash: number
  window: number
  perfectLen: number
  perfect: boolean
  // combat-depth 15: Earth's Stone Root: seconds held still without a hit, and rooted (blocks from every side)
  stillT: number
  rooted: boolean
}

export type GuardResult = 'hit' | 'blocked' | 'parried'

export function makeGuard(): GuardState {
  return { holding: false, parryT: 0, sincePress: 99, blocked: false, parried: false, btn: false, sinceRelease: 99, mash: 0, window: GUARD.parryWindow, perfectLen: GUARD.perfectWindow, perfect: false, stillT: 0, rooted: false }
}

export function resetGuard(g: GuardState): void {
  Object.assign(g, makeGuard())
}

/** The parry window for the `mash`-th press in a row (`extra` s longer: Water). */
export function parryWindowFor(mash: number, extra = 0): { window: number; perfect: number } {
  return {
    window: Math.max(GUARD.minWindow, GUARD.parryWindow + extra - GUARD.mashStep * mash),
    perfect: Math.max(0, GUARD.perfectWindow - GUARD.mashStep * mash),
  }
}

/** Call once per sim tick. held: is the block button down right now. extra: seconds added to the window (Water). */
export function stepGuard(g: GuardState, held: boolean, dt: number, extra = 0): void {
  g.blocked = false
  g.parried = false
  g.perfect = false
  g.parryT = Math.max(0, g.parryT - dt)
  g.sincePress += dt
  if (!g.btn) {
    g.sinceRelease += dt
    if (g.sinceRelease >= GUARD.mashGap) g.mash = 0
  }
  if (held && !g.btn) {
    // a fresh press: soon after letting go (no parry since) it is a mash and the window shrinks
    if (g.sinceRelease < GUARD.mashGap) g.mash++
    const w = parryWindowFor(g.mash, extra)
    g.window = w.window
    g.perfectLen = w.perfect
    g.parryT = w.window
    g.sincePress = 0
  }
  if (!held && g.btn) g.sinceRelease = 0
  g.btn = held
  g.holding = held
}

/** Drop the guard (stagger, dodge, swing): no blocking, and an open parry window closes. */
export function dropGuard(g: GuardState): void {
  g.holding = false
  g.parryT = 0
}

/** combat-depth 6: was the parry just resolved a perfect one? (read right after resolveGuard said 'parried') */
export function wasPerfect(g: GuardState): boolean {
  return g.perfect
}

/**
 * A hit is about to land. face: the defender's facing (unit). from: direction from the defender to
 * where the hit came from (any length; zero means "no direction", e.g. standing in lava, which
 * cannot be blocked). Records the outcome in g.blocked / g.parried.
 */
export function resolveGuard(g: GuardState, faceX: number, faceZ: number, fromX: number, fromZ: number): GuardResult {
  if (!g.holding) return 'hit'
  const len = Math.hypot(fromX, fromZ)
  if (len < 1e-6) return 'hit'
  const cos = (faceX * fromX + faceZ * fromZ) / len
  // combat-depth 15: a hit before the root takes hold starts the count again
  if (!g.rooted) g.stillT = 0
  if (cos < Math.cos(GUARD.blockHalfAngle) && !g.rooted) return 'hit'
  if (g.parryT > 0) {
    g.parried = true
    g.perfect = g.sincePress < g.perfectLen
    // a successful parry puts the window back
    g.mash = 0
    return 'parried'
  }
  g.blocked = true
  return 'blocked'
}

/** combat-depth 15: Earth's Stone Root (D3): holding block this long, not moving and not hit, roots you. */
export const ROOT = { time: 1.0, still: 0.3 } as const

/**
 * Step the Stone Root (Earth only; call after stepGuard). `speed`: how fast the fighter moves (m/s); anything over
 * ROOT.still counts as moving and ends it, as does letting go of block.
 */
export function stepRoot(g: GuardState, speed: number, dt: number): void {
  if (!g.holding || speed > ROOT.still) {
    g.stillT = 0
    g.rooted = false
    return
  }
  g.stillT += dt
  if (g.stillT >= ROOT.time) g.rooted = true
}
