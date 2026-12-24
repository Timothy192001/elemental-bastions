// Where a base's fortress stands, as plain numbers worked out from its layout's walls: runs of wall, towers, the gate, and
// the spots for cannons and banners. Pure. A yaw is the way something faces, outward: 0 is +z, as in `src/bases/layout/`.
import { boundsOf, type BaseLayout, type BaseWalls, type Rect } from '../../layout/index.ts'

export interface Spot { x: number; y: number; z: number; yaw: number }
/** A straight wall, seen from outside: its middle, its length and which way it looks. */
export interface WallRun { id: string; x: number; z: number; yaw: number; length: number; thickness: number; height: number }
export interface TowerSpot { id: string; x: number; z: number; yaw: number; radius: number; height: number }
/** The small square towers inside the gate; `area` is the layout's own solid. */
export interface TurretSpot { id: string; area: Rect; height: number }
export interface GatePlan { x: number; z: number; yaw: number; width: number; depth: number; arch: number; height: number }

export interface FortPlan {
  runs: readonly WallRun[]
  towers: readonly TowerSpot[]
  turrets: readonly TurretSpot[]
  gate: GatePlan
  /** On the wall walk, looking out. */
  cannons: readonly Spot[]
  /** The top middle of each cloth, against the wall; `width` across and twice as long. */
  banners: readonly (Spot & { width: number; tower: string | null })[]
}

export const FORT = {
  corner: { radius: 3, rise: 4.5 },
  side: { radius: 2.6, rise: 3 },
  gate: { radius: 2.9, rise: 6.5 },
  /** How far a battered foot stands out from the wall. */
  foot: 0.4,
  /** Where cannons and banners stop being one to a stretch of wall and become two. */
  long: 15,
} as const

/** The corner nearest the middle of the base must stay clear of a tower, so they stand a little outside the walls' line. */
const OUT = 0.6

function runsOf(walls: BaseWalls): WallRun[] {
  const midX = (walls.outer.minX + walls.outer.maxX) / 2
  const midZ = (walls.outer.minZ + walls.outer.maxZ) / 2
  return walls.segments.map(({ id, area }) => {
    const b = boundsOf(area)
    const x = (b.minX + b.maxX) / 2
    const z = (b.minZ + b.maxZ) / 2
    const w = b.maxX - b.minX
    const d = b.maxZ - b.minZ
    const alongX = w >= d
    const yaw = alongX ? (z >= midZ ? 0 : Math.PI) : x >= midX ? Math.PI / 2 : -Math.PI / 2
    return { id, x, z, yaw, length: alongX ? w : d, thickness: alongX ? d : w, height: walls.height }
  })
}

/** A point `along` a run (to the right of somebody looking at it from outside) and `out` from its middle line. */
export function onRun(run: WallRun, along: number, out: number): { x: number; z: number } {
  const s = Math.sin(run.yaw), c = Math.cos(run.yaw)
  return { x: run.x + c * along + s * out, z: run.z - s * along + c * out }
}

/** The stretches of a run that no tower stands on, as [from, to] along it. */
export function clearStretches(run: WallRun, towers: readonly TowerSpot[], spare = 0): [number, number][] {
  const s = Math.sin(run.yaw), c = Math.cos(run.yaw)
  const taken: [number, number][] = []
  for (const t of towers) {
    const dx = t.x - run.x, dz = t.z - run.z
    const along = dx * c - dz * s
    const off = Math.abs(dx * s + dz * c)
    const r = t.radius + spare
    if (off < run.thickness / 2 + t.radius && Math.abs(along) < run.length / 2 + r) taken.push([along - r, along + r])
  }
  taken.sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  let from = -run.length / 2
  for (const [a, b] of taken) {
    if (a > from) out.push([from, a])
    from = Math.max(from, b)
  }
  if (from < run.length / 2) out.push([from, run.length / 2])
  return out
}

export function planFortress(layout: Pick<BaseLayout, 'walls' | 'solids'>): FortPlan {
  const { walls } = layout
  const { outer, gateOpening: g, height } = walls
  const runs = runsOf(walls)

  const towers: TowerSpot[] = []
  const tower = (id: string, x: number, z: number, yaw: number, kind: 'corner' | 'side' | 'gate'): void => {
    towers.push({ id, x, z, yaw, radius: FORT[kind].radius, height: height + FORT[kind].rise })
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const x = sx < 0 ? outer.minX : outer.maxX
    const z = sz < 0 ? outer.minZ : outer.maxZ
    // a corner looks out along its diagonal
    tower(`corner-${sz < 0 ? 'back' : 'front'}-${sx < 0 ? 'left' : 'right'}`, x + sx * -0.4 + sx * OUT, z + sz * -0.4 + sz * OUT, Math.atan2(sx, sz), 'corner')
  }
  const gx = (g.minX + g.maxX) / 2
  for (const s of [-1, 1]) tower(`gate-${s < 0 ? 'left' : 'right'}`, (s < 0 ? g.minX : g.maxX) + s * FORT.gate.radius, outer.maxZ, 0, 'gate')
  // the long walls are broken up by towers of their own
  for (const run of runs) {
    const free = clearStretches(run, towers).map(([a, b]) => ({ a, b, n: Math.floor((b - a) / 19) }))
    for (const { a, b, n } of free) {
      for (let i = 1; i <= n; i++) {
        const p = onRun(run, a + ((b - a) * i) / (n + 1), run.thickness / 2 + 0.15)
        tower(`${run.id}-${towers.length}`, p.x, p.z, run.yaw, 'side')
      }
    }
  }

  const cannons: Spot[] = []
  const banners: (Spot & { width: number; tower: string | null })[] = []
  for (const run of runs) {
    for (const [a, b] of clearStretches(run, towers, 0.6)) {
      if (b - a < 5) continue
      const n = b - a > FORT.long ? 2 : 1
      for (let i = 0; i < n; i++) {
        const along = a + ((b - a) * (i + 0.5)) / n
        cannons.push({ ...onRun(run, along, 0.25), y: run.height, yaw: run.yaw })
      }
      const mid = onRun(run, (a + b) / 2, run.thickness / 2 + 0.16)
      banners.push({ ...mid, y: run.height - 1.3, yaw: run.yaw, width: 1.35, tower: null })
    }
  }
  for (const t of towers) {
    if (!t.id.startsWith('gate-')) continue
    banners.push({ x: t.x, y: t.height - 2, z: t.z, yaw: t.yaw, width: 2.1, tower: t.id })
  }

  const gate: GatePlan = {
    x: gx, z: (g.minZ + g.maxZ) / 2, yaw: 0, width: g.maxX - g.minX, depth: g.maxZ - g.minZ, arch: Math.min(6.4, height - 0.6), height: height + 3.4,
  }
  banners.push({ x: gx, y: gate.height - 0.5, z: g.maxZ + 0.2, yaw: 0, width: 1.6, tower: null })

  const turrets = layout.solids.filter((s) => s.id.startsWith('gate-tower-')).map((s) => ({ id: s.id, area: boundsOf(s.area), height: s.height }))
  return { runs, towers, turrets, gate, cannons, banners }
}
