// How a stroke of lightning runs (pure): midpoint displacement, so it is crooked at every scale, with side branches that
// leave it at a slant, are thinner, and branch again. `arc-visuals.ts` draws the strands. Seeded: the same seed is the
// same stroke, so one stroke can stand for a few frames and then jump to the next.

export const ARC = {
  /** how far the middle of a stretch strays, as a share of its length, and how much of that each finer halving keeps */
  stray: 0.13,
  keep: 0.58,
  /** a stroke never strays further than this (m) in one go */
  most: 1.5,
  /** how long the shortest straight piece may be (m), and the most halvings */
  piece: 0.22,
  halvings: 6,
  /** a branch leaves between these shares of the way along, this much of what is left long, at this slant */
  branch: { from: 0.12, to: 0.82, short: 0.22, long: 0.55, slant: 0.75, thick: 0.45 },
  /** seconds one shape stands before it jumps to the next: the main stroke, and the small arcs round it */
  stand: 0.066,
  micro: 0.034,
} as const

/** One crooked line: x y z a point; half thickness of its core at either end (m); 0 the stroke itself, 1 a branch, 2 a twig. */
export interface Strand {
  pts: number[]
  w0: number
  w1: number
  order: number
}

export function arcRandom(seed: number): () => number {
  let a = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** How often a stretch of `len` m is halved. */
export function halvings(len: number): number {
  return Math.max(1, Math.min(ARC.halvings, Math.ceil(Math.log2(Math.max(1e-3, len) / ARC.piece))))
}

/** A crooked line from a to b; both ends are kept exactly. */
export function arcPath(rnd: () => number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, stray = 1): number[] {
  const len = Math.hypot(bx - ax, by - ay, bz - az)
  let pts = [ax, ay, az, bx, by, bz]
  let off = Math.min(ARC.most, len * ARC.stray) * stray
  for (let h = halvings(len); h > 0; h--) {
    const next: number[] = []
    for (let i = 0; i + 5 < pts.length; i += 3) {
      next.push(pts[i], pts[i + 1], pts[i + 2])
      next.push(
        (pts[i] + pts[i + 3]) / 2 + (rnd() * 2 - 1) * off,
        (pts[i + 1] + pts[i + 4]) / 2 + (rnd() * 2 - 1) * off,
        (pts[i + 2] + pts[i + 5]) / 2 + (rnd() * 2 - 1) * off,
      )
    }
    next.push(bx, by, bz)
    pts = next
    off *= ARC.keep
  }
  return pts
}

/** A whole stroke: the line itself, `branches` side branches, and now and then a twig on one of those. */
export function arcStrands(
  seed: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number, branches: number, stray = 1,
): Strand[] {
  const rnd = arcRandom(seed)
  const out: Strand[] = [{ pts: arcPath(rnd, ax, ay, az, bx, by, bz, stray), w0: thick, w1: thick * 0.7, order: 0 }]
  const B = ARC.branch
  const grow = (from: Strand, u: number, tx: number, ty: number, tz: number, order: number): void => {
    const n = from.pts.length / 3
    const i = Math.min(n - 2, Math.max(1, Math.round(u * (n - 1)))) * 3
    const x = from.pts[i], y = from.pts[i + 1], z = from.pts[i + 2]
    const left = Math.hypot(tx - x, ty - y, tz - z)
    const len = left * (B.short + (B.long - B.short) * rnd())
    if (len < ARC.piece * 1.5) return
    const s = B.slant * (0.5 + rnd() * 0.5)
    // onward, turned aside by a random slant
    let dx = (tx - x) / left + (rnd() * 2 - 1) * s, dy = (ty - y) / left + (rnd() * 2 - 1) * s, dz = (tz - z) / left + (rnd() * 2 - 1) * s
    const d = Math.hypot(dx, dy, dz) || 1
    dx /= d
    dy /= d
    dz /= d
    const w = (from.w0 + (from.w1 - from.w0) * u) * B.thick
    const b: Strand = { pts: arcPath(rnd, x, y, z, x + dx * len, y + dy * len, z + dz * len, 1.25), w0: w, w1: w * 0.15, order }
    out.push(b)
    if (order < 2 && rnd() < 0.55) grow(b, 0.3 + rnd() * 0.4, x + dx * len * 1.4, y + dy * len * 1.4, z + dz * len * 1.4, order + 1)
  }
  for (let k = 0; k < branches; k++) {
    const u = B.from + (B.to - B.from) * ((k + rnd()) / branches)
    grow(out[0], u, bx, by, bz, 1)
  }
  return out
}

/** How bright a stroke is at `u` (0..1) of its life: full at once, then stuttering as it dies. */
export function strikeLevel(u: number, seed: number): number {
  if (u < 0 || u >= 1) return 0
  if (u < 0.18) return 1
  const step = Math.floor(u * 11)
  const dip = arcRandom(seed * 31 + step)() < 0.32 ? 0.3 : 1
  return (1 - u) ** 0.8 * dip
}
