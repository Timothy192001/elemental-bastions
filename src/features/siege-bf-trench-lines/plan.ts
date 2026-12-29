import { LANE_IDS, type Point, type SiegeField } from '../../bases/siege/field/index.ts'

/** World metres, camp toward +z. The path is the centre of the duckboards.
 * A firing bay faces the opposite army. Links have no parapet. */
export interface TrenchSegment {
  readonly ax: number
  readonly az: number
  readonly bx: number
  readonly bz: number
  readonly side: 'attacker' | 'defender'
  readonly kind: 'bay' | 'link'
  readonly line: number
  readonly length: number
  readonly ux: number
  readonly uz: number
}

export function distance2(x: number, z: number, s: TrenchSegment): number {
  const dx = x - s.ax, dz = z - s.az
  const t = Math.max(0, Math.min(s.length, dx * s.ux + dz * s.uz))
  const a = dx - t * s.ux, b = dz - t * s.uz
  return a * a + b * b
}

export function nearest(x: number, z: number, cuts: readonly TrenchSegment[]): number {
  let d = 100
  for (let i = 0; i < cuts.length; i++) {
    const s = cuts[i]
    if (z < Math.min(s.az, s.bz) - 4 || z > Math.max(s.az, s.bz) + 4) continue
    d = Math.min(d, distance2(x, z, s))
  }
  return Math.sqrt(d)
}

export const FLOOR = -0.78
export const BOARD = FLOOR + 0.105
export const BANK = 1.43

/** Full depth under the boards. A rough shoulder rises above grade behind the timbers. */
export function relief(d: number): number {
  if (d < 0.76) return FLOOR
  if (d < 1.3) return FLOOR + (d - 0.76) * (0.98 / 0.54)
  return Math.max(0, 0.2 - (d - 1.3) * 0.22)
}

function across(line: readonly Point[], z: number): number {
  let i = 1
  while (i + 1 < line.length && z > line[i].z) i++
  const a = line[i - 1], b = line[i]
  return a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)
}

export function plan(field: SiegeField, second = 3, before = 3): readonly TrenchSegment[] {
  const out: TrenchSegment[] = []
  const add = (ax: number, az: number, bx: number, bz: number, line: number, kind: TrenchSegment['kind']) => {
    const dx = bx - ax, dz = bz - az
    const length = Math.sqrt(dx * dx + dz * dz)
    out.push(Object.freeze({ ax, az, bx, bz, length, ux: dx / length, uz: dz / length,
      line, kind, side: line === 0 ? 'attacker' : 'defender' }))
  }
  const road = field.lanes.center.line
  // Leave the existing stakes and colours between the last line and its reserve.
  const depths = [Math.min(field.camp.maxZ + 13, road[1].z - 27), road[1].z + 5, (road[second] ?? road[3]).z - before - 6]
  const ends: Point[][] = [[], []]
  for (let i = 0; i < depths.length; i++) {
    const z = depths[i]
    const roads = LANE_IDS.map(id => {
      const lane = field.lanes[id]
      const x = across(lane.line, z)
      // Include the drift of the verge over the whole zigzag, and a way around the end.
      const pad = lane.halfWidth + 1.65 + Math.max(Math.abs(across(lane.line, z - 3) - x), Math.abs(across(lane.line, z + 3) - x))
      return { left: x - pad, right: x + pad }
    }).sort((a, b) => a.left - b.left)
    for (let k = 0; k <= roads.length; k++) {
      const left = k ? roads[k - 1].right : field.bounds.minX + 4
      const right = k < roads.length ? roads[k].left : field.bounds.maxX - 4
      const n = Math.max(1, Math.round((right - left) / 6))
      const turn = (j: number) => {
        const x = Math.abs(left + (right - left) * j / n)
        // Pass around the toes of the two ridges between the roads.
        const detour = Math.min(1, Math.max(0, (12 - Math.abs(x - 20)) / 6))
        const shift = i === 2 ? 6.8 : i === 1 ? -2 : 0
        return z + shift * detour + ((j + i + k) % 2 ? 1.24 : -1.24) + 0.38 * Math.sin(k * 3 + i + j)
      }
      if (k === 0) ends[0].push({ x: left, z: turn(0) })
      if (k === roads.length) ends[1].push({ x: right, z: turn(n) })
      for (let j = 0; j < n; j++) {
        const step = (right - left) / n
        add(left + j * step, turn(j), left + (j + 1) * step, turn(j + 1), i, 'bay')
      }
    }
  }
  // Both flanks have a covered route between the garrison lines, behind the shoulder rocks.
  for (const flank of ends) {
    const a = flank[1], b = flank[2]
    let x = a.x, z = a.z
    for (let i = 1; i <= 6; i++) {
      // Turn outwards at the mouths, clear of the last firing position.
      const nextX = i === 6 ? b.x : a.x + Math.sign(a.x) * (i % 2 ? 1.5 : -1.5)
      const nextZ = a.z + (b.z - a.z) * i / 6
      add(x, z, nextX, nextZ, 1, 'link')
      x = nextX
      z = nextZ
    }
  }
  return Object.freeze(out)
}
