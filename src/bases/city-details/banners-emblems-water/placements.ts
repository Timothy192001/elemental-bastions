// Where a base's landmarks stand (pure): worked out from its layout, clear of its streets, its people and its spawn.
import { distanceToPolygon, distanceToSegment, zoneOf, type BaseLayout } from '../../layout/index.ts'
import type { Placement } from './theme.ts'

export interface Strand extends Placement {
  /** metres from end to end */
  span: number
  height: number
  posts: boolean
}

export interface LandmarkPlacements {
  /** null: no centrepiece */
  centerpiece: Placement | null
  guardians: readonly Placement[]
  war: readonly Placement[]
  pennants: readonly Placement[]
  buntings: readonly Strand[]
}

/** A plaza by itself, for a district or a map with no layout: `radius` to where the banners stand. */
export function plazaPlacements(x = 0, z = 0, radius = 8.5): LandmarkPlacements {
  const ring = (n: number, r: number, turn: number, out: boolean): Placement[] => Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2
    return { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw: out ? a : a + Math.PI }
  })
  return {
    centerpiece: { x, z },
    guardians: ring(4, radius * 0.8, Math.PI / 4, true),
    war: ring(4, radius, Math.PI / 8, false).concat(ring(4, radius, -Math.PI / 8, false)),
    pennants: [],
    buntings: [],
  }
}

/**
 * The landmarks of a starter base. The centrepiece stands in front of the spawn, not on it: the layout puts the player
 * in the plaza's very middle, looking at the gate.
 */
export function basePlacements(layout: BaseLayout): LandmarkPlacements {
  const plaza = zoneOf(layout, 'spawn-plaza')
  const { x: sx, z: sz } = layout.spawn
  const people = [...layout.npcs, ...layout.interactions, layout.spawn]
  /** Off every street, and with room round everybody who stands somewhere. */
  const clear = (x: number, z: number, room: number): boolean =>
    layout.paths.every((p) => distanceToSegment(p.start, p.end, x, z) >= p.width / 2 + room) &&
    people.every((p) => Math.hypot(p.x - x, p.z - z) >= 1.3 + room) &&
    layout.solids.every((s) => distanceToPolygon(s.area, x, z) >= room + 0.3)

  const war: Placement[] = []
  const reach = plaza.bounds.maxX - plaza.centre.x - 0.9
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2
    const x = plaza.centre.x + Math.sin(a) * reach
    const z = plaza.centre.z + Math.cos(a) * reach
    if (i % 2 === 0 && clear(x, z, 0.7)) war.push({ x, z, yaw: a + Math.PI })
  }
  // Beside the gate and the Citadel's court, looking down the avenue.
  for (const side of [-1, 1]) {
    war.push({ x: side * 9, z: 27, yaw: Math.PI }, { x: side * 9, z: -22, yaw: 0 })
  }

  const pennants: Placement[] = []
  const buntings: Strand[] = []
  const avenue = layout.paths.filter((p) => p.id.startsWith('avenue'))
  const inZone = (x: number, z: number): boolean => layout.zones.some((zn) => distanceToPolygon(zn.area, x, z) < 0.6)
  for (const p of avenue) {
    const x = p.width / 2 + 0.55
    const dir = Math.sign(p.end.z - p.start.z)
    let row = 0
    for (let d = 0; d <= Math.abs(p.end.z - p.start.z); d += 1) {
      const z = p.start.z + dir * d
      const both = [-1, 1].every((side) => clear(side * x, z, 0.3) && !inZone(side * x, z))
      if (!both || (row > 0 && Math.abs(z - pennants[pennants.length - 1].z) < 5)) continue
      // The cloth hangs away from the street.
      pennants.push({ x: -x, z, yaw: Math.PI }, { x, z, yaw: 0 })
      if (row % 2 === 0) buntings.push({ x: 0, z, span: x * 2, height: 4.6, posts: false })
      row++
    }
  }
  for (const p of layout.paths) {
    if (avenue.includes(p)) continue
    const side = Math.sign(p.end.x - p.start.x)
    const x = p.start.x + side * 13.2
    const off = p.width / 2 + 0.5
    if ([-1, 1].every((s) => clear(x, p.start.z + s * off, 0.25) && !inZone(x, p.start.z + s * off))) {
      for (const s of [-1, 1]) pennants.push({ x, z: p.start.z + s * off, yaw: (s * -Math.PI) / 2 })
    }
  }
  // Two strands over the stalls.
  const market = zoneOf(layout, 'marketplace')
  const inward = Math.sign(plaza.centre.x - market.centre.x) || 1
  const deep = market.bounds.maxZ - market.bounds.minZ - 1.4
  for (const x of [market.centre.x + inward * 6.5, market.centre.x - inward * 0.4]) {
    buntings.push({ x, z: market.centre.z, yaw: Math.PI / 2, span: deep, height: 4.2, posts: true })
  }

  return {
    centerpiece: { x: sx, z: sz + 5.4 },
    guardians: [
      { x: -6.6, z: 29.4, yaw: Math.PI }, { x: 6.6, z: 29.4, yaw: Math.PI },
      { x: -6.8, z: -24.2, yaw: 0 }, { x: 6.8, z: -24.2, yaw: 0 },
    ],
    war, pennants, buntings,
  }
}
