// The city's floor at a tier, as one mesh: bare earth, courts, roads with their gutters, and the canal cut into it.
import type * as THREE from 'three'
import type { Rect } from '../../layout/index.ts'
import { linePolygon } from './blueprint.ts'
import { Shape } from './shape.ts'
import type { Surface } from './surfaces.ts'
import type { CityTierBlueprint, WallLine } from './types.ts'

/** How far below the city's floor the canal is dug: keep whatever ground lies under a city lower than this. */
export const CITY_FOUNDATION_DEPTH = 2

/** Each kind of ground a little above the last, enough to tell them apart from a capital's length away. */
const LIFT = { court: 0.035, ring: 0.055, street: 0.075, edge: 0.095 } as const

const eight = (l: WallLine): WallLine => (l.chamfer === 0 ? { half: l.half, chamfer: 0.01 } : l)

/** A level band between two lines round the city. */
function band(s: Shape, inner: WallLine, outer: WallLine, y: number, surface: Surface, tint = 1): void {
  const a = linePolygon(eight(inner))
  const b = linePolygon(eight(outer))
  a.forEach((p, i) => {
    const q = a[(i + 1) % a.length]
    const r = b[(i + 1) % b.length]
    const t = b[i]
    s.face([[t.x, y, t.z], [r.x, y, r.z], [q.x, y, q.z], [p.x, y, p.z]], surface, tint)
  })
}

const moved = (l: WallLine, by: number): WallLine =>
  l.chamfer === 0 ? { half: l.half + by, chamfer: 0 } : { half: l.half + by, chamfer: l.chamfer + by * (2 - Math.SQRT2) }

function flat(s: Shape, r: Rect, y: number, surface: Surface, tint = 1): void {
  s.face([[r.minX, y, r.maxZ], [r.maxX, y, r.maxZ], [r.maxX, y, r.minZ], [r.minX, y, r.minZ]], surface, tint)
}

/** A border inside a rectangle, `w` wide and `inset` from its edge. */
function border(s: Shape, r: Rect, inset: number, w: number, y: number, surface: Surface, tint = 1): void {
  const o = { minX: r.minX + inset, maxX: r.maxX - inset, minZ: r.minZ + inset, maxZ: r.maxZ - inset }
  flat(s, { ...o, maxZ: o.minZ + w }, y, surface, tint)
  flat(s, { ...o, minZ: o.maxZ - w }, y, surface, tint)
  flat(s, { ...o, maxX: o.minX + w, minZ: o.minZ + w, maxZ: o.maxZ - w }, y, surface, tint)
  flat(s, { ...o, minX: o.maxX - w, minZ: o.minZ + w, maxZ: o.maxZ - w }, y, surface, tint)
}

export function groundGeometry(bp: CityTierBlueprint): THREE.BufferGeometry {
  const s = new Shape()
  const edge = moved(bp.outline, 4)
  const canal = bp.canals[0]
  if (canal) {
    const inner = { half: canal.half - canal.halfWidth, chamfer: 0 }
    const outer = { half: canal.half + canal.halfWidth, chamfer: 0 }
    flat(s, { minX: -inner.half, maxX: inner.half, minZ: -inner.half, maxZ: inner.half }, 0, 'ground')
    band(s, outer, edge, 0, 'ground')
    // Its two sides, and the bed.
    const i = inner.half
    const o = outer.half
    const y = -canal.depth
    s.face([[-i, y, i], [i, y, i], [i, 0, i], [-i, 0, i]], 'wall', 0.7)
    s.face([[i, y, -i], [-i, y, -i], [-i, 0, -i], [i, 0, -i]], 'wall', 0.7)
    s.face([[i, y, i], [i, y, -i], [i, 0, -i], [i, 0, i]], 'wall', 0.7)
    s.face([[-i, y, -i], [-i, y, i], [-i, 0, i], [-i, 0, -i]], 'wall', 0.7)
    s.face([[o, y, o], [-o, y, o], [-o, 0, o], [o, 0, o]], 'wall', 0.7)
    s.face([[-o, y, -o], [o, y, -o], [o, 0, -o], [-o, 0, -o]], 'wall', 0.7)
    s.face([[o, y, -o], [o, y, o], [o, 0, o], [o, 0, -o]], 'wall', 0.7)
    s.face([[-o, y, o], [-o, y, -o], [-o, 0, -o], [-o, 0, o]], 'wall', 0.7)
  } else {
    s.face(linePolygon(eight(edge)).map((p) => [p.x, 0, p.z] as const), 'ground')
  }
  // The Founders Court: a paved octagon where the avenue meets the cross street.
  const oct = (r: number, y: number, surface: Surface, tint: number): void =>
    s.face(Array.from({ length: 8 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 4
      return [Math.sin(a) * r, y, Math.cos(a) * r] as const
    }), surface, tint)
  oct(13.4, 0.1, 'pave', 0.72)
  oct(12.7, 0.115, 'pave', 1.05)
  oct(4.4, 0.13, 'trim', 0.95)
  oct(3.5, 0.145, 'pave', 0.9)

  for (const c of bp.courts) {
    if (c.kind === 'training') {
      flat(s, c.area, LIFT.court, 'ground', 1.18)
      continue
    }
    flat(s, c.area, LIFT.court, 'pave', c.kind === 'market' ? 0.94 : 1.04)
    border(s, c.area, 0, 0.5, LIFT.court + 0.012, 'pave', 0.7)
    if (c.kind !== 'market') border(s, c.area, 1.3, 0.6, LIFT.court + 0.012, 'trim', 0.95)
    if (c.kind === 'parade') {
      // Lines for the ranks to dress by.
      const { minX, maxX, minZ, maxZ } = c.area
      for (let x = minX + 9; x < maxX - 5; x += 9) flat(s, { minX: x, maxX: x + 0.35, minZ: minZ + 3, maxZ: maxZ - 3 }, LIFT.court + 0.012, 'pave', 0.68)
      for (let z = minZ + 7; z < maxZ - 4; z += 7) flat(s, { minX: minX + 3, maxX: maxX - 3, minZ: z, maxZ: z + 0.35 }, LIFT.court + 0.02, 'pave', 0.68)
    }
  }
  for (const r of bp.roads) {
    if (r.line) {
      band(s, moved(r.line, -r.width / 2), moved(r.line, r.width / 2), LIFT.ring, 'pave', 0.92)
      continue
    }
    if (!r.area) continue
    const a = r.area
    // The hall and the court's own paving take the middle.
    flat(s, a, LIFT.street, 'pave')
    const g = 0.45
    if (a.maxX - a.minX < a.maxZ - a.minZ) {
      flat(s, { ...a, maxX: a.minX + g }, LIFT.edge, 'pave', 0.66)
      flat(s, { ...a, minX: a.maxX - g }, LIFT.edge, 'pave', 0.66)
    } else {
      flat(s, { ...a, maxZ: a.minZ + g }, LIFT.edge, 'pave', 0.66)
      flat(s, { ...a, minZ: a.maxZ - g }, LIFT.edge, 'pave', 0.66)
    }
  }
  return s.geometry()
}

/** The canal's bed is water from side to side, a little below the quays; null where there is no canal. */
export function waterGeometry(bp: CityTierBlueprint): THREE.BufferGeometry | null {
  const c = bp.canals[0]
  if (!c) return null
  const s = new Shape()
  band(s, { half: c.half - c.halfWidth, chamfer: 0 }, { half: c.half + c.halfWidth, chamfer: 0 }, -0.75, bp.faction === 'flame' ? 'glow' : 'ground', 0.62)
  return s.geometry()
}
