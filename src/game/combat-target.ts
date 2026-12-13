// Combat depth Step 3: who the player's combat moves are aimed at. Pure: game.ts passes the foes round the player,
// the player's place and the camera's yaw (and, once look-and-move's lock-on (`lockon.ts`) is on this branch, the
// locked foe's id). One function, so swapping in the lock-on later is one line in game.ts.
//
// Without a lock: the foe nearest the centre of the screen within `TARGET.range` m and `TARGET.cone` rad of where
// the camera looks (the same front test as sim.ts `inMeleeArc`), scored by angle off centre plus a distance share.

export const TARGET = {
  /** metres: farther foes are never the combat target (lock-on keeps its own 18 m) */
  range: 8,
  /** radians either side of the camera's forward */
  cone: 1.0,
  /** how much distance counts against angle: score = |angle| + (d / range) * distW */
  distW: 0.5,
}

export interface TargetFoe {
  id: number
  x: number
  z: number
  alive: boolean
}

/** Angle of a point off the camera's forward (rad, 0 = dead ahead; camera forward is (sin yaw, cos yaw)). */
export function angleOff(px: number, pz: number, yaw: number, x: number, z: number): number {
  const a = Math.atan2(x - px, z - pz) - yaw
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/**
 * The combat target's id, or -1. `locked`: the lock-on target's id (-1 or undefined = no lock); a live locked foe
 * always wins, wherever it is.
 */
export function combatTarget(foes: readonly TargetFoe[], px: number, pz: number, camYaw: number, locked = -1): number {
  if (locked >= 0) {
    const f = foes.find((o) => o.id === locked)
    if (f && f.alive) return f.id
  }
  let best = -1
  let bestScore = Infinity
  for (const f of foes) {
    if (!f.alive) continue
    const d = Math.hypot(f.x - px, f.z - pz)
    if (d > TARGET.range) continue
    const off = Math.abs(angleOff(px, pz, camYaw, f.x, f.z))
    if (off > TARGET.cone) continue
    const score = off + (d / TARGET.range) * TARGET.distW
    if (score < bestScore) {
      bestScore = score
      best = f.id
    }
  }
  return best
}
