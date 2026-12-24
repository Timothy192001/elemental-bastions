// Finds the roads: what is laid down first, then the shortest turn-shy way from every site to what is already there. Pure.
import type { Point, Rect } from '../../layout/index.ts'
import { inRectBy, overlaps } from './ortho.ts'
import { HALF_WIDTH, ROAD_TIERS, type CityGap, type CityRoadInput, type RoadClass, type RoadRun, type RoadSite, type RoadTier } from './types.ts'

const cm = (v: number): number => Math.round(v * 100) / 100
const RANK: Readonly<Record<RoadClass, number>> = { lane: 0, street: 1, avenue: 2 }

/** Room a bridge's ends need on the banks: no road turns or meets another there. */
export const BANK = 2.6
/** What a turn and a new bridge cost, in metres of road. */
const TURN = 7
const CROSSING = 45
/** How much dearer it is to run close beside a road that is there already. */
const BESIDE = 5

export const gapRect = (g: CityGap): Rect => ({
  minX: Math.min(g.start.x, g.end.x) - (g.start.x === g.end.x ? g.half : 0),
  maxX: Math.max(g.start.x, g.end.x) + (g.start.x === g.end.x ? g.half : 0),
  minZ: Math.min(g.start.z, g.end.z) - (g.start.x === g.end.x ? 0 : g.half),
  maxZ: Math.max(g.start.z, g.end.z) + (g.start.x === g.end.x ? 0 : g.half),
})
export const gapAxis = (g: CityGap): 'x' | 'z' => (g.start.x === g.end.x ? 'z' : 'x')

export function runRect(r: Pick<RoadRun, 'axis' | 'at' | 'from' | 'to' | 'half'>): Rect {
  return r.axis === 'x'
    ? { minX: r.from, maxX: r.to, minZ: r.at - r.half, maxZ: r.at + r.half }
    : { minX: r.at - r.half, maxX: r.at + r.half, minZ: r.from, maxZ: r.to }
}

interface Piece {
  kind: RoadClass
  half: number
  since: RoadTier
}

export interface Routed {
  /** Every road of every tier, cut wherever its width, class or tier changes. */
  runs: RoadRun[]
  unreached: Set<string>
}

/** Roads for all five tiers at once, tier by tier, so a higher tier only ever adds to a lower one. */
export function routeRoads(input: Required<CityRoadInput>, hub: Point): Routed {
  const { sites, blocks, trunks, gaps, plazas } = input
  for (const t of trunks) if (t.start.x !== t.end.x && t.start.z !== t.end.z) throw new Error(`road ${t.id} must run along x or z`)
  for (const g of gaps) if (g.start.x !== g.end.x && g.start.z !== g.end.z) throw new Error(`channel ${g.id} must run along x or z`)

  const line = (pick: (p: Point) => number): number[] =>
    [...new Set([hub, ...sites, ...plazas, ...trunks.flatMap((t) => [t.start, t.end])].map((p) => cm(pick(p))))].sort((a, b) => a - b)
  const xs = line((p) => p.x)
  const zs = line((p) => p.z)
  const ix = new Map(xs.map((v, i) => [v, i]))
  const iz = new Map(zs.map((v, i) => [v, i]))
  const W = xs.length
  const H = zs.length
  const node = (p: Point): number => iz.get(cm(p.z))! * W + ix.get(cm(p.x))!
  const nx = (n: number): number => xs[n % W]
  const nz = (n: number): number => zs[(n / W) | 0]

  // A piece belongs to the node at its lower end: `along[0]` runs on along x, `along[1]` along z.
  const along: (Piece | undefined)[][] = [new Array(W * H), new Array(W * H)]
  const touched = new Uint8Array(W * H)
  const lay = (from: number, to: number, p: Piece): void => {
    const axis = nz(from) === nz(to) ? 0 : 1
    const step = axis ? W : 1
    touched[Math.min(from, to)] = 1
    for (let n = Math.min(from, to); n < Math.max(from, to); n += step) {
      const old = along[axis][n]
      // The wider road keeps its width; whichever came first keeps its tier.
      if (!old) along[axis][n] = { ...p }
      else if (p.half > old.half && p.since === old.since) Object.assign(old, { half: p.half, kind: RANK[p.kind] > RANK[old.kind] ? p.kind : old.kind })
      touched[n + step] = 1
    }
  }

  const banks = gaps.map((g) => ({ axis: gapAxis(g), rect: gapRect(g) }))
  /** 0 clear, 1 on or beside a channel. */
  const wet = new Uint8Array(W * H)
  for (const b of banks) for (let n = 0; n < W * H; n++) if (inRectBy(b.rect, nx(n), nz(n), BANK + HALF_WIDTH.lane)) wet[n] = 1

  const half = HALF_WIDTH.lane
  const shut = (r: Rect): boolean => blocks.some((b) => overlaps(b, r, -0.02))
  const known = [new Int8Array(W * H), new Int8Array(W * H)]
  /** Whether a lane fits from node `n` to the next along an axis: 1 yes, 2 no. */
  const fits = (axis: number, n: number): boolean => {
    if (!known[axis][n]) {
      const m = n + (axis ? W : 1)
      const r = runRect(axis ? { axis: 'z', at: nx(n), from: nz(n), to: nz(m), half } : { axis: 'x', at: nz(n), from: nx(n), to: nx(m), half })
      const drowned = banks.some((b) => b.axis === (axis ? 'z' : 'x') && overlaps(b.rect, r, 1))
      known[axis][n] = drowned || shut(r) ? 2 : 1
    }
    return known[axis][n] === 1
  }
  const crossings = (axis: number, n: number): number => {
    const m = n + (axis ? W : 1)
    let c = 0
    for (const b of banks) {
      if (b.axis === (axis ? 'z' : 'x')) continue
      const [lo, hi, a0, a1] = axis ? [b.rect.minZ, b.rect.maxZ, nz(n), nz(m)] : [b.rect.minX, b.rect.maxX, nx(n), nx(m)]
      const [q, q0, q1] = axis ? [nx(n), b.rect.minX, b.rect.maxX] : [nz(n), b.rect.minZ, b.rect.maxZ]
      const mid = (lo + hi) / 2
      if (q > q0 && q < q1 && a0 <= mid && a1 > mid) c++
    }
    return c
  }
  const beside = (axis: number, n: number): boolean => {
    // Another road along the same way within a few metres.
    const step = axis ? 1 : W
    const at = (k: number): number => (axis ? nx(k) : nz(k))
    for (const way of [-1, 1]) {
      for (let k = n + way * step; k >= 0 && k < W * H && (axis ? ((k / W) | 0) === ((n / W) | 0) : true); k += way * step) {
        const p = along[axis][k]
        const d = Math.abs(at(k) - at(n))
        if (d > 9) break
        if (p && d < p.half + half + 2) return true
      }
    }
    return false
  }

  const cost = new Float64Array(W * H * 4)
  const from = new Int32Array(W * H * 4)
  const unreached = new Set<string>()
  const connect = (site: RoadSite): void => {
    const start = node(site)
    if (touched[start]) return
    // Dijkstra over node and way in, from the door to the first piece of road met.
    cost.fill(Infinity)
    const heap: [number, number][] = []
    const push = (c: number, k: number): void => {
      heap.push([c, k])
      for (let i = heap.length - 1; i > 0;) {
        const up = (i - 1) >> 1
        if (heap[up][0] <= heap[i][0]) break
        ;[heap[up], heap[i]] = [heap[i], heap[up]]
        i = up
      }
    }
    const pop = (): [number, number] => {
      const top = heap[0]
      const last = heap.pop()!
      if (heap.length) {
        heap[0] = last
        for (let i = 0; ;) {
          const l = 2 * i + 1
          if (l >= heap.length) break
          const c = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l
          if (heap[i][0] <= heap[c][0]) break
          ;[heap[c], heap[i]] = [heap[i], heap[c]]
          i = c
        }
      }
      return top
    }
    // Ways: 0 +x, 1 +z, 2 -x, 3 -z. Leaving any way but straight out of the door counts as a turn.
    const face = ((Math.round((Math.PI / 2 - site.yaw) / (Math.PI / 2)) % 4) + 4) % 4
    cost[start * 4 + face] = 0
    from[start * 4 + face] = -1
    push(0, start * 4 + face)
    while (heap.length) {
      const [c, k] = pop()
      if (c > cost[k]) continue
      const n = k >> 2
      const dir = k & 3
      if (touched[n] && !wet[n]) {
        for (let at = k; from[at] >= 0; at = from[at]) lay(at >> 2, from[at] >> 2, { kind: 'lane', half, since: site.since })
        return
      }
      for (let d = 0; d < 4; d++) {
        if (d !== dir && ((d + 2) % 4 === dir || (wet[n] && n !== start))) continue
        const i = n % W
        const j = (n / W) | 0
        if ((d === 0 && i === W - 1) || (d === 1 && j === H - 1) || (d === 2 && i === 0) || (d === 3 && j === 0)) continue
        const m = n + [1, W, -1, -W][d]
        const low = Math.min(n, m)
        const axis = d & 1
        if (!fits(axis, low)) continue
        // A turn sweeps the lane's whole square.
        if (d !== dir && n !== start && shut({ minX: nx(n) - half, maxX: nx(n) + half, minZ: nz(n) - half, maxZ: nz(n) + half })) continue
        const len = Math.abs(nx(m) - nx(n)) + Math.abs(nz(m) - nz(n))
        const next = c + len * (along[axis][low] ? 1 : beside(axis, low) ? BESIDE : 1) + (d === dir ? 0 : TURN) + crossings(axis, low) * CROSSING
        const q = m * 4 + d
        if (next < cost[q]) {
          cost[q] = next
          from[q] = k
          push(next, q)
        }
      }
    }
    unreached.add(site.id)
  }

  // A square is part of the network: whatever reaches its middle is there.
  touched[node(hub)] = 1
  for (const t of ROAD_TIERS) {
    for (const r of trunks) if (r.since === t) lay(node(r.start), node(r.end), { kind: r.kind, half: r.half ?? HALF_WIDTH[r.kind], since: t })
    for (const p of plazas) if (p.since === t) touched[node(p)] = 1
    const now = sites.filter((s) => s.since === t).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || (a.id < b.id ? -1 : 1))
    for (const s of now) connect(s)
  }

  const runs: RoadRun[] = []
  for (const axis of [0, 1]) {
    const step = axis ? W : 1
    for (let a = 0; a < (axis ? W : H); a++) {
      let open: RoadRun | undefined
      for (let b = 0; b < (axis ? H : W) - 1; b++) {
        const n = axis ? b * W + a : a * W + b
        const p = along[axis][n]
        const lo = axis ? zs[b] : xs[b]
        const hi = axis ? nz(n + step) : nx(n + step)
        if (p && open && open.to === lo && open.kind === p.kind && open.half === p.half && open.since === p.since) open.to = hi
        else if (p) {
          open = { id: `${axis ? 'z' : 'x'}${runs.length}`, axis: axis ? 'z' : 'x', at: axis ? xs[a] : zs[a], from: lo, to: hi, ...p }
          runs.push(open)
        }
      }
    }
  }
  return { runs, unreached }
}

