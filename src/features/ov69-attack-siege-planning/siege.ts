// The plan at work in one base siege: the squads stand in formation before their road as the walk-up begins, and are sent
// down it in the moment the siege starts. Everything goes through the siege's own orders, and the player's own word ends
// it for the squads it is given to. Taken in through `joinSieges`, so it runs on the siege's own clock. No page, no Three.
import type { CommandRequest, CommandResult } from '../../bases/siege/commands/index.ts'
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LANES, OPENING, laneOf, orderOf, standOf, type LaneId, type Staging } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never

export class StagedAttack implements Followers {
  readonly figures = []
  readonly plan: Staging
  private readonly m: SiegeMatch
  private readonly goals: Record<LaneId, string>
  /** Squads that have had their order, by the place they came in; the player's own are no longer in it. */
  private readonly told = new Map<string, number>()
  private readonly theirs = new Set<string>()
  private came = 0
  private storming = false
  private mine = false
  private wait = 0

  constructor(m: SiegeMatch, plan: Staging) {
    this.m = m
    this.plan = plan
    const { lanes } = m.ground.field
    this.goals = { left: lanes.left.goal, center: lanes.center.goal, right: lanes.right.goal }
    this.formUp()
    const { begin, command } = m
    m.command = (r) => {
      const res = command.call(m, r)
      if (res.ok && !this.mine) for (const id of res.squads) this.theirs.add(id)
      return res
    }
    // (with the start itself and not at the first step: whoever else gives opening orders does so then, and an order
    // that is already given counts)
    m.begin = () => {
      begin.call(m)
      this.sendNew()
    }
  }

  private formUp(): void {
    const { m, plan } = this
    const { lanes, camp } = m.ground.field
    const mouths = { left: lanes.left.line[0].x, center: lanes.center.line[0].x, right: lanes.right.line[0].x }
    let i = 0
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length) continue
      const at = standOf(plan, i++, mouths, camp.maxZ)
      this.put(b, at.x, at.z)
    }
  }

  /** The squad as it is, set down here. */
  private put(b: Band, x: number, z: number): void {
    const { q, proxy } = b
    const dx = x - q.members[0].x
    const dz = z - q.members[0].z
    for (const s of q.members) {
      s.x += dx
      s.z += dz
      this.m.collide(s, s.radius, true)
    }
    q.steps = 0
    q.home = { x, z }
    this.m.army.holdAt(q, x, z, { yaw: q.endYaw ?? undefined })
    proxy.x = x
    proxy.z = z
  }

  step(dt: number): void {
    const { m } = this
    if (m.stage !== 'outer' || (this.wait -= dt) > 0) return
    this.wait = OPENING.look
    if (this.plan.formation === 'wall' && !this.storming && this.atTheWall()) this.storm()
    this.sendNew()
  }

  /** Squads nobody has told anything yet: all of them at the start, later whoever comes up from the reserve. */
  private sendNew(): void {
    let fresh: Map<number, string[]> | null = null
    for (const b of this.m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length || this.told.has(b.id) || this.theirs.has(b.id)) continue
      const i = this.came++
      this.told.set(b.id, i)
      fresh ??= new Map()
      // one order for all on one road: a march gathers its squads
      const road = LANES.indexOf(laneOf(this.plan, i))
      const on = fresh.get(road)
      if (on) on.push(b.id)
      else fresh.set(road, [b.id])
    }
    if (fresh) for (const squads of fresh.values()) this.send(squads)
  }

  private send(squads: string[]): void {
    const i = this.told.get(squads[0]) ?? 0
    const res = this.issue({ ...orderOf(this.plan, i, this.goals, this.storming), squads })
    // (that part of the wall is gone, or the road is shut: the nearest that stands. One with an order already keeps it.)
    if (!res.ok && res.reason !== 'cooldown' && res.reason !== 'not-now') this.issue({ command: 'attack-wall', squads })
  }

  private issue(r: CommandRequest): CommandResult {
    this.mine = true
    try {
      return this.m.command(r)
    } finally {
      this.mine = false
    }
  }

  private atTheWall(): boolean {
    if (this.m.t >= OPENING.latest) return true
    for (const b of this.m.bands.values()) {
      if (this.told.has(b.id) && !this.theirs.has(b.id) && b.q.members.length && b.proxy.z > FACE - OPENING.storm) return true
    }
    return false
  }

  /** Shields down, and at the wall. */
  private storm(): void {
    this.storming = true
    const squads: string[] = []
    for (const b of this.m.bands.values()) if (this.told.has(b.id) && !this.theirs.has(b.id) && b.q.members.length) squads.push(b.id)
    if (squads.length) this.send(squads)
  }

  info(): Record<string, unknown> {
    return { id: 'ov69-attack-siege-planning', ...this.plan, storming: this.storming, told: [...this.told.keys()], yours: [...this.theirs] }
  }
}
