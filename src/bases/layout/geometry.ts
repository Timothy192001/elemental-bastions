// Small pure plane geometry for base layouts. Points are metres on the ground: x and z, as in the game.

export interface Point {
  x: number
  z: number
}

export interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Corners in order round a convex shape. */
export type Polygon = readonly Point[]

export function rectPolygon(r: Rect): Point[] {
  return [
    { x: r.minX, z: r.minZ },
    { x: r.maxX, z: r.minZ },
    { x: r.maxX, z: r.maxZ },
    { x: r.minX, z: r.maxZ },
  ]
}

/** An eight-sided shape with flat sides facing the four axes, `radius` from its middle to each side. */
export function octagon(x: number, z: number, radius: number): Point[] {
  const c = radius * Math.tan(Math.PI / 8)
  return [
    { x: x - c, z: z - radius },
    { x: x + c, z: z - radius },
    { x: x + radius, z: z - c },
    { x: x + radius, z: z + c },
    { x: x + c, z: z + radius },
    { x: x - c, z: z + radius },
    { x: x - radius, z: z + c },
    { x: x - radius, z: z - c },
  ]
}

export function boundsOf(poly: Polygon): Rect {
  const xs = poly.map((p) => p.x)
  const zs = poly.map((p) => p.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

export function inRect(r: Rect, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ
}

export function inPolygon(poly: Polygon, x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

export function distanceToSegment(a: Point, b: Point, x: number, z: number): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const len2 = dx * dx + dz * dz
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / len2))
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t)
}

/** How far a point is from a shape; 0 inside it. */
export function distanceToPolygon(poly: Polygon, x: number, z: number): number {
  if (inPolygon(poly, x, z)) return 0
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    best = Math.min(best, distanceToSegment(poly[i], poly[(i + 1) % poly.length], x, z))
  }
  return best
}

/** Whether two convex shapes share any area (separating axis test); shapes that only touch do not. */
export function polygonsOverlap(a: Polygon, b: Polygon): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      const q = poly[(i + 1) % poly.length]
      const nx = q.z - p.z
      const nz = p.x - q.x
      const along = (s: Polygon): number[] => s.map((c) => c.x * nx + c.z * nz)
      const pa = along(a)
      const pb = along(b)
      if (Math.max(...pa) <= Math.min(...pb) + 1e-9 || Math.max(...pb) <= Math.min(...pa) + 1e-9) return false
    }
  }
  return true
}
