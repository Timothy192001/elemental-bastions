// A confirmed plan as the siege takes it: who marches in which order, where everybody forms up, and the orders that
// carry it out, in both stages. Pure.
import type { SquadSetup } from '../../siege/defense/lanes/index.ts'
import type { CommandRequest, CommandResult } from '../../siege/commands/index.ts'
import type { InnerOrder } from '../../siege/inner/index.ts'
import {
  LANE_IDS, ZONES,
  type EngineKind, type LaneId, type PlanningSite, type Point, type TargetId,
} from './deploymentZones.ts'
import { enginesOn, planProblem, squadsOn, type AttackPlan, type InnerGoal, type March, type PlanArmy } from './plan.ts'

export interface DeployedSquad extends Point {
  /** Its id in the match, which numbers its squads in the order of `attackers`. */
  band: string
  /** Its id on the map. */
  squad: string
  /** Null: the reserve. */
  lane: LaneId | null
}

export interface DeployedEngine {
  id: string
  kind: EngineKind
  lane: LaneId
  target: TargetId
  /** Where it waits in camp, and where it is worked from. */
  start: Point
  post: Point
}

export interface DeployedLane {
  lane: LaneId
  /** The road's own part of the wall, and the one it was sent against. */
  own: TargetId
  target: TargetId
  march: March
  bands: readonly string[]
  /** Squads bound for another part of the wall turn off here. */
  turnZ: number
}

/** Plain JSON. Positions are in the siege field's frame: the match's world is that, moved along z (`toWorldZ`). */
export interface Deployment {
  /** For the match's options: the army's own soldiers, whoever marches first in front. Levies are the match's to add. */
  attackers: SquadSetup[]
  squads: DeployedSquad[]
  engines: DeployedEngine[]
  lanes: DeployedLane[]
  inner: InnerGoal
}

/** From the field's z to the world's, whose wall face is at `faceZ` (`FACE` of integration/stage3/ground.ts). */
export const toWorldZ = (site: Pick<PlanningSite, 'field'>, z: number, faceZ: number): number => z - site.field.wall.faceZ + faceZ

/** The plan made ready, or null while `planProblem` has something to say. */
export function deploy(site: PlanningSite, army: PlanArmy, plan: AttackPlan): Deployment | null {
  if (planProblem(army, plan)) return null
  // The match numbers its squads as they come and lets the first four out of camp; pure levies are always last.
  const own = army.squads.filter((s) => s.troops.length > 0)
  const levies = army.squads.filter((s) => s.troops.length === 0)
  const onRoad = (list: typeof own): typeof own => LANE_IDS.flatMap((l) => list.filter((s) => plan.posts[s.id] === l))
  const inCamp = (list: typeof own): typeof own => list.filter((s) => !plan.posts[s.id])
  const order = [...onRoad(own), ...inCamp(own), ...onRoad(levies), ...inCamp(levies)]
  const band = new Map(order.map((s, i) => [s.id, `a${i + 1}`]))

  const squads: DeployedSquad[] = []
  const engines: DeployedEngine[] = []
  const lanes: DeployedLane[] = []
  for (const lane of LANE_IDS) {
    const zone = site.zones[lane]
    const { target, march } = plan.lanes[lane]
    const here = squadsOn(army, plan, lane)
    here.forEach((s, i) => squads.push({ band: band.get(s.id)!, squad: s.id, lane, ...zone.squads[i] }))
    let post = 0
    enginesOn(army, plan, lane).forEach((e, i) => {
      const gate = site.targets.gate
      const spot = e.kind === 'ram' ? { x: gate.x, z: gate.z - ZONES.ramReach } : zone.posts[post++] ?? zone.engines[i]
      engines.push({ id: e.id, kind: e.kind, lane, target, start: { ...zone.engines[i] }, post: { x: spot.x, z: spot.z } })
    })
    if (here.length) {
      lanes.push({
        lane, own: zone.targets[0], target, march, bands: here.map((s) => band.get(s.id)!),
        turnZ: site.field.lanes[lane].line[ZONES.turn].z,
      })
    }
  }
  const { camp } = site.field
  inCamp(order).forEach((s, i, all) => squads.push({
    band: band.get(s.id)!, squad: s.id, lane: null, x: (((all.length - 1) / 2 - i) * 70) / Math.max(6, all.length), z: camp.minZ + 2,
  }))
  return {
    attackers: order.filter((s) => s.troops.length > 0).map((s) => ({ id: s.id, troops: s.troops.map((t) => ({ ...t })) })),
    squads, engines, lanes, inner: plan.inner,
  }
}

/** A squad outside the walls, as the match's scene has it. */
export interface SeenSquad extends Point {
  id: string
  soldiers: number
}

/**
 * Gives a deployment's orders as the siege goes: call `outside` or `inside` a few times a second. An order the siege
 * refuses is tried again. The player's own word comes first: tell `takeOver` whom they ordered.
 */
export class PlanOrders {
  private readonly d: Deployment
  private readonly shift: number
  private readonly sent = new Set<string>()
  private readonly turned = new Set<string>()
  private readonly own = new Set<string>()
  private readonly inner = new Map<string, InnerOrder>()

  /** `shift`: what the match adds to the field's z (`toWorldZ(site, 0, FACE)`). */
  constructor(d: Deployment, shift = 0) {
    this.d = d
    this.shift = shift
  }

  /** These squads (all when left out) are the player's from now on. */
  takeOver(bands?: readonly string[]): void {
    for (const b of bands ?? this.d.squads.map((s) => s.band)) this.own.add(b)
  }

  outside(squads: readonly SeenSquad[], issue: (r: CommandRequest) => CommandResult): void {
    for (const l of this.d.lanes) {
      const here = squads.filter((s) => s.soldiers > 0 && l.bands.includes(s.id) && !this.own.has(s.id))
      const waiting = here.filter((s) => !this.sent.has(s.id)).map((s) => s.id)
      if (waiting.length) {
        const r = issue(this.approach(l, waiting))
        // no such road any more: straight at the target
        const ok = r.ok || (r.reason !== 'cooldown' && r.reason !== 'not-now' && issue({ command: 'attack-wall', squads: waiting, target: l.target }).ok)
        if (ok) for (const id of waiting) this.sent.add(id)
      }
      if (l.target === l.own) continue
      // the whole road turns off as one when its first squad gets there: one after another they would strike one by one
      const left = here.filter((s) => this.sent.has(s.id) && !this.turned.has(s.id))
      const turning = left.some((s) => s.z >= l.turnZ + this.shift - 3) ? left.map((s) => s.id) : []
      if (turning.length && issue({ command: 'attack-wall', squads: turning, target: l.target }).ok) for (const id of turning) this.turned.add(id)
    }
  }

  private approach(l: DeployedLane, squads: string[]): CommandRequest {
    if (l.march === 'shields') return { command: 'shield-march', squads, lane: l.lane }
    if (l.lane === 'center') return { command: 'attack-wall', squads, target: l.own }
    return { command: l.lane === 'left' ? 'flank-left' : 'flank-right', squads }
  }

  /** Stage 2: everybody to the chosen place first, then on to the Plaza and the Citadel. */
  inside(zones: readonly { id: string; taken: boolean }[], units: readonly { id: string; soldiers: number }[], order: (id: string, to: InnerOrder) => boolean): void {
    const to: InnerOrder = this.d.inner !== 'auto' && zones.some((z) => z.id === this.d.inner && !z.taken) ? this.d.inner : 'auto'
    for (const u of units) {
      if (u.soldiers <= 0 || this.own.has(u.id) || (this.inner.get(u.id) ?? 'auto') === to) continue
      if (order(u.id, to)) this.inner.set(u.id, to)
    }
  }
}
