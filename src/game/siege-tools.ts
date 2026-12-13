/**
 * Pure Fortress Siege breaking-in rules (MASTER_PLAN 10.9, first part: by force). The fortress's gates and weak
 * wall sections have health; Fire hits wood three times as hard and Earth hits stone twice as hard; once one
 * breaks its colliders open (`fortress.ts` `fortressColliders(features, open)`). And the way round: a coarse
 * grid over the colliders with a flow field per goal, so a bot walks through whatever is open (a gate, a breach,
 * a village gateway, a trench crossing) instead of into a wall, and knows when nothing open leads there.
 * Ladders, the ram, the Earth ramp, the ice bridge and the Air updraft come next (`siege-visuals.ts` draws them).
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
