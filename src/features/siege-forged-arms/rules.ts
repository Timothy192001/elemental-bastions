// Which weapons are put away, who answers an order with theirs, and the small pictures they are painted with (pure).
import { FACTION_IDS, makeRng } from '../../bases/core/index.ts'
import { emblemShapes } from '../../bases/city-details/banners-emblems-water/index.ts'

type Pt = readonly [number, number]

/** The scene's name for the arms everybody in a siege holds (`siege-soldier-arms`). */
export const ARMS = 'siege-soldier-arms'
/** Two more features arm soldiers of their own, who hold those already: the player's grand army, and the enemy's guard on the road.
 *  Their weapons are the instanced meshes in these groups. */
export const DOUBLES: readonly string[] = ['Grand army', 'siege-outwatch']
/** What is in there and doubles nothing: the arrows of a volley, in flight. */
export const FLYING = 'Volley'
/** The grand army's soldiers are known by their keys (`army.ts` there: `KEY`, `MAX`). */
export const GRAND = { from: 970000, most: 192 } as const
export const isGrand = (key: number): boolean => key >= GRAND.from && key < GRAND.from + GRAND.most
/** From this much of the way into a shield wall on, weapons are down and shields up. */
export const BRACED = 0.4
/** m/s: a shieldbearer slower than this stands, and holds the shield before them. */
export const STANDS = 0.5

/** Noise that meets itself at the picture's edges: `across` by `up` cells in it. 0-1. */
function weave(across: number, up: number, rnd: () => number): (u: number, v: number) => number {
  const cell = Float32Array.from({ length: across * up }, rnd)
  return (u, v) => {
    const x = u * across
    const y = v * up
    const i = Math.floor(x)
    const j = Math.floor(y)
    const a = x - i
    const b = y - j
    const s = a * a * (3 - 2 * a)
    const t = b * b * (3 - 2 * b)
    const at = (p: number, q: number): number => cell[(q % up) * across + (p % across)]
    const low = at(i, j) + (at(i + 1, j) - at(i, j)) * s
    const high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * s
    return low + (high - low) * t
  }
}

/** How things are grained, half a metre of it, `size` pixels square: wood in red, worn metal in green, hide and paint in blue. */
export function grainPixels(size: number): Uint8Array<ArrayBuffer> {
  const rnd = makeRng(5521)
  // (v runs along a shaft)
  const fibre = weave(64, 4, rnd)
  const vein = weave(22, 3, rnd)
  const dent = weave(13, 13, rnd)
  const nick = weave(5, 72, rnd)
  const pore = weave(46, 46, rnd)
  const blot = weave(7, 7, rnd)
  const out = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size
    const v = j / size
    const k = (j * size + i) * 4
    out[k] = 255 * (fibre(u, v) * 0.55 + vein(u, v) * 0.45)
    out[k + 1] = 255 * (dent(u, v) * 0.6 + nick(u, v) * 0.4)
    out[k + 2] = 255 * (pore(u, v) * 0.35 + blot(u, v) * 0.65)
    out[k + 3] = 255
  }
  return out
}

/** How much of each pixel of a row lies between two places on it is added to `row`. */
function span(row: Float32Array, from: number, to: number, share: number): void {
  const a = Math.max(0, from)
  const b = Math.min(row.length, to)
  for (let i = Math.floor(a); i < b; i++) row[i] += (Math.min(b, i + 1) - Math.max(a, i)) * share
}

/** The four emblems side by side in the order of `FACTION_IDS`, white on black, one byte a pixel; `size` pixels each. */
export function emblemPixels(size: number): Uint8Array<ArrayBuffer> {
  const wide = size * FACTION_IDS.length
  const out = new Uint8Array(wide * size)
  const row = new Float32Array(size)
  const ROWS = 4
  // (a margin, so that no emblem runs into its neighbour when the picture is small)
  const px = (v: number): number => (v * 0.86 * 0.5 + 0.5) * size
  FACTION_IDS.forEach((f, n) => {
    const shapes = emblemShapes(f).map((s): Pt[][] => [s.outline, ...(s.holes ?? [])].map((ring) => ring.map(([x, y]): Pt => [px(x), px(y)])))
    for (let j = 0; j < size; j++) {
      row.fill(0)
      for (let r = 0; r < ROWS; r++) {
        const y = j + (r + 0.5) / ROWS
        for (const rings of shapes) {
          const cuts: number[] = []
          for (const ring of rings) for (let i = 0; i < ring.length; i++) {
            const [ax, ay] = ring[i]
            const [bx, by] = ring[(i + 1) % ring.length]
            if (ay <= y !== by <= y) cuts.push(ax + ((y - ay) / (by - ay)) * (bx - ax))
          }
          cuts.sort((a, b) => a - b)
          for (let i = 0; i + 1 < cuts.length; i += 2) span(row, cuts[i], cuts[i + 1], 1 / ROWS)
        }
      }
      for (let i = 0; i < size; i++) out[j * wide + n * size + i] = 255 * Math.min(1, row[i])
    }
  })
  return out
}
