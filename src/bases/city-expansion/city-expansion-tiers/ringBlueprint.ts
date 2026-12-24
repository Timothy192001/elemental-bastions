// A ring preset at one level as a `CityBlueprint`, which `composeCityScene` (city-details/district-composer) draws. Pure.
import { validateBlueprint } from '../../city-details/district-composer/plan.ts'
import type { CityBlueprint, DensityTier, DistrictBlueprint, PlotBlueprint, RoadBlueprint } from '../../city-details/district-composer/types.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { LAYOUT, inRect, polygonsOverlap, rectPolygon, type Point } from '../../layout/index.ts'
import { BUILDINGS } from './buildings.ts'
import {
  CITY_TIERS, RING, SIDES, SIDE_YAW, TIER_NAMES, outerHalf, ringsAt, roadLine,
  type CityRingPreset, type CityTier, type CurtainWall, type RingLayout, type RingSlot, type Side,
} from './tierRingLayouts.ts'

const GATE = {
  /** The War Gate's arch, as wide as the starter base's in every wall, and the towers beside it. */
  arch: LAYOUT.gateHalf * 2,
  tower: 7,
  /** The arch of a passage from one ring to the next. */
  passage: 8,
  /** How far towers stand proud of the wall on either side, and rise over it. */
  proud: 1,
  rise: 4,
} as const

export interface RingBlueprintOptions {
  seed?: number
  /** `medium` at level 1 and `low` above it unless given. */
  density?: DensityTier
  origin?: Partial<CityBlueprint['origin']>
}

function slotDistrict(s: RingSlot): DistrictBlueprint {
  const b = BUILDINGS[s.building]
  return {
    id: s.id,
    kind: b.district,
    x: s.x,
    z: s.z,
    yaw: s.yaw,
    width: b.width,
    depth: b.depth,
    plots: b.plots.map((p) => ({ ...p })),
    props: b.props.map((p) => ({ ...p })),
  }
}

/** One side of a curtain wall, in a frame whose +z looks out of the city. */
function wallSide(r: RingLayout, side: Side, open: boolean): DistrictBlueprint {
  const w = r.wall
  const across = side === 'front' || side === 'back'
  const deep = w.thickness + GATE.proud * 2
  const towerHeight = w.height + GATE.rise
  // The front and back carry the corner towers; the other two sides fit between those.
  const end = (across ? w.halfWidth : w.halfDepth) - GATE.proud
  const plots: PlotBlueprint[] = []
  const put = (id: string, kind: PlotBlueprint['kind'], x: number, width: number, depth: number, height: number): void => {
    plots.push({ id, kind, x, z: 0, yaw: 0, width, depth, height })
  }
  let from = 0
  if (side === 'front') {
    put('arch', 'gateArch', 0, GATE.arch, deep, w.height + 1.5)
    for (const s of [-1, 1]) put(`gate-tower-${s < 0 ? 'low' : 'high'}`, 'gateTower', (s * (GATE.arch + GATE.tower)) / 2, GATE.tower, deep, towerHeight + 1)
    from = GATE.arch / 2 + GATE.tower
  } else if (open) {
    put('arch', 'gateArch', 0, GATE.passage, deep, w.height + 1)
    from = GATE.passage / 2
  }
  const n = w.midTowers
  const piece = (end - from - n * deep) / (n + 1)
  // A side without an opening is one piece across its middle: two would show a slit between them.
  if (from === 0) put('wall-middle', 'rampart', 0, piece * 2, w.thickness, w.height)
  for (const s of [-1, 1]) {
    const half = s < 0 ? 'low' : 'high'
    for (let i = 0; i <= n; i++) {
      const at = from + i * (piece + deep)
      if (from > 0 || i > 0) put(`wall-${half}-${i + 1}`, 'rampart', s * (at + piece / 2), piece, w.thickness, w.height)
      if (i < n) put(`tower-${half}-${i + 1}`, 'gateTower', s * (at + piece + deep / 2), deep, deep, towerHeight)
    }
    if (across) put(`corner-${half}`, 'gateTower', s * (end + deep / 2), deep, deep, towerHeight + 1)
  }
  const out = (across ? w.halfDepth : w.halfWidth) + w.thickness / 2
  return {
    id: `wall-${r.tier}-${side}`,
    kind: 'warGate',
    x: side === 'right' ? out : side === 'left' ? -out : 0,
    z: side === 'front' ? out : side === 'back' ? -out : 0,
    yaw: SIDE_YAW[side],
    width: (end + (across ? deep : 0)) * 2,
    depth: deep,
    plots,
    props: [],
  }
}

function streets(rings: readonly RingLayout[]): RoadBlueprint[] {
  const last = rings[rings.length - 1]
  const inside = (r: RingLayout): CurtainWall => rings[rings.indexOf(r) - 1].wall
  const plaza = 10
  const roads: RoadBlueprint[] = []
  const road = (id: string, points: Point[], width: number, lanternEvery: number): void => {
    roads.push({ id, kind: 'grid', points, width, lanternEvery })
  }
  road('war-avenue', [{ x: 0, z: plaza }, { x: 0, z: outerHalf(last.wall).z + GATE.proud }], RING.avenueWidth, 12)
  // The other three avenues stop at the outermost ring's street, for there is no way out beyond it.
  const edge = last.roadWidth > 0 ? roadLine(inside(last), last.roadWidth) : { x: last.wall.halfWidth - RING.wallMargin, z: 0 }
  road('left-avenue', [{ x: -plaza, z: 0 }, { x: -edge.x, z: 0 }], 4, 12)
  road('right-avenue', [{ x: plaza, z: 0 }, { x: edge.x, z: 0 }], 4, 12)
  // The Citadel closes the first wall's back, so this one starts from the second ring's street.
  if (rings.length > 2) road('back-avenue', [{ x: 0, z: -roadLine(rings[0].wall, rings[1].roadWidth).z }, { x: 0, z: -edge.z }], 4, 12)
  for (const r of rings) {
    if (r.roadWidth <= 0) continue
    const { x, z } = roadLine(inside(r), r.roadWidth)
    road(`ring-street-${r.tier}`, [{ x: 0, z }, { x, z }, { x, z: -z }, { x: -x, z: -z }, { x: -x, z }, { x: 0, z }], r.roadWidth, 18)
  }
  return roads
}

/** The city at a level. A passage is walled shut while its wall is the outermost one. */
export function ringBlueprint(preset: CityRingPreset, tier: CityTier, options: RingBlueprintOptions = {}): CityBlueprint {
  const rings = ringsAt(preset, tier)
  const edge = outerHalf(rings[rings.length - 1].wall)
  return {
    schema: 1,
    id: `${preset.id}-${tier}`,
    name: `${preset.name}, ${TIER_NAMES[tier]}`,
    faction: preset.faction,
    seed: options.seed ?? 1 + FACTION_IDS.indexOf(preset.faction),
    density: options.density ?? (tier === 1 ? 'medium' : 'low'),
    origin: { x: 0, y: 0, z: 0, yaw: 0, ...options.origin },
    ground: { halfWidth: edge.x + 4, halfDepth: edge.z + 4 },
    districts: rings.flatMap((r) => [
      ...r.slots.map(slotDistrict),
      ...SIDES.map((side) => wallSide(r, side, r.tier < tier && r.wall.passages.includes(side))),
    ]),
    roads: streets(rings),
    factionOverrides: {},
  }
}

/** A straight leg of a street that runs along x or z. */
function legArea(a: Point, b: Point, half: number): Point[] {
  const [x, z] = a.x === b.x ? [half, 0] : [0, half]
  return rectPolygon({ minX: Math.min(a.x, b.x) - x, maxX: Math.max(a.x, b.x) + x, minZ: Math.min(a.z, b.z) - z, maxZ: Math.max(a.z, b.z) + z })
}

/** Every reason a preset cannot be built at some level, in plain words; an empty list if it can. */
export function validateRingPreset(preset: CityRingPreset): string[] {
  if (preset.rings.length !== CITY_TIERS.length || preset.rings.some((r, i) => r.tier !== i + 1)) return ['a preset needs rings 1 to 5, in order']
  const problems = new Set<string>()
  const areas = new Map<RingSlot, Point[]>()
  const unknown = preset.rings.flatMap((r) => r.slots).filter((s) => !Object.hasOwn(BUILDINGS, s.building))
  if (unknown.length > 0) return unknown.map((s) => `${s.id} asks for "${String(s.building)}", which is no building`)
  preset.rings.forEach((r, i) => {
    const w = r.wall
    const inner = i > 0 ? outerHalf(preset.rings[i - 1].wall) : null
    for (const s of r.slots) {
      const b = BUILDINGS[s.building]
      const c = Math.cos(s.yaw)
      const n = Math.sin(s.yaw)
      const area = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
        const x = (u * b.width) / 2
        const z = (v * b.depth) / 2
        return { x: s.x + x * c + z * n, z: s.z - x * n + z * c }
      })
      areas.set(s, area)
      const ward = { minX: -w.halfWidth, maxX: w.halfWidth, minZ: -w.halfDepth, maxZ: w.halfDepth }
      if (!area.every((p) => inRect(ward, p.x, p.z))) problems.add(`${s.id} is not inside ring ${r.tier}'s wall`)
      if (inner && polygonsOverlap(area, rectPolygon({ minX: -inner.x, maxX: inner.x, minZ: -inner.z, maxZ: inner.z }))) {
        problems.add(`${s.id} is not outside ring ${i}'s wall`)
      }
    }
  })
  // Every level: a wall's sides open one level after it is built, and the avenues grow.
  for (const tier of CITY_TIERS) {
    const b = ringBlueprint(preset, tier)
    for (const p of validateBlueprint(b)) problems.add(p)
    // The composer lets streets run over yards and courts; here nothing but the plaza they start from may lie on one.
    const legs = b.roads.flatMap((r) => r.points.slice(1).map((to, i) => ({ id: r.id, area: legArea(r.points[i], to, r.width / 2) })))
    for (const s of ringsAt(preset, tier).flatMap((r) => r.slots)) {
      if (s.building === 'plaza') continue
      for (const leg of legs) if (polygonsOverlap(areas.get(s)!, leg.area)) problems.add(`${s.id} stands on ${leg.id}`)
    }
  }
  return [...problems]
}
