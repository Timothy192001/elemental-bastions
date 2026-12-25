// What wears on a hero's outfit, how much, and where (pure: no three.js, no page). Lengths are metres on the body as it was
// made: feet at y = 0, facing +z, arms held out along x.
import type { FactionId } from '../../bases/core/index.ts'

/** metal and plates; leather; the trim (ribbons on the robe, straps and belt in one picture); cloth */
export type Kind = 'metal' | 'plate' | 'leather' | 'trim' | 'cloth'

/** Which of them a material is, by the names the fighters' files give theirs; null: skin, hair, eyes and the rest. */
export function kindOf(name: string): Kind | null {
  switch (name) {
    case 'metal': case 'gear_metal': return 'metal'
    case 'guard': case 'armour': case 'gear_plate': return 'plate'
    case 'leather': case 'trim': return name
    case 'coat': case 'under': case 'wrap': return 'cloth'
    default: return null
  }
}

/** Kinds whose shapes get to know where their edges are. */
export const EDGED: ReadonlySet<Kind> = new Set<Kind>(['metal', 'plate', 'leather'])

export const EDGE = {
  /** how far a corner stands out over its neighbours (sine of the angle) before it is rubbed, and when it is in full */
  out: [0.1, 0.34],
  /** corners at one place (m) are one corner */
  snap: 0.0002,
} as const

export const METAL = {
  /** the most a rubbed edge goes to bare metal: on buckles, and on painted or lacquered plates */
  rub: { metal: 0.62, plate: 0.5 },
  rubbed: 0.3,
  /** scratches: half as wide as this (m), one or none in a square of this size, how bright, how dull */
  half: 0.00012, cell: 0.016, bright: 0.26, dull: 0.14,
  /** the share of squares without one */
  few: 0.7,
} as const

export const LEATHER = {
  /** creases to a metre round belt, bracers and boot shafts, as radians */
  tight: 520,
  /** what a crease does to the roughness and to the colour, and how much smoother a handled place is */
  rough: 0.17, dark: 0.2, handled: 0.13,
  /** boots have creases of their own (hero-boot-grounding): only this share comes on top */
  boots: 0.4,
  /** below this height leather is a boot, beyond this from the middle it is on an arm */
  boot: 0.6, arm: 0.45,
  /** above this share of its picture's height the trim is ribbon, below it leather straps */
  straps: 0.553,
} as const

/** Dust is a film: at most this many times the cloth's own brightness, and this share of its own colour. */
export const DUSTY = { over: 2.4, film: 0.16 } as const

type Rgb = readonly [number, number, number]
export interface Wear {
  /** what settles on the hem (linear), and the most of it that covers the cloth */
  dust: Rgb
  most: number
  /** how far up from the hem it reaches (m) */
  reach: number
  /** how rough the cloth is under it */
  rough: number
  /** how much a wet hem darkens; it dries with a pale line at its upper end */
  damp: number
  /** bare metal where the edges are rubbed (linear) */
  bare: Rgb
}

export const WEAR: Readonly<Record<FactionId, Wear>> = {
  // brown quarry dust on a pale robe
  stone: { dust: [0.115, 0.076, 0.042], most: 0.6, reach: 0.34, rough: 0.96, damp: 0, bare: [0.6, 0.55, 0.45] },
  // spray from the canals: a damp hem with a line of salt
  tide: { dust: [0.42, 0.46, 0.47], most: 0.3, reach: 0.26, rough: 0.66, damp: 0.42, bare: [0.62, 0.66, 0.7] },
  // soot and ash of the forges
  flame: { dust: [0.075, 0.066, 0.062], most: 0.66, reach: 0.36, rough: 0.94, damp: 0, bare: [0.62, 0.5, 0.38] },
  // fine sand the wind carries high
  gale: { dust: [0.36, 0.25, 0.135], most: 0.5, reach: 0.42, rough: 0.92, damp: 0, bare: [0.68, 0.62, 0.5] },
}

export const smooth = (x: number, a: number, b: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Dust at a height, 0..1 of `most`, before the noise tears its upper end: whole at the hem, none past its reach. */
export const settled = (y: number, hem: number, w: Pick<Wear, 'reach'>): number => 1 - smooth(y, hem, hem + w.reach)

/** The robe's skirt, whose lowest point is where dust begins; trousers under it are nearer the ground and as dusty. */
const ROBE = /^(Coat|CoatTrim|Tunic|TunicPanels|TunicTrim)$/
/** for a body without a robe of these names */
export const HEM = 0.4

/** The lowest point of the robe in a shape (`y`: the height of each corner); Infinity when there is none of it. */
export function hemOf(y: ArrayLike<number>, parts: { names: readonly string[]; of: ArrayLike<number> }): number {
  const yes = parts.names.map((n) => ROBE.test(n))
  let low = Infinity
  for (let i = 0; i < y.length; i++) if (yes[parts.of[i]]) low = Math.min(low, y[i])
  return low
}

/**
 * How much each corner of a shape is an outer edge, 0..1: it stands out over the corners it is joined to. Hollows and flats
 * read 0. Corners that lie on one another (seams of the picture, hard edges) count as one.
 */
export function edges(at: ArrayLike<number>, normal: ArrayLike<number>, index: ArrayLike<number>): Float32Array {
  const n = at.length / 3
  const spots = new Map<string, number>()
  const of = new Uint32Array(n)
  const first: number[] = []
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(at[i * 3] / EDGE.snap)},${Math.round(at[i * 3 + 1] / EDGE.snap)},${Math.round(at[i * 3 + 2] / EDGE.snap)}`
    let s = spots.get(key)
    if (s === undefined) {
      spots.set(key, (s = spots.size))
      first.push(i)
    }
    of[i] = s
  }
  const m = first.length
  const up = new Float32Array(m * 3)
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) up[of[i] * 3 + c] += normal[i * 3 + c]
  for (let s = 0; s < m; s++) {
    const long = Math.hypot(up[s * 3], up[s * 3 + 1], up[s * 3 + 2]) || 1
    for (let c = 0; c < 3; c++) up[s * 3 + c] /= long
  }
  const sum = new Float32Array(m)
  const count = new Uint16Array(m)
  const meet = (a: number, b: number): void => {
    const [i, j] = [first[a] * 3, first[b] * 3]
    const [x, y, z] = [at[i] - at[j], at[i + 1] - at[j + 1], at[i + 2] - at[j + 2]]
    const far = Math.hypot(x, y, z)
    if (!far) return
    sum[a] += (x * up[a * 3] + y * up[a * 3 + 1] + z * up[a * 3 + 2]) / far
    count[a]++
  }
  for (let t = 0; t + 2 < index.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = of[index[t + e]]
    const b = of[index[t + ((e + 1) % 3)]]
    if (a === b) continue
    meet(a, b)
    meet(b, a)
  }
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) if (count[of[i]]) out[i] = smooth(sum[of[i]] / count[of[i]], EDGE.out[0], EDGE.out[1])
  return out
}
