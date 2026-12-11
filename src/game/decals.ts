// Look plan Step 63: the rules every ground mark follows (scorch, wet, crack, crater: `ground-decals.ts`;
// footprints and drag marks: `ground-marks.ts`). Pure: no three.js.
//   - a cap per quality tier (a share of each pool; the oldest mark is reused first);
//   - a mark lies flat on the ground: on a bumpy or bending spot it shrinks until the ground under it stays
//     within `float` m of its plane (or it is not laid), so no corner floats in the air or sinks out of sight;
//   - a mark never reaches under a wall (it shrinks to the clear space round its middle), so it cannot show
//     on the far side of a thin wall or poke out of a tower's foot.

export type DecalTier = 'low' | 'medium' | 'high'

export const DECALS = {
  /** share of each pool used per tier */
  share: { low: 0.5, medium: 0.75, high: 1 } as Record<DecalTier, number>,
  /** never fewer than this many slots */
  least: 4,
  /** the most the ground may leave the mark's plane (m) */
  float: 0.1,
  /** shrink by this much a try, at most `tries` times */
  shrink: 0.72,
  tries: 4,
  /** marks smaller than this are not laid (m) */
  minSize: 0.35,
  /** the slope is read this far either side of the middle (m; as `ground-decals.ts` tilts the quad) */
  slopeStep: 0.8,
}

/** How many of a pool of `max` marks are used on `tier`. */
export function decalCap(max: number, tier: DecalTier): number {
  return Math.min(max, Math.max(DECALS.least, Math.round(max * DECALS.share[tier])))
}

/** The next slot to use (oldest first) within the tier's cap. */
export function nextSlot(cursor: number, cap: number): number {
  return cap > 0 ? (cursor + 1) % cap : 0
}

/**
 * The size a mark `size` m across (and `len` m long) at (x, z) may be laid at, or 0 to leave it out.
 * `ground(x, z)` is the drawn ground's height; `clear(x, z)` the distance from (x, z) to the nearest wall or
 * other solid (Infinity when none). Returns the share of the wanted size (1 = as asked).
 */
export function fitDecal(
  x: number, z: number, size: number, len: number,
  ground: (x: number, z: number) => number, clear: (x: number, z: number) => number,
): number {
  const e = DECALS.slopeStep
  const h = ground(x, z)
  const sx = (ground(x + e, z) - ground(x - e, z)) / (2 * e)
  const sz = (ground(x, z + e) - ground(x, z - e)) / (2 * e)
  let k = 1
  // keep its middle out of walls: half the longer side within the clear space
  const room = clear(x, z)
  const half = Math.max(size, len) / 2
  if (room < half) k = Math.max(0, room / half)
  for (let t = 0; t < DECALS.tries; t++) {
    const hx = (size * k) / 2
    const hz = (len * k) / 2
    const r = Math.max(hx, hz)
    let worst = 0
    // corners and edge middles (the quad turns with its yaw: test round the circle it can sweep)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const dx = Math.cos(a) * r
      const dz = Math.sin(a) * r
      const off = Math.abs(ground(x + dx, z + dz) - (h + sx * dx + sz * dz))
      if (off > worst) worst = off
    }
    if (worst <= DECALS.float) break
    k *= DECALS.shrink
  }
  return Math.max(size, len) * k < DECALS.minSize ? 0 : k
}
