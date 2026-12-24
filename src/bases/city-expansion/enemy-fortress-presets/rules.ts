// What the siege rules ask of a fortress. Pure.
import {
  distanceToPolygon, inPolygon, rectPolygon, starterBaseLayout, zoneOf, boundsOf,
  type BaseLayout, type Point, type Rect, type Solid, type Zone, type ZoneId,
} from '../../layout/index.ts'
import type { InnerZoneId } from '../../siege/inner/index.ts'
import { makeTurret, type Turret, type TurretScale } from '../../siege/turrets/index.ts'
import { WALLS, makeSiegeWalls, type SiegeWalls, type WallPart } from '../../siege/walls/index.ts'
import { FORT, groundHeight } from './assemble.ts'
import type { Destructible, EnemyFortress, FortSolid } from './types.ts'

const NONE: ReadonlySet<string> = new Set()

export function partOf(fort: EnemyFortress, id: string): Destructible {
  const found = fort.parts.find((p) => p.id === id)
  if (!found) throw new Error(`${fort.id} has no part ${id}`)
  return found
}

/** The ground under a point, over y = 0: feed it to whatever draws soldiers and heroes. */
export const heightAt = (fort: EnemyFortress, x: number, z: number): number => groundHeight(fort, x, z)

/** A part as boxes: whole, or with the gap it leaves. A fallen tower's stump still stands in the way. */
function boxesOf(p: Destructible, broken: ReadonlySet<string>): Rect[] {
  if (!broken.has(p.id) || !p.gap) return [p.box]
  if (p.kind === 'gate') return []
  return p.outZ
    ? [{ ...p.box, maxX: p.gap.minX }, { ...p.box, minX: p.gap.maxX }]
    : [{ ...p.box, maxZ: p.gap.minZ }, { ...p.box, minZ: p.gap.maxZ }]
}

/** Everything in the way now. `broken`: ids of the parts that have fallen (put 'inner-gate' in it for a gate left open). */
export function solidsOf(fort: EnemyFortress, broken: ReadonlySet<string> = NONE): FortSolid[] {
  const { halfWidth: w, halfDepth: d, thickness: t } = WALLS
  const out: FortSolid[] = [...fort.solids]
  for (const [name, x, z] of [['back-left', -w - t, -d - t], ['back-right', w, -d - t], ['front-left', -w - t, d], ['front-right', w, d]] as const) {
    out.push({ id: `corner-${name}`, area: { minX: x, maxX: x + t, minZ: z, maxZ: z + t }, top: fort.spec.outer.height })
  }
  for (const p of fort.parts) {
    const top = p.y + (p.kind === 'tower' && broken.has(p.id) ? FORT.stump : p.height)
    boxesOf(p, broken).forEach((area, i) => out.push({ id: i ? `${p.id}+` : p.id, area, top }))
  }
  return out
}

const distance = (r: Rect, x: number, z: number): number =>
  Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ))

/** Whether a body of this radius fits here. */
export function isClear(solids: readonly FortSolid[], x: number, z: number, radius: number): boolean {
  return solids.every((s) => distance(s.area, x, z) >= radius && !(radius === 0 && distance(s.area, x, z) === 0))
}

/** The part a blow at a point lands on: the nearest one standing within `reach`. */
export function partAt(fort: EnemyFortress, x: number, z: number, reach: number, broken: ReadonlySet<string> = NONE): Destructible | null {
  let best: Destructible | null = null
  let near = Infinity
  for (const p of fort.parts) {
    if (broken.has(p.id)) continue
    const d = distance(p.box, x, z)
    if (d <= reach && d < near) {
      best = p
      near = d
    }
  }
  return best
}

export const inCapture = (fort: EnemyFortress, x: number, z: number): boolean => inPolygon(fort.capture.area, x, z)

/** From the fortress's frame to the siege match's world (attackers from -z), or back: the same half turn. */
export function turnRound<P extends Point & { yaw?: number }>(p: P): P {
  const v = { ...p, x: p.x === 0 ? 0 : -p.x, z: p.z === 0 ? 0 : -p.z }
  if (p.yaw !== undefined) v.yaw = Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw))
  return v
}

// ---------- handing it to the siege modules ----------

/** Stage 1's walls: `hitWall`, `stepWalls` and the rest take it from here. */
export const outerWalls = (fort: EnemyFortress, breachResistance = 0): SiegeWalls =>
  makeSiegeWalls(fort.faction, { hp: fort.spec.outer.hp, breachResistance })

/** The inner gate and walls in the same form, so the same `hitWall` breaks them. */
export function innerWalls(fort: EnemyFortress, breachResistance = 0): SiegeWalls {
  const parts = fort.parts.filter((p) => p.ring === 'inner' && p.kind !== 'tower').map((p): WallPart => ({
    id: p.id, kind: p.kind === 'gate' ? 'gate' : 'wall', box: p.box, outX: p.outX, outZ: p.outZ,
    maxHp: p.maxHp, hp: p.maxHp, burnLeft: 0, frozenLeft: 0, state: 'intact',
  }))
  return { faction: fort.faction, breachResistance, parts, openings: [], solids: parts.map((p) => p.box), stage: 1 }
}

/** The turrets of one stage, for `makeTurretField`. `scale` comes on top of the fortress's own. */
export function fortressTurrets(fort: EnemyFortress, stage: 1 | 2, scale: TurretScale = {}): Turret[] {
  const own = fort.spec.turret
  const both = (k: keyof TurretScale): number => (own[k] ?? 1) * (scale[k] ?? 1)
  return fort.turrets
    .filter((m) => partOf(fort, m.on).stage === stage)
    .map((m) => makeTurret(m.id, fort.faction, m, { hp: both('hp'), damage: both('damage'), fireRate: both('fireRate'), range: both('range') }))
}

const ZONE_OF: Readonly<Record<InnerZoneId, ZoneId>> = {
  'gate-court': 'war-gate', plaza: 'spawn-plaza', barracks: 'training-ground', forge: 'workshop', citadel: 'citadel',
}

/**
 * The fortress as a base layout, for `createInner({ layout })`. Those rules know no inner gate: its way is clear here
 * unless `shut` is asked for. There is no market and no arena in an enemy fortress, so it has five zones, not seven.
 */
export function fortressLayout(fort: EnemyFortress, broken: ReadonlySet<string> = NONE, shut = false): BaseLayout {
  const { spec } = fort
  const base = starterBaseLayout(fort.faction, 1)
  const open = shut ? broken : new Set([...broken, 'inner-gate'])
  const zones = (Object.keys(ZONE_OF) as InnerZoneId[]).map((id): Zone => {
    const area = spec.zones[id]
    const bounds = boundsOf(area)
    return {
      id: ZONE_OF[id], name: zoneOf(base, ZONE_OF[id]).name, shape: 'polygon', area, bounds,
      centre: { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 },
    }
  })
  const zoneAt = (r: Rect): ZoneId => {
    const x = (r.minX + r.maxX) / 2
    const z = (r.minZ + r.maxZ) / 2
    return zones.reduce((a, b) => (distanceToPolygon(b.area, x, z) < distanceToPolygon(a.area, x, z) ? b : a)).id
  }
  const { inner } = base.walls
  const solids = solidsOf(fort, open)
    .filter(({ area: a }) => a.maxX > inner.minX && a.minX < inner.maxX && a.maxZ > inner.minZ && a.minZ < inner.maxZ)
    .map((s): Solid => ({ id: s.id, zone: zoneAt(s.area), area: rectPolygon(s.area), height: s.top }))
  const plaza = zoneOf({ ...base, zones }, 'spawn-plaza').centre
  return {
    ...base, zones, solids, npcs: [], interactions: [],
    paths: spec.streets.map((s, i) => ({ id: `street-${i + 1}`, ...s })),
    spawn: { id: 'player', zone: 'spawn-plaza', ...plaza, yaw: 0 },
  }
}

