// Where the element goes round an awakened body: every number, no three.js. The game's own `auraLevel` (awaken.ts) says how strong
// it is: it swells in, breathes, flares with each blow and flickers before the end.

/** awakened bodies drawn at once: as many as the game itself draws */
export const BODIES = 4

export const LOOK = {
  /** m/s at which what is round a body trails most, and how far behind its top hangs then (m) */
  lean: { full: 6, most: 0.42, settle: 9 },
  /** Tide: strands of running water winding up round the body */
  water: { strands: 4, foot: 0.1, top: 1.7, around: 0.6, thick: 0.085, turns: 1.05, speed: 2.4, foam: 0.5 },
  /** Stone: broken rock held off the ground */
  rock: { pieces: 12, near: 0.74, far: 1.12, low: 0.2, high: 1.65, small: 0.06, large: 0.2, turn: 0.55 },
  /** Gale: streaks of wind, each rising round the body and gone before it is a ring */
  wind: { streaks: 9, life: 1.15, around: 0.66, wide: 0.13, turns: 0.62 },
  /** Flame: only behind the body, seen from the camera; so are the flames that come loose of it. `loose`: their size, of
   *  the game's; `along`: how much of the body's speed they keep; `lean`: how much of `lean` above they take */
  fire: { around: 0.6, high: 2.4, loose: 0.75, along: 0.85, lean: 0.5 },
  /** what lies on the ground round the feet (m across) */
  ground: 3,
} as const

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

/** How far something a share `h` (0 the feet, 1 the top) up hangs back, for a body at `speed` along one axis. */
export const hangs = (speed: number, h: number): number => {
  const s = speed / LOOK.lean.full
  return -(s < -1 ? -1 : s > 1 ? 1 : s) * LOOK.lean.most * h * h
}

/** Numbers of one stone: turn at the start, share of the way out, height, size, own spin, bob. Told by its place alone, so a
 *  rematch looks the same and nothing is drawn from the game's dice. */
export const STONE = 6
export const stones = ((): Float32Array => {
  const n = LOOK.rock.pieces
  const out = new Float32Array(n * STONE)
  const R = LOOK.rock
  for (let i = 0; i < n; i++) {
    // (golden steps: never two beside each other at one height)
    const a = (i * 0.618034) % 1
    const b = (i * 0.754878 + 0.31) % 1
    const c = (i * 0.569840 + 0.17) % 1
    out[i * STONE] = a * Math.PI * 2
    out[i * STONE + 1] = b
    out[i * STONE + 2] = R.low + (R.high - R.low) * ((i + 0.5) / n)
    // the heavy ones hang low; by the shoulders and the face there is only grit
    out[i * STONE + 3] = R.small + (R.large - R.small) * (1 - (i + 0.5) / n) * (0.55 + 0.45 * c)
    out[i * STONE + 4] = 0.5 + c * 1.1
    out[i * STONE + 5] = b * 6.283
  }
  return out
})()

/** A small dice of the feature's own (mulberry32): it takes nothing from the game's. */
export function dice(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
