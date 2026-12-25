// Who is at what in the starter base's four corners, and where (pure: no three.js, no DOM). Everything keeps to its own
// corner: the middle of the yard stays open. `m` is the market's side of the yard (+1 or -1 in x), `t` the training yard's.
import { sideOf } from '../../bases/integration/city-details/plan.ts'
import { zoneOf, type BaseLayout } from '../../bases/layout/index.ts'
import { pushOut, type Shape } from '../../bases/walker/index.ts'

export type Quality = 'low' | 'medium' | 'high'
export interface Spot { x: number; z: number }
export interface Post extends Spot { yaw: number }

/** How many of whom. Two trades only, for a trade is two draw calls; `low` is for phones. */
export interface Cast { pairs: number; tower: number; scout: number; carter: number; tender: number; supplier: number }
export const CAST: Readonly<Record<Quality, Readonly<Cast>>> = {
  low: { pairs: 1, tower: 1, scout: 0, carter: 1, tender: 0, supplier: 1 },
  medium: { pairs: 1, tower: 1, scout: 1, carter: 1, tender: 1, supplier: 1 },
  high: { pairs: 2, tower: 1, scout: 1, carter: 1, tender: 1, supplier: 1 },
}

export const YARD = {
  /** the ground a pair needs, two pairs from each other, one person, the cart on its way (m) */
  ring: 1.75, pairs: 4.4, body: 0.42, cart: 0.95, heap: 0.75,
  /** between two places kept free along the cart's way */
  marks: 2.4,
  /** nobody of ours nearer the middle line than this: the avenue and the plaza are for walking */
  open: 13.4,
} as const

/** Where pairs may spar, the best place first: at the yard's entrance, clear of the ranks, the racks and the dummies. */
const RINGS: readonly Spot[] = [{ x: 16.6, z: -12.4 }, { x: 21, z: -12.6 }, { x: 16.4, z: -22.8 }, { x: 18.6, z: -30 }, { x: 24, z: -30 }]
/** The cart's round, a long oval between the stalls and the gate wall, and what is left of it where there is less room. */
const ROUND = { x: 20.2, z: 21.8, rx: 3.6, rz: 5.8, sizes: [1, 0.8] } as const
const HEAPS = { market: { x: 26, z: 18.3 }, store: { x: 15.1, z: 27.6 }, forge: { x: -21.5, z: 19.9 } } as const

export interface Round {
  /** a closed way: x, z by turns, evenly spaced, and its length (m) */
  line: Float64Array
  length: number
  /** where the cart stands to be unloaded and loaded (m along the way) */
  stops: readonly [number, number]
}

export interface Plan {
  pairs: Spot[]
  round: Round | null
  heaps: { market: Spot | null; store: Spot | null; forge: Spot | null }
  tender: Post[]
  supplier: Post[]
  scout: Post[]
  /** the watchtower's deck */
  tower: (Spot & { deck: number }) | null
}

/** Room for a circle of `r` here? */
export function free(shapes: readonly Shape[], x: number, z: number, r: number): boolean {
  const out = pushOut(shapes, x, z, r)
  return out.free && Math.hypot(out.x - x, out.z - z) < 1e-3
}

const clearWay = (shapes: readonly Shape[], a: Spot, b: Spot): boolean => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3) || 1
  for (let i = 0; i <= n; i++) if (!free(shapes, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, YARD.body)) return false
  return true
}

export function roundOf(m: number, size = 1): Round {
  const n = 96
  const raw: number[] = []
  let length = 0
  for (let i = 0; i <= n * 8; i++) {
    const a = (i / (n * 8)) * Math.PI * 2
    raw.push(m * (ROUND.x + Math.cos(a) * ROUND.rx * size), ROUND.z + Math.sin(a) * ROUND.rz * size)
    if (i) length += Math.hypot(raw[i * 2] - raw[i * 2 - 2], raw[i * 2 + 1] - raw[i * 2 - 1])
  }
  const line = new Float64Array(n * 2)
  let at = 0
  let gone = 0
  for (let i = 0; i < n; i++) {
    const want = (length * i) / n
    let step = Math.hypot(raw[at * 2 + 2] - raw[at * 2], raw[at * 2 + 3] - raw[at * 2 + 1])
    while (gone + step < want) {
      gone += step
      at++
      step = Math.hypot(raw[at * 2 + 2] - raw[at * 2], raw[at * 2 + 3] - raw[at * 2 + 1])
    }
    const k = (want - gone) / step
    line[i * 2] = raw[at * 2] + (raw[at * 2 + 2] - raw[at * 2]) * k
    line[i * 2 + 1] = raw[at * 2 + 1] + (raw[at * 2 + 3] - raw[at * 2 + 1]) * k
  }
  // (it goes round from the market side towards the gate wall)
  return { line, length, stops: [length * 0.965, length * 0.4] }
}

/** The place `s` metres along a round, into `out`. */
export function along(r: Round, s: number, out: Spot): void {
  const n = r.line.length / 2
  const f = ((((s / r.length) % 1) + 1) % 1) * n
  const i = Math.floor(f) % n
  const j = (i + 1) % n
  const k = f - Math.floor(f)
  out.x = r.line[i * 2] + (r.line[j * 2] - r.line[i * 2]) * k
  out.z = r.line[i * 2 + 1] + (r.line[j * 2 + 1] - r.line[i * 2 + 1]) * k
}

const facing = (at: Spot, to: Spot): Post => ({ x: at.x, z: at.z, yaw: Math.atan2(to.x - at.x, to.z - at.z) })

/** The watchtower among all that is solid: a tall square of its own size, the one nearest the watch's corner. */
export function towerOf(shapes: readonly Shape[], t: number): Plan['tower'] {
  let best: Plan['tower'] = null
  let far = 9
  for (const s of shapes) {
    if (s.pts.length !== 4 || Math.abs(s.maxX - s.minX - 3.72) > 0.1 || Math.abs(s.maxZ - s.minZ - 3.72) > 0.1 || s.height < 4 || s.height > 14) continue
    const x = (s.minX + s.maxX) / 2
    const z = (s.minZ + s.maxZ) / 2
    const d = Math.hypot(x + t * 34.6, z + 29)
    if (d >= far) continue
    far = d
    best = { x, z, deck: s.height + 0.16 }
  }
  return best
}

/** Everybody's place in this yard. What has no room is left out. */
export function arrange(layout: BaseLayout, shapes: readonly Shape[], quality: Quality): Plan {
  const m = sideOf(layout, 'marketplace')
  const t = Math.sign(zoneOf(layout, 'training-ground').centre.x)
  const cast = CAST[quality]
  const pairs: Spot[] = []
  for (const r of RINGS) {
    if (pairs.length >= cast.pairs) break
    const at = { x: t * r.x, z: r.z }
    if (free(shapes, at.x, at.z, YARD.ring) && pairs.every((p) => Math.hypot(p.x - at.x, p.z - at.z) >= YARD.pairs)) pairs.push(at)
  }
  let round: Round | null = null
  for (const size of ROUND.sizes) {
    const r = roundOf(m, size)
    let clear = true
    for (let i = 0; clear && i < r.line.length; i += 2) clear = free(shapes, r.line[i], r.line[i + 1], YARD.cart)
    if (!clear) continue
    round = r
    break
  }
  const heap = (h: Spot): Spot | null => (free(shapes, m * h.x, h.z, YARD.heap) ? { x: m * h.x, z: h.z } : null)
  const heaps: Plan['heaps'] = { market: heap(HEAPS.market), store: heap(HEAPS.store), forge: heap(HEAPS.forge) }
  // two places at a heap, from one to the other without stepping over it
  const beside = (h: Spot | null, ax: number, az: number, bx: number, bz: number): Post[] => {
    if (!h) return []
    const a = facing({ x: h.x + m * ax, z: h.z + az }, h)
    const b = facing({ x: h.x + m * bx, z: h.z + bz }, h)
    return clearWay(shapes, a, b) ? [a, b] : []
  }
  const tower = towerOf(shapes, t)
  const w = -t
  const walk = [{ x: w * 21, z: -27.2 }, { x: w * 29.3, z: -27.2 }]
  const scout = cast.scout && clearWay(shapes, walk[0], walk[1])
    ? [facing(walk[0], { x: w * 14, z: -20 }), facing(walk[1], tower ?? { x: w * 34.6, z: -29 })] : []
  return {
    pairs, round, heaps, scout, tower: cast.tower ? tower : null,
    tender: cast.tender ? beside(heaps.market, -1.02, -1.05, -1.02, 1.15) : [],
    supplier: cast.supplier ? beside(heaps.forge, -1.1, 1.02, 1.1, 1.02) : [],
  }
}

/** The places others should leave to ours. */
export function reserved(p: Plan): Spot[] {
  const out: Spot[] = []
  for (const c of p.pairs) for (const [x, z] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) out.push({ x: c.x + x, z: c.z + z })
  for (const h of [p.heaps.market, p.heaps.store, p.heaps.forge]) if (h) out.push({ x: h.x, z: h.z })
  for (const list of [p.tender, p.supplier, p.scout]) {
    if (!list.length) continue
    const [a, b] = list
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / YARD.marks))
    for (let i = 0; i <= n; i++) out.push({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n })
  }
  if (p.round) {
    const n = Math.ceil(p.round.length / YARD.marks)
    for (let i = 0; i < n; i++) {
      const at = { x: 0, z: 0 }
      along(p.round, (p.round.length * i) / n, at)
      out.push(at)
    }
  }
  return out
}

/** The same places as before? (Then nobody has to be sent anywhere.) */
export const sameAs = (p: Plan): string =>
  JSON.stringify([p.pairs, p.round && p.round.length, p.heaps, p.tender, p.supplier, p.scout, p.tower])
