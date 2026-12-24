// Visible wind for Air (Tim, 14 Dec: "make it better"), pure. Air's moves were nearly invisible: a bent
// picture and some dust. Wind lines are the pale torn ribbons you read wind by: a few coil round an air
// shot's path as it flies, and a gust (a blast, slam or escape gust) sweeps a ring of them outward in curls.
// Each line is the trail of a moving head; these rules move the heads and fade the trails.
// `air-visuals.ts` draws every line as one camera-facing ribbon mesh.

type Point = [number, number, number]

function writePoint(out: Point, x: number, y: number, z: number): Point {
  out[0] = x
  out[1] = y
  out[2] = z
  return out
}

export const WIND_LINES = {
  /** most lines alive at once per quality tier */
  max: { low: 10, medium: 24, high: 40 } as Record<'low' | 'medium' | 'high', number>,
  /** points kept per trail (the ribbon's length in frames' worth of head positions) */
  points: 14,
  /** seconds between kept points (a steady length whatever the frame rate) */
  step: 1 / 45,
  /** ribbon width in metres at its thickest */
  width: 0.3,
  /** how thick the air in it is at its strongest */
  alpha: 0.85,
  /** lines coiling round a shot: how many, radius as a share of the shot's, turns a second */
  shot: { lines: 4, radius: 1.15, spin: 4, life: 0.45, length: 3.2 },
  /** a gust's lines: how many, start radius, how far they sweep out, curl, rise, seconds */
  gust: { lines: 9, r0: 0.6, reach: 4.2, curl: 1.6, rise: 0.9, time: 0.55, life: 0.3, length: 2.8 },
  /** a glider's streams: one off each wingtip, and currents turning in pairs under the body (how many, how far under it
   *  they turn (m), their radius, turns a second), how bright at full speed (from `slow` to `full` m/s), and how long (m) */
  wing: { swirls: 4, under: 0.62, radius: 0.42, spin: 2.2, tip: 1, swirl: 0.8, slow: 2, full: 11, life: 0.4, length: 4.6, width: 0.7 },
  /** a shot is the same one from frame to frame if it is within this many metres of where it was */
  match: 3.5,
} as const

/** How bright a line is `age` s into a life of `time` s of moving plus `life` s of fading out. */
export function lineAlpha(age: number, time: number, life: number): number {
  if (age < 0) return 0
  const fadeIn = Math.min(1, age / 0.06)
  if (age <= time) return fadeIn
  const out = 1 - (age - time) / Math.max(1e-6, life)
  return Math.max(0, Math.min(fadeIn, out))
}

/** Taper along a trail: 0 at both ends, 1 in the middle-front (`u` 0 = head, 1 = tail). */
export function lineTaper(u: number): number {
  const c = Math.max(0, Math.min(1, u))
  return Math.min(1, c / 0.12) * Math.pow(1 - c, 0.7)
}

/**
 * A head coiling round a shot: the point `phase` (0..1 round) at radius `r` about centre (cx, cy, cz),
 * travelling along unit direction (dx, dy, dz), `t` s into its life. The coil is in the plane across the
 * travel; its up axis is world up unless the shot flies straight up.
 */
export function coilPoint(
  cx: number, cy: number, cz: number,
  dx: number, dy: number, dz: number,
  r: number, phase: number, t: number, out: Point = [0, 0, 0],
): Point {
  // two axes across the travel
  let ux = 0, uy = 1, uz = 0
  if (Math.abs(dy) > 0.95) { ux = 1; uy = 0 }
  // a = normalize(cross(d, u)), b = cross(a, d)
  let ax = dy * uz - dz * uy, ay = dz * ux - dx * uz, az = dx * uy - dy * ux
  const al = Math.hypot(ax, ay, az) || 1
  ax /= al; ay /= al; az /= al
  const bx = ay * dz - az * dy, by = az * dx - ax * dz, bz = ax * dy - ay * dx
  const ang = (phase + t * WIND_LINES.shot.spin) * Math.PI * 2
  const c = Math.cos(ang) * r, s = Math.sin(ang) * r
  return writePoint(out, cx + ax * c + bx * s, cy + ay * c + by * s, cz + az * c + bz * s)
}

/**
 * A gust line's head: line `i` of `n` sweeping out from (x, y, z), `t` s into the gust's `time` s, at
 * strength `k`. It starts near the middle, eases out to the gust's reach while curling to one side and
 * rising a little, so the ring reads as air pushed outward and turning over.
 */
export function gustPoint(x: number, y: number, z: number, i: number, n: number, t: number, k = 1, out: Point = [0, 0, 0]): Point {
  const G = WIND_LINES.gust
  const s = Math.max(0, Math.min(1, t / G.time))
  const e = 1 - Math.pow(1 - s, 3)
  const r = G.r0 + (G.reach * Math.min(1.5, k) - G.r0) * e
  const a = ((i + 0.5) / n) * Math.PI * 2 + G.curl * e
  return writePoint(out, x + Math.sin(a) * r, y + G.rise * e * (0.6 + 0.4 * ((i * 7) % 3) / 2), z + Math.cos(a) * r)
}

/**
 * A current under a glider: head `i` turning about a line `under` m beneath the body (x, y, z), which flies along the
 * ground direction (dx, dz). Neighbours turn against each other, as the air does behind two wings, one pair to each side.
 */
export function wingSwirl(x: number, y: number, z: number, dx: number, dz: number, i: number, t: number, out: Point = [0, 0, 0]): Point {
  const W = WIND_LINES.wing
  const side = i % 2 ? -1 : 1
  const a = (Math.floor(i / 2) / Math.ceil(W.swirls / 2) + t * W.spin) * Math.PI * 2
  const across = side * (W.radius + Math.cos(a) * W.radius)
  // (left of the way it flies is (dz, -dx))
  return writePoint(out, x + dz * across, y - W.under + Math.sin(a) * W.radius * 0.7, z - dx * across)
}

/** How strong a glider's streams are at `speed` m/s (0..1): a breath under it when it hangs still. */
export function wingStrength(speed: number): number {
  const W = WIND_LINES.wing
  const u = Math.max(0, Math.min(1, (speed - W.slow) / (W.full - W.slow)))
  return 0.3 + 0.7 * u * u * (3 - 2 * u)
}

/**
 * Cut a trail (x y z per point, newest first) to at most `most` metres along it, the last piece shortened
 * to fit, so a line round a fast shot stays a short curl and never a long wire across the screen.
 */
export function trimTrail(pts: number[], most: number): void {
  let run = 0
  for (let i = 3; i < pts.length; i += 3) {
    const dx = pts[i] - pts[i - 3], dy = pts[i + 1] - pts[i - 2], dz = pts[i + 2] - pts[i - 1]
    const d = Math.hypot(dx, dy, dz)
    if (run + d > most) {
      const k = d > 0 ? (most - run) / d : 0
      pts[i] = pts[i - 3] + dx * k
      pts[i + 1] = pts[i - 2] + dy * k
      pts[i + 2] = pts[i - 1] + dz * k
      pts.length = i + 3
      return
    }
    run += d
  }
}
