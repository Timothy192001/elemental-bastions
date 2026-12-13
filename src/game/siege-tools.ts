/**
 * Pure Fortress Siege breaking-in rules (MASTER_PLAN 10.9, first part: by force). The fortress's gates and weak
 * wall sections have health; Fire hits wood three times as hard and Earth hits stone twice as hard; once one
 * breaks its colliders open (`fortress.ts` `fortressColliders(features, open)`). And the way round: a coarse
 * grid over the colliders with a flow field per goal, so a bot walks through whatever is open (a gate, a breach,
 * a village gateway, a trench crossing) instead of into a wall, and knows when nothing open leads there.
 * Then the siege tools: where a ladder, an Earth ramp, an Air updraft or an ice bridge may go, the way over it and
 * its times, and the ram (`siege-visuals.ts` draws them).
 * No three.js here; tests in `siege-tools.test.ts`.
 */
import type { FortFeature } from './fortress.ts'
import type { Circle } from './sim.ts'

export type BreakKind = 'gate' | 'weak'

export const SIEGE = {
  /** metres in front of a part's outer face where its attackers stand */
  approach: 3,
  /** health by part: the curtain's gate, the inner gate, a weak wall section */
  hp: { gate: 2400, 'inner-gate': 3200, weak: 2000 } as Record<string, number>,
  /** Fire on wood (the gates) and Earth on stone (the weak sections) */
  fireOnWood: 3,
  earthOnStone: 2,
  /** the way-finding grid: cell size (m) and how much wider than its circle each collider is drawn on it */
  cell: 4,
  pad: 0.35,
  /** goals in the same square this many metres wide share one flow field */
  goalBucket: 16,
  /** flow fields kept (the oldest is dropped) and built in one frame at most */
  fields: 32,
  fieldsPerFrame: 2,
  /** how far ahead (cells) a bot looks along its field for the point to walk to */
  ahead: 3,
} as const

export interface Breakable {
  id: string
  kind: BreakKind
  /** wood (gates: Fire x3) or stone (weak sections: Earth x2) */
  wood: boolean
  /** the line whose wall it is in */
  line: number
  /** the middle of the opening it fills, and half its width */
  x: number
  z: number
  r: number
  hp: number
  /** where the attackers stand to break it: in front of its outer face (the camp's side) */
  ox: number
  oz: number
  /** how far from its middle a blow still lands on it: half its width, half the wall's thickness and the approach */
  hitR: number
}

/** Every part of the fortress that can be broken, from its features (gates and weak sections of the walls). */
export function breakables(fs: readonly FortFeature[]): Breakable[] {
  const out: Breakable[] = []
  const camp = fs.find((f) => f.k === 'camp') ?? { x: 0, z: -1e4 }
  for (const ft of fs) {
    if (ft.k !== 'wall') continue
    for (const s of ft.sections) {
      if (s.kind !== 'gate' && s.kind !== 'weak') continue
      const mx = (s.ax + s.bx) / 2
      const mz = (s.az + s.bz) / 2
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1
      // the face's normal, turned to the camp's side
      let nx = -(s.bz - s.az) / len
      let nz = (s.bx - s.ax) / len
      if (nx * (camp.x - mx) + nz * (camp.z - mz) < 0) {
        nx = -nx
        nz = -nz
      }
      const off = ft.th / 2 + SIEGE.approach
      out.push({
        ox: mx + nx * off,
        oz: mz + nz * off,
        hitR: Math.hypot(s.bx - s.ax, s.bz - s.az) / 2 + off,
        id: s.id,
        kind: s.kind,
        wood: s.kind === 'gate',
        line: ft.line,
        x: (s.ax + s.bx) / 2,
        z: (s.az + s.bz) / 2,
        r: Math.hypot(s.bx - s.ax, s.bz - s.az) / 2,
        hp: SIEGE.hp[s.id] ?? SIEGE.hp[s.kind] ?? 2000,
      })
    }
  }
  return out
}

/** Damage a blow of `element` does to a breakable part. */
export function siegeDamage(b: { wood: boolean }, element: string, damage: number): number {
  if (b.wood && element === 'fire') return damage * SIEGE.fireOnWood
  if (!b.wood && element === 'earth') return damage * SIEGE.earthOnStone
  return damage
}

/** Share of a part's health lost, 0 whole .. 1 broken (what `FortressLooks.setBreak` takes). */
export function breakShare(hp: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, 1 - hp / max)) : 1
}

// ---------- the way round ----------

export interface SiegeGrid {
  half: number
  cell: number
  /** cells per side */
  n: number
  /** 1 = blocked */
  blocked: Uint8Array
}

/** The colliders drawn onto a grid over the square map (-half .. half). */
export function siegeGrid(circles: readonly Circle[], half: number, cell: number = SIEGE.cell, pad: number = SIEGE.pad): SiegeGrid {
  const n = Math.ceil((half * 2) / cell)
  const blocked = new Uint8Array(n * n)
  for (const c of circles) {
    const r = c.r + pad
    const i0 = Math.max(0, Math.floor((c.x - r + half) / cell))
    const i1 = Math.min(n - 1, Math.floor((c.x + r + half) / cell))
    const j0 = Math.max(0, Math.floor((c.z - r + half) / cell))
    const j1 = Math.min(n - 1, Math.floor((c.z + r + half) / cell))
    const r2 = r * r
    for (let j = j0; j <= j1; j++) {
      const dz = -half + (j + 0.5) * cell - c.z
      for (let i = i0; i <= i1; i++) {
        const dx = -half + (i + 0.5) * cell - c.x
        if (dx * dx + dz * dz <= r2) blocked[j * n + i] = 1
      }
    }
  }
  return { half, cell, n, blocked }
}

/** The cell a point is in, or -1 off the grid. */
export function cellOf(g: SiegeGrid, x: number, z: number): number {
  const i = Math.floor((x + g.half) / g.cell)
  const j = Math.floor((z + g.half) / g.cell)
  if (i < 0 || j < 0 || i >= g.n || j >= g.n) return -1
  return j * g.n + i
}

/** A cell's middle. */
export function cellMid(g: SiegeGrid, c: number): { x: number; z: number } {
  return { x: -g.half + ((c % g.n) + 0.5) * g.cell, z: -g.half + (Math.floor(c / g.n) + 0.5) * g.cell }
}

/**
 * Steps (in cells) from every cell to the goal over open cells, 8 ways without cutting a blocked corner; -1 where
 * no open way leads. A goal inside a blocked cell (a shut gate, a wall to break) starts from the open cells
 * round it, so a bot can walk up to it.
 */
export function flowField(g: SiegeGrid, tx: number, tz: number): Int16Array {
  const { n, blocked } = g
  const dist = new Int16Array(n * n).fill(-1)
  const queue = new Int32Array(n * n)
  let head = 0
  let tail = 0
  const t = cellOf(g, tx, tz)
  if (t < 0) return dist
  if (!blocked[t]) {
    dist[t] = 0
    queue[tail++] = t
  } else {
    // a blocked goal (a shut gate, a part of a wall, a zone's middle on a building): the open cells of the nearest
    // ring round it that has any, never more (a wider ring would reach over a wall to its other side)
    const ti = t % n
    const tj = Math.floor(t / n)
    for (let ring = 1; ring <= 4 && !tail; ring++) {
      for (let j = Math.max(0, tj - ring); j <= Math.min(n - 1, tj + ring); j++) {
        for (let i = Math.max(0, ti - ring); i <= Math.min(n - 1, ti + ring); i++) {
          if (Math.max(Math.abs(i - ti), Math.abs(j - tj)) !== ring) continue
          const c = j * n + i
          if (blocked[c] || dist[c] >= 0) continue
          dist[c] = 0
          queue[tail++] = c
        }
      }
    }
  }
  while (head < tail) {
    const c = queue[head++]
    const i = c % n
    const j = (c - i) / n
    const d = dist[c] + 1
    if (d > 32000) continue
    for (let dj = -1; dj <= 1; dj++) {
      const jj = j + dj
      if (jj < 0 || jj >= n) continue
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ii = i + di
        if (ii < 0 || ii >= n) continue
        const nc = jj * n + ii
        if (blocked[nc] || dist[nc] >= 0) continue
        // no squeezing diagonally past a blocked corner
        if (di && dj && (blocked[j * n + ii] || blocked[jj * n + i])) continue
        dist[nc] = d
        queue[tail++] = nc
      }
    }
  }
  return dist
}

/**
 * Where to walk next from (x, z) down a flow field: the furthest of the next `ahead` cells along the way that a
 * straight walk from here reaches without crossing a blocked cell (so never round a corner or past a gap), or
 * null when no open way leads to the goal from here. Standing in a blocked cell (pressed against a wall) uses the
 * best open cell next to it.
 */
export function stepAlong(g: SiegeGrid, field: Int16Array, x: number, z: number, ahead: number = SIEGE.ahead): { x: number; z: number } | null {
  const { n } = g
  let c = cellOf(g, x, z)
  if (c < 0) return null
  if (field[c] < 0) {
    // inside a wall's cell: the nearest-to-goal open neighbour
    let best = -1
    const i = c % n
    const j = Math.floor(c / n)
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const ii = i + di
        const jj = j + dj
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
        const nc = jj * n + ii
        if (field[nc] >= 0 && (best < 0 || field[nc] < field[best])) best = nc
      }
    }
    if (best < 0) return null
    c = best
  }
  let pick = c
  for (let s = 0; s < ahead && field[c] > 0; s++) {
    const i = c % n
    const j = Math.floor(c / n)
    let best = c
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const ii = i + di
        const jj = j + dj
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
        const nc = jj * n + ii
        if (field[nc] >= 0 && field[nc] < field[best]) best = nc
      }
    }
    if (best === c) break
    c = best
    const m = cellMid(g, c)
    if (s === 0 || lineClear(g, x, z, m.x, m.z)) pick = c
    else break
  }
  return cellMid(g, pick)
}

/** True when the straight line from a to b crosses no blocked cell (sampled every half cell). */
export function lineClear(g: SiegeGrid, ax: number, az: number, bx: number, bz: number): boolean {
  const len = Math.hypot(bx - ax, bz - az)
  const steps = Math.ceil(len / (g.cell * 0.5))
  for (let s = 1; s <= steps; s++) {
    const t = s / steps
    const c = cellOf(g, ax + (bx - ax) * t, az + (bz - az) * t)
    if (c >= 0 && g.blocked[c]) return false
  }
  return true
}

// ---------- the siege tools: over the wall (ladder, Earth ramp, Air updraft), over the moat (ice bridge), the ram ----------

export type ToolKind = 'ladder' | 'ramp' | 'updraft' | 'bridge'

export const TOOLS = {
  /** a ladder: raised from up to `reach` m in front of a wall's face, `raise` s to stand, then climbed at `climb` m/s */
  ladder: { reach: 7, foot: 2.6, raise: 6, life: 90, climb: 2.6, max: 4 },
  /** the Earth ramp: made from up to `reach` m out, rises in `rise` s, lasts `life` s; its toe this many wall heights out */
  ramp: { reach: 16, toe: 1.25, rise: 1.6, life: 30, max: 2 },
  /** the Air updraft: from up to `reach` m out; it throws its user and friends within `carry` m up and over in `time` s */
  updraft: { reach: 7, foot: 3, life: 2.6, carry: 3, time: 1.7, over: 3, max: 3 },
  /** the ice bridge: from up to `reach` m from the moat's middle line, grows in `grow` s, lasts `life` s, `width` m wide */
  bridge: { reach: 12, grow: 1.2, life: 20, width: 3, max: 2 },
  /** where a climber lands inside the wall: this far past its inner face */
  land: 2.5,
  /** a climber drops from the wall top to the ground in this long */
  drop: 0.9,
  /** climbers on one tool keep this far apart along its way (m) */
  spacing: 1.8,
  /** how near a tool's foot a fighter must be to start up it */
  board: 1.6,
  /** no tool this near a section's end (a tower, a gate's drum) */
  endGap: 3,
  /** walking through the moat's water: share of the running speed */
  wade: 0.6,
} as const

/** Where a tool crosses: the wall section (or moat) it crosses, the way's points and the time at each. */
export interface Crossing {
  kind: ToolKind
  /** the wall section's id, or 'moat' */
  at: string
  line: number
  /** the way's points; `y` is metres above `base` (the ground at the foot) unless `ground` (on the ground there) */
  pts: { x: number; z: number; y: number; ground: boolean }[]
  /** seconds from the foot to each point (the first is 0) */
  times: number[]
  /** the outward normal (the camp's side) and the wall top's middle, for the looks */
  nx: number
  nz: number
  top: { x: number; z: number; y: number }
}

const towersOf = (fs: readonly FortFeature[]) => {
  const t: { x: number; z: number; r: number }[] = []
  for (const f of fs) {
    if (f.k === 'tower') t.push({ x: f.x, z: f.z, r: f.r })
    else if (f.k === 'gatehouse') {
      t.push({ x: f.x - f.gateW / 2 - f.towerR * 0.6, z: f.z, r: f.towerR }, { x: f.x + f.gateW / 2 + f.towerR * 0.6, z: f.z, r: f.towerR })
    }
  }
  return t
}

/**
 * The crossing a `kind` tool made by someone at (x, z) would give, or null where it may not go. Ladders, ramps and
 * updrafts go up a wall's plain or weak stretch from its outer side (the camp's), not by a tower or a gate, with
 * their foot and landing on open ground (`free`). Bridges go straight across the moat where the fighter stands.
 */
export function crossingAt(fs: readonly FortFeature[], kind: ToolKind, x: number, z: number, free: (x: number, z: number) => boolean = () => true): Crossing | null {
  if (kind === 'bridge') return bridgeAt(fs, x, z, free)
  const camp = fs.find((f) => f.k === 'camp') ?? { x: 0, z: -1e4 }
  const towers = towersOf(fs)
  const T = TOOLS[kind]
  let best: Crossing | null = null
  let bestD = Infinity
  for (const ft of fs) {
    if (ft.k !== 'wall') continue
    // a wall that bends round (the inner U, the village) faces away from its middle; a straight one faces the camp
    let cx = 0
    let cz = 0
    for (const s of ft.sections) {
      cx += (s.ax + s.bx) / 2 / ft.sections.length
      cz += (s.az + s.bz) / 2 / ft.sections.length
    }
    for (const s of ft.sections) {
      if (s.kind !== 'normal' && s.kind !== 'weak') continue
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az)
      if (len < TOOLS.endGap * 2 + 1) continue
      const ux = (s.bx - s.ax) / len
      const uz = (s.bz - s.az) / len
      // the point on the section nearest the fighter, kept off its ends
      const along = Math.min(len - TOOLS.endGap, Math.max(TOOLS.endGap, (x - s.ax) * ux + (z - s.az) * uz))
      const px = s.ax + ux * along
      const pz = s.az + uz * along
      let nx = -uz
      let nz = ux
      const inward = nx * (cx - px) + nz * (cz - pz)
      if (Math.abs(inward) > 5 ? inward > 0 : nx * (camp.x - px) + nz * (camp.z - pz) < 0) {
        nx = -nx
        nz = -nz
      }
      // only from the outer side, within reach of the face
      const out = (x - px) * nx + (z - pz) * nz - ft.th / 2
      const side = Math.abs((x - px) * ux + (z - pz) * uz)
      if (out < -0.5 || out > T.reach || side > T.reach) continue
      if (towers.some((t) => Math.hypot(t.x - px, t.z - pz) < t.r + TOOLS.endGap)) continue
      const footOff = kind === 'ladder' ? TOOLS.ladder.foot : kind === 'ramp' ? ft.h * TOOLS.ramp.toe : TOOLS.updraft.foot
      const fx = px + nx * (ft.th / 2 + footOff)
      const fz = pz + nz * (ft.th / 2 + footOff)
      const lx = px - nx * (ft.th / 2 + TOOLS.land)
      const lz = pz - nz * (ft.th / 2 + TOOLS.land)
      if (!free(fx, fz) || !free(lx, lz)) continue
      const ex = px - nx * (ft.th / 2)
      const ez = pz - nz * (ft.th / 2)
      const top = { x: px, z: pz, y: ft.h }
      let pts: Crossing['pts']
      let times: number[]
      if (kind === 'updraft') {
        const U = TOOLS.updraft
        pts = [
          { x: fx, z: fz, y: 0, ground: true },
          { x: fx, z: fz, y: ft.h * 0.6, ground: false },
          { x: px, z: pz, y: ft.h + U.over, ground: false },
          { x: ex, z: ez, y: ft.h + U.over * 0.5, ground: false },
          { x: lx, z: lz, y: 0, ground: true },
        ]
        times = [0, U.time * 0.35, U.time * 0.6, U.time * 0.75, U.time]
      } else {
        const up = Math.hypot(footOff, ft.h)
        const tUp = kind === 'ladder' ? up / TOOLS.ladder.climb : up / 4.2
        pts = [
          { x: fx, z: fz, y: 0, ground: true },
          { x: px + nx * (ft.th / 2), z: pz + nz * (ft.th / 2), y: ft.h, ground: false },
          { x: ex, z: ez, y: ft.h, ground: false },
          { x: lx, z: lz, y: 0, ground: true },
        ]
        times = [0, tUp, tUp + ft.th / 3, tUp + ft.th / 3 + TOOLS.drop]
      }
      const d = Math.hypot(x - fx, z - fz)
      if (d < bestD) {
        bestD = d
        best = { kind, at: s.id, line: ft.line, pts, times, nx, nz, top }
      }
    }
  }
  return best
}

/** An ice bridge straight across the moat where (x, z) is, or null when the moat is out of reach. */
function bridgeAt(fs: readonly FortFeature[], x: number, z: number, free: (x: number, z: number) => boolean): Crossing | null {
  const camp = fs.find((f) => f.k === 'camp') ?? { x: 0, z: -1e4 }
  let best: Crossing | null = null
  let bestD = Infinity
  for (const ft of fs) {
    if (ft.k !== 'moat') continue
    for (let i = 0; i + 1 < ft.pts.length; i++) {
      const a = ft.pts[i]
      const b = ft.pts[i + 1]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      if (len < 1) continue
      const ux = (b.x - a.x) / len
      const uz = (b.z - a.z) / len
      const along = Math.min(len - 2, Math.max(2, (x - a.x) * ux + (z - a.z) * uz))
      const px = a.x + ux * along
      const pz = a.z + uz * along
      let nx = -uz
      let nz = ux
      if (nx * (camp.x - px) + nz * (camp.z - pz) < 0) {
        nx = -nx
        nz = -nz
      }
      const d = Math.hypot(x - px, z - pz)
      if (d > TOOLS.bridge.reach) continue
      const h = ft.w / 2 + 1.5
      const ax = px + nx * h
      const az = pz + nz * h
      const bx = px - nx * h
      const bz = pz - nz * h
      if (!free(ax, az) || !free(bx, bz)) continue
      const t = (h * 2) / 5.5
      if (d < bestD) {
        bestD = d
        best = {
          kind: 'bridge',
          at: 'moat',
          line: ft.line,
          pts: [
            { x: ax, z: az, y: 0, ground: true },
            { x: bx, z: bz, y: 0, ground: true },
          ],
          times: [0, t],
          nx,
          nz,
          top: { x: px, z: pz, y: 0 },
        }
      }
    }
  }
  return best
}

/** How long a tool takes to be ready after it is made, and how long it stands after that. */
export function toolTimes(kind: ToolKind): { ready: number; life: number } {
  switch (kind) {
    case 'ladder':
      return { ready: TOOLS.ladder.raise, life: TOOLS.ladder.life }
    case 'ramp':
      return { ready: TOOLS.ramp.rise, life: TOOLS.ramp.life }
    case 'updraft':
      return { ready: 0, life: TOOLS.updraft.life }
    case 'bridge':
      return { ready: TOOLS.bridge.grow, life: TOOLS.bridge.life }
  }
}

/** Where a climber is `t` seconds after starting up a crossing (y above `base` unless on the ground), and done. */
export function crossingPos(c: Crossing, t: number): { x: number; z: number; y: number; ground: boolean; done: boolean; leg: number; share: number } {
  const { pts, times } = c
  const end = times[times.length - 1]
  if (t >= end) {
    const p = pts[pts.length - 1]
    return { x: p.x, z: p.z, y: p.y, ground: p.ground, done: true, leg: pts.length - 2, share: 1 }
  }
  let i = 0
  while (i + 2 < times.length && t >= times[i + 1]) i++
  const a = pts[i]
  const b = pts[i + 1]
  const k = Math.max(0, Math.min(1, (t - times[i]) / Math.max(1e-6, times[i + 1] - times[i])))
  // the last leg (the drop) falls: slow at first, fast at the end
  const fall = i + 2 === pts.length && c.kind !== 'bridge' ? k * k : k
  return {
    x: a.x + (b.x - a.x) * k,
    z: a.z + (b.z - a.z) * k,
    y: a.y + (b.y - a.y) * fall,
    ground: a.ground && b.ground,
    done: false,
    leg: i,
    share: fall,
  }
}

/** True in the moat's water (wading: `TOOLS.wade`), not on the drawbridge. */
export function inMoatWater(fs: readonly FortFeature[], x: number, z: number): boolean {
  for (const f of fs) {
    if (f.k === 'bridge' && Math.abs(x - f.x) < f.w / 2 && Math.abs(z - f.z) < f.len / 2) return false
  }
  for (const f of fs) {
    if (f.k !== 'moat') continue
    for (let i = 0; i + 1 < f.pts.length; i++) {
      const a = f.pts[i]
      const b = f.pts[i + 1]
      const l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / l2))
      if (Math.hypot(x - a.x - (b.x - a.x) * t, z - a.z - (b.z - a.z) * t) < f.w / 2) return true
    }
  }
  return false
}

/** Seconds of a crossing from the foot to the landing. */
export function crossingTime(c: Crossing): number {
  return c.times[c.times.length - 1]
}

/** True when a climber may start up: the one ahead has gone at least `TOOLS.spacing` m worth of time. */
export function canBoard(c: Crossing, climbersT: readonly number[]): boolean {
  const first = c.pts[1]
  const legLen = Math.hypot(first.x - c.pts[0].x, first.z - c.pts[0].z, first.y)
  const gap = (TOOLS.spacing / Math.max(0.1, legLen)) * c.times[1]
  return climbersT.every((t) => t >= gap)
}

// ---------- the ram ----------

export const RAM = {
  /** pushed at this speed by `pushers` or more of the war band within `reach` m */
  speed: 1.4,
  pushers: 3,
  reach: 4.5,
  /** at the gate: a blow every `every` s for `damage` (gates only) */
  every: 2,
  damage: 260,
  /** how near the gate's approach spot it must be to strike */
  strike: 2.5,
  /** its own health (wood: Fire x3) */
  hp: 900,
} as const

export interface RamState {
  x: number
  z: number
  yaw: number
  hp: number
  /** seconds until the next blow may land */
  cool: number
  /** the log's swing 0..1 (the looks) */
  swing: number
}

export function newRam(x: number, z: number, yaw: number): RamState {
  return { x, z, yaw, hp: RAM.hp, cool: RAM.every, swing: 0 }
}

/**
 * One step of the ram: with enough pushers it rolls toward `to` (the next point on its way); at the gate's approach
 * spot (`gx`, `gz`) it swings, landing a blow every `RAM.every` s. Returns the damage dealt this step (0 or a blow).
 */
export function stepRam(r: RamState, pushers: number, dt: number, to: { x: number; z: number }, gx: number, gz: number): number {
  r.swing = Math.max(0, r.swing - dt * 1.6)
  if (r.hp <= 0) return 0
  const atGate = Math.hypot(gx - r.x, gz - r.z) <= RAM.strike
  if (pushers < RAM.pushers) return 0
  if (!atGate) {
    const dx = to.x - r.x
    const dz = to.z - r.z
    const d = Math.hypot(dx, dz)
    if (d > 1e-3) {
      const step = Math.min(d, RAM.speed * dt)
      r.x += (dx / d) * step
      r.z += (dz / d) * step
      const want = Math.atan2(dx, dz)
      let dy = want - r.yaw
      while (dy > Math.PI) dy -= Math.PI * 2
      while (dy < -Math.PI) dy += Math.PI * 2
      r.yaw += dy * Math.min(1, dt * 2)
    }
    return 0
  }
  r.cool -= dt
  if (r.cool > 0) return 0
  r.cool += RAM.every
  r.swing = 1
  return RAM.damage
}
