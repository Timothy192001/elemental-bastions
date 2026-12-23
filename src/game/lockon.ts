// Look plan Step 37: lock-on and the auto fight stance. Pure: game.ts passes the foes round the player and the
// camera's yaw; nothing here knows about Three or the DOM.
import { wrapAngle } from './smooth.ts'

export const LOCK = {
  /** pick: foes within `range` m and `cone` rad of where the camera looks; score = angle off centre + distance share */
  range: 18,
  cone: 1.1,
  distW: 0.6,
  /** drop: dead, farther than `drop` m, or out of sight (behind a wall) for `hidden` s */
  drop: 24,
  hidden: 1.5,
  /** auto fight stance: on when a foe is within `in` m and you are fighting (attacking or hit within `fightFor` s);
   *  off `linger` s after the last foe leaves `out` m */
  in: 6,
  out: 8,
  fightFor: 1.5,
  linger: 2,
}

export type StanceMode = 'auto' | 'manual' | 'off'
export const STANCE_MODES: readonly StanceMode[] = ['auto', 'manual', 'off']

export function normalizeStance(v: unknown): StanceMode {
  return v === 'manual' || v === 'off' ? v : 'auto'
}

export interface LockFoe {
  id: number
  x: number
  z: number
  alive: boolean
  /** true while something blocks the line of sight */
  hidden: boolean
}

/** Angle of a foe off the camera's forward (rad, + = right of centre; camera forward is (sin yaw, cos yaw)). */
export function offCentre(px: number, pz: number, yaw: number, x: number, z: number): number {
  // screen right is (-cos yaw, sin yaw): a foe to the right has a negative atan2 difference
  return -wrapAngle(Math.atan2(x - px, z - pz) - yaw)
}

/** The foe to lock on to: in range, in front, nearest the centre of the screen (weighted by distance); -1 = none. */
export function pickTarget(foes: readonly LockFoe[], px: number, pz: number, yaw: number): number {
  let best = -1
  let bestScore = Infinity
  for (const f of foes) {
    if (!f.alive || f.hidden) continue
    const d = Math.hypot(f.x - px, f.z - pz)
    if (d > LOCK.range) continue
    const off = Math.abs(offCentre(px, pz, yaw, f.x, f.z))
    if (off > LOCK.cone) continue
    const score = off + (d / LOCK.range) * LOCK.distW
    if (score < bestScore) {
      bestScore = score
      best = f.id
    }
  }
  return best
}

/** The next foe to the left (dir -1) or right (1) of the current target on screen; the current one if none. */
export function switchTarget(foes: readonly LockFoe[], current: number, dir: -1 | 1, px: number, pz: number, yaw: number): number {
  const cur = foes.find((f) => f.id === current)
  const base = cur ? offCentre(px, pz, yaw, cur.x, cur.z) : 0
  let best = current
  let bestGap = Infinity
  for (const f of foes) {
    if (f.id === current || !f.alive || f.hidden) continue
    if (Math.hypot(f.x - px, f.z - pz) > LOCK.range) continue
    const gap = (offCentre(px, pz, yaw, f.x, f.z) - base) * dir
    if (gap > 1e-3 && gap < bestGap) {
      bestGap = gap
      best = f.id
    }
  }
  return best
}

/** Steps the hidden timer; true when the lock should drop. */
export function shouldDrop(foe: LockFoe | undefined, px: number, pz: number, hiddenT: number): boolean {
  if (!foe || !foe.alive) return true
  if (Math.hypot(foe.x - px, foe.z - pz) > LOCK.drop) return true
  return hiddenT >= LOCK.hidden
}

export interface StanceState {
  on: boolean
  /** seconds since the last foe was within `out` m */
  away: number
}

export function newStance(): StanceState {
  return { on: false, away: Infinity }
}

/**
 * Auto fight stance: `nearest` = distance to the nearest live foe (Infinity = none), `fighting` = you attacked or
 * were hit within `LOCK.fightFor` s. Manual: on only while `held` (the lock is on); Off: never.
 */
export function stepStance(s: StanceState, mode: StanceMode, nearest: number, fighting: boolean, held: boolean, dt: number): void {
  if (mode === 'off') {
    s.on = false
    return
  }
  if (mode === 'manual') {
    s.on = held
    return
  }
  s.away = nearest <= LOCK.out ? 0 : s.away + dt
  if (!s.on && nearest <= LOCK.in && fighting) s.on = true
  else if (s.on && s.away >= LOCK.linger) s.on = false
  if (held) s.on = true
}

/**
 * Look plan Step 38: moving in the fight stance. The body faces the target; the legs turn toward where it
 * goes (up to `hipMax` either way, so the feet step the way they move and do not skate); past `backFrom`
 * the legs face forward again and the run plays backward (a backpedal). Circle-strafing holds the distance
 * the strafe began at (`hold` pulls back to it each second; `radialDead` is how much in / out push still
 * counts as a strafe). `speed` slows moving in the stance.
 */
export const STRAFE = { backFrom: 1.95, hipMax: 1.75, ease: 10, hold: 3, radialDead: 0.3, speed: 0.85, minSpeed: 0.6 }


/** Legs for a move `rel` radians off the facing (+ = to the left as seen from above, same sign as yaw). */
export function strafeLegs(rel: number): { hip: number; back: boolean } {
  const r = wrapAngle(rel)
  if (Math.abs(r) > STRAFE.backFrom) return { hip: wrapAngle(r - Math.PI), back: true }
  return { hip: Math.max(-STRAFE.hipMax, Math.min(STRAFE.hipMax, r)), back: false }
}

/**
 * The wanted velocity `(wx, wz)` round a target at `(tx, tz)`, for a fighter at `(px, pz)`. A mostly
 * sideways push circles at the held distance `hold` (<= 0: take the current one); a push in or out
 * moves in or out and ends the hold (`hold` -1). The speed asked for is kept.
 */
export function orbitWant(px: number, pz: number, tx: number, tz: number, wx: number, wz: number, hold: number, dt: number): { x: number; z: number; hold: number } {
  const m = Math.hypot(wx, wz)
  const r = Math.hypot(px - tx, pz - tz)
  if (m < 1e-6 || r < 0.5) return { x: wx, z: wz, hold: -1 }
  const ux = (px - tx) / r
  const uz = (pz - tz) / r
  const ri = wx * ux + wz * uz
  if (Math.abs(ri) > STRAFE.radialDead * m) return { x: wx, z: wz, hold: -1 }
  const h = hold > 0 ? hold : r
  let txv = wx - ri * ux
  let tzv = wz - ri * uz
  const t = Math.hypot(txv, tzv) || 1
  txv = (txv / t) * m
  tzv = (tzv / t) * m
  // the hold's spring, less the outward drift of stepping along a straight tangent
  // (a step of v·dt along the tangent moves out by (v·dt)² / 2r: that much a second, as a speed)
  const drift = (m * m * dt) / (2 * r)
  const c = Math.max(-m * 0.5, Math.min(m * 0.5, (h - r) * STRAFE.hold - drift))
  return { x: txv + ux * c, z: tzv + uz * c, hold: h }
}

/**
 * Look plan Step 41: stepping in to a strike. A punch or kick at a locked or nearby foe `from`-`to` m away
 * slides the striker in, along the ground, to `close` of its reach (at most `max` m), over `time` s of the
 * wind-up (never past the moment the hit lands). Bots step in by their skill (`bot`); `cone` is how far off
 * the facing an unlocked foe may be.
 */
export const STEP_IN = { from: 1.5, to: 4, max: 2.5, close: 0.8, time: 0.16, cone: 1.05, bot: { recruit: 0.5, samurai: 0.8, shogun: 1, master: 1 } }

/** Metres to step in toward a foe `dist` m away for a hit of reach `reach` (0 = no step). */
export function stepInDistance(dist: number, reach: number, share = 1): number {
  if (dist < STEP_IN.from || dist > STEP_IN.to) return 0
  return Math.max(0, Math.min(STEP_IN.max, dist - reach * STEP_IN.close)) * Math.max(0, Math.min(1, share))
}

/** Seconds the step-in takes: `STEP_IN.time`, but done before the hit lands (`hitAt` s after the start). */
export function stepInTime(hitAt: number): number {
  return Math.max(0.05, Math.min(STEP_IN.time, hitAt * 0.85))
}

/** Look plan Step 49: in the fight stance a dodge goes by the stick relative to the target: forward is toward it,
 *  right is its right-hand side as you face it. Returns a unit direction, or null with the stick at rest (the
 *  dodge then goes straight back from the target, as move.ts does without a stick). */
export function stanceDodgeDir(px: number, pz: number, tx: number, tz: number, forward: number, strafe: number): [number, number] | null {
  const m = Math.hypot(forward, strafe)
  if (m < 0.2) return null
  const d = Math.hypot(tx - px, tz - pz) || 1
  const fx = (tx - px) / d
  const fz = (tz - pz) / d
  // right of a facing (fx, fz) is (-fz, fx), as for the camera (see minimap.ts)
  const x = fx * forward + -fz * strafe
  const z = fz * forward + fx * strafe
  const n = Math.hypot(x, z) || 1
  return [x / n, z / n]
}
