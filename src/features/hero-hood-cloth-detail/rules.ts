// The numbers of the robe's cloth, where it folds and which of it is loose (pure: no three.js, no page). All lengths are
// metres on the body as it was bound: feet at y = 0, facing +z.

export const CLOTH = {
  /** threads to one round of the robe's picture (about 0.28 m of cloth): a thread is some 2 mm */
  threads: [132, 150],
  /** light and dark over one thread, the two directions' own tint, and how far the relief leans the light */
  weave: { shade: 0.2, tint: 0.05, slub: 0.07, lean: 0.42 },
  /** a valley this deep (m) under the smoothed cloth is a whole fold */
  fold: { deep: 0.0045, rounds: 8, dark: 0.42, light: 0.12 },
  /** soft flutes down the skirt, light only: how many go round, and how far they lean the light at the hem */
  flute: { round: 11, lean: 0.2, dark: 0.1 },
} as const

export const SWAY = {
  /** the skirt is loose from here down (the sash holds what is above) */
  top: 0.95,
  /** the hem at a walk (m, outwards only, so that no leg comes through): ripples running round it, and the side it swings to */
  ripple: 0.007,
  swing: 0.013,
  /** how much of that is left for somebody who stands, in the courtyard's air */
  idle: 0.12,
  /** m/s at which it sways in full, and the seconds it takes to follow */
  full: 1.6,
  ease: 0.35,
  /** swings a second: standing, and more for each m/s up to `fastest` */
  rate: 0.32,
  quicker: 0.34,
  fastest: 3.2,
  /** what hangs over the skirt keeps the cloth under it still within this distance, and lets go over the next */
  held: [0.03, 0.12],
} as const

/** The rows of stitches on the trim's three ribbons, as shares of its picture's height; they are where the fighters' painted ones are. */
export const STITCH = {
  rows: [27.5, 187.5, 245.3, 388.5, 445.3, 545.8].map((y) => y / 1024),
  /** below this share the picture is leather straps: those are left alone */
  ribbon: 0.553,
  /** stitches to one round of the picture (0.25 m), the share of each that is thread, and half its width */
  painted: { count: 66, thread: 0.56, half: 0.0021 },
  /** a plain ribbon gets a heavier one of its own */
  sewn: { count: 40, thread: 0.6, half: 0.0034 },
} as const

export const smooth = (x: number, a: number, b: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** How loose the skirt is at a height: 0 at the sash, 1 at the hem. */
export function looseness(y: number, hem: number): number {
  const t = Math.max(0, Math.min(1, (SWAY.top - y) / Math.max(0.01, SWAY.top - hem)))
  return t * t
}

/** The same, for each point of `at` (x, y, z), but still where something of `over` hangs on it. */
export function loose(at: ArrayLike<number>, hem: number, over: ArrayLike<number>): Float32Array {
  const out = new Float32Array(at.length / 3)
  for (let i = 0; i < out.length; i++) {
    const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]
    const k = looseness(y, hem)
    if (k === 0) continue
    let near = Infinity
    for (let j = 0; j < over.length; j += 3) near = Math.min(near, (over[j] - x) ** 2 + (over[j + 1] - y) ** 2 + (over[j + 2] - z) ** 2)
    out[i] = k * smooth(Math.sqrt(near), SWAY.held[0], SWAY.held[1])
  }
  return out
}

/**
 * Where a cloth folds: for each point +1 in a deep valley, -1 on a sharp ridge, 0 where it is flat. The cloth is smoothed
 * and every point compared with where it was. Points that lie on one another (seams of the picture) count as one.
 */
export function folds(at: ArrayLike<number>, normal: ArrayLike<number>, index: ArrayLike<number>): Float32Array {
  const n = at.length / 3
  const spot = new Map<string, number>()
  const of = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(at[i * 3] * 1e4)},${Math.round(at[i * 3 + 1] * 1e4)},${Math.round(at[i * 3 + 2] * 1e4)}`
    let k = spot.get(key)
    if (k === undefined) spot.set(key, (k = spot.size))
    of[i] = k
  }
  const m = spot.size
  const was = new Float32Array(m * 3)
  const out = new Float32Array(m * 3)
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    was[of[i] * 3 + c] = at[i * 3 + c]
    out[of[i] * 3 + c] += normal[i * 3 + c]
  }
  let now = was.slice()
  let next = new Float32Array(m * 3)
  const count = new Float32Array(m)
  for (let round = 0; round < CLOTH.fold.rounds; round++) {
    next.fill(0)
    count.fill(0)
    for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = of[index[t + e]]
      const b = of[index[t + ((e + 1) % 3)]]
      for (let c = 0; c < 3; c++) {
        next[a * 3 + c] += now[b * 3 + c]
        next[b * 3 + c] += now[a * 3 + c]
      }
      count[a]++
      count[b]++
    }
    for (let k = 0; k < m; k++) for (let c = 0; c < 3; c++)
      next[k * 3 + c] = count[k] ? (now[k * 3 + c] + next[k * 3 + c] / count[k]) / 2 : now[k * 3 + c]
    ;[now, next] = [next, now]
  }
  const deep = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const k = of[i] * 3
    const long = Math.hypot(out[k], out[k + 1], out[k + 2]) || 1
    const d = ((now[k] - was[k]) * out[k] + (now[k + 1] - was[k + 1]) * out[k + 1] + (now[k + 2] - was[k + 2]) * out[k + 2]) / long
    deep[i] = Math.max(-1, Math.min(1, d / CLOTH.fold.deep))
  }
  return deep
}

/** How a hem moves now: `amount` 0..1, `phase` in radians (one swing to each side a round). */
export interface Hem {
  amount: number
  phase: number
}

/** A step of `dt` seconds for somebody going `speed` m/s. `calm`: the player asked for less motion, and it hangs still. */
export function stepHem(h: Hem, dt: number, speed: number, calm: boolean): void {
  if (!(dt > 0)) return
  const pace = Number.isFinite(speed) ? Math.abs(speed) : 0
  const to = calm ? 0 : SWAY.idle + (1 - SWAY.idle) * smooth(pace, 0, SWAY.full)
  h.amount += (to - h.amount) * (1 - Math.exp(-dt / SWAY.ease))
  if (calm && h.amount < 1e-3) h.amount = 0
  h.phase = (h.phase + dt * Math.PI * 2 * (SWAY.rate + SWAY.quicker * Math.min(pace, SWAY.fastest))) % (Math.PI * 2)
}

/** How far out (m) the hem stands at `round` (radians about the body, 0 = front, + = to its left). The shader's own sum (cloth.ts). */
export function hemOut(h: Hem, round: number): number {
  const side = Math.max(0, Math.sin(round) * Math.sin(h.phase))
  return h.amount * (SWAY.ripple * (0.5 + 0.5 * Math.sin(5 * round - 2 * h.phase)) + SWAY.swing * side * side)
}
