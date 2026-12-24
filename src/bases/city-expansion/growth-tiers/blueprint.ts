// The city's plan at each tier. The whole capital is laid out once per faction and seed, and a tier is what of it
// stands by then: so a house built at tier 2 is still there, on the same spot, at tier 5.
import { FACTION_IDS, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import type { Point, Polygon, Rect } from '../../layout/index.ts'
import { AVENUE_HALF, GATES, LINES, TIER_SPECS, type TierWall } from './specs.ts'
import type {
  CityCanal, CityCourt, CityGate, CityPlot, CityProp, CityRoad, CitySolid, CityStructure, CityTerrace, CityTier,
  CityTierBlueprint, CityTower, District, PlotKind, PropKind, SideId, WallLine, WallRing, WallRun,
} from './types.ts'

const TURN = Math.PI / 2
const cm = (v: number): number => Math.round(v * 100) / 100

const rectAt = (x: number, z: number, w: number, d: number): Rect => ({
  minX: cm(x - w / 2), maxX: cm(x + w / 2), minZ: cm(z - d / 2), maxZ: cm(z + d / 2),
})
const touches = (a: Rect, b: Rect, gap = 0): boolean =>
  a.minX < b.maxX + gap && a.maxX > b.minX - gap && a.minZ < b.maxZ + gap && a.maxZ > b.minZ - gap
const holds = (a: Rect, b: Rect): boolean => b.minX >= a.minX && b.maxX <= a.maxX && b.minZ >= a.minZ && b.maxZ <= a.maxZ
const corners = (r: Rect): Point[] => [
  { x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ },
]

/** The ground something takes up; everything stands square to the streets. */
export function footprint(o: Point & { yaw: number; width: number; depth: number }): Rect {
  const sideways = Math.abs(Math.sin(o.yaw)) > 0.5
  return rectAt(o.x, o.z, sideways ? o.depth : o.width, sideways ? o.width : o.depth)
}

/** The corners of a line moved `out` metres outward: eight of them, or four where nothing is cut off. */
export function linePolygon(line: WallLine, out = 0): Point[] {
  const h = line.half + out
  if (line.chamfer === 0) return [{ x: -h, z: h }, { x: h, z: h }, { x: h, z: -h }, { x: -h, z: -h }]
  const k = h - (line.chamfer + out * (2 - Math.SQRT2))
  return [
    { x: -k, z: h }, { x: k, z: h }, { x: h, z: k }, { x: h, z: -k },
    { x: k, z: -h }, { x: -k, z: -h }, { x: -h, z: -k }, { x: -h, z: k },
  ]
}

function insideLine(line: WallLine, r: Rect, margin: number): boolean {
  const x = Math.max(Math.abs(r.minX), Math.abs(r.maxX))
  const z = Math.max(Math.abs(r.minZ), Math.abs(r.maxZ))
  return x <= line.half - margin && z <= line.half - margin && x + z <= 2 * line.half - line.chamfer - margin * Math.SQRT2
}

// ---------- the town's plots ----------

const PLOT_SIZE: Readonly<Record<PlotKind, readonly [number, number]>> = {
  home: [9, 8], artisan: [10, 8.2], shop: [8, 8.2], townhouse: [7.6, 8.2], villa: [13, 8.2],
}

/** Rows of plots per ring: how far out their middle runs, and whether they face in (-1) or out (1). */
const ROWS: Readonly<Record<2 | 3 | 4 | 5, readonly (readonly [number, -1 | 1])[]>> = {
  2: [[48, -1]],
  3: [[66.3, -1], [75, 1]],
  4: [[98, -1], [106.8, 1], [118.2, -1]],
  5: [[150, -1], [158.8, 1], [171.4, -1], [180.2, 1]],
}
const RING_LINE = { 2: LINES.town, 3: LINES.merchant, 4: LINES.inner, 5: LINES.capital } as const

const KINDS: Readonly<Record<2 | 3 | 4 | 5, readonly PlotKind[]>> = {
  2: ['home', 'home', 'artisan'],
  3: ['shop', 'shop', 'townhouse', 'artisan'],
  4: ['townhouse', 'townhouse', 'home', 'shop', 'villa'],
  5: ['home', 'home', 'townhouse', 'artisan', 'shop', 'villa'],
}

const SIDES: readonly { id: SideId; yaw: number }[] = [
  { id: 'front', yaw: 0 }, { id: 'back', yaw: Math.PI }, { id: 'left', yaw: -TURN }, { id: 'right', yaw: TURN },
]

/** The whole capital, before it is known how much of it stands. */
interface MasterPlan {
  plots: CityPlot[]
  structures: CityStructure[]
  courts: CityCourt[]
  terraces: CityTerrace[]
  props: CityProp[]
}

const TERRACE_HEIGHT = 2.4

const LANDMARK_NAMES: Readonly<Record<FactionId, string>> = {
  stone: 'The Standing Mountain', flame: 'The Undying Pyre', gale: 'The Sky Loom', tide: 'The Moonwell Spire',
}

function masterPlan(faction: FactionId, seed: number): MasterPlan {
  const rnd: Rng = makeRng(Math.imul(seed | 0, 7919) + FACTION_IDS.indexOf(faction) * 104729 + 17)
  const flip = (): 1 | -1 => (rnd() < 0.5 ? -1 : 1)
  const span = (lo: number, hi: number): number => lo + (hi - lo) * rnd()

  const market = flip()
  const drill = flip()
  const war = flip()
  const back = flip()
  const garrison = flip()

  const structures: CityStructure[] = []
  const courts: CityCourt[] = []
  const props: CityProp[] = []
  const build = (
    id: string, since: CityTier, kind: CityStructure['kind'], name: string, x: number, z: number, yaw: number,
    width: number, depth: number, height: number,
  ): void => {
    structures.push({ id, since, kind, name, x: cm(x), z: cm(z), yaw, width, depth, height, level: 1 })
  }
  const court = (id: string, since: CityTier, kind: CityCourt['kind'], name: string, area: Rect): void => {
    courts.push({ id, since, kind, name, area })
  }
  const prop = (kind: PropKind, since: CityTier, x: number, z: number, yaw = 0, y = 0): void => {
    props.push({ id: `${kind}-${props.length + 1}`, since, kind, x: cm(x), z: cm(z), y, yaw, scale: cm(span(0.93, 1.07)), tone: cm(rnd()) })
  }
  const toward = (side: number): number => (side * Math.PI) / 2

  // Tier 1: the Founders Court.
  build('hall', 1, 'hall', 'Command Hall', 0, -25, 0, 24, 18, 11)
  court('marketplace', 1, 'market', 'Marketplace', rectAt(market * 21.5, 20.5, 27, 25))
  for (let i = 0; i < 8; i++) {
    const row = i < 4 ? 0 : 1
    prop('stall', 1, market * (13.5 + (i % 4) * 5.6), row === 0 ? 14 : 28.5, row === 0 ? 0 : Math.PI)
  }
  prop('crates', 1, market * 32, 21.5, span(0, 6))
  prop('crates', 1, market * 11, 31.5, span(0, 6))
  build('blacksmith', 1, 'smithy', 'Blacksmith', -market * 19.5, 16, toward(market), 13, 11, 7)
  court('training-ground', 1, 'training', 'Soldier Training Ground', rectAt(drill * 25, -20, 20, 25))
  for (let i = 0; i < 4; i++) prop('dummy', 1, drill * (18.5 + i * 4.2), -14.5, 0)
  for (let i = 0; i < 3; i++) prop('target', 1, drill * (19 + i * 5.6), -30.6, 0)
  prop('rack', 1, drill * 33.6, -20, toward(-drill))
  prop('rack', 1, drill * 33.6, -24, toward(-drill))
  build('storehouse', 1, 'storehouse', 'Storehouse', -drill * 24, -14, toward(drill), 12, 9.5, 6.5)
  build('lodge', 1, 'lodge', "Founders' Lodge", -drill * 21.5, -28.5, 0, 10, 8.5, 6)
  if (rnd() < 0.5) build('scouts-lodge', 1, 'lodge', "Scouts' Lodge", -market * 29.5, 29.8, Math.PI, 10, 8.5, 6)
  prop('well', 1, -market * 9, 27.5)
  prop('tree', 1, -drill * 33.5, -32)
  prop('tree', 1, -market * 33.5, 7.8)

  // Tier 3: the plaza inside the merchants' gate and the barracks wing.
  court('grand-plaza', 3, 'plaza', 'Grand Plaza', rectAt(0, 71, 46, 18))
  build('plaza-centrepiece', 3, 'centrepiece', 'Plaza Fountain', 0, 71, 0, 9, 9, 9)
  for (const x of [-19, 19]) for (const z of [64.5, 77.5]) prop('banner', 3, x, z, 0)
  build('barracks-wing', 3, 'barracks', 'Barracks Wing', drill * 74, -34, toward(-drill), 42, 11, 9)

  // Tier 4: the war room, the parade grounds and the terraces.
  build('war-hall', 4, 'war-hall', 'War Room Hall', war * 33, 107, Math.PI, 40, 24, 18)
  court('parade-front', 4, 'parade', 'Parade Ground', rectAt(-war * 39, 107, 60, 29))
  court('parade-back', 4, 'parade', 'Drill Ground', rectAt(back * 39, -107, 60, 29))
  build('parade-stand-front', 4, 'stand', 'Reviewing Stand', -war * 39, 119, Math.PI, 16, 5, 6)
  build('parade-stand-back', 4, 'stand', 'Reviewing Stand', back * 39, -119, 0, 16, 5, 6)
  for (const [side, z] of [[-war, 107], [back, -107]] as const) {
    for (const dx of [12, 66]) for (const dz of [-12, 0, 12]) prop('banner', 4, side * dx, z + dz, 0)
  }
  const terraces: CityTerrace[] = [
    {
      id: 'terrace-back', since: 4, area: rectAt(-back * 45, -107.2, 62, 31.6), height: TERRACE_HEIGHT,
      stairs: { x: -back * 13.99, z: -112.1, yaw: toward(-back), width: 4, run: 4.2 },
    },
    {
      id: 'terrace-side', since: 4, area: rectAt(war * 107.2, 48, 31.6, 74), height: TERRACE_HEIGHT,
      stairs: { x: war * 114, z: 11, yaw: 0, width: 4, run: 3.8 },
    },
  ]
  // The flights stand outside the terrace, from the avenue's edge up.
  terraces[0].stairs = { ...terraces[0].stairs, x: cm(-back * (14 - 4.2)), z: -112.1 }
  terraces[1].stairs = { ...terraces[1].stairs, z: cm(11 - 3.8) }
  for (const s of [-1, 1]) {
    prop('bridge', 4, 0, s * 86, 0)
    prop('bridge', 4, s * 86, 0, TURN)
  }

  // Tier 5: the garrison, the landmark and the monuments along the side avenues.
  court('garrison-parade', 5, 'parade', 'Great Garrison Parade Ground', rectAt(garrison * 73, 167, 128, 42))
  build('garrison-stand', 5, 'stand', 'Reviewing Stand', garrison * 73, 184.4, Math.PI, 16, 5, 6)
  for (let i = 0; i < 9; i++) for (const z of [148.5, 185.5]) prop('banner', 5, garrison * (12 + i * 15), z, 0)
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 3; row++) {
      build(`garrison-block-${col * 3 + row + 1}`, 5, 'barracks', 'Garrison Block', -garrison * (32 + col * 48), 153 + row * 15, Math.PI, 42, 11, 9)
    }
  }
  court('landmark-court', 5, 'monument', 'Landmark Court', rectAt(0, -167, 62, 44))
  build('landmark', 5, 'landmark', LANDMARK_NAMES[faction], 0, -167, 0, 26, 26, 52)
  for (const x of [-1, 1]) {
    court(`monument-court-${x < 0 ? 'west' : 'east'}`, 5, 'monument', 'Processional Court', rectAt(x * 167, 0, 40, 46))
    for (const z of [-1, 1]) build(`monument-${x < 0 ? 'west' : 'east'}-${z < 0 ? 'back' : 'front'}`, 5, 'monument', 'Processional Column', x * 167, z * 14, 0, 7, 7, 21)
  }

  // The town: rows of plots round each ring, wherever nothing else is.
  const kept: Rect[] = [
    { minX: -AVENUE_HALF - 2.5, maxX: AVENUE_HALF + 2.5, minZ: -400, maxZ: 400 },
    { minX: -400, maxX: 400, minZ: -AVENUE_HALF - 2.5, maxZ: AVENUE_HALF + 2.5 },
    ...structures.map(footprint), ...courts.map((c) => c.area),
    ...terraces.map((t) => stairRect(t)), ...towerFeet(),
  ]
  const plots: CityPlot[] = []
  const greens: { x: number; z: number; y: number; since: CityTier }[] = []
  for (const ring of [2, 3, 4, 5] as const) {
    const found: CityPlot[] = []
    const taken: Rect[] = []
    for (const [d, face] of ROWS[ring]) {
      for (const side of SIDES) {
        const along = side.id === 'front' || side.id === 'back'
        const sign = side.id === 'front' || side.id === 'right' ? 1 : -1
        const reach = along ? d + 4 : d - 7.5
        let u = -reach + span(0, 3)
        let sinceAlley = 0
        while (u < reach) {
          let kind = KINDS[ring][Math.floor(rnd() * KINDS[ring].length)]
          const size = span(0.95, 1.05)
          const roll = rnd()
          let width = cm(PLOT_SIZE[kind][0] * size)
          const depth = PLOT_SIZE[kind][1]
          const mid = u + width / 2
          const x = along ? mid : sign * d
          const z = along ? sign * d : mid
          const yaw = face > 0 ? side.yaw : side.yaw > 0 ? side.yaw - Math.PI : side.yaw + Math.PI
          const area = footprint({ x, z, yaw, width, depth })
          const terrace = terraces.find((t) => touches(t.area, area, 0.4))
          const blocked = u + width > reach ||
            !insideLine(RING_LINE[ring], area, ring === 3 ? 4.6 : 3) || kept.some((r) => touches(r, area, 1.2)) || taken.some((r) => touches(r, area, 0.6)) ||
            (terrace !== undefined && !holds(terrace.area, area))
          if (blocked) {
            u += 1
            continue
          }
          if (terrace && kind === 'shop') {
            kind = 'townhouse'
            width = Math.min(width, cm(PLOT_SIZE.townhouse[0] * size))
          }
          taken.push(area)
          found.push({
            id: '', since: ring, kind, district: '', x: cm(x), z: cm(z), y: terrace ? terrace.height : 0, yaw, width, depth,
            tall: cm(span(0.92, 1.12)), tone: cm(roll),
          })
          sinceAlley++
          const alley = sinceAlley % 4 === 0
          u += width + (alley ? span(3, 4.5) : span(0.8, 1.8))
        }
      }
    }
    // Each ring has the same number of houses in every city: some of the plots found are left as gardens.
    // (Six thousand cities were laid out to set the numbers a good way under the fewest ever found.)
    const quota = TIER_SPECS[ring].newPlots
    const order = found.map((_, i) => i)
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const chosen = new Set(order.slice(0, quota))
    let n = 0
    found.forEach((p, i) => {
      if (chosen.has(i)) {
        plots.push({ ...p, id: `plot-${ring}-${++n}`, district: districtOf(ring, p, terraces, garrison) })
      } else greens.push({ x: p.x, z: p.z, y: p.y, since: ring })
    })
  }
  for (const g of greens) {
    prop('tree', g.since, g.x + span(-2.4, 2.4), g.z + span(-2, 2), span(0, 6), g.y)
    if (rnd() < 0.4) prop('crates', g.since, g.x + span(1.5, 3), g.z - 3, span(0, 6), g.y)
  }

  // Lamps down the avenues, ring by ring, and trees along the boulevard that takes the outer wall's place.
  const stretches: readonly (readonly [CityTier, number, number])[] = [[1, 12, 34], [2, 43, 53], [3, 62, 79], [4, 94, 120], [5, 148, 188]]
  for (const [since, from, to] of stretches) {
    for (const side of SIDES) {
      if (since === 1 && side.id !== 'front') continue
      const count = Math.max(1, Math.round((to - from) / 14))
      for (let i = 0; i <= count; i++) {
        const d = from + ((to - from) * i) / count
        for (const s of [-1, 1]) {
          const off = s * (AVENUE_HALF + 0.9)
          const x = Math.sin(side.yaw) * d + Math.cos(side.yaw) * off
          const z = Math.cos(side.yaw) * d - Math.sin(side.yaw) * off
          if (since >= 3 && structures.some((b) => touches(footprint(b), rectAt(x, z, 1, 1), 1))) continue
          prop('lamp', since, x, z, side.yaw - s * TURN)
        }
      }
    }
  }
  const walk = linePolygon(LINES.outer, 6.5)
  walk.forEach((a, i) => {
    const b = walk[(i + 1) % walk.length]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    for (let s = 6; s < len - 4; s += 13) {
      const x = a.x + ((b.x - a.x) * s) / len
      const z = a.z + ((b.z - a.z) * s) / len
      if (kept.some((r) => touches(r, rectAt(x, z, 1, 1), 2)) || plots.some((p) => touches(footprint(p), rectAt(x, z, 1, 1), 1))) continue
      prop('tree', 5, x, z, span(0, 6))
    }
  })
  return { plots, structures, courts, terraces, props }
}

function stairRect(t: CityTerrace): Rect {
  const s = t.stairs
  return footprint({ x: s.x + (Math.sin(s.yaw) * s.run) / 2, z: s.z + (Math.cos(s.yaw) * s.run) / 2, yaw: s.yaw, width: s.width, depth: s.run })
}

function districtOf(ring: 2 | 3 | 4 | 5, p: CityPlot, terraces: readonly CityTerrace[], garrison: number): string {
  if (ring === 2) return p.kind === 'artisan' || p.z > 41 ? 'artisan-row' : 'homesteads'
  if (ring === 3) return 'merchant-ring'
  if (ring === 4) return terraces.some((t) => holds(t.area, footprint(p))) ? 'terrace-quarter' : 'canal-quarter'
  if (p.z > 145 && Math.sign(p.x) === -garrison) return 'garrison-quarter'
  return p.x < 0 ? 'outer-west' : 'outer-east'
}

const square = (half: number): Rect => ({ minX: -half, maxX: half, minZ: -half, maxZ: half })

const DISTRICTS: readonly (Omit<District, 'area'> & { area: Rect })[] = [
  { id: 'founders-court', since: 1, name: 'Founders Court', kind: 'court', area: square(38) },
  { id: 'artisan-row', since: 2, name: 'Artisan Row', kind: 'artisan', area: { minX: -58, maxX: 58, minZ: 38, maxZ: 58 } },
  { id: 'homesteads', since: 2, name: 'Homesteads', kind: 'residential', area: { minX: -58, maxX: 58, minZ: -58, maxZ: 38 } },
  { id: 'merchant-ring', since: 3, name: 'Merchant Ring', kind: 'merchant', area: square(86) },
  { id: 'canal-quarter', since: 4, name: 'Canal Quarter', kind: 'canal', area: square(126) },
  { id: 'terrace-quarter', since: 4, name: 'Terrace Quarter', kind: 'terrace', area: square(126) },
  { id: 'outer-west', since: 5, name: 'Outer West District', kind: 'residential', area: { minX: -196, maxX: 0, minZ: -196, maxZ: 196 } },
  { id: 'outer-east', since: 5, name: 'Outer East District', kind: 'residential', area: { minX: 0, maxX: 196, minZ: -196, maxZ: 196 } },
  { id: 'garrison-quarter', since: 5, name: 'Garrison Quarter', kind: 'military', area: { minX: -140, maxX: 140, minZ: 145, maxZ: 196 } },
]

// ---------- walls, gates and towers ----------

const SIDE_ORDER: readonly SideId[] = ['front', 'left', 'right', 'back']

function raise(spec: TierWall, tier: CityTier): { ring: WallRing; gates: CityGate[]; towers: CityTower[] } {
  const line = LINES[spec.line]
  const g = GATES[spec.gate]
  // A ring rebuilt higher is a new ring, but what it is stays the same.
  const since = CITY_WALL_SINCE[spec.id] ?? tier
  const gates: CityGate[] = SIDE_ORDER.slice(0, spec.sides).map((side) => {
    const yaw = SIDES.find((s) => s.id === side)!.yaw
    return {
      id: side === 'front' ? `${spec.id}-war-gate` : `${spec.id}-gate-${side}`, since, ring: spec.id, side, level: spec.gate, yaw,
      x: cm(Math.sin(yaw) * line.half), z: cm(Math.cos(yaw) * line.half), openHalf: g.open, halfWidth: g.half, depth: g.depth, height: g.height,
    }
  })
  const runs: WallRun[] = []
  const towers: CityTower[] = []
  const poly = linePolygon(line)
  const citadel = spec.role === 'citadel'
  const cornerKind: CityTower['kind'] = citadel ? 'turret' : tier >= 3 ? 'bastion' : 'watchtower'
  const cornerRadius = citadel ? 2.8 + tier * 0.25 : tier < 3 ? 1.9 + tier * 0.3 : 4.2 + (spec.height - 7) * 0.22
  const cornerHeight = spec.height * (citadel ? 1.55 : tier < 3 ? 2.1 - tier * 0.12 : 1.32)
  poly.forEach((a, i) => {
    // An outpost has just the two watchtowers beside its front.
    if (tier === 1 && a.z < 0) return
    towers.push({
      id: `${spec.id}-${cornerKind}-${i + 1}`, since, ring: spec.id, kind: cornerKind, x: cm(a.x), z: cm(a.z),
      radius: cm(cornerRadius), height: cm(cornerHeight), yaw: Math.atan2(a.x, a.z),
    })
  })
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const dx = (b.x - a.x) / len
    const dz = (b.z - a.z) / len
    const yaw = Math.atan2(-dz, dx)
    const at = (s: number): Point => ({ x: cm(a.x + dx * s), z: cm(a.z + dz * s) })
    const gate = gates.find((q) => Math.abs((q.x - a.x) * dz - (q.z - a.z) * dx) < 0.1)
    const pieces: [number, number][] = gate ? [[0, len / 2 - gate.halfWidth], [len / 2 + gate.halfWidth, len]] : [[0, len]]
    pieces.forEach(([from, to], k) => {
      runs.push({ id: `${spec.id}-run-${i + 1}-${k + 1}`, start: at(from), end: at(to), yaw })
      if (tier < 3 || citadel) return
      const between = Math.round((to - from) / 42) - 1
      for (let t = 1; t <= between; t++) {
        const p = at(from + ((to - from) * t) / (between + 1))
        towers.push({
          id: `${spec.id}-tower-${i + 1}-${k + 1}-${t}`, since, ring: spec.id, kind: 'wall-tower', ...p,
          radius: cm(cornerRadius * 0.72), height: cm(spec.height * 1.25), yaw,
        })
      }
    })
  })
  const { id, name, role, height, thickness } = spec
  return { ring: { id, since, name, role, height, thickness, gateLevel: spec.gate, ...line, runs }, gates, towers }
}

const CITY_WALL_SINCE: Record<string, CityTier> = {}
for (const t of [5, 4, 3, 2, 1] as const) for (const w of TIER_SPECS[t].walls) CITY_WALL_SINCE[w.id] = t

/** Where every tower and gatehouse the city will ever have stands, foot and all: nothing is built there before it. */
function towerFeet(): Rect[] {
  const raised = ([1, 2, 3, 4, 5] as const).flatMap((t) => TIER_SPECS[t].walls.map((w) => raise(w, t)))
  return [
    ...raised.flatMap((r) => r.towers).map((t) => rectAt(t.x, t.z, t.radius * 2.36, t.radius * 2.36)),
    ...raised.flatMap((r) => r.gates).map((g) => footprint({ ...g, width: g.halfWidth * 2, depth: g.depth + 1 })),
  ]
}

// ---------- roads and water ----------

function roadsAt(tier: CityTier): CityRoad[] {
  const roads: CityRoad[] = []
  const half = LINES[outerLine(tier)].half
  const w = AVENUE_HALF
  roads.push({ id: 'avenue-front', since: 1, kind: 'avenue', width: w * 2, area: { minX: -w, maxX: w, minZ: -14, maxZ: half } })
  roads.push({ id: 'street-cross', since: 1, kind: 'avenue', width: w * 2, area: { minX: -half, maxX: half, minZ: -w, maxZ: w } })
  if (tier >= 2) roads.push({ id: 'avenue-back', since: 2, kind: 'avenue', width: w * 2, area: { minX: -w, maxX: w, minZ: -half, maxZ: -40 } })
  const ring = (id: string, since: CityTier, line: WallLine, width: number): void => {
    roads.push({ id, since, kind: 'ring', line, width })
  }
  if (tier === 2) ring('court-lane', 2, LINES.court, 6)
  if (tier >= 3) {
    ring('town-road', 3, LINES.town, 6.6)
    ring('merchant-lane', 3, { half: 81, chamfer: 0 }, 2)
  }
  if (tier >= 4) {
    ring('quay-road', 4, { half: 91.2, chamfer: 0 }, 2.4)
    ring('market-lane', 4, { half: 112.5, chamfer: 20 }, 3.1)
  }
  if (tier === 5) {
    ring('boulevard', 5, LINES.outer, 9)
    ring('outer-lane', 5, { half: 165.2, chamfer: 44 }, 3.6)
    ring('wall-lane', 5, { half: 188, chamfer: 52.5 }, 5)
  }
  return roads
}

const CANAL: CityCanal = { id: 'canal', since: 4, ...LINES.merchant, halfWidth: 4, depth: 1.7 }

function outerLine(tier: CityTier): 'court' | 'town' | 'merchant' | 'outer' | 'capital' {
  return tier === 1 ? 'court' : tier === 2 ? 'town' : tier === 3 ? 'merchant' : tier === 4 ? 'outer' : 'capital'
}

const HALL_NAMES = ['Command Hall', 'Town Hall', 'Citadel Keep', 'High Keep', 'Crown Citadel'] as const
const HALL_HEIGHTS = [10, 15, 27, 38, 58] as const

export function isCityTier(v: number): v is CityTier {
  return v === 1 || v === 2 || v === 3 || v === 4 || v === 5
}

/**
 * A faction's city at a tier. The same three always give the same plan; the seed (a whole number) swaps which side
 * things stand on and which houses stand where, never the overall plan. What stands at one tier stands in the same
 * place at every later one, but for the walls it outgrows.
 */
export function getCityTierBlueprint(tier: CityTier, faction: FactionId, seed: number): CityTierBlueprint {
  if (!isCityTier(tier)) throw new RangeError(`City tier must be 1 to 5, not ${String(tier)}`)
  if (!FACTION_IDS.includes(faction)) throw new RangeError(`No such faction: ${String(faction)}`)
  const plan = masterPlan(faction, seed)
  const here = <T extends { since: CityTier }>(list: readonly T[]): T[] => list.filter((e) => e.since <= tier)
  const raised = TIER_SPECS[tier].walls.map((w) => raise(w, tier))
  const walls = raised.map((r) => r.ring)
  const gates = raised.flatMap((r) => r.gates)
  const towers = raised.flatMap((r) => r.towers)
  const plots = here(plan.plots)
  const outline = LINES[outerLine(tier)]
  return {
    tier, name: TIER_SPECS[tier].name, faction, seed, halfExtent: outline.half, outline,
    spawn: { x: 0, z: 8, yaw: 0 },
    walls, gates, towers,
    districts: here(DISTRICTS),
    plots,
    structures: here(plan.structures).map((s) =>
      s.kind === 'hall' ? { ...s, level: tier, name: HALL_NAMES[tier - 1], height: HALL_HEIGHTS[tier - 1] } : s),
    courts: here(plan.courts),
    roads: roadsAt(tier),
    canals: tier >= 4 ? [CANAL] : [],
    terraces: here(plan.terraces),
    props: here(plan.props),
    stats: {
      span: outline.half * 2,
      plots: plots.length,
      watchtowers: towers.filter((t) => t.kind === 'watchtower' || t.kind === 'wall-tower').length,
      bastions: towers.filter((t) => t.kind === 'bastion').length,
      wallRings: walls.length,
      gates: gates.length,
      population: TIER_SPECS[tier].population,
      garrison: TIER_SPECS[tier].garrison,
    },
  }
}

// ---------- where one can walk ----------

/** Half the size of what each prop stands on; none for what can be walked past or over. */
const PROP_SOLID: Readonly<Partial<Record<PropKind, readonly [number, number, number]>>> = {
  stall: [1.9, 1.1, 2.6], dummy: [0.4, 0.4, 1.8], rack: [1.3, 0.4, 1.7], target: [0.8, 0.4, 1.8], well: [1.3, 1.3, 1],
  lamp: [0.25, 0.25, 3.6], banner: [0.3, 0.3, 8], tree: [0.4, 0.4, 5], crates: [1.1, 1.1, 1.4],
}

/** Everything that stops a walker, as convex shapes. Terraces are walls but for their stairs, the canal but for its bridges. */
export function citySolids(bp: CityTierBlueprint): CitySolid[] {
  const out: CitySolid[] = []
  const add = (id: string, area: Polygon, height: number): void => {
    out.push({ id, area, height })
  }
  for (const w of bp.walls) {
    for (const r of w.runs) {
      const ox = (Math.sin(r.yaw) * w.thickness) / 2
      const oz = (Math.cos(r.yaw) * w.thickness) / 2
      add(r.id, [
        { x: r.start.x + ox, z: r.start.z + oz }, { x: r.end.x + ox, z: r.end.z + oz },
        { x: r.end.x - ox, z: r.end.z - oz }, { x: r.start.x - ox, z: r.start.z - oz },
      ], w.height)
    }
  }
  for (const t of bp.towers) {
    add(t.id, Array.from({ length: 8 }, (_, i) => {
      const a = t.yaw + ((i + 0.5) * Math.PI) / 4
      return { x: t.x + Math.sin(a) * t.radius, z: t.z + Math.cos(a) * t.radius }
    }), t.height)
  }
  for (const g of bp.gates) {
    for (const s of [-1, 1]) {
      const mid = (s * (g.openHalf + g.halfWidth)) / 2
      const x = g.x + Math.cos(g.yaw) * mid
      const z = g.z - Math.sin(g.yaw) * mid
      add(`${g.id}-${s < 0 ? 'a' : 'b'}`, corners(footprint({ x, z, yaw: g.yaw, width: g.halfWidth - g.openHalf, depth: g.depth })), g.height)
    }
  }
  for (const s of bp.structures) add(s.id, corners(footprint(s)), s.height)
  for (const p of bp.plots) add(p.id, corners(footprint(p)), 6 * p.tall)
  for (const p of bp.props) {
    const size = PROP_SOLID[p.kind]
    if (size) add(p.id, corners(footprint({ ...p, width: size[0] * 2, depth: size[1] * 2 })), size[2])
  }
  for (const c of bp.canals) {
    const { half: h, halfWidth: w } = c
    const gap = AVENUE_HALF + 0.4
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) {
        const mid = (e * (gap + h + w)) / 2
        const len = h + w - gap
        add(`${c.id}-z${s}${e}`, corners(rectAt(mid, s * h, len, w * 2)), 0.9)
        add(`${c.id}-x${s}${e}`, corners(rectAt(s * h, mid, w * 2, len)), 0.9)
      }
    }
  }
  for (const t of bp.terraces) {
    const a = t.area
    const st = stairRect(t)
    const edge = (id: string, r: Rect): void => add(`${t.id}-${id}`, corners(r), t.height + 0.9)
    const e = 0.4
    const inX = Math.abs(Math.sin(t.stairs.yaw)) > 0.5
    for (const [id, x] of [['west', a.minX], ['east', a.maxX - e]] as const) {
      if (inX && Math.min(Math.abs(st.minX - x - e), Math.abs(st.maxX - x)) < 1) {
        edge(`${id}-1`, { minX: x, maxX: x + e, minZ: a.minZ, maxZ: st.minZ })
        edge(`${id}-2`, { minX: x, maxX: x + e, minZ: st.maxZ, maxZ: a.maxZ })
      } else edge(id, { minX: x, maxX: x + e, minZ: a.minZ, maxZ: a.maxZ })
    }
    for (const [id, z] of [['back', a.minZ], ['front', a.maxZ - e]] as const) {
      if (!inX && Math.min(Math.abs(st.minZ - z - e), Math.abs(st.maxZ - z)) < 1) {
        edge(`${id}-1`, { minX: a.minX, maxX: st.minX, minZ: z, maxZ: z + e })
        edge(`${id}-2`, { minX: st.maxX, maxX: a.maxX, minZ: z, maxZ: z + e })
      } else edge(id, { minX: a.minX, maxX: a.maxX, minZ: z, maxZ: z + e })
    }
  }
  return out
}

/** How high the ground is: 0, a terrace's top, or part way up its stairs. */
export function cityGroundHeight(bp: CityTierBlueprint, x: number, z: number): number {
  for (const t of bp.terraces) {
    const a = t.area
    if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) return t.height
    const s = t.stairs
    const up = (x - s.x) * Math.sin(s.yaw) + (z - s.z) * Math.cos(s.yaw)
    const across = Math.abs((x - s.x) * Math.cos(s.yaw) - (z - s.z) * Math.sin(s.yaw))
    if (up >= 0 && up <= s.run && across <= s.width / 2) return (t.height * up) / s.run
  }
  return 0
}
