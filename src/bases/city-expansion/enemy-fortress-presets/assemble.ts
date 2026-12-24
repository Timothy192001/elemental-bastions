// Turns a preset's few lines into a whole fortress. Pure: no DOM, no Three, no chance.
//
// The outer ring is always the one the siege rules know (`makeSiegeWalls`): the same 25 parts, ids and measures, so the
// siege field's three roads end at the right parts. What differs is everything on and inside it.
import { boundsOf, rectPolygon, type Point, type Polygon, type Rect } from '../../layout/index.ts'
import type { LaneId } from '../../siege/field/index.ts'
import { INNER, INNER_ZONE_IDS, type InnerZoneId } from '../../siege/inner/index.ts'
import { WALLS, makeSiegeWalls } from '../../siege/walls/index.ts'
import type {
  AttackPoint, Block, DefenderSpawn, Destructible, EnemyFortress, FortSolid, FortressSpec, Stair, Terrace, TerraceSpec,
  TowerSpec, TurretMount,
} from './types.ts'

export const FORT = {
  /** Metres a stair climbs for each metre forward. */
  steep: 0.5,
  /** The low wall along a terrace's edge, and the walls beside a stair. */
  parapet: { thick: 0.7, high: 0.9 },
  cheek: 0.6,
  /** The least an outer wall stands over the ground behind it. */
  overTerrace: 3.6,
  /** A gatehouse's flank tower, as `createFrontWarGate` draws it: at least this radius, or this share of the wall. */
  flank: { least: 2.1, share: 0.76 },
  /** How high a fallen tower's stump stands. */
  stump: 5,
  /** A turret's muzzle over its tower's platform. */
  muzzle: 1.4,
  /** The inner gate's health against an inner wall part's: the siege rules' own ratio. */
  gateHp: WALLS.gateHp,
} as const

/** The front parts the siege field's roads end at (`PART_OF` in integration/stage3/ground.ts). */
export const LANE_PARTS: Readonly<Record<LaneId, string>> = { left: 'front-left-1', center: 'war-gate', right: 'front-right-3' }

const cm = (v: number): number => Math.round(v * 100) / 100 + 0
export const rect = (minX: number, maxX: number, minZ: number, maxZ: number): Rect => ({ minX, maxX, minZ, maxZ })
/** A box by its middle. */
export const boxAt = (x: number, z: number, w: number, d: number): Rect => rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2)
const midOf = (r: Rect): Point => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 })
const within = (r: Rect, x: number, z: number): boolean => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ

/** The radius of the round towers beside a gate in a wall `thickness` thick. */
export const flankRadius = (thickness: number): number => Math.max(FORT.flank.least, thickness * FORT.flank.share)

function levelOf(terraces: readonly Terrace[], x: number, z: number): number {
  let y = 0
  for (const t of terraces) if (t.y > y && within(t.area, x, z)) y = t.y
  return y
}

/** The ground's height: the terraces, and the stairs between them. */
export function groundHeight(fort: Pick<EnemyFortress, 'terraces' | 'stairs'>, x: number, z: number): number {
  for (const s of fort.stairs) {
    if (!within(s.area, x, z)) continue
    const { minX, maxX, minZ, maxZ } = s.area
    const k = s.upX > 0 ? (x - minX) / (maxX - minX) : s.upX < 0 ? (maxX - x) / (maxX - minX) : (maxZ - z) / (maxZ - minZ)
    return s.from + (s.to - s.from) * k
  }
  return levelOf(fort.terraces, x, z)
}

/** One terrace's stairs, and the low walls that keep people from walking off it or into its side. */
function layTerrace(t: TerraceSpec, below: readonly Terrace[]): { stairs: Stair[]; solids: FortSolid[] } {
  const { halfWidth: W, halfDepth: D } = WALLS
  const { thick, high } = FORT.parapet
  const c = FORT.cheek
  const a = t.area
  const stairs: Stair[] = []
  const solids: FortSolid[] = []
  const sides = [
    { side: 'front', open: a.maxZ < D, lo: a.minX, hi: a.maxX },
    { side: 'left', open: a.minX > -W, lo: a.minZ, hi: a.maxZ },
    { side: 'right', open: a.maxX < W, lo: a.minZ, hi: a.maxZ },
  ] as const
  for (const { side, open, lo, hi } of sides) {
    if (!open) continue
    /** A box from `u0` to `u1` along this side, `v0` to `v1` out from it. */
    const lay = (u0: number, u1: number, v0: number, v1: number): Rect =>
      side === 'front' ? rect(u0, u1, a.maxZ + v0, a.maxZ + v1)
        : side === 'left' ? rect(a.minX - v1, a.minX - v0, u0, u1) : rect(a.maxX + v0, a.maxX + v1, u0, u1)
    let from: number = lo
    let n = 0
    const edge = (to: number): void => {
      if (to - from > 0.05) solids.push({ id: `${t.id}-${side}-edge-${++n}`, area: lay(from, to, -thick, 0), top: t.y + high })
    }
    for (const s of t.stairs.filter((q) => q.side === side).sort((p, q) => p.at - q.at)) {
      const u0 = s.at - s.width / 2
      const u1 = s.at + s.width / 2
      const foot = midOf(lay(u0, u1, 0.1, 0.2))
      const ground = levelOf(below, foot.x, foot.z)
      const run = (t.y - ground) / FORT.steep
      const id = `${t.id}-${side}-stair-${stairs.length + 1}`
      stairs.push({
        id, terrace: t.id, area: lay(u0, u1, 0, run), from: ground, to: t.y,
        upX: side === 'left' ? 1 : side === 'right' ? -1 : 0, upZ: side === 'front' ? -1 : 0,
      })
      solids.push({ id: `${id}-cheek-1`, area: lay(u0 - c, u0, 0, run), top: t.y }, { id: `${id}-cheek-2`, area: lay(u1, u1 + c, 0, run), top: t.y })
      edge(u0)
      from = u1
    }
    edge(hi)
  }
  return { stairs, solids }
}

/** A fallen wall part's gap, by the siege rules' own measure. */
function gapOf(box: Rect, alongX: boolean): Rect {
  const m = midOf(box)
  const w = Math.min(WALLS.gapMax, (alongX ? box.maxX - box.minX : box.maxZ - box.minZ) * WALLS.gap)
  return alongX ? { ...box, minX: m.x - w / 2, maxX: m.x + w / 2 } : { ...box, minZ: m.z - w / 2, maxZ: m.z + w / 2 }
}

export function assembleFortress(spec: FortressSpec): EnemyFortress {
  const { halfWidth: W, halfDepth: D, thickness: T } = WALLS
  const terraces: Terrace[] = []
  const stairs: Stair[] = []
  const solids: FortSolid[] = []
  for (const t of spec.terraces) {
    const laid = layTerrace(t, terraces)
    stairs.push(...laid.stairs)
    solids.push(...laid.solids)
    terraces.push({ id: t.id, area: t.area, y: t.y })
  }
  const ground = (x: number, z: number): number => cm(groundHeight({ terraces, stairs }, x, z))
  const parts: Destructible[] = []

  // ---- the outer ring: the siege rules' own parts ----
  for (const p of makeSiegeWalls(spec.faction, { hp: spec.outer.hp }).parts) {
    const m = midOf(p.box)
    // the wall steps up with the highest ground right behind it
    const behind = [0.1, 0.5, 0.9].map((k) => {
      const x = p.outX ? m.x - p.outX * (T / 2 + 1) : p.box.minX + (p.box.maxX - p.box.minX) * k
      const z = p.outZ ? m.z - p.outZ * (T / 2 + 1) : p.box.minZ + (p.box.maxZ - p.box.minZ) * k
      return ground(x, z)
    })
    parts.push({
      id: p.id, kind: p.kind, ring: 'outer', stage: 1, box: p.box, x: cm(m.x), y: 0, z: cm(m.z),
      height: p.kind === 'gate' ? spec.outer.height : cm(Math.max(spec.outer.height, Math.max(...behind) + FORT.overTerrace)),
      outX: p.outX, outZ: p.outZ, maxHp: p.maxHp,
      gap: p.kind === 'gate' ? p.box : gapOf(p.box, p.outZ !== 0),
      lane: (Object.keys(LANE_PARTS) as LaneId[]).find((l) => LANE_PARTS[l] === p.id) ?? null,
    })
  }

  // ---- the inner ring ----
  const { gate, thickness: t2, height: h2, hp: hp2 } = spec.inner
  const gateBox = boxAt(0, gate.z, gate.width, t2)
  parts.push({
    id: 'inner-gate', kind: 'gate', ring: 'inner', stage: 2, box: gateBox, x: 0, y: ground(0, gate.z), z: gate.z, height: h2,
    outX: 0, outZ: 1, maxHp: hp2 * FORT.gateHp, gap: gateBox, lane: null,
  })
  for (const run of spec.inner.runs) {
    const alongX = run.out.z !== 0
    for (let i = 0; i < run.parts; i++) {
      const at = (k: number): Point => ({ x: run.from.x + ((run.to.x - run.from.x) * k) / run.parts, z: run.from.z + ((run.to.z - run.from.z) * k) / run.parts })
      const [a, b] = [at(i), at(i + 1)]
      const box = alongX
        ? rect(Math.min(a.x, b.x), Math.max(a.x, b.x), a.z - t2 / 2, a.z + t2 / 2)
        : rect(a.x - t2 / 2, a.x + t2 / 2, Math.min(a.z, b.z), Math.max(a.z, b.z))
      const m = midOf(box)
      parts.push({
        id: `${run.id}-${i + 1}`, kind: 'wall', ring: 'inner', stage: 2, box, x: cm(m.x), y: ground(m.x, m.z), z: cm(m.z), height: h2,
        outX: run.out.x, outZ: run.out.z, maxHp: hp2, gap: gapOf(box, alongX), lane: null,
      })
    }
  }

  // ---- towers, and the turrets on the open ones ----
  const turrets: TurretMount[] = []
  const tower = (s: TowerSpec, ring: Destructible['ring']): void => {
    const corner = Math.abs(s.x) > W && Math.abs(s.z) > D
    const outX = Math.abs(s.x) > W ? Math.sign(s.x) : 0
    const outZ = Math.abs(s.z) > D ? Math.sign(s.z) : ring === 'inner' ? 1 : 0
    const thick = ring === 'outer' ? T : t2
    const push = corner || ring === 'inner' ? 0 : s.radius - thick / 2
    const x = cm(s.x + outX * push)
    const z = cm(s.z + outZ * push)
    const y = ring === 'outer' ? 0 : ground(s.x, s.z)
    parts.push({
      id: s.id, kind: 'tower', ring, stage: ring === 'outer' ? 1 : 2, box: boxAt(x, z, s.radius * 2, s.radius * 2), x, y, z,
      height: s.height, outX, outZ, maxHp: spec.towerHp, gap: null, lane: null,
    })
    if (s.crown === 'open') turrets.push({ id: `turret-${s.id}`, on: s.id, x, y: cm(y + s.height + FORT.muzzle), z, yaw: Math.atan2(outX, outZ) })
  }
  for (const s of spec.outer.towers) tower(s, 'outer')
  for (const s of spec.inner.towers) tower(s, 'inner')

  // ---- what always stands ----
  const blocks: Block[] = spec.blocks.map((b) => {
    const m = midOf(b.area)
    return { id: b.id, look: b.look, area: b.area, y: ground(m.x, m.z), height: b.height, yaw: b.yaw ?? 0 }
  })
  for (const b of blocks) solids.push({ id: b.id, area: b.area, top: cm(b.y + b.height) })
  // (the outer gatehouse's flanks lie within the wall's own thickness on the yard side; the inner one's come forward)
  const r = flankRadius(t2)
  for (const [name, side] of [['left', -1], ['right', 1]] as const) {
    solids.push({
      id: `inner-gate-flank-${name}`, area: boxAt(side * (gate.width / 2 + r), gate.z - t2 / 2 + r, r * 2, r * 2),
      top: cm(ground(0, gate.z) + h2 * 1.8),
    })
  }

  const zones = Object.fromEntries(INNER_ZONE_IDS.map((id) => [id, boundsOf(spec.zones[id])])) as Record<InnerZoneId, Rect>
  const keep = blocks.find((b) => b.look === 'keep')
  if (!keep) throw new Error(`${spec.id} has no keep`)
  const face = keep.area.maxZ
  const heart = midOf(zones.citadel)

  return {
    id: spec.id, faction: spec.faction, name: spec.name, blurb: spec.blurb, spec,
    gates: parts.filter((p) => p.kind === 'gate'),
    walls: parts.filter((p) => p.kind === 'wall'),
    towers: parts.filter((p) => p.kind === 'tower'),
    parts, terraces, stairs, blocks, solids, turrets,
    spawns: placeDefenders(spec, parts, zones, face, ground),
    capture: {
      id: 'inner-keep', area: spec.zones.citadel, x: cm(heart.x), y: ground(heart.x, heart.z), z: cm(heart.z),
      seconds: INNER.capture.citadel, crew: INNER.capture.crew,
      core: { x: 0, y: keep.y, z: face, hp: INNER.core.health },
    },
    attack: parts.filter((p) => p.ring === 'outer' && p.outZ > 0 && p.gap).map((p): AttackPoint => ({
      part: p.id, lane: p.lane,
      outside: { x: p.x, z: cm(p.box.maxZ + 2) },
      inside: { x: p.x, z: cm(p.box.minZ - INNER.entry) },
    })),
  }
}

/** The street that leads to a place, for the spot where its guards gather (as `createInner` finds it). */
export function gatherIn(spec: FortressSpec, zone: InnerZoneId): Point {
  const b = boundsOf(spec.zones[zone])
  if (zone === 'citadel') return { x: 0, z: b.maxZ - 3.5 }
  if (zone === 'gate-court') return { x: 0, z: b.minZ + 4 }
  const to = zone === 'plaza' ? 'spawn-plaza' : zone === 'barracks' ? 'training-ground' : 'workshop'
  const street = spec.streets.find((s) => s.to === to)
  return street ? { x: street.end.x + Math.sign(street.end.x) * 1.5, z: street.end.z } : midOf(b)
}

function placeDefenders(
  spec: FortressSpec, parts: readonly Destructible[], zones: Readonly<Record<InnerZoneId, Rect>>, keepFace: number,
  ground: (x: number, z: number) => number,
): DefenderSpawn[] {
  const out: DefenderSpawn[] = []
  const put = (s: Omit<DefenderSpawn, 'y' | 'yaw'> & Partial<Pick<DefenderSpawn, 'y' | 'yaw'>>): void => {
    out.push({ ...s, x: cm(s.x), z: cm(s.z), y: s.y ?? ground(s.x, s.z), yaw: s.yaw ?? 0 })
  }
  const outside = WALLS.halfDepth + WALLS.thickness + 5
  put({ id: 'sally-left', role: 'sally', stage: 1, x: -7, z: outside, soldiers: 4, zone: null, on: null })
  put({ id: 'sally-right', role: 'sally', stage: 1, x: 7, z: outside, soldiers: 4, zone: null, on: null })
  for (const p of parts) {
    if (p.kind !== 'wall' || p.outZ <= 0) continue
    put({ id: `archers-${p.id}`, role: 'wall-archer', stage: p.stage, x: p.x, y: cm(p.y + p.height), z: p.z, soldiers: p.ring === 'outer' ? 3 : 2, zone: null, on: p.id })
  }
  for (const id of INNER_ZONE_IDS) {
    if (spec.garrison[id] <= 0) continue
    const at = gatherIn(spec, id)
    put({ id: `guard-${id}`, role: 'guard', stage: 2, ...at, soldiers: spec.garrison[id], zone: id, on: null })
  }
  const drill = gatherIn(spec, 'barracks')
  if (spec.relief > 0) put({ id: 'relief', role: 'relief', stage: 2, x: drill.x, z: Math.min(drill.z + 3, zones.barracks.maxZ - 1), soldiers: spec.relief, zone: 'barracks', on: null })
  put({ id: 'champion', role: 'champion', stage: 2, x: 0, z: keepFace + 1.8, soldiers: 1, zone: 'citadel', on: null })
  return out
}

/** A rectangle as a zone's outline. */
export const zoneBox = (r: Rect): Polygon => rectPolygon(r)
