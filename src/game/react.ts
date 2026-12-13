// Hit reactions and finishers (MASTER_PLAN 6.6): which way a hit came from (front, back, left, right)
// and how the body flinches from it, knockdowns with a get-up, the attacker's recoil off a block, and the
// slow-motion close-up on the match-winning blow. Pure: no DOM, no three.js. captain.ts poses it;
// game.ts says when.

export type HitSide = 'front' | 'back' | 'left' | 'right'

export const REACT = {
  // the flinch: how far the body tips away from the hit (radians) and how long the spring takes to settle
  flinch: { lean: 0.32, side: 0.26, twist: 0.22, time: 0.45 },
  // a knockdown: a hit with knockback at least `knock` (not blocked) puts a captain on the ground. It
  // falls for `fall` s, lies `lie` s, gets up over `rise` s, then cannot be knocked down again for
  // `guard` s (so nobody is juggled on the floor).
  down: { knock: 22, fall: 0.45, lie: 0.35, rise: 0.7, guard: 1.5 },
  // a blocked sword hit bounces the attacker's blade back: they stagger for `stun` s and lean back
  recoil: { stun: 0.16, lean: 0.22 },
  // the match-winning blow: time runs at `scale` for `time` real seconds while the camera closes in
  finish: { scale: 0.25, time: 1.1, ease: 0.2, dist: 3.6, height: 1.5 },
} as const

/** Which side of the victim (facing `yaw`, 0 = +z) the hit came from, given the direction to its source. */
export function hitSide(yaw: number, toX: number, toZ: number): HitSide {
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const d = Math.hypot(toX, toZ)
  if (d < 1e-6) return 'front'
  const ahead = (toX * fx + toZ * fz) / d
  // the body's left is (cos yaw, -sin yaw) for a body facing (sin yaw, cos yaw) (+x left at yaw 0)
  const left = (toX * fz - toZ * fx) / d
  if (ahead >= 0.5) return 'front'
  if (ahead <= -0.5) return 'back'
  return left > 0 ? 'left' : 'right'
}

/**
 * The flinch `t` s after a hit from `side`, as body tilts (radians): pitch (+ leans forward), roll (+ tips
 * the head toward the body's right) and twist (+ turns toward the left). Snaps in, then settles.
 */
export function flinch(side: HitSide, t: number, k = 1): { pitch: number; roll: number; twist: number } {
  const f = REACT.flinch
  if (t < 0 || t >= f.time) return { pitch: 0, roll: 0, twist: 0 }
  const u = t / f.time
  // fast rise over the first 15%, then a damped settle
  const env = Math.min(1, u / 0.15) * Math.exp(-4 * Math.max(0, u - 0.15)) * (1 - u)
  const a = env * k
  switch (side) {
    case 'front':
      return { pitch: -f.lean * a, roll: 0, twist: 0 }
    case 'back':
      return { pitch: f.lean * a, roll: 0, twist: 0 }
    case 'left':
      return { pitch: -f.lean * 0.3 * a, roll: f.side * a, twist: -f.twist * a }
    case 'right':
      return { pitch: -f.lean * 0.3 * a, roll: -f.side * a, twist: f.twist * a }
  }
}

/** Whether a hit knocks the victim down: hard enough, not blocked, and not still getting over the last one. */
export function knocksDown(knock: number, blocked: boolean, sinceDown: number): boolean {
  const d = REACT.down
  return !blocked && knock >= d.knock && sinceDown >= d.fall + d.lie + d.rise + d.guard
}

export type DownPhase = 'fall' | 'lie' | 'rise' | 'up'

/** Where a knocked-down fighter is, `t` s after the hit. */
export function downPhase(t: number): DownPhase {
  const d = REACT.down
  if (t < 0) return 'up'
  if (t < d.fall) return 'fall'
  if (t < d.fall + d.lie) return 'lie'
  if (t < d.fall + d.lie + d.rise) return 'rise'
  return 'up'
}

/** Seconds a knockdown keeps the fighter from moving or attacking. */
export function downTime(): number {
  const d = REACT.down
  return d.fall + d.lie + d.rise
}

/** The time scale during the finishing slow-motion, `t` real seconds in (eases back to 1 at the end). */
export function finishScale(t: number, reduceMotion: boolean): number {
  const f = REACT.finish
  if (reduceMotion || t < 0 || t >= f.time) return 1
  const out = Math.min(1, (f.time - t) / f.ease)
  return f.scale + (1 - f.scale) * (1 - out)
}

/** How far the camera has moved in for the close-up (0..1), `t` real seconds in. */
export function finishBlend(t: number, reduceMotion: boolean): number {
  const f = REACT.finish
  if (reduceMotion || t <= 0 || t >= f.time) return 0
  const u = Math.min(1, t / f.ease, (f.time - t) / f.ease)
  return u * u * (3 - 2 * u)
}

/** How far a soldier figure has tipped over (radians), `t` s into a knockdown: down, lying, back up. */
export function downTilt(t: number, flat = 1.25): number {
  const d = REACT.down
  if (t < 0) return 0
  if (t < d.fall) {
    const u = t / d.fall
    return flat * u * u
  }
  if (t < d.fall + d.lie) return flat
  const u = Math.min(1, (t - d.fall - d.lie) / d.rise)
  return flat * (1 - u * u * (3 - 2 * u))
}

/** Look plan Step 26.1: a big hit squashes the body for a moment (height down, width out, volume about the same)
 *  and puffs dust or the attacker's element from the hit point. Only hits of at least `minWeight` (hurt.ts
 *  `hitWeight`); never with Reduce Motion. `puff` is particles per hit, `shade` the dust's grey. */
export const HIT_SQUASH = { minWeight: 0.35, amount: 0.09, time: 0.16, puff: 6, shade: 0.55 }

/** How much the body is squashed `t` s after a hit of `weight` (0 = not at all, up to `HIT_SQUASH.amount`). */
export function squashAt(t: number, weight: number, reduceMotion: boolean): number {
  if (reduceMotion || weight < HIT_SQUASH.minWeight || t < 0 || t >= HIT_SQUASH.time) return 0
  return HIT_SQUASH.amount * Math.min(1, weight) * Math.sin((Math.PI * t) / HIT_SQUASH.time)
}

/** The scale a squash gives: [width, height] (width grows by half the height lost). */
export function squashScale(s: number): [number, number] {
  return [1 + s * 0.5, 1 - s]
}
