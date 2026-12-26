// Where can somebody get to on foot? A flood over the plan in small steps, each one the walker's own: the same walls, the
// same stairs, the same edges. For the test and the lab.
import { moveCircle, pushOut } from '../../../walker/collide.ts'
import { WALKER } from '../../../walker/walker.ts'
import type { CityCollision } from '../wallCollisionResolver.ts'

export interface Spot {
  x: number
  z: number
  floor: number
}

export function reachable(world: CityCollision, x: number, z: number, box: { minX: number; maxX: number; minZ: number; maxZ: number }, cell = 0.4): Spot[] {
  const r = WALKER.radius
  const at = world.settle(x, z, r)
  const list: Spot[] = [{ x: at.x, z: at.z, floor: at.y }]
  const key = (s: Spot): string => `${Math.round(s.x / cell)},${Math.round(s.z / cell)},${Math.round(s.floor / 3)}`
  const seen = new Set([key(list[0])])
  for (let i = 0; i < list.length; i++) {
    const from = list[i]
    const shapes = world.shapesAt(from.x, from.z, from.floor, 1.2)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = moveCircle(shapes, from.x, from.z, dx * cell, dz * cell, r)
      const held = world.keepOn(from, to, from.floor, r)
      const next: Spot = { x: held.x, z: held.z, floor: world.surfaceAt(held.x, held.z, from.floor) }
      if (next.x < box.minX || next.x > box.maxX || next.z < box.minZ || next.z > box.maxZ || seen.has(key(next))) continue
      if (!pushOut(world.shapesAt(next.x, next.z, next.floor, 1.2), next.x, next.z, r).free) continue
      seen.add(key(next))
      list.push(next)
    }
  }
  return list
}
