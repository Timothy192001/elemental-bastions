// What Earth and Water / Ice moves leave on the field in a one-on-one (Tim 17 Dec: the arena fills up with the
// leftovers of the fight). Pure: no DOM, no three.js, no randomness (pass random numbers in).
//
// Three things stay, all only while the duel look is on (construct-look.ts; Trial and Duel):
//   - ground marks: cracks and craters, wet ground and frost, last `lingerK` times longer (laid fewer and longer,
//     so two big moves do not push the first one's marks out of the pool);
//   - rubble: rock pieces that came to rest, broken wall stumps, the stumps of spikes and Earth Wave slabs
//     (one static instanced rock mesh, `remains-pool.ts`);
//   - ice: crystals that stand a few seconds and then break down to low stubs (one static instanced crystal mesh).
// Nothing left behind has a collider, so anything left standing for long is low (fighters run over it); anything
// tall breaks down within `REMAINS.crystal.stand` seconds.

export type RemainsTier = 'low' | 'medium' | 'high'

export const REMAINS = {
  rubble: {
    /** instances per quality tier (the oldest slot is reused first) */
    cap: { low: 40, medium: 80, high: 120 } as Record<RemainsTier, number>,
    /** each piece lives its kind's life (construct-look.ts `remainsLife`) times 1 +- this */
    spread: 0.25,
    /** it sinks into the ground over its last `sink` s */
    sink: 2,
    /** a resting chunk this many metres across or more stays (smaller grit just goes) */
    minAcross: 0.25,
    /** pieces one event may leave */
    perEvent: 10,
    /** a broken wall block or a spike leaves a stump this tall (m) */
    stump: [0.4, 0.7] as const,
  },
  crystal: {
    cap: { low: 24, medium: 48, high: 72 } as Record<RemainsTier, number>,
    spread: 0.2,
    sink: 2,
    /** a crystal grows out of the ground in this long (s) */
    rise: 0.15,
    /** a tall crystal stands this long (s), then shatters down to a stub */
    stand: [6, 10] as const,
    /** a stub's height (m) */
    stub: [0.3, 0.9] as const,
    /** a tall crystal still standing shatters down to its stub at once when the camera comes this close (m,
     *  across the ground, past the crystal's own half-width): no crystal ever fills the screen as a pale slab */
    viewClear: 2,
    /** ...or when a fighter runs into it (nothing left behind has a collider: a body never passes through ice) */
    bodyClear: 0.45,
  },
  /** nothing taller than this (m) stays past its stand time: fighters run over what is left */
  low: 0.9,
  /** a rock remains mesh is this many times its scale across (rockGeometry(1): about 1 m each way of the middle, 0.85 m up and down) */
  rockAcross: 2,
  /** Earth Wave: one long crack every `markEvery` rows; Fissure: every `markEvery` steps; each `markLen` x the gap */
  markEvery: 2,
  markLen: 1.4,
} as const

/** Instances a pool of `kind` uses on `tier`. */
export function remainsCap(kind: 'rubble' | 'crystal', tier: RemainsTier): number {
  return REMAINS[kind].cap[tier]
}

/** A piece's life (s): its kind's life `base`, spread by `roll` 0..1. 0 stays 0 (no remains). */
export function lifeSpread(kind: 'rubble' | 'crystal', base: number, roll: number): number {
  if (!(base > 0)) return 0
  const s = REMAINS[kind].spread
  return base * (1 - s + 2 * s * Math.max(0, Math.min(1, roll)))
}

/**
 * A piece's size share `age` s after it was laid, living `life` s: growing up out of the ground over `rise` s
 * (0 = there at once), full, then sinking away over the last `sink` s. 0 before and after.
 */
export function remainsScale(age: number, life: number, sink: number, rise = 0): number {
  if (age < 0 || age >= life) return 0
  const up = rise > 0 ? Math.min(1, age / rise) : 1
  const down = Math.min(1, (life - age) / Math.max(1e-6, Math.min(sink, life)))
  return Math.min(up, down)
}

/** How tall (m) a crystal stands `age` s after it rose: `tall` until `stand`, then its `stub` (never above it). */
export function crystalHeight(age: number, stand: number, tall: number, stub: number): number {
  if (age < 0) return 0
  return age < stand ? tall : Math.min(tall, stub)
}

/** A crystal's stand time (s) from `roll` 0..1; a crystal already low (at or under `REMAINS.low`) never breaks. */
export function standTime(tall: number, roll: number): number {
  if (tall <= REMAINS.low) return 0
  const [a, b] = REMAINS.crystal.stand
  return a + (b - a) * Math.max(0, Math.min(1, roll))
}

/** A value in [lo, hi] from `roll` 0..1. */
export function within(range: readonly [number, number], roll: number): number {
  const u = Math.max(0, Math.min(1, roll))
  return range[0] * (1 - u) + range[1] * u
}

/** Does a resting chunk of scale `size` stay (the look on, big enough, and the event still has pieces to leave)? */
export function chunkStays(size: number, left: number, on: boolean): boolean {
  return on && left > 0 && size * REMAINS.rockAcross >= REMAINS.rubble.minAcross
}

/** Is row / step `i` (1, 2, 3 ...) one that lays a long mark? (every `REMAINS.markEvery`-th) */
export function marksRow(i: number): boolean {
  return i % REMAINS.markEvery === 0
}

/** A ground mark's fade with its life stretched `k` times: `alpha` reads age / k. */
export function lingerAlpha(age: number, k: number, alpha: (age: number) => number): number {
  return alpha(k > 0 ? age / k : age)
}

/**
 * The stand of a spike or slab stretched `k` times: the rise and the sink keep their times and only the hold
 * grows, so a spike that stands longer still bursts up and sinks as fast as before.
 */
export function holdFor(hold: number, rise: number, sink: number, k: number): number {
  if (!(k > 1)) return hold
  return (rise + hold + sink) * k - rise - sink
}

/**
 * Does a tall crystal standing at (dx, dz) from a point (the camera, a fighter), `halfWide` m across its own
 * middle, break now? True inside `clear` m of its side, measured across the ground.
 */
export function breaksNear(dx: number, dz: number, halfWide: number, clear: number): boolean {
  const reach = clear + Math.max(0, halfWide)
  return dx * dx + dz * dz <= reach * reach
}
