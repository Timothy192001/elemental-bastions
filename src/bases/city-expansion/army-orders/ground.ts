// The city as the garrison knows it (pure): where it may walk, the ways up the walls and towers, and where each order is
// carried out. Made from a base layout, and from the real wall walks and stairs when the walls hand them over.
import type { BaseLayout } from '../../layout/index.ts'
import { buildShapes, pushOut, type BaseCollider, type Shape } from '../../walker/index.ts'

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** Ground above the yard: a level deck, or a stair from its foot to its head. The fortress walls' `walkways` fit as they are. */
export interface Walkway {
  id: string
  kind: 'deck' | 'stair'
  from: Vec3
  to: Vec3
  width: number
}

/** A way walked on its line, up from the yard (its first point). */
export interface Rail {
  id: string
  points: readonly Vec3[]
  /** metres along to each point */
  at: readonly number[]
  length: number
  /** where the beat proper begins (the head of the stair) */
  beat: number
  /** the stretch inside a tower, where nobody is seen */
  hidden: readonly [number, number] | null
}

export interface Spot {
  x: number
  z: number
  yaw: number
}

export interface Tower {
  id: string
  /** in the yard, in front of the door, looking away from it */
  door: Spot
  platform: Vec3
  /** room to stand round the platform's middle; 0 where nobody can go up */
  radius: number
}

export interface ArmyGround {
  shapes: readonly Shape[]
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** paved ways, which soldiers keep to where they can */
  paved: (x: number, z: number) => boolean
  beats: readonly Rail[]
  towers: readonly Tower[]
  courtyard: Spot
  /** the lane squads drill up and down, `half` metres each way along its yaw */
  drill: Spot & { half: number }
  gate: Spot
  /** where squads stand when no order runs, and where the captain does */
  posts: readonly Spot[]
  captain: Spot
}

export function makeRail(id: string, points: readonly Vec3[], beatFrom: number, hidden: readonly [number, number] | null = null): Rail {
  const at = [0]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    at.push(at[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
  }
  return { id, points, at, length: at[at.length - 1], beat: at[beatFrom], hidden: hidden ? [at[hidden[0]], at[hidden[1]]] : null }
}

export interface RailPoint extends Vec3 {
  /** the way on, along the ground */
  yaw: number
  /** metres up for each metre along the ground */
  slope: number
}

export function railAt(r: Rail, s: number, out: RailPoint): RailPoint {
  let i = 1
  while (i < r.at.length - 1 && s > r.at[i]) i++
  const a = r.points[i - 1], b = r.points[i], len = r.at[i] - r.at[i - 1]
  const k = len > 0 ? Math.max(0, Math.min(1, (s - r.at[i - 1]) / len)) : 0
  out.x = a.x + (b.x - a.x) * k
  out.y = a.y + (b.y - a.y) * k
  out.z = a.z + (b.z - a.z) * k
  const flat = Math.hypot(b.x - a.x, b.z - a.z)
  out.yaw = Math.atan2(b.x - a.x, b.z - a.z)
  out.slope = flat > 0.05 ? (b.y - a.y) / flat : 0
  return out
}

/** One beat for every stair that meets a deck: up it, onto the wall walk and along every deck that carries on from there. */
export function beatsFrom(walkways: readonly Walkway[]): Rail[] {
  const beats: Rail[] = []
  const decks = walkways.filter((w) => w.kind === 'deck')
  for (const s of walkways) {
    if (s.kind !== 'stair') continue
    const [foot, head] = s.from.y <= s.to.y ? [s.from, s.to] : [s.to, s.from]
    const len = Math.hypot(head.x - foot.x, head.z - foot.z) || 1
    const ux = (head.x - foot.x) / len, uz = (head.z - foot.z) / len
    /** How far along the stair's own direction, and how far to its side. */
    const along = (p: Vec3): number => (p.x - head.x) * ux + (p.z - head.z) * uz
    const side = (p: Vec3): number => (p.x - head.x) * -uz + (p.z - head.z) * ux
    const level = decks.filter((d) => Math.abs(d.from.y - head.y) < 0.4 && Math.abs(d.to.y - head.y) < 0.4 && Math.abs(side(d.from) - side(d.to)) < 0.3)
      .map((d) => ({ lo: Math.min(along(d.from), along(d.to)), hi: Math.max(along(d.from), along(d.to)), side: side(d.from), y: d.from.y, width: d.width }))
    // (a landing's length past the last step, the turn onto the walk is made)
    const turn = 0.7
    const first = level.find((d) => d.lo <= turn && d.hi >= turn && Math.abs(d.side) < 4)
    if (!first) continue
    let lo = first.lo
    for (let grew = true; grew;) {
      grew = false
      for (const d of level) if (Math.abs(d.side - first.side) < 0.3 && d.hi >= lo - 0.3 && d.lo < lo - 0.01) {
        lo = d.lo
        grew = true
      }
    }
    const p = (a: number, b: number): Vec3 => ({ x: head.x + ux * a - uz * b, y: head.y, z: head.z + uz * a + ux * b })
    beats.push(makeRail(s.id, [{ ...foot }, { ...head }, p(turn, 0), p(turn, first.side), p(lo + 1, first.side)], 3))
  }
  return beats
}

/** The starter base's own wall walks: the same places as the fortress walls build them for this layout. */
export function starterWalkways(layout: BaseLayout): Walkway[] {
  const { inner, height, thickness } = layout.walls
  const out: Walkway[] = [], corner = inner.maxX - 1.22, near = [10.2, 3.2]
  for (const [i, sign] of [1, -1].entries()) {
    const z = sign * (Math.abs(sign > 0 ? inner.maxZ : inner.minZ) + thickness * 0.463), stair = sign * (inner.maxZ - 0.75)
    for (const side of [-1, 1]) {
      const id = `${sign > 0 ? 'front' : 'back'}-${side < 0 ? 'left' : 'right'}`, foot = i === 0 ? 22.82 : 19.3
      out.push(
        { id: `${id}/stair`, kind: 'stair', from: { x: side * foot, y: 0, z: stair }, to: { x: side * (foot + 9.52), y: height, z: stair }, width: 1.5 },
        { id: `${id}/walk`, kind: 'deck', from: { x: side * near[i], y: height, z }, to: { x: side * corner, y: height, z }, width: 2.2 },
      )
    }
  }
  const tower = (id: string, x: number, z: number, along: 'x' | 'z'): Walkway => ({
    id: `${id}-platform`, kind: 'deck', width: 4.4,
    from: { x: x - (along === 'x' ? 2.2 : 0), y: 13, z: z - (along === 'z' ? 2.2 : 0) }, to: { x: x + (along === 'x' ? 2.2 : 0), y: 13, z: z + (along === 'z' ? 2.2 : 0) },
  })
  out.push(tower('tower-left', -39.52, 0, 'z'), tower('tower-right', 39.52, 0, 'z'), tower('tower-back', 0, -42.52, 'x'))
  return out
}

/** Watchtowers with a door to the yard: the decks that stand higher than the wall walk, over the middle of a wall. */
export function towersFrom(walkways: readonly Walkway[], layout: BaseLayout): Tower[] {
  const { inner, height } = layout.walls
  return walkways.filter((w) => w.kind === 'deck' && w.from.y > height + 4 && w.id.endsWith('platform')).map((w): Tower => {
    const platform = { x: (w.from.x + w.to.x) / 2, y: w.from.y, z: (w.from.z + w.to.z) / 2 }
    // The door is in the face nearest the yard.
    const x = Math.max(inner.minX + 0.9, Math.min(inner.maxX - 0.9, platform.x)), z = Math.max(inner.minZ + 0.9, Math.min(inner.maxZ - 0.9, platform.z))
    return { id: w.id.replace(/[-/]?(body-)?platform$/, ''), door: { x, z, yaw: Math.atan2(x - platform.x, z - platform.z) }, platform, radius: w.width / 2 - 0.62 }
  })
}

export interface GroundOptions {
  /** What the walls really built (`walls.walkways`). Left out: the starter base's usual ones. Empty: no way up, all orders stay on the ground. */
  walkways?: readonly Walkway[]
  /** More that stands in the way than the layout knows: statues, trees, houses. */
  colliders?: readonly BaseCollider[]
}

export function groundFromLayout(layout: BaseLayout, o: GroundOptions = {}): ArmyGround {
  const { inner } = layout.walls
  const walkways = o.walkways ?? starterWalkways(layout)
  const solids: BaseCollider[] = layout.solids.map((s) => ({ kind: 'poly', points: s.area.map((p) => [p.x, p.z] as const) }))
  const zone = (id: string) => layout.zones.find((z) => z.id === id)!
  const yard = zone('training-ground'), side = Math.sign(yard.centre.x) || 1, plaza = zone('spawn-plaza').centre
  let beats = beatsFrom(walkways), towers = towersFrom(walkways, layout)
  if (!beats.length) {
    // No way up: the beats run along the foot of the wall.
    beats = [[1, -1], [1, 1], [-1, -1], [-1, 1]].map(([front, s]) => {
      const z = front * (inner.maxZ - 1.4), p = (x: number): Vec3 => ({ x: s * x, y: 0, z })
      return makeRail(`foot-${front > 0 ? 'front' : 'back'}-${s < 0 ? 'left' : 'right'}`, [p(12), p(13), p(inner.maxX - 2)], 1)
    })
  }
  if (!towers.length) {
    towers = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]): Tower => {
      const x = sx * (inner.maxX - 3), z = sz * (inner.maxZ - 3)
      return { id: `corner-${sz > 0 ? 'front' : 'back'}-${sx < 0 ? 'left' : 'right'}`, door: { x, z, yaw: Math.atan2(-sx, -sz) }, platform: { x, y: 0, z }, radius: 0 }
    })
  }
  return {
    shapes: buildShapes([...solids, ...(o.colliders ?? [])]),
    minX: inner.minX, maxX: inner.maxX, minZ: inner.minZ, maxZ: inner.maxZ,
    paved: (x, z) => layout.zones.some((q) => x > q.bounds.minX && x < q.bounds.maxX && z > q.bounds.minZ && z < q.bounds.maxZ)
      || layout.paths.some((p) => nearLine(p.start, p.end, x, z) < p.width / 2),
    beats, towers,
    courtyard: { x: plaza.x, z: plaza.z - 2.4, yaw: 0 },
    drill: { x: side * 26, z: yard.centre.z, yaw: 0, half: 4.6 },
    gate: { x: 0, z: 30.4, yaw: 0 },
    posts: [
      { x: -6.9, z: -23.6, yaw: 0 }, { x: 6.9, z: -23.6, yaw: 0 }, { x: -7.4, z: 28.6, yaw: Math.PI }, { x: 7.4, z: 28.6, yaw: Math.PI },
      { x: side * 19, z: yard.centre.z - 6.4, yaw: 0 },
    ],
    captain: { x: plaza.x + 4.6, z: plaza.z + 3.4, yaw: Math.atan2(-4.6, -1) },
  }
}

function nearLine(a: { x: number; z: number }, b: { x: number; z: number }, x: number, z: number): number {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t)
}

export const NAV = {
  cell: 1,
  /** a soldier's own size against walls, and the little more that ways are planned with (m) */
  radius: 0.34, room: 0.46,
  /** walking off the paving costs this much more */
  rough: 1.7,
} as const

/** Finds ways across the yard: a grid worked out once, A* over it, corners then cut where the line is clear. */
export class Navigator {
  readonly ground: ArmyGround
  private readonly w: number
  private readonly h: number
  /** cost of each half cell; 0 where nobody fits */
  private readonly fine: Uint8Array
  private readonly fw: number
  private readonly fh: number
  private readonly cost: Float32Array
  private readonly from: Int32Array
  private readonly seen: Uint8Array
  private readonly heap: number[] = []
  private readonly score: Float32Array

  constructor(ground: ArmyGround) {
    this.ground = ground
    const { minX, maxX, minZ, maxZ } = ground
    this.w = Math.floor((maxX - minX) / NAV.cell) + 1
    this.h = Math.floor((maxZ - minZ) / NAV.cell) + 1
    this.fw = this.w * 2 - 1
    this.fh = this.h * 2 - 1
    this.fine = new Uint8Array(this.fw * this.fh)
    for (let j = 0; j < this.fh; j++) for (let i = 0; i < this.fw; i++) {
      const x = minX + (i * NAV.cell) / 2, z = minZ + (j * NAV.cell) / 2
      this.fine[j * this.fw + i] = this.free(x, z, NAV.room) ? (ground.paved(x, z) ? 1 : 2) : 0
    }
    const n = this.w * this.h
    this.cost = new Float32Array(n)
    this.score = new Float32Array(n)
    this.from = new Int32Array(n)
    this.seen = new Uint8Array(n)
  }

  /** Whether a soldier of this size fits here. */
  free(x: number, z: number, r: number = NAV.radius): boolean {
    const g = this.ground
    if (x < g.minX + r || x > g.maxX - r || z < g.minZ + r || z > g.maxZ - r) return false
    const p = pushOut(g.shapes, x, z, r)
    return p.free && Math.abs(p.x - x) + Math.abs(p.z - z) < 1e-6
  }

  /** The nearest place to this one where somebody can stand. */
  spot(x: number, z: number): Place {
    if (this.free(x, z)) return { x, z }
    for (let r = 0.4; r < 9; r += 0.4) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r
      if (this.free(px, pz)) return { x: px, z: pz }
    }
    return { x, z }
  }

  private ways(x: number, z: number): number {
    const g = this.ground
    const i = Math.round(((x - g.minX) * 2) / NAV.cell), j = Math.round(((z - g.minZ) * 2) / NAV.cell)
    return i < 0 || j < 0 || i >= this.fw || j >= this.fh ? 0 : this.fine[j * this.fw + i]
  }

  /** What a straight walk costs; Infinity where something stands in it. */
  straight(ax: number, az: number, bx: number, bz: number): number {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 0.25))
    let sum = 0
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, c = this.ways(x, z)
      // (the ends may stand closer to a wall than ways are planned)
      if (c === 0 && !(t * len < 0.8 || (1 - t) * len < 0.8 ? this.free(x, z, 0.2) : false)) return Infinity
      sum += c === 2 ? NAV.rough : 1
    }
    return (sum / (n + 1)) * len
  }

  /** Waypoints to `bx, bz` (the last one), or as near as anybody can get to it. */
  path(ax: number, az: number, bx: number, bz: number): Place[] {
    const g = this.ground
    if (Math.hypot(bx - ax, bz - az) < 6 && this.straight(ax, az, bx, bz) < Infinity) return [{ x: bx, z: bz }]
    const start = this.cellNear(ax, az), goal = this.cellNear(bx, bz)
    if (start < 0 || goal < 0) return [{ x: bx, z: bz }]
    const { cost, from, seen, score, heap, w, h } = this
    cost.fill(Infinity)
    seen.fill(0)
    heap.length = 0
    const gx = goal % w, gz = (goal - gx) / w
    const guess = (i: number): number => {
      const dx = Math.abs((i % w) - gx), dz = Math.abs(Math.floor(i / w) - gz)
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz)
    }
    cost[start] = 0
    from[start] = -1
    score[start] = guess(start)
    this.push(start)
    let best = start, bestLeft = guess(start)
    while (heap.length) {
      const at = this.pop()
      if (seen[at]) continue
      seen[at] = 1
      const left = guess(at)
      if (left < bestLeft) {
        best = at
        bestLeft = left
      }
      if (at === goal) break
      const cx = at % w, cz = (at - cx) / w
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue
        const nx = cx + dx, nz = cz + dz
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue
        const to = nz * w + nx, c = this.fine[nz * 2 * this.fw + nx * 2], mid = this.fine[(cz * 2 + dz) * this.fw + cx * 2 + dx]
        if (!c || !mid || seen[to]) continue
        const next = cost[at] + Math.hypot(dx, dz) * (c === 2 ? NAV.rough : 1)
        if (next >= cost[to]) continue
        cost[to] = next
        from[to] = at
        score[to] = next + guess(to)
        this.push(to)
      }
    }
    const cells: Place[] = []
    for (let i = best; i >= 0; i = from[i]) cells.push({ x: g.minX + (i % w) * NAV.cell, z: g.minZ + Math.floor(i / w) * NAV.cell })
    cells.reverse()
    if (best === goal) cells.push({ x: bx, z: bz })
    // Cut corners where that is no dearer than going round by the paving.
    const out: Place[] = []
    let here: Place = { x: ax, z: az }, i = 0
    while (i < cells.length) {
      let far = i, way = Math.hypot(cells[i].x - here.x, cells[i].z - here.z)
      let sum = way * (this.ways(cells[i].x, cells[i].z) === 2 ? NAV.rough : 1)
      for (let j = i + 1; j < cells.length; j++) {
        way = Math.hypot(cells[j].x - cells[j - 1].x, cells[j].z - cells[j - 1].z)
        sum += way * (this.ways(cells[j].x, cells[j].z) === 2 ? NAV.rough : 1)
        if (this.straight(here.x, here.z, cells[j].x, cells[j].z) <= sum * 1.02 + 0.3) far = j
        else if (j - far > 14) break
      }
      here = cells[far]
      out.push(here)
      i = far + 1
    }
    return out
  }

  private cellNear(x: number, z: number): number {
    const g = this.ground, cx = Math.round((x - g.minX) / NAV.cell), cz = Math.round((z - g.minZ) / NAV.cell)
    let best = -1, far = Infinity
    for (let r = 0; r <= 6 && best < 0; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
      const i = cx + dx, j = cz + dz
      if (i < 0 || j < 0 || i >= this.w || j >= this.h || !this.fine[j * 2 * this.fw + i * 2]) continue
      const d = Math.hypot(g.minX + i * NAV.cell - x, g.minZ + j * NAV.cell - z)
      if (d < far) {
        far = d
        best = j * this.w + i
      }
    }
    return best
  }

  // A small binary heap on `score`.
  private push(i: number): void {
    const { heap, score } = this
    let k = heap.push(i) - 1
    while (k > 0) {
      const p = (k - 1) >> 1
      if (score[heap[p]] <= score[heap[k]]) break
      ;[heap[p], heap[k]] = [heap[k], heap[p]]
      k = p
    }
  }

  private pop(): number {
    const { heap, score } = this, top = heap[0], last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      for (let k = 0; ;) {
        const l = k * 2 + 1, r = l + 1
        let m = k
        if (l < heap.length && score[heap[l]] < score[heap[m]]) m = l
        if (r < heap.length && score[heap[r]] < score[heap[m]]) m = r
        if (m === k) break
        ;[heap[m], heap[k]] = [heap[k], heap[m]]
        k = m
      }
    }
    return top
  }
}

export interface Place {
  x: number
  z: number
}
