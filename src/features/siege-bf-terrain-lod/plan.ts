import type * as THREE from 'three'
import { valueNoise } from '../../game/terrain.ts'
import { makeRng } from '../../bases/core/index.ts'
import { LANE_IDS, type Lane, type Point, type SiegeField } from '../../bases/siege/field/index.ts'

interface Neighbours {
  roadX?: (field: SiegeField, z: number) => number
  boulder?: (seed: number, detail: number) => THREE.BufferGeometry
  WORKS?: { row: number }
}

const found: Record<string, Neighbours> = import.meta.env ? import.meta.glob([
  '../astra-siege-long-approach-garrison/approach.ts',
  '../siege-field-works/rules.ts',
  '../siege-field-boulders/shapes.ts',
], { eager: true }) : {}
export const neighbours: Neighbours = {
  roadX: found['../astra-siege-long-approach-garrison/approach.ts']?.roadX,
  WORKS: found['../siege-field-works/rules.ts']?.WORKS,
  boulder: found['../siege-field-boulders/shapes.ts']?.boulder,
}
export interface Row extends Point { yaw: number }
export interface Scar extends Point { radius: number; water: boolean }
export interface Chip extends Point { size: number; angle: number; wood: boolean }
export interface Plan {
  field: SiegeField
  rows: Row[]
  scars: Scar[]
  chips: Chip[]
  seed: number
}

export function axis(f: SiegeField, lane: Lane, z: number): number {
  if (lane.id === 'center' && neighbours.roadX) return neighbours.roadX(f, z)
  const line = lane.line
  let i = 1
  while (i + 1 < line.length && z > line[i].z) i++
  const a = line[i - 1], b = line[i]
  return a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)
}

export function plan(field: SiegeField, seed: number, rows: Row[]): Plan {
  const rng = makeRng(seed + 231)
  const chips: Chip[] = [], scars: Scar[] = []
  function scatter(x: number, z: number, r: number, count: number, timber: boolean) {
    for (let j = 0; j < count; j++) {
      const a = rng() * Math.PI * 2, d = r * (0.78 + rng() * 0.66)
      const wood = timber && j < 3
      chips.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d,
        wood, angle: rng() * 6.28, size: wood ? 0.35 + rng() * 0.95 : 0.045 + rng() * rng() * 0.23 })
    }
  }
  for (const id of LANE_IDS) {
    const lane = field.lanes[id]
    let side = id === 'right' ? -1 : 1
    for (let i = 0, z = field.camp.maxZ + 8; z < field.wall.faceZ - 3; i++, z += 8 + rng() * 5) {
      const x = axis(field, lane, z)
      const radius = 0.83 + rng() * 0.84
      const cx = x + side * (i % 3 === 0 ? 2.3 : 3.4 + rng() * 1.9)
      scars.push({ x: cx, z, radius, water: i % 3 === 1 })
      scatter(cx, z, radius, 10, i % 2 === 0)
      // Small standing pools in the opposite wheel track.
      const pz = z + rng() * 4 - 2
      scars.push({ x: axis(field, lane, pz) - side * 1.07, z: pz, radius: 0.48 + rng() * 0.47, water: true })
      side *= -1
    }
  }
  for (const row of rows) scatter(row.x, row.z - 1.5, 0.9, 6, true)
  return { field, rows, scars, chips, seed }
}

export function smooth(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

// Seeded value noise for the ground painter and the rolling profiles.
export function noise(seed: number) {
  const rng = makeRng(seed)
  const dx = rng() * 4096, dz = rng() * 4096
  return (x: number, z: number) => 0.5 * valueNoise(x + dx, z + dz)
}
