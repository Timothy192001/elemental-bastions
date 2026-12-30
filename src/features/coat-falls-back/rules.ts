// How far a piece of hanging cloth may swing from where the pose has it. Pure numbers, nothing made in a call.
//
// The cloth's solver limits how far a link goes out from the body, into it and to either side, but not how far along it. So a
// link that points straight back up keeps every rule as well as one that hangs down, and between the two lies a way "out"
// that is forbidden: a hem thrown past the level stands on its end until the leg under it moves on.

/** What is needed of the solver (`ClothSpringChains`, the parts it keeps to itself). */
export interface Links {
  readonly nodeCount: number
  /** the point each one hangs on, -1 for a chain's first */
  readonly above: Int32Array
  /** every point in the pose now, and how far the cloth is away from there: xyz each */
  readonly now: Float64Array
  readonly r: Float64Array
}

/** The cosine of the furthest a link may stand from the pose's own: 80 degrees. Cloth that swings as it was tuned to stays
 *  under 75 (the sash's end; a hem 24), so that is never touched. */
export const LEAST = Math.cos((80 * Math.PI) / 180)

/** Brings every link that has gone further back to there. The solver itself makes it as long as it was, right after. Returns how many. */
export function holdBack(s: Links): number {
  const { above, now, r } = s
  let held = 0
  for (let n = 0; n < s.nodeCount; n++) {
    if (above[n] < 0) continue
    const i = n * 3
    const p = above[n] * 3
    const lx = now[i] - now[p]
    const ly = now[i + 1] - now[p + 1]
    const lz = now[i + 2] - now[p + 2]
    const long = lx * lx + ly * ly + lz * lz
    if (!(long > 1e-12)) continue
    const x = lx + r[i] - r[p]
    const y = ly + r[i + 1] - r[p + 1]
    const z = lz + r[i + 2] - r[p + 2]
    // (along the pose's own link, as a share of its length)
    const along = (x * lx + y * ly + z * lz) / long
    const now2 = (x * x + y * y + z * z) / long
    if (along >= LEAST * Math.sqrt(now2)) continue
    // what goes across stays, what goes along becomes just enough for that angle
    const across = Math.sqrt(Math.max(0, now2 - along * along))
    const k = Math.max(LEAST, (across * LEAST) / Math.sqrt(1 - LEAST * LEAST)) - along
    r[i] += lx * k
    r[i + 1] += ly * k
    r[i + 2] += lz * k
    held++
  }
  return held
}
