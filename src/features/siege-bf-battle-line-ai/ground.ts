import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { isOpen, type SiegeField } from '../../bases/siege/field/index.ts'

export const roads = ['center', 'left', 'right'] as const
export interface Bay {
  kind: string
  line: number
  ax: number
  az: number
  bx: number
  bz: number
}
export interface Post {
  x: number
  z: number
  yaw: number
  width: number
  bay: boolean
}
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

export function roadX(field: SiegeField, lane: number, z: number): number {
  const line = field.lanes[roads[lane]].line
  let i = 1
  while (i + 1 < line.length && z > line[i].z) i++
  const a = line[i - 1], b = line[i]
  return a.x + (b.x - a.x) * clamp((z - a.z) / (b.z - a.z), 0, 1)
}

export function laneAt(field: SiegeField, x: number, z: number): number {
  const middle = roadX(field, 0, z)
  if (x * 2 > middle + roadX(field, 1, z)) return 1
  if (x * 2 < middle + roadX(field, 2, z)) return 2
  return 0
}

// The survey runs across the verges, leaving the three roads clear. Choose
// firing bays near their mouths and keep the original stake lines between them.
export function survey(m: SiegeMatch, lane: number, cuts: readonly Bay[]): Post[] {
  const field = m.ground.field
  const line = field.lanes[roads[lane]].line
  const posts: Post[] = []
  function place(x: number, z: number, yaw = 0, width = 10, bay = false) {
    posts.push({ x, z, yaw, width, bay })
  }
  place(line[0].x, line[0].z + 5)
  place(line[1].x, line[1].z)
  for (const b of m.bands.values()) {
    if (b.id.startsWith('field-') && laneAt(field, b.proxy.x, b.proxy.z) === lane) place(b.proxy.x, b.proxy.z)
  }
  if (posts.length === 2) place(line[2].x, line[2].z)
  for (let i = 0; i <= 2; i++) {
    let best = Infinity
    let chosen: Bay | undefined
    for (const s of cuts) {
      if (s.kind !== 'bay' || s.line !== i) continue
      const x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2
      if (laneAt(field, x, z) !== lane || !isOpen(field, x, z, 0.7)) continue
      const distance = Math.abs(x - roadX(field, lane, z)) + Math.abs(s.bz - s.az) * 0.45
      if (distance < best) {
        best = distance
        chosen = s
      }
    }
    if (!chosen) continue
    const dx = chosen.bx - chosen.ax, dz = chosen.bz - chosen.az
    if (Math.abs(dx) < 2) continue
    if (i === 1) posts.splice(1, 1)
    place((chosen.ax + chosen.bx) / 2, (chosen.az + chosen.bz) / 2,
      -Math.atan(dz / dx), Math.sqrt(dx * dx + dz * dz), true)
  }
  place(line[4].x, field.wall.faceZ - 6)
  return posts.sort((a, b) => a.z - b.z)
}

export function inside(p: Post, x: number, z: number): boolean {
  const dx = x - p.x, dz = z - p.z
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw)
  return Math.abs(dx * s + dz * c) < (p.bay ? 0.95 : 2.2) && Math.abs(dx * c - dz * s) < p.width / 2 + 0.35
}
