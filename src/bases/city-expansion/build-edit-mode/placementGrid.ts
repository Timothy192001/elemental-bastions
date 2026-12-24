// Where a piece may stand. Pure: no DOM, no three.js.
//
// Middles snap to the grid and turns to quarters, but only once the player moves a piece: what the city came with
// stands at odd angles, and stays as it is until it is touched.
import { distanceToPolygon, distanceToSegment, inPolygon, polygonsOverlap, type Point, type Polygon, type Rect } from '../../layout/index.ts'
import { GROUP_LIMIT, pieceInfo, type Box, type PieceKind } from './catalog.ts'

export interface Piece {
  id: number
  kind: PieceKind
  x: number
  z: number
  yaw: number
  /** Left out: 1 and 0. */
  scale?: number
  variant?: number
}

/** A strip somebody walks along. */
export interface Lane {
  a: Point
  b: Point
  width: number
  /** The city's own streets, or only the townsfolk's way. */
  street: boolean
}

export interface EditSite {
  /** The clear ground inside the walls. */
  inner: Rect
  lanes: readonly Lane[]
  /** Everything solid that is not the player's to move. */
  blocked: readonly Polygon[]
  /** Ground one can walk on but not build on: the fighting ring, doorsteps, room round things. */
  reserved: readonly Polygon[]
  /** Where somebody stands: nothing is put on them. */
  people: readonly Point[]
  /** The way in, and the places one must be able to walk to from there. */
  start: Point
  goals: readonly Point[]
}

export type Refusal = 'outside' | 'street' | 'people' | 'blocked' | 'occupied' | 'cut-off' | 'limit'

export const REFUSALS: Readonly<Record<Refusal, string>> = {
  outside: 'Too close to the city wall',
  street: 'The street must stay clear',
  people: 'Somebody stands or walks here',
  blocked: 'This ground is taken',
  occupied: 'One of your pieces is in the way',
  'cut-off': 'This would wall off part of the city',
  limit: 'No more of these fit in one city',
}

export const GRID = {
  /** the walkability check's cells, and the room a walker needs (m) */
  cell: 0.5,
  body: 0.5,
  /** pieces may touch: overlaps less deep than this do not count */
  slack: 0.02,
  people: 0.75,
} as const

const QUARTER = Math.PI / 2

export const snap = (v: number, step: number): number => Math.round(v / step) * step || 0

/** The next quarter turn from any angle, in 0 .. 2 pi. */
export function nextTurn(yaw: number, dir: 1 | -1 = 1): number {
  const q = Math.round((yaw + dir * QUARTER) / QUARTER)
  return (((q % 4) + 4) % 4) * QUARTER
}

function place(p: Piece, b: Box, less = 0): Point[] {
  const c = Math.cos(p.yaw)
  const s = Math.sin(p.yaw)
  const k = p.scale ?? 1
  const corners = [[b.x0 * k + less, b.z0 * k + less], [b.x1 * k - less, b.z0 * k + less], [b.x1 * k - less, b.z1 * k - less], [b.x0 * k + less, b.z1 * k - less]]
  return corners.map(([x, z]) => ({ x: p.x + x * c + z * s, z: p.z + z * c - x * s }))
}

/** The ground a piece takes. */
export const pieceArea = (p: Piece, part: Box = pieceInfo(p.kind).box): Point[] => place(p, part)
const spurArea = (p: Piece): Point[] | null => {
  const { spur } = pieceInfo(p.kind)
  return spur ? place(p, spur) : null
}

/** Whether two pieces are in each other's way. */
export function piecesClash(a: Piece, b: Piece): boolean {
  const ia = pieceInfo(a.kind)
  const ib = pieceInfo(b.kind)
  const reach = (i: typeof ia, p: Piece): number => Math.hypot(Math.max(-i.box.x0, i.box.x1), Math.max(-i.box.z0, i.box.z1, i.spur?.z1 ?? 0)) * (p.scale ?? 1)
  if (Math.hypot(a.x - b.x, a.z - b.z) > reach(ia, a) + reach(ib, b)) return false
  const box = (p: Piece): Point[] => place(p, pieceInfo(p.kind).box, GRID.slack)
  if (polygonsOverlap(box(a), box(b))) return true
  // (a wall's buttress may stand in the next wall or tower: that is what a corner is)
  const fort = (i: typeof ia): boolean => i.group === 'wall' || i.group === 'tower'
  if (fort(ia) && fort(ib)) return false
  const sa = ia.spur && place(a, ia.spur, GRID.slack)
  const sb = ib.spur && place(b, ib.spur, GRID.slack)
  return (!!sa && polygonsOverlap(sa, box(b))) || (!!sb && polygonsOverlap(sb, box(a)))
}

function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point): number => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** Metres from a straight line to a shape; 0 where they meet. */
export function laneDistance(a: Point, b: Point, area: Polygon): number {
  if (inPolygon(area, a.x, a.z) || inPolygon(area, b.x, b.z)) return 0
  let best = Math.min(distanceToPolygon(area, a.x, a.z), distanceToPolygon(area, b.x, b.z))
  for (let i = 0; i < area.length; i++) {
    const p = area[i]
    if (segmentsMeet(a, b, p, area[(i + 1) % area.length])) return 0
    best = Math.min(best, distanceToSegment(a, b, p.x, p.z))
  }
  return best
}

export class PlacementGrid {
  readonly site: EditSite
  private readonly nx: number
  private readonly nz: number
  /** 1 where the city itself leaves no room for a walker. */
  private readonly fixed: Uint8Array
  private readonly now: Uint8Array
  private readonly queue: Int32Array
  private readonly goals: readonly Point[]

  constructor(site: EditSite) {
    this.site = site
    const { inner } = site
    this.nx = Math.ceil((inner.maxX - inner.minX) / GRID.cell)
    this.nz = Math.ceil((inner.maxZ - inner.minZ) / GRID.cell)
    this.fixed = new Uint8Array(this.nx * this.nz)
    this.now = new Uint8Array(this.nx * this.nz)
    this.queue = new Int32Array(this.nx * this.nz)
    for (const area of site.blocked) this.mark(this.fixed, area)
    // what the bare city cannot be walked to is not the player's doing
    this.now.set(this.fixed)
    this.flood()
    this.goals = site.goals.filter((g) => this.reached(g))
  }

  /** Why `p` may not stand here, or null if it may. `others` are the rest of the player's pieces. */
  check(p: Piece, others: readonly Piece[]): Refusal | null {
    const { site } = this
    const { inner } = site
    const info = pieceInfo(p.kind)
    const main = pieceArea(p)
    const spur = spurArea(p)
    const areas = spur ? [main, spur] : [main]
    const e = GRID.slack
    if (!areas.every((a) => a.every((c) => c.x >= inner.minX - e && c.x <= inner.maxX + e && c.z >= inner.minZ - e && c.z <= inner.maxZ + e))) return 'outside'
    for (const l of site.lanes) if (areas.some((a) => laneDistance(l.a, l.b, a) < l.width / 2 - e)) return l.street ? 'street' : 'people'
    if (site.people.some((q) => areas.some((a) => distanceToPolygon(a, q.x, q.z) < GRID.people))) return 'people'
    if ([site.blocked, site.reserved].some((list) => list.some((b) => areas.some((a) => polygonsOverlap(a, b))))) return 'blocked'
    if (others.some((o) => piecesClash(p, o))) return 'occupied'
    if (others.filter((o) => pieceInfo(o.kind).group === info.group).length >= GROUP_LIMIT[info.group]) return 'limit'
    return this.connected([...others, p]) ? null : 'cut-off'
  }

  /** Whether every place of the city can still be walked to. */
  connected(pieces: readonly Piece[]): boolean {
    this.now.set(this.fixed)
    for (const p of pieces) {
      this.mark(this.now, pieceArea(p))
      const spur = spurArea(p)
      if (spur) this.mark(this.now, spur)
    }
    this.flood()
    return this.goals.every((g) => this.reached(g))
  }

  private mark(map: Uint8Array, area: Polygon): void {
    const { inner } = this.site
    const xs = area.map((p) => p.x)
    const zs = area.map((p) => p.z)
    const at = (v: number, from: number, n: number): number => Math.max(0, Math.min(n - 1, Math.floor((v - from) / GRID.cell)))
    const i1 = at(Math.max(...xs) + GRID.body, inner.minX, this.nx)
    const j1 = at(Math.max(...zs) + GRID.body, inner.minZ, this.nz)
    for (let j = at(Math.min(...zs) - GRID.body, inner.minZ, this.nz); j <= j1; j++) {
      for (let i = at(Math.min(...xs) - GRID.body, inner.minX, this.nx); i <= i1; i++) {
        const k = j * this.nx + i
        if (!map[k] && distanceToPolygon(area, inner.minX + (i + 0.5) * GRID.cell, inner.minZ + (j + 0.5) * GRID.cell) < GRID.body) map[k] = 1
      }
    }
  }

  /** Marks with 2 every cell a walker gets to from the start. */
  private flood(): void {
    const { now, queue, nx, nz } = this
    let head = 0
    let tail = 0
    const go = (k: number): void => {
      if (now[k]) return
      now[k] = 2
      queue[tail++] = k
    }
    for (const k of this.cellsNear(this.site.start)) go(k)
    while (head < tail) {
      const k = queue[head++]
      const i = k % nx
      if (i > 0) go(k - 1)
      if (i < nx - 1) go(k + 1)
      if (k >= nx) go(k - nx)
      if (k < nx * (nz - 1)) go(k + nx)
    }
  }

  private reached(p: Point): boolean {
    return this.cellsNear(p).some((k) => this.now[k] === 2)
  }

  /** The cells within a step of a place. */
  private cellsNear(p: Point): number[] {
    const { inner } = this.site
    const i0 = Math.floor((p.x - inner.minX) / GRID.cell)
    const j0 = Math.floor((p.z - inner.minZ) / GRID.cell)
    const out: number[] = []
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) if (i >= 0 && j >= 0 && i < this.nx && j < this.nz) out.push(j * this.nx + i)
    return out
  }
}

/** The piece a line of sight meets first (`dir` need not be a unit), or null. */
export function pieceOnRay(pieces: readonly Piece[], from: readonly [number, number, number], dir: readonly [number, number, number]): Piece | null {
  let best: Piece | null = null
  let nearest = Infinity
  for (const p of pieces) {
    const { box, height } = pieceInfo(p.kind)
    const k = p.scale ?? 1
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const dx = from[0] - p.x
    const dz = from[2] - p.z
    const o = [dx * c - dz * s, from[1], dz * c + dx * s]
    const d = [dir[0] * c - dir[2] * s, dir[1], dir[2] * c + dir[0] * s]
    // (a little larger than life, so that a thumb can find a barrel)
    const lo = [box.x0 * k - 0.15, 0, box.z0 * k - 0.15]
    const hi = [box.x1 * k + 0.15, height * k, box.z1 * k + 0.15]
    let t0 = 0
    let t1 = Infinity
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) {
        if (o[i] < lo[i] || o[i] > hi[i]) t1 = -1
        continue
      }
      const a = (lo[i] - o[i]) / d[i]
      const b = (hi[i] - o[i]) / d[i]
      t0 = Math.max(t0, Math.min(a, b))
      t1 = Math.min(t1, Math.max(a, b))
    }
    if (t0 <= t1 && t0 < nearest) {
      nearest = t0
      best = p
    }
  }
  return best
}
