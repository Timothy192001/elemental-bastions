// The faction's sign cast in bronze on an iron disc, and the studs: what every part of the gate is dressed with.
import * as THREE from 'three'
import { emblemShapes } from '../../bases/city-details/banners-emblems-water/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { GateLook } from './looks.ts'
import { halfOf, slab, type Sculptor, type V2, type V3 } from './sculpt.ts'

export const circle = (r: number, n: number, x = 0, y = 0): V2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r] as const)

/** A roundel at z = 0 looking along +z. `side`: only that half of it, for one door leaf. */
export function roundel(s: Sculptor, faction: FactionId, look: GateLook, r: number, deep: number, side: 0 | 1 | -1 = 0): void {
  const part = (g: THREE.BufferGeometry): THREE.BufferGeometry => (side ? halfOf(g, side) : g)
  const sides = s.lite ? 16 : 32
  const cut = s.lite ? 0 : 0.016
  s.add('metal', part(slab(circle(r, sides), 0, deep * 0.62, cut)), look.bronze)
  s.add('metal', part(slab(circle(r * 0.9, sides), 0, deep * 0.72, cut)), look.iron)
  const size = r * 0.7
  for (const { outline, holes } of emblemShapes(faction)) {
    const path = (pts: readonly V2[]): THREE.Vector2[] => pts.map(([x, y]) => new THREE.Vector2(x * size, y * size))
    const shape = new THREE.Shape(path(outline))
    for (const h of holes ?? []) shape.holes.push(new THREE.Path(path(h)))
    const bevel = s.lite || r < 0.4 ? 0 : Math.min(deep * 0.25, size * 0.03)
    s.add('metal', part(new THREE.ExtrudeGeometry(shape, { depth: deep * 0.4 - bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, deep * 0.6)), look.bronze)
  }
}

/** One stud, its foot at `at`, pointing along +z. */
export function stud(s: Sculptor, look: GateLook, r: number, at: V3, color = look.iron): void {
  const lie: V3 = [Math.PI / 2, 0, 0]
  const up = (h: number): V3 => [at[0], at[1], at[2] + h / 2]
  switch (look.stud) {
    case 'spike':
      return s.add('metal', new THREE.ConeGeometry(r * 1.35, r * 1.7, 4, 1, true).rotateY(Math.PI / 4), color, up(r * 1.7), lie)
    case 'dome':
      return s.turned('metal', [[r * 1.1, 0], [r * 0.8, r * 0.65], [0, r]], color, at, 6, lie)
    case 'block':
      return s.add('metal', new THREE.CylinderGeometry(r * 0.95, r * 1.4, r * 0.8, 4).rotateY(Math.PI / 4), color, up(r * 0.8), lie)
    case 'facet':
      return s.add('metal', new THREE.CylinderGeometry(r * 0.45, r * 1.15, r * 0.7, 6), color, up(r * 0.7), lie)
  }
}
