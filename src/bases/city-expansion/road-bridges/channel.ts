// The channels the bridges span: banks, walls and what runs or drifts at the bottom.
import type { Point } from '../../layout/index.ts'
import { outlines, owners, signedArea, stations, type Station } from './ortho.ts'
import { gapCuts } from './plan.ts'
import type { Shape } from './shape.ts'
import { ROAD_THEMES } from './theme.ts'
import type { CityRoadPlan } from './types.ts'

/** Lumps in the rock, -1..1, the same wherever they are asked for. */
const lump = (x: number, y: number, z: number): number =>
  Math.sin(x * 0.61 + z * 0.37 + Math.sin(y * 0.8 + x * 0.23) * 1.3) * 0.5 + Math.sin(z * 0.83 - x * 0.29 + y * 1.1) * 0.32 + Math.sin((x + z) * 1.9 + y * 2.3) * 0.18

const COPING = [{ d: -0.62, y: -0.25 }, { d: -0.62, y: 0.26 }, { d: -0.57, y: 0.31 }, { d: 0.03, y: 0.31 }, { d: 0.08, y: 0.26 }, { d: 0.08, y: 0.06 }, { d: 0, y: 0.02 }]

export function drawChannels(s: Shape, plan: CityRoadPlan, high: boolean): void {
  if (!plan.gaps.length) return
  const { gap } = ROAD_THEMES[plan.faction]
  const cut = gap.walls === 'cut'
  const loops = outlines(gapCuts(plan)).map((l) => ({ hole: signedArea(l) < 0, line: stations(l, { inner: 1.4, outer: 2.6, steps: high ? 5 : 3, piece: cut ? 0 : high ? 1.6 : 2.8 }) }))
  for (const { line } of loops) {
    s.sweep(line, COPING, 'kerb', [0.85, 1, 1.04, 1, 0.9, 0.7])
    if (cut) {
      // A cut-stone wall with a ledge at the waterline, dark where it stays wet.
      const ledge = gap.level + 0.18
      s.sweep(line, [{ d: 0, y: 0.02 }, { d: 0.06, y: ledge }], 'wall', [0.95])
      s.sweep(line, [{ d: 0.06, y: ledge }, { d: 0.3, y: ledge }, { d: 0.33, y: -gap.depth }], 'trim', [0.75, 0.5])
      continue
    }
    const rows = gap.depth > 9 ? (high ? 8 : 5) : high ? 6 : 4
    const at = (i: number, j: number): [number, number, number] => {
      const p = line[i]
      const t = j / rows
      const y = 0.03 - (gap.depth + 0.4) * t
      // The rock leans in toward the foot and is held to the coping at the top.
      const d = Math.min(1, t * 3) * (0.35 + lump(p.x, y, p.z)) * gap.rough + t * gap.rough * 0.9
      return [p.x + p.mx * d, y, p.z + p.mz * d]
    }
    s.sheet(line.length, rows + 1, at, (i, j) => [line[i].s, -at(i, j)[1]], 'rock', (_, j) => 1 - (j / rows) * 0.35)
  }
  const flat = (line: readonly Station[]): Point[] => line.slice(0, -1).map((p) => ({ x: p.x + p.mx * 0.02, z: p.z + p.mz * 0.02 }))
  const rings = loops.filter((l) => !l.hole).map((l) => flat(l.line))
  const holes = loops.filter((l) => l.hole).map((l) => flat(l.line))
  const mine = owners(rings, holes.map((h) => h[0]))
  rings.forEach((ring, i) => s.ground(ring, holes.filter((_, k) => mine[k] === i), gap.level, 'fluid'))
}

/** Where rocks lie at the bottom: x, z, size and a turn. Never under a bridge's middle, where they would hide its arch. */
export function channelRocks(plan: CityRoadPlan, rnd: () => number): { x: number; y: number; z: number; size: number; yaw: number }[] {
  const { gap } = ROAD_THEMES[plan.faction]
  if (gap.walls === 'cut' || gap.level < -9) return []
  const out: { x: number; y: number; z: number; size: number; yaw: number }[] = []
  for (const g of plan.gaps) {
    const long = Math.hypot(g.end.x - g.start.x, g.end.z - g.start.z)
    for (let at = g.half; at < long - g.half; at += 3 + rnd() * 6) {
      const t = at / long
      // Mostly along the foot of the walls.
      const off = (rnd() < 0.5 ? -1 : 1) * (g.half - gap.rough * 1.4) * (0.45 + 0.55 * Math.sqrt(rnd()))
      const size = (0.7 + rnd() * rnd() * 1.7) * Math.min(1, g.half / 5)
      const upright = g.start.x === g.end.x
      const x = g.start.x + (g.end.x - g.start.x) * t + (upright ? off : 0)
      const z = g.start.z + (g.end.z - g.start.z) * t + (upright ? 0 : off)
      out.push({ x, y: gap.level + size * 0.08, z, size, yaw: rnd() * Math.PI * 2 })
    }
  }
  return out
}
