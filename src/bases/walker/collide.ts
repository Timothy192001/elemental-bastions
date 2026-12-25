// What a base walker cannot walk through (pure: no DOM, no three.js). Buildings and walls are boxes or polygons seen
// from above; the walker is a circle that is pushed out of them and slides along them. Tested in walker.test.ts.

/** An upright box, sides along the axes. `height` (m above the ground; left out: endless) is only for the camera. */
export interface BoxCollider {
  kind: 'box'
  minX: number
  minZ: number
  maxX: number
  maxZ: number
  height?: number
}

/** Any simple polygon, corners in order (either way round, hollows allowed). */
export interface PolyCollider {
  kind: 'poly'
  points: readonly (readonly [number, number])[]
  height?: number
}

export type BaseCollider = BoxCollider | PolyCollider

/** A collider made ready: corners in one order (`side` says which way is out) and the box round it. */
export interface Shape {
  pts: readonly (readonly [number, number])[]
  side: 1 | -1
  minX: number
  minZ: number
  maxX: number
  maxZ: number
  height: number
}

/** A surface the walker touches: which way it pushes (unit, out of the wall), where, and whether that is a corner. */
export interface Contact {
  nx: number
  nz: number
  x: number
  z: number
  corner: boolean
}

export const COLLIDE = {
  /** touching: this much further than the walker's own size (m) */
  skin: 0.002,
  /** pushes a step may take to come free of several walls at once */
  pushes: 10,
  /** a step is never longer than this share of the walker's size, so no wall is jumped over */
  stride: 0.5,
} as const

export function buildShapes(colliders: readonly BaseCollider[]): Shape[] {
  return colliders.map((c) => {
    const pts: readonly (readonly [number, number])[] =
      c.kind === 'poly' ? c.points : [[c.minX, c.minZ], [c.maxX, c.minZ], [c.maxX, c.maxZ], [c.minX, c.maxZ]]
    if (pts.length < 3) throw new Error('a polygon collider needs at least three corners')
    let area = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      area += a[0] * b[1] - b[0] * a[1]
    }
    const xs = pts.map((p) => p[0])
    const zs = pts.map((p) => p[1])
    return {
      pts,
      side: area >= 0 ? 1 : -1,
      minX: Math.min(...xs),
      minZ: Math.min(...zs),
      maxX: Math.max(...xs),
      maxZ: Math.max(...zs),
      height: c.height ?? Infinity,
    }
  })
}

const near = (s: Shape, x: number, z: number, r: number): boolean => x > s.minX - r && x < s.maxX + r && z > s.minZ - r && z < s.maxZ + r

/** Is a point inside the shape. */
export function inside(s: Shape, x: number, z: number): boolean {
  let odd = false
  for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) {
    const [ax, az] = s.pts[i]
    const [bx, bz] = s.pts[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd
  }
  return odd
}

/** The nearest point of edge `i`, how far it is, and the way out there for someone outside the shape. */
function edge(s: Shape, i: number, x: number, z: number): Contact & { d: number } {
  const [ax, az] = s.pts[i]
  const [bx, bz] = s.pts[(i + 1) % s.pts.length]
  const ex = bx - ax
  const ez = bz - az
  const len2 = ex * ex + ez * ez
  const u = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0
  const cx = ax + ex * u
  const cz = az + ez * u
  const d = Math.hypot(x - cx, z - cz)
  const corner = u <= 0 || u >= 1
  if (d > 1e-7) return { nx: (x - cx) / d, nz: (z - cz) / d, x: cx, z: cz, corner, d }
  // right on the line: straight out of the edge
  const len = Math.sqrt(len2) || 1
  return { nx: (ez / len) * s.side, nz: (-ex / len) * s.side, x: cx, z: cz, corner, d: 0 }
}

/** How deep a circle is in a shape (m, 0 or less: free) and the way out. */
function depthIn(s: Shape, x: number, z: number, r: number): { depth: number; nx: number; nz: number } | null {
  if (!near(s, x, z, r)) return null
  let best = edge(s, 0, x, z)
  for (let i = 1; i < s.pts.length; i++) {
    const e = edge(s, i, x, z)
    if (e.d < best.d) best = e
  }
  if (best.d > 1e-7 && inside(s, x, z)) return { depth: r + best.d, nx: -best.nx, nz: -best.nz }
  return { depth: r - best.d, nx: best.nx, nz: best.nz }
}

/** A circle pushed out of everything it stands in, deepest first. `free` is false where there is no room for it. */
export function pushOut(shapes: readonly Shape[], x: number, z: number, r: number): { x: number; z: number; free: boolean } {
  for (let n = 0; n <= COLLIDE.pushes; n++) {
    let worst: { depth: number; nx: number; nz: number } | null = null
    for (const s of shapes) {
      const hit = depthIn(s, x, z, r)
      if (hit && hit.depth > 1e-6 && (!worst || hit.depth > worst.depth)) worst = hit
    }
    if (!worst) return { x, z, free: true }
    if (n === COLLIDE.pushes) return { x, z, free: worst.depth < COLLIDE.skin }
    x += worst.nx * worst.depth
    z += worst.nz * worst.depth
  }
  return { x, z, free: false }
}

/** Every surface a circle touches. A corner that lies flush in a wall it also touches is no corner: two buildings
 *  side by side are one smooth wall. */
export function touching(shapes: readonly Shape[], x: number, z: number, r: number): Contact[] {
  const reach = r + COLLIDE.skin
  const all: Contact[] = []
  for (const s of shapes) {
    if (!near(s, x, z, reach)) continue
    for (let i = 0; i < s.pts.length; i++) {
      const e = edge(s, i, x, z)
      if (e.d < reach) all.push(e)
    }
  }
  return all.filter((c) => !c.corner || !all.some((w) => !w.corner && Math.abs((c.x - w.x) * w.nx + (c.z - w.z) * w.nz) < 1e-3))
}

/** A velocity with what goes into the walls taken out: along one wall, or nothing where two of them close in. */
export function slideAlong(vx: number, vz: number, contacts: readonly Contact[]): [number, number] {
  for (const c of contacts) {
    const into = vx * c.nx + vz * c.nz
    if (into < 0) {
      vx -= into * c.nx
      vz -= into * c.nz
    }
  }
  for (const c of contacts) if (vx * c.nx + vz * c.nz < -1e-6) return [0, 0]
  return [vx, vz]
}

/** Moves a circle by `dx, dz`: in short steps, pushed out of the walls after each, so it slides along them. */
export function moveCircle(shapes: readonly Shape[], x: number, z: number, dx: number, dz: number, r: number): { x: number; z: number } {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * COLLIDE.stride)))
  let free = pushOut(shapes, x, z, r).free
  for (let i = 0; i < steps; i++) {
    const to = pushOut(shapes, x + dx / steps, z + dz / steps, r)
    // no room there: stay (unless it had none here either, then any way out will do)
    if (!to.free && free) break
    x = to.x
    z = to.z
    free = to.free
  }
  return { x, z }
}

/**
 * How far a line runs from `x, z` along the unit `dx, dz` before it meets a wall (at most `most`). It starts `y` m up
 * and rises `rise` m a metre; a wall it is already above does not stop it.
 */
export function castLine(shapes: readonly Shape[], x: number, z: number, dx: number, dz: number, most: number, y = 0, rise = 0): number {
  let best = most
  for (const s of shapes) {
    // (the camera asks every wall of a city each frame, several times over: read the corners in place)
    for (let i = 0; i < s.pts.length; i++) {
      const a = s.pts[i]
      const b = s.pts[(i + 1) % s.pts.length]
      const ax = a[0]
      const az = a[1]
      const ex = b[0] - ax
      const ez = b[1] - az
      const den = dx * ez - dz * ex
      if (Math.abs(den) < 1e-9) continue
      const t = ((ax - x) * ez - (az - z) * ex) / den
      const u = ((ax - x) * dz - (az - z) * dx) / den
      if (t >= 0 && t < best && u >= 0 && u <= 1 && y + rise * t < s.height) best = t
    }
  }
  return best
}
