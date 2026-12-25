// The numbers and the plain rules of the hero's cloth: which cloth gets which weave, where a shape is creased, where the
// trim is stitched. Pure: no page, no game.
import type { FactionId } from '../../bases/core/index.ts'

export type ClothKind = 'coat' | 'lining' | 'wrap' | 'trim'

/** What a material of a fighter is, by the names character-forge gives; null: no cloth (skin, hair, leather, metal, plates). */
export function clothOf(name: string): ClothKind | null {
  if (name === 'coat') return 'coat'
  if (name === 'under') return 'lining'
  if (name === 'wrap') return 'wrap'
  if (name === 'trim') return 'trim'
  return null
}

export interface Weave {
  /** threads: how often the weave's tile repeats per unit of the cloth's own picture (about 26 cm) */
  scale: number
  /** how far a thread tilts the surface, and how much of its roughness shows */
  tilt: number
  rough: number
  /** how deep the soft folds lie where the cloth hangs loose (0: none) */
  folds: number
}

export const WEAVE: Readonly<Record<Exclude<ClothKind, 'trim'>, Weave>> = {
  coat: { scale: 5, tilt: 0.4, rough: 0.3, folds: 0.3 },
  /** trousers and tunic: finer, and close to the body */
  lining: { scale: 7, tilt: 0.3, rough: 0.26, folds: 0 },
  /** sash and cloak: coarser, softer */
  wrap: { scale: 4, tilt: 0.46, rough: 0.34, folds: 0.16 },
}

export const FOLDS = {
  /** folds in one unit of the picture: one about every 8 cm round the body */
  every: 3.2,
  /** light left in the deepest crease: what the sun gives straight, and what comes from all round */
  sun: 0.7,
  sky: 0.46,
  /** a fold's crest catches this much more light */
  crest: 0.1,
} as const

/**
 * Raised thread along both edges of every ribbon of the trim. Measured on character-forge's pictures: Flame's, Tide's and
 * Gale's have flat dashes painted at just these places, 66 to a unit; those stand up now. Stone's plain ribbon gets its own.
 */
export const STITCH = {
  /** where the lines are, down the picture; the ribbons end at `end`, below are leather straps */
  lines: [0.027, 0.1836, 0.24, 0.38, 0.4354, 0.5334],
  end: 0.555,
  /** stitches in one unit along the ribbon (4 mm each), where the first one's middle is, and the share that is thread */
  every: 66,
  phase: 0.278,
  thread: 0.56,
  /** half as wide as the thread, and as the dent it pulls into the cloth */
  half: 0.0026,
  dent: 0.0085,
  rough: 0.4,
} as const

/** How much of a stitch is at a place on the trim's picture: 0 (cloth) .. 1 (the middle of the thread). As in the shader. */
export function stitchAt(u: number, v: number): number {
  const y = v - Math.floor(v)
  let off = 1
  for (const l of STITCH.lines) off = Math.min(off, Math.abs(y - l))
  const along = (((u * STITCH.every - STITCH.phase + 0.5) % 1) + 1) % 1 - 0.5
  return unit(1 - (off / STITCH.half) ** 2) * unit(1 - (Math.abs(along) / (STITCH.thread / 2)) ** 4)
}

/** The thread, linear light: each faction's metal, bright enough to be read on its own ribbon. */
export const THREAD: Readonly<Record<FactionId, readonly [number, number, number]>> = {
  stone: [0.1, 0.2, 0.06],
  tide: [0.3, 0.52, 0.64],
  flame: [0.72, 0.36, 0.07],
  gale: [0.74, 0.69, 0.55],
}

// ---- where a shape is creased ----

const unit = (v: number): number => (v > 0 ? Math.min(1, v) : 0)
const ease = (v: number, from: number, to: number): number => {
  const u = unit((v - from) / (to - from))
  return u * u * (3 - 2 * u)
}

/** How hollow (above 0) or proud a corner has to be to count, as the mean slope to its neighbours. */
export const CREASE = { from: 0.01, full: 0.17, soften: 3 } as const

export interface Shape {
  /** x, y, z a corner */
  position: ArrayLike<number>
  normal: ArrayLike<number>
  index: ArrayLike<number>
}

/**
 * For every corner of a shape: [how deep in a crease it lies, how far out on a crest], 0..1. Corners at one place that
 * face the same way are one (a picture's seam is no crease), the two faces of a thick hem are not.
 */
export function creases({ position: p, normal: n, index }: Shape): Float32Array {
  const count = Math.floor(p.length / 3)
  let size = 0
  for (let i = 0; i < p.length; i++) size = Math.max(size, Math.abs(p[i]))
  const grid = 20000 / (size || 1)
  const at = new Map<string, number[]>()
  const one = new Int32Array(count)
  const N = Float64Array.from({ length: count * 3 }, () => 0)
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(p[i * 3] * grid)},${Math.round(p[i * 3 + 1] * grid)},${Math.round(p[i * 3 + 2] * grid)}`
    let here = at.get(key)
    if (!here) at.set(key, (here = []))
    let same = here.find((j) => n[i * 3] * n[j * 3] + n[i * 3 + 1] * n[j * 3 + 1] + n[i * 3 + 2] * n[j * 3 + 2] > 0.3)
    if (same === undefined) here.push((same = i))
    one[i] = same
    for (let k = 0; k < 3; k++) N[same * 3 + k] += n[i * 3 + k]
  }
  for (let i = 0; i < count; i++) {
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1
    for (let k = 0; k < 3; k++) N[i * 3 + k] /= l
  }
  const next = new Map<number, Set<number>>()
  const join = (a: number, b: number): void => {
    if (a === b) return
    let s = next.get(a)
    if (!s) next.set(a, (s = new Set()))
    s.add(b)
  }
  for (let t = 0; t + 2 < index.length; t += 3) {
    const [a, b, c] = [one[index[t]], one[index[t + 1]], one[index[t + 2]]]
    join(a, b); join(b, a); join(b, c); join(c, b); join(c, a); join(a, c)
  }
  const bend = new Float64Array(count)
  for (const [a, all] of next) {
    let sum = 0
    for (const b of all) {
      const x = p[b * 3] - p[a * 3], y = p[b * 3 + 1] - p[a * 3 + 1], z = p[b * 3 + 2] - p[a * 3 + 2]
      const l = Math.hypot(x, y, z)
      if (l > 0) sum += (N[a * 3] * x + N[a * 3 + 1] * y + N[a * 3 + 2] * z) / l
    }
    bend[a] = sum / all.size
  }
  // (half its own, half its neighbours', a few times: a fold is a line, one odd corner a smudge)
  let soft = bend
  for (let k = 0; k < CREASE.soften; k++) {
    const to = new Float64Array(count)
    for (const [a, all] of next) {
      let sum = 0
      for (const b of all) sum += soft[b]
      to[a] = (soft[a] + sum / all.size) / 2
    }
    soft = to
  }
  const out = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const s = soft[one[i]]
    out[i * 2] = ease(s, CREASE.from, CREASE.full)
    out[i * 2 + 1] = ease(-s, CREASE.from, CREASE.full)
  }
  return out
}

/** How loose the cloth hangs that a bone of this name carries: 1 = free, 0 = close to the body. */
export function looseness(bone: string): number {
  if (/skirt|hem|cloak|cape/i.test(bone)) return 1
  if (/sleeve|cuff/i.test(bone)) return 0.7
  if (/^sash/i.test(bone)) return 0.8
  return 0
}
