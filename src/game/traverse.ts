// Look plan Steps 42-43: getting over things. Pure: game.ts passes the player's place, heading and speed, the low
// obstacles near it and a test for whether a spot is blocked; nothing here knows about Three or the DOM.

/**
 * Vaulting (Step 42). Running (at least `minSpeed` m/s) into something `minH`-`maxH` m tall and at most
 * `maxDepth` m deep, whose near side is within `ahead` m, carries you over it without stopping: `time` s from
 * take-off to landing, `clear` m past its far side, the body `lift` m above its top at the highest point. `side`
 * is how far off your line an obstacle may sit and still be in the way. Air vaults lighter (`air`).
 */
export const VAULT = {
  minH: 0.4,
  maxH: 1.1,
  maxDepth: 1.2,
  ahead: 0.9,
  minSpeed: 3,
  side: 0.25,
  clear: 0.55,
  time: 0.42,
  lift: 0.28,
  air: { time: 0.36, lift: 0.45 },
}

export interface LowObstacle {
  x: number
  z: number
  r: number
  /** height of its top above the ground (m) */
  h: number
}

export interface VaultPlan {
  /** where you land */
  toX: number
  toZ: number
  /** how far that is from where you start (m) */
  dist: number
  /** the obstacle's top (m above the ground) */
  top: number
}

/**
 * A vault over the nearest low obstacle in your way, or null. `(dx, dz)` is where you are heading (need not be
 * unit), `radius` your body's, `blocked(x, z)` true where you cannot land (a wall, a tree, another obstacle).
 */
export function findVault(
  x: number,
  z: number,
  dx: number,
  dz: number,
  speed: number,
  radius: number,
  lows: readonly LowObstacle[],
  blocked: (x: number, z: number) => boolean,
): VaultPlan | null {
  if (speed < VAULT.minSpeed) return null
  const m = Math.hypot(dx, dz)
  if (m < 1e-6) return null
  const ux = dx / m
  const uz = dz / m
  let best: LowObstacle | null = null
  let bestT = Infinity
  for (const o of lows) {
    if (o.h < VAULT.minH || o.h > VAULT.maxH || o.r * 2 > VAULT.maxDepth) continue
    const ox = o.x - x
    const oz = o.z - z
    const t = ox * ux + oz * uz
    if (t <= 0) continue
    const off = Math.abs(ox * uz - oz * ux)
    if (off > o.r + VAULT.side) continue
    const near = t - o.r - radius
    if (near > VAULT.ahead) continue
    if (t < bestT) {
      bestT = t
      best = o
    }
  }
  if (!best) return null
  // land past its far side; a taller neighbour on the line or a blocked landing stops the vault
  const dist = bestT + best.r + radius + VAULT.clear
  const toX = x + ux * dist
  const toZ = z + uz * dist
  if (blocked(toX, toZ)) return null
  for (const o of lows) {
    if (o === best) continue
    if (Math.hypot(o.x - toX, o.z - toZ) < o.r + radius) return null
  }
  return { toX, toZ, dist, top: best.h }
}

/** Height above the ground `share` (0..1) of the way through a vault over a top `top` m high. */
export function vaultHeight(share: number, top: number, lift = VAULT.lift): number {
  const s = Math.max(0, Math.min(1, share))
  return 4 * s * (1 - s) * (top + lift)
}
