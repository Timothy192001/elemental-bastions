// Where a city's fires, chimneys and light beams are, as plain numbers. Pure: no DOM, no Three.
//
// `cityPlaces` reads them off any `BaseLayout`; a map of its own can hand in its own `CityPlaces`.
import { makeRng } from '../../core/index.ts'
import {
  LAYOUT,
  distanceToPolygon,
  distanceToSegment,
  inPolygon,
  zoneOf,
  type BaseLayout,
} from '../../layout/index.ts'

export type FireKind = 'brazier' | 'lantern' | 'hearth'

/** A fixture with a fire in it: `y` is its foot (a brazier's: the middle of its wall plate); `yaw` is the way it faces. */
export interface FirePlace {
  id: string
  kind: FireKind
  x: number
  y: number
  z: number
  yaw: number
  scale: number
  /** Where in its flicker it starts. */
  phase: number
}

/** A chimney's mouth. */
export interface SmokeVent {
  x: number
  y: number
  z: number
  scale: number
}

export interface CityPlaces {
  fires: readonly FirePlace[]
  vents: readonly SmokeVent[]
  /** The plaza the beams fall on. */
  plaza: { x: number; y: number; z: number; radius: number }
}

/** From a fixture's own origin to the middle of its fire (metres at scale 1; +z is the way it faces). */
export const FIRE_OFFSET: Readonly<Record<FireKind, { y: number; z: number }>> = {
  brazier: { y: 0.2, z: 0.62 },
  lantern: { y: 1.86, z: 0 },
  hearth: { y: 1.08, z: 0.28 },
}

/** The mouth of the hearth's own chimney. */
export const FLUE = { y: 5.7, z: -0.32 } as const

/** Where the fire of a fixture burns. */
export function firePoint(p: Readonly<FirePlace>): { x: number; y: number; z: number } {
  const o = FIRE_OFFSET[p.kind]
  return {
    x: p.x + Math.sin(p.yaw) * o.z * p.scale,
    y: p.y + o.y * p.scale,
    z: p.z + Math.cos(p.yaw) * o.z * p.scale,
  }
}

export const PLACES = {
  /** Metres between lanterns along a path, and how far they stand off its edge. */
  lanternGap: 7.5,
  lanternOff: 0.7,
  /** Clear ground kept round people and things to use. */
  keepClear: 1.5,
  brazierGap: 16,
  brazierHeight: 3.3,
} as const

/** Places for a base's own plan. The same layout and seed always give the same places. */
export function cityPlaces(layout: BaseLayout, seed: number = layout.seed): CityPlaces {
  const rnd = makeRng(Math.imul(seed + 1, 7919))
  const fires: FirePlace[] = []
  const add = (id: string, kind: FireKind, x: number, y: number, z: number, yaw: number, scale: number): void => {
    fires.push({ id, kind, x, y, z, yaw, scale, phase: rnd() * 100 })
  }
  const { inner } = layout.walls

  // Braziers on the walls, facing in.
  const wall = (id: string, x: number, z: number, yaw: number): void =>
    add(id, 'brazier', x, PLACES.brazierHeight, z, yaw, 0.95 + rnd() * 0.12)
  for (let i = -2; i <= 2; i++) {
    wall(`wall-left-${i + 3}`, inner.minX, i * PLACES.brazierGap, Math.PI / 2)
    wall(`wall-right-${i + 3}`, inner.maxX, i * PLACES.brazierGap, -Math.PI / 2)
  }
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right'
    wall(`wall-back-${name}`, side * 22, inner.minZ, 0)
    wall(`wall-front-${name}`, side * 22, inner.maxZ, Math.PI)
  }
  // And on whatever tall things flank the War Gate and the Citadel's door.
  for (const s of layout.solids) {
    const xs = s.area.map((p) => p.x)
    const zs = s.area.map((p) => p.z)
    if (s.id.startsWith('gate-tower')) {
      add(s.id, 'brazier', (Math.min(...xs) + Math.max(...xs)) / 2, 3.5, Math.min(...zs), Math.PI, 1.15)
    } else if (s.id === 'keep') {
      for (const side of [-1, 1]) add(`keep-${side}`, 'brazier', side * 3.6, 3.5, Math.max(...zs), 0, 1.2)
    }
  }

  // The forge hearth, its back to the smithy's front.
  const vents: SmokeVent[] = []
  const smithy = layout.solids.find((s) => s.id === 'smithy')
  if (smithy) {
    const side = Math.sign(zoneOf(layout, 'workshop').centre.x) || 1
    const face = Math.min(...smithy.area.map((p) => Math.abs(p.x)))
    const far = Math.max(...smithy.area.map((p) => p.z))
    const yaw = (-side * Math.PI) / 2
    const x = side * (face - 0.85)
    const z = far - 1.3
    add('forge-hearth', 'hearth', x, 0, z, yaw, 1)
    vents.push({ x: x + Math.sin(yaw) * FLUE.z, y: FLUE.y, z: z + Math.cos(yaw) * FLUE.z, scale: 1 })
  }

  // Lanterns beside the ways and at the plaza's corners, wherever nobody needs the ground.
  const people = [...layout.npcs, ...layout.interactions, layout.spawn]
  const hearths = fires.filter((f) => f.kind === 'hearth')
  const plaza = zoneOf(layout, 'spawn-plaza')
  const free = (x: number, z: number): boolean =>
    Math.abs(x) < LAYOUT.halfWidth - 1 &&
    Math.abs(z) < LAYOUT.halfDepth - 1 &&
    layout.paths.every((p) => distanceToSegment(p.start, p.end, x, z) >= p.width / 2 + PLACES.lanternOff - 0.05) &&
    layout.solids.every((s) => distanceToPolygon(s.area, x, z) >= 0.9) &&
    people.every((p) => Math.hypot(p.x - x, p.z - z) >= PLACES.keepClear) &&
    hearths.every((p) => Math.hypot(p.x - x, p.z - z) >= 2.5) &&
    fires.every((p) => p.kind !== 'lantern' || Math.hypot(p.x - x, p.z - z) >= 3)
  let n = 0
  const lantern = (x: number, z: number, yaw: number): void => {
    if (free(x, z)) add(`lantern-${++n}`, 'lantern', x, 0, z, yaw, 0.96 + rnd() * 0.08)
  }
  for (const c of plaza.area) {
    const dx = c.x - plaza.centre.x
    const dz = c.z - plaza.centre.z
    lantern(plaza.centre.x + dx * 0.95, plaza.centre.z + dz * 0.95, Math.atan2(-dx, -dz))
  }
  for (const p of layout.paths) {
    const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
    const ux = (p.end.x - p.start.x) / len
    const uz = (p.end.z - p.start.z) / len
    const off = p.width / 2 + PLACES.lanternOff
    for (let d = PLACES.lanternGap / 2; d < len; d += PLACES.lanternGap) {
      for (const side of [-1, 1]) {
        const x = p.start.x + ux * d - uz * off * side
        const z = p.start.z + uz * d + ux * off * side
        if (!inPolygon(plaza.area, x, z)) lantern(x, z, Math.atan2(uz * side, -ux * side))
      }
    }
  }

  const b = plaza.bounds
  return { fires, vents, plaza: { x: plaza.centre.x, y: 0, z: plaza.centre.z, radius: (b.maxX - b.minX) / 2 } }
}

/** What stands on the ground and stops a walker (braziers hang on the walls). */
export function fixtureCircles(places: CityPlaces): { id: string; x: number; z: number; r: number }[] {
  return places.fires
    .filter((f) => f.kind !== 'brazier')
    .map((f) => ({ id: f.id, x: f.x, z: f.z, r: (f.kind === 'hearth' ? 1.15 : 0.34) * f.scale }))
}
