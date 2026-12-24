// The ground of an attack as the planner needs it: where each road's squads and engines form up, where the engines are
// worked from, which parts of the wall a road leads to, and what the way there costs. Pure: no DOM, no Three.
//
// Metres in the siege field's own frame (siege/field): the camp at -z, the wall toward +z, the attackers' left at +x.
import { getBuildingStats } from '../../economy/upgrades/index.ts'
import type { FactionId } from '../../core/index.ts'
import {
  LANE_IDS, isOpen, siegeField, turretCanHit,
  type LaneId, type Point, type Rect, type SiegeField, type Turret,
} from '../../siege/field/index.ts'
import { WALLS, makeSiegeWalls, siegeMultiplier } from '../../siege/walls/index.ts'

export type { LaneId, Point } from '../../siege/field/index.ts'
export { LANE_IDS } from '../../siege/field/index.ts'

/** The parts of the wall that can be broken, by the siege field's own ids. */
export type TargetId = 'weak-left' | 'gate' | 'weak-right'
/** From the attackers' left to their right. */
export const TARGET_IDS: readonly TargetId[] = ['weak-left', 'gate', 'weak-right']
export const TARGET_NAMES: Readonly<Record<TargetId, string>> = {
  'weak-left': 'Left Wall', gate: 'War Gate', 'weak-right': 'Right Wall',
}

export type EngineKind = 'ram' | 'catapult'

export const ZONES = {
  /** A road's forming-up ground: half its width, and its front and back edge. */
  half: 12,
  front: -59,
  back: -77,
  /** Places for squads and engines: metres aside of the road, and along the field. */
  squads: [{ aside: 5.5, z: -62.5 }, { aside: -5.5, z: -62.5 }, { aside: 5.5, z: -68 }, { aside: -5.5, z: -68 }],
  engines: [{ aside: 5.5, z: -73.5 }, { aside: -5.5, z: -73.5 }],
  /** The road point where squads bound for a neighbouring part of the wall leave their road. */
  turn: 3,
  /** Room an engine takes up, how far apart two are worked, and how far aside of the road's middle they may stand. */
  engineRadius: 1.8,
  engineGap: 5,
  engineAside: [3.5, -3.5, 0],
  /** A catapult stands off from the wall at least this far, for all the turrets' blind spot at its foot. */
  standOff: 24,
  /** A ram's crew stands this far before the gate. */
  ramReach: 3,
  sample: 2,
  /**
   * How the siege match (integration/stage3/match.ts, `MATCH`) reads the levels of a base: turrets standing at level 1
   * and more per level, and how far wall levels count. The test holds these against a real match.
   */
  turrets: { from: 3, perLevel: 1 / 3, most: 6 },
  walls: 0.45,
} as const

export interface EngineSpot extends Point {
  /** Turrets that can hit it there. */
  underFire: number
}

export interface DeploymentZone {
  lane: LaneId
  name: string
  area: Rect
  /** Where each squad forms up, the front rank first. */
  squads: readonly Point[]
  /** Where engines wait for the start. */
  engines: readonly Point[]
  /** Where catapults are worked from: as near the wall as the turrets allow. */
  posts: readonly EngineSpot[]
  /** What this road can be sent against, its own part of the wall first. */
  targets: readonly TargetId[]
}

/** What the scouts bring back about the base. The options of a siege match fit as they are. */
export interface SiegeBrief {
  seed: number
  attacker: FactionId
  defender: FactionId
  wallLevel: number
  turretLevel: number
}

export interface TargetView {
  id: TargetId
  /** Its middle, on the wall's outer face. */
  x: number
  z: number
  halfWidth: number
  hp: number
  /** What the attackers' element does to it, after breach resistance. */
  effect: number
}

export interface PlanningSite {
  brief: Readonly<SiegeBrief>
  field: SiegeField
  /** Those that stand at this turret level. */
  turrets: readonly Turret[]
  targets: Readonly<Record<TargetId, TargetView>>
  zones: Readonly<Record<LaneId, DeploymentZone>>
}

const level = (n: number): number => (Number.isFinite(n) ? Math.min(10, Math.max(1, Math.floor(n))) : 1)

function standing(field: SiegeField, turretLevel: number): Turret[] {
  const { from, perLevel, most } = ZONES.turrets
  // the pair over the gate first, then outward
  return [...field.turrets].sort((a, b) => Math.abs(a.x) - Math.abs(b.x) || b.x - a.x)
    .slice(0, Math.min(most, Math.floor(from + (turretLevel - 1) * perLevel)))
}

/** How many of the turrets can hit somebody here. */
export const fireAt = (site: Pick<PlanningSite, 'field' | 'turrets'>, x: number, z: number): number =>
  site.turrets.reduce((n, t) => n + (turretCanHit(site.field, t, x, z) ? 1 : 0), 0)

/** Points every `ZONES.sample` metres or so along a line, both ends included. */
export function along(line: readonly Point[]): Point[] {
  const out: Point[] = line.length ? [{ x: line[0].x, z: line[0].z }] : []
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / ZONES.sample))
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })
  }
  return out
}

/** The road from the camp down one lane to a part of the wall. */
export function wayTo(site: PlanningSite, lane: LaneId, target: TargetId): Point[] {
  const { line, goal } = site.field.lanes[lane]
  const at = site.targets[target]
  const end = { x: at.x, z: at.z - ZONES.ramReach }
  if (goal === target) return [...line, end]
  // over the link to the next road, then along that one
  const own = LANE_IDS.find((l) => site.field.lanes[l].goal === target)!
  return [...line.slice(0, ZONES.turn + 1), ...site.field.lanes[own].line.slice(ZONES.turn), end]
}

function catapultPosts(site: Pick<PlanningSite, 'field' | 'turrets'>, lane: LaneId): EngineSpot[] {
  const out: EngineSpot[] = []
  const road = along(site.field.lanes[lane].line).filter((p) => p.z <= site.field.wall.faceZ - ZONES.standOff).reverse()
  while (out.length < ZONES.engines.length) {
    let best: EngineSpot | null = null
    for (const p of road) {
      for (const aside of ZONES.engineAside) {
        const x = p.x + aside
        if (!isOpen(site.field, x, p.z, ZONES.engineRadius)) continue
        if (out.some((o) => Math.hypot(o.x - x, o.z - p.z) < ZONES.engineGap)) continue
        const underFire = fireAt(site, x, p.z)
        if (!best || underFire < best.underFire) best = { x, z: p.z, underFire }
      }
      if (best?.underFire === 0) break
    }
    if (!best) break
    out.push(best)
  }
  return out
}

function zoneOf(site: Pick<PlanningSite, 'field' | 'turrets'>, id: LaneId): DeploymentZone {
  const lane = site.field.lanes[id]
  const { x } = lane.line[0]
  const { half, front, back } = ZONES
  const spots = (list: readonly { aside: number; z: number }[]): Point[] => list.map((s) => ({ x: x + s.aside, z: s.z }))
  const own = lane.goal as TargetId
  // a road leads to its own part of the wall and, over the links, to the ones beside it
  const near = TARGET_IDS.filter((t) => Math.abs(TARGET_IDS.indexOf(t) - TARGET_IDS.indexOf(own)) === 1)
  return {
    lane: id, name: lane.name, area: { minX: x - half, maxX: x + half, minZ: back, maxZ: front },
    squads: spots(ZONES.squads), engines: spots(ZONES.engines), posts: catapultPosts(site, id), targets: [own, ...near],
  }
}

/** Everything there is to plan with, from what is known of the base. The same brief always gives the same site. */
export function planningSite(from: SiegeBrief): PlanningSite {
  const { seed, attacker, defender } = from
  const brief: SiegeBrief = { seed, attacker, defender, wallLevel: level(from.wallLevel), turretLevel: level(from.turretLevel) }
  const field = siegeField(seed)
  const turrets = standing(field, brief.turretLevel)
  const first = getBuildingStats('outer-walls', 1).hp
  const now = getBuildingStats('outer-walls', brief.wallLevel)
  const hp = first * (now.hp / first) ** ZONES.walls
  const walls = makeSiegeWalls(defender, { hp })
  const kept = 1 - now.breachResistance * ZONES.walls
  const target = (id: TargetId): TargetView => {
    const s = field.wall.sections.find((q) => q.id === id)!
    const part = walls.parts.find((p) => p.kind === (id === 'gate' ? 'gate' : 'wall'))!
    return {
      id, x: (s.minX + s.maxX) / 2, z: field.wall.faceZ, halfWidth: (s.maxX - s.minX) / 2,
      hp: id === 'gate' ? hp * WALLS.gateHp : hp, effect: siegeMultiplier(walls, part, attacker) * kept,
    }
  }
  const base = { field, turrets }
  return {
    ...base, brief,
    targets: { 'weak-left': target('weak-left'), gate: target('gate'), 'weak-right': target('weak-right') },
    zones: { left: zoneOf(base, 'left'), center: zoneOf(base, 'center'), right: zoneOf(base, 'right') },
  }
}
