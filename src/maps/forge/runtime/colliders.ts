import type { ArenaBounds, BoxCollider, MapCollider } from './types.ts'

export interface CollisionOptions {
  /** Height of the character's feet. With it, colliders above their head or below their step are ignored. */
  y?: number
  /** Character height (m), used with `y`. */
  height?: number
  /** Colliders whose top is at most this far above the feet are walked over, used with `y`. */
  stepHeight?: number
}

export interface Circle {
  x: number
  z: number
  r: number
}

const CELL = 8
const PASSES = 4

/** The map's colliders in a coarse grid, so a query only looks at what is near. */
export class ColliderSet {
  readonly all: readonly MapCollider[]
  private readonly cells = new Map<string, number[]>()

  constructor(colliders: readonly MapCollider[]) {
    this.all = colliders
    colliders.forEach((collider, index) => {
      const [reachX, reachZ] = reach(collider)
      const [x, , z] = collider.position
      forCells(x - reachX, x + reachX, z - reachZ, z + reachZ, (key) => {
        const cell = this.cells.get(key)
        if (cell) cell.push(index)
        else this.cells.set(key, [index])
      })
    })
  }

  /** Colliders touching a circle. */
  query(x: number, z: number, radius: number, options: CollisionOptions = {}): MapCollider[] {
    const found = new Set<number>()
    forCells(x - radius, x + radius, z - radius, z + radius, (key) => {
      for (const index of this.cells.get(key) ?? []) {
        if (!found.has(index) && blocks(this.all[index], options) && pushOut(this.all[index], x, z, radius)) found.add(index)
      }
    })
    return [...found].sort((a, b) => a - b).map((index) => this.all[index])
  }

  /** Slide a circle out of everything solid. Returns where it ends up. */
  resolve(x: number, z: number, radius: number, options: CollisionOptions = {}): { x: number; z: number } {
    let at = { x, z }
    for (let pass = 0; pass < PASSES; pass++) {
      const touching = this.query(at.x, at.z, radius, options)
      if (touching.length === 0) break
      for (const collider of touching) at = pushOut(collider, at.x, at.z, radius) ?? at
    }
    return at
  }
}

/** The nearest point to (x, z) where a circle of `radius` is inside the arena. */
export function clampToArena(arena: ArenaBounds, x: number, z: number, radius = 0): { x: number; z: number } {
  if (arena.shape === 'circle') {
    const dx = x - arena.x
    const dz = z - arena.z
    const distance = Math.hypot(dx, dz)
    const limit = Math.max(0, arena.radius - radius)
    if (distance <= limit) return { x, z }
    return { x: arena.x + (dx / distance) * limit, z: arena.z + (dz / distance) * limit }
  }
  return { x: clampBetween(x, arena.minX + radius, arena.maxX - radius), z: clampBetween(z, arena.minZ + radius, arena.maxZ - radius) }
}

export function insideArena(arena: ArenaBounds, x: number, z: number, radius = 0): boolean {
  const at = clampToArena(arena, x, z, radius)
  return Math.hypot(at.x - x, at.z - z) < 1e-6
}

/**
 * The same colliders as plain circles, for games whose movement only knows circles (Elemental Bastions). Boxes become
 * circles that cover their sides, sticking out by at most 16% of `maxRadius`. `minRadius` thickens very thin walls.
 */
export function collidersToCircles(colliders: readonly MapCollider[], { minRadius = 0.35, maxRadius = 1.5 } = {}): Circle[] {
  const circles: Circle[] = []
  for (const collider of colliders) {
    const [x, , z] = collider.position
    if (collider.shape === 'cylinder') {
      circles.push({ x, z, r: collider.radius })
      continue
    }
    const halfX = Math.max(collider.halfX, minRadius)
    const halfZ = Math.max(collider.halfZ, minRadius)
    const thin = Math.min(halfX, halfZ)
    const inset = Math.min(thin, maxRadius)
    // Circles one radius apart meet at cos(30 deg) of their radius, so this radius just reaches the box's side there.
    const radius = inset / Math.cos(Math.PI / 6)
    const add = (localX: number, localZ: number, r: number): void => {
      const [worldX, worldZ] = toWorld(collider, localX, localZ)
      circles.push({ x: worldX, z: worldZ, r })
    }
    const lineX = halfX - inset
    const lineZ = halfZ - inset
    const stepsX = Math.ceil((lineX * 2) / radius - 1e-9)
    const stepsZ = Math.ceil((lineZ * 2) / radius - 1e-9)
    // the outline: a single row when the box is thin
    for (let i = 0; i <= stepsX; i++) {
      const along = stepsX ? -lineX + (lineX * 2 * i) / stepsX : 0
      add(along, -lineZ, radius)
      if (stepsZ) add(along, lineZ, radius)
    }
    for (let i = 1; i < stepsZ; i++) {
      const along = -lineZ + (lineZ * 2 * i) / stepsZ
      add(-lineX, along, radius)
      if (stepsX) add(lineX, along, radius)
    }
    // Thick boxes: fill the middle so nothing placed inside can stay there.
    if (thin > inset) {
      const spanX = halfX - thin
      const spanZ = halfZ - thin
      const steps = Math.ceil((Math.max(spanX, spanZ) * 2) / thin - 1e-9)
      for (let i = 0; i <= steps; i++) {
        const t = steps ? (i / steps) * 2 - 1 : 0
        add(spanX * t, spanZ * t, thin)
      }
    }
  }
  return circles
}

/** Where a circle has to move to stop touching the collider, or null when it is not touching it. */
export function pushOut(collider: MapCollider, x: number, z: number, radius: number): { x: number; z: number } | null {
  const dx = x - collider.position[0]
  const dz = z - collider.position[2]
  if (collider.shape === 'cylinder') {
    const limit = collider.radius + radius
    const distance = Math.hypot(dx, dz)
    if (distance >= limit - 1e-9) return null
    if (distance < 1e-6) return { x: collider.position[0] + limit, z: collider.position[2] }
    return { x: collider.position[0] + (dx / distance) * limit, z: collider.position[2] + (dz / distance) * limit }
  }
  const sin = Math.sin(collider.yaw)
  const cos = Math.cos(collider.yaw)
  const localX = dx * cos - dz * sin
  const localZ = dx * sin + dz * cos
  const nearX = clampBetween(localX, -collider.halfX, collider.halfX)
  const nearZ = clampBetween(localZ, -collider.halfZ, collider.halfZ)
  const awayX = localX - nearX
  const awayZ = localZ - nearZ
  const distance = Math.hypot(awayX, awayZ)
  let outX: number
  let outZ: number
  if (distance > 1e-9) {
    if (distance >= radius - 1e-9) return null
    outX = nearX + (awayX / distance) * radius
    outZ = nearZ + (awayZ / distance) * radius
  } else {
    // The centre is inside the box: leave by the nearest side.
    const spareX = collider.halfX - Math.abs(localX)
    const spareZ = collider.halfZ - Math.abs(localZ)
    if (radius <= 0 && Math.min(spareX, spareZ) <= 1e-9) return null
    outX = spareX <= spareZ ? (localX < 0 ? -1 : 1) * (collider.halfX + radius) : localX
    outZ = spareX <= spareZ ? localZ : (localZ < 0 ? -1 : 1) * (collider.halfZ + radius)
  }
  const [worldX, worldZ] = toWorld(collider, outX, outZ)
  return { x: worldX, z: worldZ }
}

function toWorld(box: BoxCollider, localX: number, localZ: number): [number, number] {
  const sin = Math.sin(box.yaw)
  const cos = Math.cos(box.yaw)
  return [box.position[0] + localX * cos + localZ * sin, box.position[2] - localX * sin + localZ * cos]
}

function reach(collider: MapCollider): [number, number] {
  if (collider.shape === 'cylinder') return [collider.radius, collider.radius]
  const sin = Math.abs(Math.sin(collider.yaw))
  const cos = Math.abs(Math.cos(collider.yaw))
  return [collider.halfX * cos + collider.halfZ * sin, collider.halfX * sin + collider.halfZ * cos]
}

function blocks(collider: MapCollider, { y, height = 1.8, stepHeight = 0.3 }: CollisionOptions): boolean {
  if (y === undefined) return true
  const base = collider.position[1]
  return base + collider.height > y + stepHeight && base < y + height
}

function forCells(minX: number, maxX: number, minZ: number, maxZ: number, visit: (key: string) => void): void {
  for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
    for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) visit(`${cx},${cz}`)
  }
}

/** Clamp, or the middle when the range is empty (a circle wider than the arena). */
function clampBetween(value: number, min: number, max: number): number {
  return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value))
}
