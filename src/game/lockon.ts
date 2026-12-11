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
