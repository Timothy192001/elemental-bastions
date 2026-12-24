// The roads themselves: one paved ground with kerbs and gutters round its whole outline, slab tracks and rosettes let in.
import { rectPolygon, type Point, type Rect } from '../../layout/index.ts'
import { outlines, overlaps, owners, signedArea, stations, type Station } from './ortho.ts'
import { dryParts, plazaFootprint, roadRects } from './plan.ts'
import { gapRect, runRect } from './route.ts'
import type { Shape } from './shape.ts'
import type { CityRoadPlan, RoadJunction } from './types.ts'
import { KERB_Y, ROAD_Y, without } from './walk.ts'

/** How far in the gutter ends and the flat paving starts. */
export const PAVING_IN = 0.72
const KERB = [
  { d: 0, y: -0.2 }, { d: 0, y: KERB_Y - 0.03 }, { d: 0.03, y: KERB_Y }, { d: 0.27, y: KERB_Y }, { d: 0.31, y: KERB_Y - 0.04 }, { d: 0.33, y: 0.02 },
]
const GUTTER = [{ d: 0.33, y: 0.02 }, { d: 0.5, y: 0.03 }, { d: PAVING_IN, y: ROAD_Y }]

/** Fewer edges, for phones. */
const KERB_LOW = [{ d: 0, y: -0.2 }, { d: 0.02, y: KERB_Y }, { d: 0.29, y: KERB_Y }, { d: 0.33, y: 0.02 }]
const GUTTER_LOW = [{ d: 0.33, y: 0.02 }, { d: PAVING_IN, y: ROAD_Y }]

export interface Inlays {
  tracks: Rect[]
  rosettes: { x: number; z: number; radius: number }[]
}

/** Slab tracks along the wider roads and a rosette in the middle of their crossings, clear of each other. */
export function planInlays(plan: CityRoadPlan): Inlays {
  const footprint = [...plazaFootprint(plan), ...plan.gaps.map(gapRect)]
  const rosettes = plan.junctions
    .filter((j) => j.half >= 2)
    .map((j: RoadJunction) => ({ x: j.x, z: j.z, radius: (j.half - PAVING_IN) * 0.92 }))
    .filter((r) => !footprint.some((f) => overlaps(f, { minX: r.x - r.radius, maxX: r.x + r.radius, minZ: r.z - r.radius, maxZ: r.z + r.radius }, 0.2)))
  const tracks: Rect[] = []
  for (const r of plan.runs) {
    if (r.half < 2) continue
    const lanes = r.half >= 2.8 ? [[-1.22, 0.4], [1.22, 0.4]] : [[0, 0.7]]
    const whole = runRect(r)
    // Stop short of every other road, square and channel met on the way.
    const cuts = [...plan.runs.filter((q) => q !== r && (q.axis !== r.axis || q.at !== r.at)).map(runRect), ...footprint]
      .filter((q) => overlaps(q, whole))
      .map((q) => (r.axis === 'x' ? [q.minX - 0.5, q.maxX + 0.5] : [q.minZ - 0.5, q.maxZ + 0.5]))
    const dry = dryParts(r, plan)
    for (const part of dry) {
      const [a, b] = r.axis === 'x' ? [part.minX, part.maxX] : [part.minZ, part.maxZ]
      for (const [s, t] of without(a + 1.2, b - 1.2, cuts)) {
        if (t - s < 2.4) continue
        for (const [off, half] of lanes) tracks.push(runRect({ axis: r.axis, at: r.at + off, from: s, to: t, half }))
      }
    }
  }
  return { tracks, rosettes }
}

export function drawPaving(s: Shape, plan: CityRoadPlan, high: boolean): void {
  const steps = high ? 6 : 3
  const { tracks, rosettes } = planInlays(plan)
  const loops = outlines(roadRects(plan)).map((l) => ({ hole: signedArea(l) < 0, line: stations(l, { inner: 1.7, outer: 4, steps }) }))
  const inner = (line: readonly Station[]): Point[] => line.slice(0, -1).map((p) => ({ x: p.x + p.mx * PAVING_IN, z: p.z + p.mz * PAVING_IN }))
  for (const { line } of loops) {
    s.sweep(line, high ? KERB : KERB_LOW, 'kerb', high ? [0.8, 1.02, 1.05, 1, 0.8] : [0.82, 1.05, 0.82])
    s.sweep(line, high ? GUTTER : GUTTER_LOW, 'cobble', high ? [0.66, 0.84] : [0.76])
  }

  const discs = rosettes.map((r) => {
    const sides = high ? 20 : 12
    return { ...r, ring: Array.from({ length: sides }, (_, i) => ({ x: r.x + Math.cos((i / sides) * Math.PI * 2) * r.radius, z: r.z + Math.sin((i / sides) * Math.PI * 2) * r.radius })) }
  })
  const rings = loops.filter((l) => !l.hole).map((l) => inner(l.line))
  // Each hole is told by a point of its own edge, which lies on the paving it is cut from.
  const holes = [...loops.filter((l) => l.hole).map((l) => inner(l.line)), ...tracks.map((t) => rectPolygon(t)), ...discs.map((d) => d.ring)]
  const mine = owners(rings, holes.map((h) => h[0]))
  rings.forEach((ring, i) => s.ground(ring, holes.filter((_, k) => mine[k] === i), ROAD_Y, 'cobble'))

  // Slabs stand a little proud of the cobbles, on a bevel.
  const y = ROAD_Y + 0.022
  const b = 0.02
  for (const t of tracks) {
    s.frustum(t.minX, t.maxX, t.minZ, t.maxZ, t.minX + b, t.maxX - b, t.minZ + b, t.maxZ - b, ROAD_Y - 0.004, y, 'trim', 0.8)
    const along = t.maxX - t.minX > t.maxZ - t.minZ
    const [x0, x1, z0, z1] = [t.minX + b, t.maxX - b, t.minZ + b, t.maxZ - b]
    // u runs along the road, so the slabs lie lengthways in it.
    if (along) s.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 'slab', 1.04, x0, t.minZ * 0.7)
    else s.quad([x1, y, z1], [x1, y, z0], [x0, y, z0], [x0, y, z1], 'slab', 1.04, z0, t.minX * 0.7)
  }
  for (const d of discs) disc(s, d.x, d.z, d.radius, d.ring.length, ROAD_Y + 0.022, ROAD_Y - 0.004)
}

/** The faction's medallion lying flat, with a low rim. */
export function disc(s: Shape, x: number, z: number, radius: number, sides: number, y: number, foot: number): void {
  const at = (i: number): [number, number] => [Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2)]
  const mid = s.vertex([x, y, z], [0, 1, 0], 0.5, 0.5, 'medallion')
  for (let i = 0; i <= sides; i++) s.vertex([x + at(i)[0] * radius, y, z + at(i)[1] * radius], [0, 1, 0], 0.5 + at(i)[0] / 2, 0.5 + at(i)[1] / 2, 'medallion')
  for (let i = 0; i < sides; i++) {
    s.idx.push(mid, mid + i + 2, mid + i + 1)
    const [ax, az] = at(i)
    const [bx, bz] = at(i + 1)
    s.quad([x + bx * radius, foot, z + bz * radius], [x + ax * radius, foot, z + az * radius], [x + ax * radius, y, z + az * radius], [x + bx * radius, y, z + bz * radius], 'trim', 0.85)
  }
}
