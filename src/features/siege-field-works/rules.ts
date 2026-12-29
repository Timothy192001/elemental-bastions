// Where the garrison's army outside the walls has dug in: rows of sharpened stakes to both sides of the road at each of its
// stands, and a standard beside it. Pure, and every number of it.
import { LANE_IDS, type LaneId, type Point, type SiegeField } from '../../bases/siege/field/index.ts'

export const WORKS = {
  /** A row of stakes: its length along the front, its middle past the road's edge, and how far before the squad (m). Where a
   *  rock or a ridge is in the way it is tried nearer to the road and further out, in this order. */
  row: 4.4,
  past: [2.6, 1.4, 0.4],
  before: [3, 5, 7.5, 10, 12.5],
  /** Turned a little toward the road (rad). */
  turn: 0.22,
  /** What of a row is solid: three circles this big. */
  solid: 0.75,
  /** The standard: past the road's edge, and behind the squad's front (m). */
  flag: { past: 0.6, behind: 1.5 },
  /** A squad this much nearer the wall than its stand has given it up (m). */
  lost: 10,
  /** The standard falls this long (s). */
  fall: 0.8,
} as const

export interface Row extends Point { yaw: number }
export interface Stand extends Point { id: string }
export interface Work { readonly stand: Stand; readonly rows: readonly Row[]; readonly flag: Point | null }
export interface Solid extends Point { r: number }

/** The road a stand is on, and where its middle runs at that depth. */
export function roadOf(field: SiegeField, at: Point): { id: LaneId; x: number } {
  let best: { id: LaneId; x: number } = { id: 'center', x: 0 }
  let near = Infinity
  for (const id of LANE_IDS) {
    const { line } = field.lanes[id]
    let i = 1
    while (i < line.length - 1 && at.z > line[i].z) i++
    const [a, b] = [line[i - 1], line[i]]
    const x = a.x + (b.x - a.x) * Math.max(0, Math.min(1, (at.z - a.z) / (b.z - a.z)))
    if (Math.abs(x - at.x) >= near) continue
    near = Math.abs(x - at.x)
    best = { id, x }
  }
  return best
}

/** The works at these stands, wherever the ground has room (`free`: for a circle here). */
export function worksOf(field: SiegeField, stands: readonly Stand[], free: (x: number, z: number, r: number) => boolean): Work[] {
  return stands.map((stand) => {
    const road = roadOf(field, stand)
    const half = field.lanes[road.id].halfWidth
    const rows: Row[] = []
    const spots = (side: number): Point | null => {
      for (const past of WORKS.past) for (const before of WORKS.before) {
        const z = stand.z - before
        const x = roadOf(field, { x: road.x, z }).x + side * (half + past)
        if (free(x, z, WORKS.row / 2 + 0.2)) return { x, z }
      }
      return null
    }
    for (const side of [1, -1]) {
      const spot = spots(side)
      if (spot) rows.push({ ...spot, yaw: side * WORKS.turn })
    }
    const flags = [1, -1].map((side) => ({ x: road.x + side * (half + WORKS.flag.past), z: stand.z + WORKS.flag.behind }))
    return { stand, rows, flag: flags.find((f) => free(f.x, f.z, 0.6)) ?? null }
  })
}

export function solidsOf(works: readonly Work[]): Solid[] {
  const out: Solid[] = []
  const step = WORKS.row / 2 - WORKS.solid
  for (const w of works) for (const r of w.rows) for (let k = -1; k <= 1; k++) out.push({ x: r.x + Math.cos(r.yaw) * step * k, z: r.z - Math.sin(r.yaw) * step * k, r: WORKS.solid })
  return out
}
