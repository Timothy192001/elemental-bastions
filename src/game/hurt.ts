// Getting hit (MASTER_PLAN 8.4): how heavy a hit is, the stagger a big hit causes (a short stop with a
// stumble), and the player's damage graphics: the red edge flash, an arc on the side the hit came from,
// the health bar's "chunk lost" piece, and the low-health heartbeat. Pure: no DOM, no three.js.
//
// How other games do it: Souls games give each hit a weight that picks the reaction (flinch, stagger,
// knockdown); fighting games keep a lost-health chunk on the bar for a moment; shooters show a red arc
// toward the attacker and drain colour from the world at low health. Hit-stop (the freeze on contact)
// already lives in feel.ts.

export type HurtTier = 'light' | 'heavy'

export const HURT = {
  // A hit's weight, 0..1 and over: the share of the victim's max health it took (from `share0`, 0, to
  // `share1`, 1), or its knockback (from `knock0` to `knock1`), whichever is bigger. A finisher adds `finisher`.
  // Measured in fights: an ordinary punch takes 10-16% of a captain's health (light), a finisher 20-50%.
  weight: { share0: 0.12, share1: 0.22, knock0: 18, knock1: 28, finisher: 0.6 },
  // At weight `heavy` or more a hit staggers: the victim cannot move or attack for `time` s (longer for
  // heavier hits, up to `maxTime`), then cannot be staggered again for `guard` s (no stun-locks).
  stagger: { heavy: 1, time: 0.8, maxTime: 1.05, guard: 1.6 },
  // The red edge flash (0..1 opacity): a light hit, a heavy one, how fast it fades (per s).
  flash: { light: 0.42, heavy: 0.9, fade: 1.6 },
  // The arc on the side of the screen the hit came from: how long it shows (s), how many at once.
  arc: { life: 0.9, max: 4, light: 0.55, heavy: 1 },
  // The health bar: the lost chunk waits `wait` s, then drains `drain` of the bar per s. A heavy hit shakes
  // the bar for `shake` s.
  chip: { wait: 0.55, drain: 0.55, shake: 0.35 },
  // Low health: starts at `start` of max health, full at `full`; the heartbeat beats every `slow` s at the
  // start and `fast` s when nearly dead; the world loses up to `desat` of its colour.
  low: { start: 0.35, full: 0.1, slow: 1.05, fast: 0.62, desat: 0.7, edge: 0.95 },
} as const

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** How heavy a hit is: 0 for a scratch, 1 at the stagger line, above 1 for bigger hits. */
export function hitWeight(damage: number, maxHp: number, knock: number, finisher = false): number {
  const w = HURT.weight
  const share = maxHp > 0 ? damage / maxHp : 0
  const byShare = (share - w.share0) / (w.share1 - w.share0)
  const byKnock = (knock - w.knock0) / (w.knock1 - w.knock0)
  return Math.max(0, byShare, byKnock) + (finisher ? w.finisher : 0)
}

export function hurtTier(weight: number): HurtTier {
  return weight >= HURT.stagger.heavy ? 'heavy' : 'light'
}

/** Whether a hit of this weight staggers a victim last staggered `since` s ago (and not knocked down). */
export function staggers(weight: number, since: number, knockedDown: boolean): boolean {
  return !knockedDown && weight >= HURT.stagger.heavy && since >= HURT.stagger.time + HURT.stagger.guard
}

/** How long the stagger stops the victim: `time` at the stagger line, up to `maxTime` for twice as heavy. */
export function staggerTime(weight: number): number {
  const s = HURT.stagger
  return s.time + (s.maxTime - s.time) * clamp01(weight - s.heavy)
}

/** The red edge flash for a new hit (never lower than what is still showing). */
export function flashFor(tier: HurtTier, showing: number): number {
  return Math.max(showing, tier === 'heavy' ? HURT.flash.heavy : HURT.flash.light)
}

/**
 * Where on the screen the hit came from, as an angle in degrees clockwise from straight up (0 = in
 * front of the camera, 90 = from the right, 180 = from behind). The camera looks along (sin yaw, cos yaw);
 * (toX, toZ) points from the player to the hit's source.
 */
export function arcAngle(camYaw: number, toX: number, toZ: number): number {
  const fx = Math.sin(camYaw)
  const fz = Math.cos(camYaw)
  // screen right is (-cos yaw, sin yaw)
  const rx = -fz
  const rz = fx
  const ahead = toX * fx + toZ * fz
  const right = toX * rx + toZ * rz
  const deg = (Math.atan2(right, ahead) * 180) / Math.PI
  return (deg + 360) % 360
}

/** The arc's opacity `t` s after the hit: snaps in, holds, fades out. */
export function arcAlpha(t: number, strength: number): number {
  const life = HURT.arc.life
  if (t < 0 || t >= life) return 0
  const fadeIn = Math.min(1, t / 0.06)
  const fadeOut = Math.min(1, (life - t) / (life * 0.6))
  return strength * fadeIn * fadeOut
}

/**
 * The lost-health chunk on the bar (both as a share of max health): it waits, then drains down to the
 * health, and is never below it. Returns the new chunk.
 */
export function stepChip(chip: number, hp: number, sinceHit: number, dt: number): number {
  if (chip <= hp) return hp
  if (sinceHit < HURT.chip.wait) return chip
  return Math.max(hp, chip - HURT.chip.drain * dt)
}

/** How hurt the player looks, 0 (fine) to 1 (nearly dead), from the health share. */
export function lowLevel(hpShare: number): number {
  const l = HURT.low
  if (hpShare <= 0) return 0
  return clamp01((l.start - hpShare) / (l.start - l.full))
}

/** Seconds between heartbeats at this low-health level. */
export function beatPeriod(level: number): number {
  return HURT.low.slow + (HURT.low.fast - HURT.low.slow) * clamp01(level)
}

/** The heartbeat pulse (0..1) at phase `p` (0..1 through one beat): a strong beat, then a softer one. */
export function heartbeat(p: number): number {
  const u = p - Math.floor(p)
  const bump = (c: number, w: number) => Math.exp(-(((u - c) / w) ** 2))
  return Math.min(1, bump(0.08, 0.06) + 0.6 * bump(0.28, 0.06))
}
