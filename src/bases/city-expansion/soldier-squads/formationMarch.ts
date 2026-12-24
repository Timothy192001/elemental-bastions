// Soldiers marching in formation (pure): a squad is a column of files that follows its way like one body, in step, halts
// alongside a wall, turns to face it, stands its watch, and marches home. Every soldier's place is the way's own point as far
// back as their rank, and as far aside as their file: ranks wheel round corners, and nobody can drift out of the column.
import { makeRng } from '../../core/index.ts'
import type { March, Point } from './openGround.ts'

export const DRILL = {
  /** Metres from rank to rank and from file to file, shoulder to shoulder with a shield between. */
  rank: 1.15, file: 0.88,
  /** m/s: a steady march in full gear. */
  pace: 1.35,
  /** Seconds to get going and to come to a halt. */
  ease: 0.55,
  /** Corners are rounded to this radius where there is room (m). */
  corner: 4.5,
  /** Seconds standing at the wall, and at the barracks; and what the seed adds. */
  watch: 26, rest: 12, more: 8,
  /** Fastest turn on the spot, rad/s; each rank turns this much after the one before it (s). */
  turn: 3.4, ripple: 0.07,
  /** The column stops for whoever is this near to its path: this far ahead, this much to each side (m). */
  ahead: 2.4, aside: 0.55,
  /** Free road between one squad and the next (m). */
  gap: 1.6,
  /** Half a soldier (m). */
  body: 0.36,
} as const

export type SquadState = 'muster' | 'march' | 'watch' | 'return'

export interface MarchSoldier {
  readonly id: number
  readonly squad: number
  readonly rank: number
  readonly file: number
  /** Carries the squad's colours. */
  readonly bearer: boolean
  /** A number 0..1 that is this soldier's own (height, dye). */
  readonly own: number
  x: number
  z: number
  yaw: number
  /** Steps taken, in strides (two steps): the whole squad's, for they keep step. */
  stride: number
  /** 0 stands, 1 marches. */
  going: number
}

/** A way with its corners rounded, asked for by distance. */
export class Way {
  readonly length: number
  private readonly x: number[] = []
  private readonly z: number[] = []
  private readonly s: number[] = []

  constructor(points: readonly Point[], corner: number = DRILL.corner, straight = 0) {
    const pts = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.05)
    if (pts.length < 2) throw new Error('a way needs two points')
    const add = (x: number, z: number): void => {
      const n = this.x.length, d = n ? Math.hypot(x - this.x[n - 1], z - this.z[n - 1]) : 0
      if (n && d < 1e-6) return
      this.x.push(x)
      this.z.push(z)
      this.s.push(n ? this.s[n - 1] + d : 0)
    }
    add(pts[0].x, pts[0].z)
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]]
      const la = Math.hypot(a.x - b.x, a.z - b.z), lc = Math.hypot(c.x - b.x, c.z - b.z)
      const ux = (a.x - b.x) / la, uz = (a.z - b.z) / la, vx = (c.x - b.x) / lc, vz = (c.z - b.z) / lc
      const half = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz))) / 2
      if (Math.PI - half * 2 < 0.02) {
        add(b.x, b.z)
        continue
      }
      // the first and the last stretch stay straight for as long as the column is
      const room = (l: number, end: boolean): number => (end ? Math.max(0.3, l - straight) : l / 2)
      const cut = Math.min(corner / Math.tan(half), room(la, i === 1), room(lc, i === pts.length - 2))
      const n = Math.max(3, Math.ceil(cut / 0.3))
      for (let k = 0; k <= n; k++) {
        const t = k / n, p = (1 - t) * (1 - t), q = t * t
        add(b.x + ux * cut * p + vx * cut * q, b.z + uz * cut * p + vz * cut * q)
      }
    }
    add(pts[pts.length - 1].x, pts[pts.length - 1].z)
    this.length = this.s[this.s.length - 1]
  }

  /** The point `s` metres along and the way's direction there (both ends go straight on). */
  at(s: number, out: { x: number; z: number; dx: number; dz: number }): void {
    const S = this.s
    let lo = 0, hi = S.length - 2
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (S[m] <= s) lo = m
      else hi = m - 1
    }
    const l = S[lo + 1] - S[lo], dx = (this.x[lo + 1] - this.x[lo]) / l, dz = (this.z[lo + 1] - this.z[lo]) / l
    const k = s - S[lo]
    out.x = this.x[lo] + dx * k
    out.z = this.z[lo] + dz * k
    // the direction blends from piece to piece, so nobody turns in clicks
    const n = k / l < 0.5 ? Math.max(0, lo - 1) : Math.min(S.length - 2, lo + 1)
    const ln = S[n + 1] - S[n], w = Math.abs(k / l - 0.5) * Math.min(1, ln / l)
    const ex = dx + ((this.x[n + 1] - this.x[n]) / ln - dx) * w, ez = dz + ((this.z[n + 1] - this.z[n]) / ln - dz) * w
    const e = Math.hypot(ex, ez) || 1
    out.dx = ex / e
    out.dz = ez / e
  }
}

export const columnLength = (size: number, files: number): number => (Math.ceil(size / files) - 1) * DRILL.rank
/** What `planMarches` needs for a squad of this size: the column's length, and its width with shoulders. */
export const columnRoom = (size: number, files: number): { length: number; width: number } => ({ length: columnLength(size, files), width: (files - 1) * DRILL.file + DRILL.body * 2 })

export interface MarchingSquad {
  readonly id: number
  readonly soldiers: readonly MarchSoldier[]
  readonly march: March
  state: SquadState
  /** Seconds in this state. */
  t: number
  /** m/s now. */
  speed: number
  /** Stopped by somebody in the way. */
  held: boolean
}

interface Column extends MarchingSquad {
  soldiers: MarchSoldier[]
  way: Way
  length: number
  half: number
  /** Where the first rank is along the way. */
  s: number
  stride: number
  wait: number
  /** Who set out first has the road. */
  turn: number
  /** The way's points, half a metre apart. */
  line: Point[]
}

export interface MarchOptions {
  marches: readonly March[]
  size: number
  files: number
  seed: number
  /** Ground covered by one stride (two steps) of the soldiers' walk, metres. */
  strideLength?: number
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class SquadMarch {
  readonly squads: readonly MarchingSquad[]
  readonly soldiers: readonly MarchSoldier[]
  private readonly columns: Column[]
  private readonly stride: number
  private readonly rnd: () => number
  /** Everybody goes out before anybody comes home, so no two columns meet head on. */
  private out = true
  private turns = 0
  private readonly p = { x: 0, z: 0, dx: 0, dz: 1 }

  constructor(o: MarchOptions) {
    this.stride = o.strideLength ?? 1.5
    this.rnd = makeRng((o.seed | 0) * 977 + 13)
    const files = Math.max(1, Math.floor(o.files)), size = Math.max(1, Math.floor(o.size)), length = columnLength(size, files)
    let id = 0
    this.columns = o.marches.map((march, n): Column => {
      const soldiers = Array.from({ length: size }, (_, i): MarchSoldier => {
        const rank = Math.floor(i / files), inRank = Math.min(files, size - rank * files)
        // a last rank that is not full closes on the middle
        const file = (i % files) - (inRank - 1) / 2
        return { id: id++, squad: n, rank, file, bearer: i === Math.floor((Math.min(files, size) - 1) / 2) && size > 3, own: this.rnd(), x: 0, z: 0, yaw: 0, stride: 0, going: 0 }
      })
      const c: Column = {
        id: n, march, soldiers, way: new Way(march.way, DRILL.corner, length), length, half: ((files - 1) / 2) * DRILL.file, s: length, stride: 0,
        state: 'muster', t: 0, speed: 0, held: false, wait: 3 + this.rnd() * 3, turn: 0, line: [],
      }
      for (let s = 0; s <= c.way.length; s += 0.5) {
        c.way.at(s, this.p)
        c.line.push({ x: this.p.x, z: this.p.z })
      }
      for (const m of soldiers) this.place(c, m, 0, true)
      return c
    })
    this.squads = this.columns
    this.soldiers = this.columns.flatMap((c) => c.soldiers)
  }

  /** Seconds go by. Whoever is in `people` is never walked into: the column halts for them. */
  update(dt: number, people: readonly Point[] = []): void {
    if (!(dt > 0)) return
    // a page that slept wakes to a short step, not to a leap
    for (let left = Math.min(dt, 0.5); left > 1e-6; left -= 1 / 15) this.tick(Math.min(left, 1 / 15), people)
  }

  /** Sends every squad that is at the barracks on its way now, one after the other. */
  sound(): void {
    if (this.out) for (const c of this.columns) if (c.state === 'muster') c.wait = 0
  }

  private tick(dt: number, people: readonly Point[]): void {
    const { columns } = this
    // the order of march: first out is last home
    if (this.out ? columns.every((c) => c.state === 'watch' && c.t > c.wait) : columns.every((c) => c.state === 'muster')) {
      this.out = !this.out
      for (const c of columns) c.wait = this.out ? DRILL.rest + this.rnd() * DRILL.more : 0
    }
    const from: SquadState = this.out ? 'muster' : 'watch', to: SquadState = this.out ? 'march' : 'return'
    const order = this.out ? columns : [...columns].reverse()
    const next = order.find((c) => c.state === from)
    if (next && next.t > next.wait && !this.mustYield(next, this.out ? 1 : -1)) this.enter(next, to)

    for (const c of columns) {
      c.t += dt
      const way = c.state === 'march' ? 1 : c.state === 'return' ? -1 : 0
      const end = way > 0 ? c.way.length : c.length, left = Math.abs(end - c.s)
      c.held = way !== 0 && (this.mustYield(c, way) || this.blocked(c, way, people))
      // turned about before the first step
      const ready = c.t > 0.9 + (c.length / DRILL.rank) * DRILL.ripple
      const top = way === 0 || c.held || !ready ? 0 : Math.min(DRILL.pace, Math.sqrt(2 * (DRILL.pace / DRILL.ease) * left) + 0.05)
      const step = (DRILL.pace / DRILL.ease) * dt
      c.speed += Math.max(-step * 1.6, Math.min(step, top - c.speed))
      const go = Math.min(left, Math.max(0, c.speed) * dt)
      c.s += way * go
      c.stride += go / this.stride
      if (way !== 0 && left - go < 1e-3) {
        c.s = end
        c.speed = 0
        this.enter(c, way > 0 ? 'watch' : 'muster')
        if (way > 0) c.wait = DRILL.watch + this.rnd() * DRILL.more
      }
      for (const m of c.soldiers) this.place(c, m, dt, false)
    }
  }

  private enter(c: Column, state: SquadState): void {
    c.state = state
    c.t = 0
    if (state === 'march' || state === 'return') c.turn = ++this.turns
  }

  private place(c: Column, m: MarchSoldier, dt: number, now: boolean): void {
    const { p } = this
    c.way.at(c.s - m.rank * DRILL.rank, p)
    const aside = m.file * DRILL.file
    m.x = p.x + p.dz * aside
    m.z = p.z - p.dx * aside
    m.stride = c.stride
    const k = c.speed / DRILL.pace
    m.going += (Math.min(1, k * 1.25) - m.going) * (now ? 1 : 1 - Math.exp(-dt * 9))
    const ahead = Math.atan2(p.dx, p.dz)
    const want = c.state === 'watch' ? c.march.watch : c.state === 'return' ? ahead + Math.PI : ahead
    // the ranks turn one after the other, from the front
    const order = c.state === 'return' ? c.length / DRILL.rank - m.rank : m.rank
    if (now) m.yaw = wrap(want)
    else if (c.t > order * DRILL.ripple) {
      const d = wrap(want - m.yaw), most = DRILL.turn * dt
      m.yaw = wrap(m.yaw + Math.max(-most, Math.min(most, d * (1 - Math.exp(-dt * 12)))))
    }
  }

  /** The road ahead is still wanted by a squad that set out earlier: it goes first, and its tail has to be past. So two
   *  columns never lock, wherever their ways cross: the one that has been going longest is never stopped by another. */
  private mustYield(c: Column, way: 1 | -1): boolean {
    const head = way > 0 ? c.s : c.s - c.length, { p } = this
    for (const o of this.columns) {
      if (o === c || (o.state !== 'march' && o.state !== 'return') || (o.turn > c.turn && c.state !== 'muster' && c.state !== 'watch')) continue
      const wide = (c.half + o.half + DRILL.body * 2 + 0.1) ** 2
      const from = Math.max(0, Math.floor((o.state === 'march' ? o.s - o.length - DRILL.gap : 0) * 2)), to = Math.min(o.line.length - 1, Math.ceil((o.state === 'march' ? o.way.length : o.s + DRILL.gap) * 2))
      for (let d = 0.4; d <= DRILL.ahead; d += 0.5) {
        const s = head + way * d
        if (s < 0 || s > c.way.length) break
        c.way.at(s, p)
        for (let i = from; i <= to; i++) if ((o.line[i].x - p.x) ** 2 + (o.line[i].z - p.z) ** 2 < wide) return true
      }
    }
    return false
  }

  /** One of `people` stands on the next few metres of road. */
  private blocked(c: Column, way: 1 | -1, people: readonly Point[]): boolean {
    if (!people.length) return false
    const head = way > 0 ? c.s : c.s - c.length, { p } = this
    for (let d = 0.4; d <= DRILL.ahead; d += 0.5) {
      c.way.at(head + way * d, p)
      for (const q of people) {
        const x = q.x - p.x, z = q.z - p.z
        if (Math.abs(x * p.dx + z * p.dz) < 0.45 && Math.abs(x * p.dz - z * p.dx) < c.half + DRILL.body + DRILL.aside) return true
      }
    }
    return false
  }
}

/** An army drawn up in blocks, front rank on `z = 0` and facing +z, middle on `x = 0`: for a field, not for streets. */
export function massed(count: number, o: { block?: number; files?: number; across?: number; seed?: number } = {}): MarchSoldier[] {
  const files = Math.max(1, Math.floor(o.files ?? 8)), size = Math.max(files, Math.floor(o.block ?? 40)), across = Math.max(1, Math.floor(o.across ?? 5)), rnd = makeRng(o.seed ?? 1)
  const wide = files * DRILL.file + 1.8, deep = Math.ceil(size / files) * DRILL.rank + 2.6
  return Array.from({ length: Math.max(0, Math.floor(count)) }, (_, id): MarchSoldier => {
    const squad = Math.floor(id / size), i = id % size, rank = Math.floor(i / files), file = (i % files) - (files - 1) / 2
    const blocks = Math.min(across, Math.ceil(count / size) - Math.floor(squad / across) * across)
    return {
      id, squad, rank, file, bearer: i === Math.floor((files - 1) / 2), own: rnd(), stride: 0, going: 0, yaw: 0,
      x: ((squad % across) - (blocks - 1) / 2) * wide + file * DRILL.file, z: -Math.floor(squad / across) * deep - rank * DRILL.rank,
    }
  })
}
