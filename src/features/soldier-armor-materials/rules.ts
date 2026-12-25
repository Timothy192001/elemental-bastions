// What each part of a garrison soldier is made of, and how far every point is from the rim of its plate or hem. Pure.
//
// `wall-defense` draws its soldiers with one material and tells steel from leather only by the colours in the corners, so
// that is what is read here. What has none of the known colours stays as it is.
import { FACTION_COLORS, FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CITIZEN_THEMES } from '../../bases/city-details/living-citizens/look.ts'
import { rgb, type Rgb } from '../../bases/city-expansion/wall-defense/masonry.ts'

/** `hem`: cloth with a border in the faction's trim; `board`: the painted shield; `blade`: polished steel. */
export const KIND = { plain: 0, cloth: 1, hem: 2, leather: 3, steel: 4, board: 5, blade: 6, wood: 7, skin: 8 } as const
export type Kind = (typeof KIND)[keyof typeof KIND]
export type Part = 'body' | 'legs' | 'archer' | 'caster' | 'guard' | 'gunner'

/** The height (m) of each part's own zero above the soldier's feet: legs hang from the hip, arms from the shoulder. */
export const HEIGHT: Readonly<Record<Part, number>> = { body: 0, legs: 0.88, archer: 1.44, caster: 1.44, guard: 1.44, gunner: 1.44 }

/** The trim of each faction's soldiers: the townsfolk's own, so the watch in the city and the garrison match. */
export const trimOf = (faction: FactionId): number => CITIZEN_THEMES[faction].trim

const FIXED: readonly (readonly [Rgb, Kind])[] = [
  [[0.2, 0.21, 0.22], KIND.steel],
  [[0.5, 0.52, 0.55], KIND.blade],
  [[0.09, 0.055, 0.035], KIND.leather],
  [[0.42, 0.25, 0.17], KIND.skin],
  [[0.16, 0.08, 0.035], KIND.wood],
  [[0.14, 0.09, 0.05], KIND.wood],
  [[0.16, 0.1, 0.05], KIND.wood],
]
const same = (a: Rgb, r: number, g: number, b: number): boolean => Math.abs(a[0] - r) + Math.abs(a[1] - g) + Math.abs(a[2] - b) < 2e-3
const mainOf = (f: FactionId): Rgb => rgb(FACTION_COLORS[f].main, 0.55)
const darkOf = (f: FactionId): Rgb => rgb(FACTION_COLORS[f].dark, 0.7)

/** Whose soldiers wear these colours (r, g, b per corner); null if nobody's. */
export function factionOf(colors: ArrayLike<number>): FactionId | null {
  const mains = FACTION_IDS.map((f) => [f, mainOf(f)] as const)
  for (let i = 0; i + 2 < colors.length; i += 3) for (const [f, c] of mains) if (same(c, colors[i], colors[i + 1], colors[i + 2])) return f
  return null
}

/** One kind per triangle of a mesh without an index. */
export function kindsOf(part: Part, faction: FactionId, pos: ArrayLike<number>, colors: ArrayLike<number>): Uint8Array {
  const main = mainOf(faction)
  const dark = darkOf(faction)
  const out = new Uint8Array(Math.floor(pos.length / 9))
  for (let t = 0; t < out.length; t++) {
    const o = t * 9
    const c = [colors[o], colors[o + 1], colors[o + 2]] as const
    const fixed = FIXED.find(([k]) => same(k, ...c))
    if (fixed) out[t] = fixed[1]
    else if (same(main, ...c) || same(dark, ...c)) {
      const low = Math.min(pos[o + 1], pos[o + 4], pos[o + 7])
      const front = Math.min(pos[o + 2], pos[o + 5], pos[o + 8])
      // (the board stands before the arms; the cape is all dark, the skirts are under the belt)
      if (part === 'guard' && front > 0.2) out[t] = KIND.board
      else out[t] = part === 'body' && (low < 1 || same(dark, ...c)) ? KIND.hem : KIND.cloth
    }
  }
  return out
}

/** Farther than anything on a soldier: "no rim on this side". */
export const FAR = 9

/**
 * For every corner of a mesh without an index, how far (m) it lies from the triangle's three sides, where a side is a rim:
 * an open border, or a fold sharper than `fold` (the cosine between the two faces' normals). `FAR` for the other sides. A
 * distance is linear over a triangle, so the graphics card has it exactly at each pixel.
 */
export function rimDistances(pos: ArrayLike<number>, nor: ArrayLike<number>, fold = 0.6): Float32Array<ArrayBuffer> {
  const n = Math.floor(pos.length / 9) * 3
  const spots = new Map<string, number>()
  const at = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] * 5000)},${Math.round(pos[i * 3 + 1] * 5000)},${Math.round(pos[i * 3 + 2] * 5000)}`
    let s = spots.get(key)
    if (s === undefined) spots.set(key, (s = spots.size))
    at[i] = s
  }
  // each side by the two spots it joins; `sides` holds the corner opposite, which names triangle and side
  const sides = new Map<number, number[]>()
  const ends = (i: number): [number, number] => {
    const t = i - (i % 3)
    return [t + ((i + 1) % 3), t + ((i + 2) % 3)]
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = ends(i)
    if (at[a] === at[b]) continue
    const key = Math.min(at[a], at[b]) * n + Math.max(at[a], at[b])
    const list = sides.get(key)
    if (list) list.push(i)
    else sides.set(key, [i])
  }
  const dot = (i: number, j: number): number => nor[i * 3] * nor[j * 3] + nor[i * 3 + 1] * nor[j * 3 + 1] + nor[i * 3 + 2] * nor[j * 3 + 2]
  const out = new Float32Array(n * 3).fill(FAR)
  for (const list of sides.values()) {
    let rim = list.length === 1
    if (!rim) {
      const [a, b] = ends(list[0])
      for (const other of list.slice(1)) {
        const [c, d] = ends(other)
        const [p, q] = at[a] === at[c] ? [c, d] : [d, c]
        if (dot(a, p) < fold && dot(b, q) < fold) rim = true
      }
    }
    if (!rim) continue
    for (const i of list) {
      const [a, b] = ends(i)
      const side = i % 3
      out[a * 3 + side] = out[b * 3 + side] = 0
      out[i * 3 + side] = height(pos, i, a, b)
    }
  }
  return out
}

/** How far corner `i` is from the line through `a` and `b`. */
function height(p: ArrayLike<number>, i: number, a: number, b: number): number {
  const v = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k])
  const w = [0, 1, 2].map((k) => p[i * 3 + k] - p[a * 3 + k])
  return Math.hypot(v[1] * w[2] - v[2] * w[1], v[2] * w[0] - v[0] * w[2], v[0] * w[1] - v[1] * w[0]) / (Math.hypot(v[0], v[1], v[2]) || 1)
}
