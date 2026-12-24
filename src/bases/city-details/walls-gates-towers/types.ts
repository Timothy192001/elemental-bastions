// What the fortress builders take and give back. Types and small pure helpers only.
import type { Group } from 'three'
import type { FactionId } from '../../core/index.ts'
import type { ThemeConfig } from './themes.ts'

/** How a piece of wall has fared: as built, after a siege, or upgraded with iron and timber. */
export type DamageTier = 'intact' | 'scuffed' | 'fortified'

export const DAMAGE_TIERS: readonly DamageTier[] = ['intact', 'scuffed', 'fortified']

export interface Vec3 {
  x: number
  y: number
  z: number
}

export type ColliderKind = 'wall' | 'buttress' | 'stair' | 'tower' | 'bastion' | 'arch' | 'door' | 'portcullis' | 'pylon'

/** An upright box, metres, in the frame of the group it came with. */
export interface FortressCollider {
  id: string
  kind: ColliderKind
  min: Vec3
  max: Vec3
  /** False while it stops nobody (a raised portcullis, a leaf that has swung away). Read it live. */
  solid: boolean
}

/** Ground somebody could stand on above the yard: a level deck, or a stair climbing from `from` to `to`. */
export interface Walkway {
  id: string
  kind: 'deck' | 'stair'
  from: Vec3
  to: Vec3
  width: number
}

/** Where the next module joins on: put its own `start` here, turned by `yaw`. */
export interface SnapPoint {
  id: 'start' | 'end'
  x: number
  z: number
  yaw: number
}

export interface FortressStats {
  triangles: number
  drawCalls: number
}

export interface FortressModule {
  group: Group
  faction: FactionId
  seed: number
  damageTier: DamageTier
  colliders: FortressCollider[]
  walkways: Walkway[]
  snaps: SnapPoint[]
  stats: FortressStats
  /** Moves the signal fires; `time` in seconds. Allocates nothing. */
  update(time: number): void
  /** Frees this module's geometry. The materials are shared: `disposeFortressMaterials()` frees those. */
  dispose(): void
}

export interface ModuleOptions {
  faction: FactionId
  /** Same options and seed, same module, to the last vertex. */
  seed?: number
  damageTier?: DamageTier
  /** Changes to the faction's own look, for a new map or a special district. */
  theme?: ThemeConfig
  /** Pixels across the masonry texture (512; 256 on weak phones). */
  textureSize?: number
  /** 'lite' for weak phones: the same shapes without chamfers and studs, about half the triangles. */
  detail?: 'full' | 'lite'
}

/** The upright box round a box turned by `yaw` and moved to x, z. Exact for quarter turns. */
export function placeCollider(c: FortressCollider, x: number, z: number, yaw: number, prefix = ''): FortressCollider {
  const s = Math.sin(yaw)
  const k = Math.cos(yaw)
  const cx = (c.min.x + c.max.x) / 2
  const cz = (c.min.z + c.max.z) / 2
  const hx = (c.max.x - c.min.x) / 2
  const hz = (c.max.z - c.min.z) / 2
  const mx = x + cx * k + cz * s
  const mz = z - cx * s + cz * k
  const ex = Math.abs(k) * hx + Math.abs(s) * hz
  const ez = Math.abs(s) * hx + Math.abs(k) * hz
  return {
    ...c,
    id: prefix + c.id,
    min: { x: mx - ex, y: c.min.y, z: mz - ez },
    max: { x: mx + ex, y: c.max.y, z: mz + ez },
  }
}

export function placePoint(p: Vec3, x: number, z: number, yaw: number): Vec3 {
  const s = Math.sin(yaw)
  const k = Math.cos(yaw)
  return { x: x + p.x * k + p.z * s, y: p.y, z: z - p.x * s + p.z * k }
}

/** Plan boxes for the base walker (`src/bases/walker` `BoxCollider`): what is solid now and low enough to bump into. */
export function walkerBoxes(
  colliders: readonly FortressCollider[],
  headroom = 2.4,
): { kind: 'box'; minX: number; minZ: number; maxX: number; maxZ: number; height: number }[] {
  return colliders
    .filter((c) => c.solid && c.min.y < headroom)
    .map((c) => ({ kind: 'box', minX: c.min.x, minZ: c.min.z, maxX: c.max.x, maxZ: c.max.z, height: c.max.y }))
}
