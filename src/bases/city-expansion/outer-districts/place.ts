// Turning and moving plans about, and asking whether two things share room. Pure.
import { polygonsOverlap, rectPolygon, type Point, type Polygon, type Rect } from '../../layout/index.ts'
import { MODELS } from './models.ts'
import type { StampItem, StampOffset } from './types.ts'

export type Offset = Required<StampOffset>

export const fullOffset = (o: StampOffset = {}): Offset => ({ x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, yaw: o.yaw ?? 0 })

export function toWorld(o: Offset, x: number, z: number): Point {
  const s = Math.sin(o.yaw)
  const c = Math.cos(o.yaw)
  return { x: o.x + x * c + z * s, z: o.z + z * c - x * s }
}

export function toLocal(o: Offset, x: number, z: number): Point {
  const s = Math.sin(o.yaw)
  const c = Math.cos(o.yaw)
  const dx = x - o.x
  const dz = z - o.z
  return { x: dx * c - dz * s, z: dz * c + dx * s }
}

/** `inner` as seen from outside `outer`. */
export function joinOffsets(outer: Offset, inner: Offset): Offset {
  const p = toWorld(outer, inner.x, inner.z)
  return { x: p.x, y: outer.y + inner.y, z: p.z, yaw: outer.yaw + inner.yaw }
}

export function boxArea(o: Offset, x: number, z: number, w: number, d: number): Point[] {
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => toWorld(o, x + a, z + b))
}

export const rectArea = (o: Offset, r: Rect): Point[] =>
  boxArea(o, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, r.maxX - r.minX, r.maxZ - r.minZ)

/** The room an item takes, seen from above, eaves and all. */
export function itemArea(it: StampItem): Polygon {
  const m = MODELS[it.model]
  return boxArea({ x: it.x, y: 0, z: it.z, yaw: it.yaw }, 0, 0, m.w * it.scale[0], m.d * it.scale[2])
}

/** Whether two items share room, counting how high each stands (cloth over an alley is not in anyone's way). */
export function itemsOverlap(a: StampItem, b: StampItem): boolean {
  const m = MODELS[a.model]
  const n = MODELS[b.model]
  // Far apart, as nearly all pairs are: no corners needed.
  const reach = (m.w * a.scale[0] + m.d * a.scale[2] + n.w * b.scale[0] + n.d * b.scale[2]) / 2
  if (Math.abs(a.x - b.x) >= reach || Math.abs(a.z - b.z) >= reach) return false
  if (a.y + m.h * a.scale[1] <= b.y || b.y + n.h * b.scale[1] <= a.y) return false
  return polygonsOverlap(itemArea(a), itemArea(b))
}

/** Whether a shape reaches into a rectangle. */
export function areaMeets(area: Polygon, r: Rect): boolean {
  if (area.every((p) => p.x <= r.minX) || area.every((p) => p.x >= r.maxX) || area.every((p) => p.z <= r.minZ) || area.every((p) => p.z >= r.maxZ)) return false
  return polygonsOverlap(rectPolygon(r), area)
}
