// In world metres, after the approach and any changes to the roads. No squad,
// target, obstacle or casualty is registered for a member of these companies.
import { makeRng } from '../../bases/core/index.ts'
import { isOpen, LANE_IDS, type SiegeField } from '../../bases/siege/field/index.ts'

export interface Rank {
  x: number
  z: number
  direction: number
  travel: number
  start: number
  phase: number
  scale: number
  fight: boolean
  trench: boolean
  density: number
  heights: Float32Array
}

export function clear(field: SiegeField, x: number, z: number): boolean {
  if (!isOpen(field, x, z, 1.16)) return false
  for (const id of LANE_IDS) {
    const lane = field.lanes[id]
    const width = lane.halfWidth + 1.45
    for (let i = 1; i < lane.line.length; i++) {
      const a = lane.line[i - 1], b = lane.line[i]
      const dx = b.x - a.x, dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
      const u = x - a.x - dx * t, v = z - a.z - dz * t
      if (u * u + v * v < width * width) return false
    }
  }
  return true
}

export function companies(field: SiegeField, surface: (x: number, z: number) => number): Rank[] {
  const rng = makeRng(field.seed ^ 0x742efa)
  const out: Rank[] = []
  const wall = field.wall.faceZ
  const camp = field.camp.maxZ
  const depth = wall - camp
  function post(x: number, z: number, direction: number, density: number, phase: number, start = 0, travel = 0, fight = false, trench = false) {
    // Test the swept path, including the resting place. Half-metre samples
    // also give the drawn surface under each moving pair of boots.
    const heights = new Float32Array(2 * travel + 1)
    for (let j = 0; j < heights.length; j++) {
      const at = z + direction * j * 0.5
      if (!clear(field, x, at)) return
      heights[j] = surface(x, at)
    }
    if (trench && !clear(field, x, z + direction)) return
    out.push({ x, z, direction, phase, density, start, travel, fight, trench, heights, scale: 0.95 + rng() * 0.065 })
  }
  for (const side of [-1, 1]) {
    // Relief files advance in waves and form up. They never rewind to camp.
    for (const outer of [false, true]) {
      // The extended camp has breastworks at 19 m and a ridge behind
      // each of them. Its inside files form up just short of the works.
      const staging = !outer && depth >= 120
      // The leading row starts up to 18.63 m beyond camp. Keep it at
      // least a file spacing short of the first reserves (wall - 83.23).
      const run = staging ? 5 : Math.max(0, Math.min(18, Math.floor(depth - 104)))
      const delay = (outer ? 12 : 0) + (side === 1 ? 3 : 0)
      for (let row = 0; row < (staging ? 4 : 6); row++) for (let file = 0; file < 6; file++) {
        const x = side * ((outer ? 46 : 10.6) + file * 1.37 + rng() * 0.24)
        const z = camp + (staging ? 6.25 : 10) + row * 1.68 + rng() * 0.23
        post(x, z, 1, (row + file * 3) % 5, rng(), delay + (5 - row) * 0.55, run)
      }
    }
    // The road opens up again beyond the first ridge. A fresh company
    // moves into the centre gap while the rear files hold the breastworks.
    if (depth >= 120) {
      for (let row = 0; row < 3; row++) for (let file = 0; file < 5; file++) {
        const x = side * ((side > 0 ? 7.4 : 14.4) + file * 1.36 + rng() * 0.18)
        post(x, wall - 90 + row * 1.57, 1, (file + row * 3) % 5, rng(), 6 + side * 2, 2)
      }
    }
    // Between ridge ends, along their flanks and at the last approach.
    // Opposing files trade blows in pairs, with staggered reserves behind.
    for (const front of [wall - 78, wall - 48, wall - 23]) {
      for (const wing of [0, 1, 2]) {
        const base = wing === 2 ? 49 : wing === 1 ? 24 : 7
        for (let file = 0; file < (wing === 0 ? 12 : 6); file++) {
          const x = (base + file * 1.36 + rng() * 0.15) * side
          const z = front + Math.sin(file * 0.8 + side) * 0.65 + rng() * 0.27
          if (!clear(field, x, z - 0.95) || !clear(field, x, z + 0.95)) continue
          const phase = rng()
          for (const dir of [-1, 1]) {
            post(x, z - dir * 0.95, dir, file % 5, phase + (dir < 0 ? 0.5 : 0), 0, 0, true)
            for (let row = 1; row <= 2; row++) {
              post(x + rng() * 0.3, z - dir * (1.15 + row * 1.55 + rng() * 0.33), dir, (row * 2 + file) % 5, rng())
            }
          }
        }
      }
    }
    // A timber-lined firing trench and a second rank by the wall.
    for (const end of [wall - 8, wall - 60]) {
      for (let file = 0; file < 36; file++) {
        const x = side * (8.8 + file * 1.34)
        const z = end + Math.floor(file / 6) % 2 * 0.55
        post(x, z, -1, file % 5, rng(), 0, 0, false, true)
        post(x + 0.23, z + 1.65 + rng() * 0.22, -1, (file + 2) % 5, rng())
      }
    }
  }
  return out
}
