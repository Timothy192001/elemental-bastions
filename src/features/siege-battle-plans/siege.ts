// One siege's battle plans (pure, on the siege's own clock through `joinSieges`). A plan is only orders the siege has
// already, given to two parties of squads and timed by what they and the enemy do; blows, pace and health are untouched.
import type { CommandRequest, CommandResult } from '../../bases/siege/commands/index.ts'
import { PROBLEM_TEXT } from '../../bases/siege/commands/index.ts'
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LANE_IDS, type LaneId } from '../../bases/siege/field/index.ts'
import { PLAN, lureRoad, mainRoad, partyOf, planOf, type Part, type Party, type PlanId } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
interface Member {
  party: Party
  /** the order it carries out now, by name; '' while it still has to be told */
  told: string
}
interface Order {
  /** two orders of one name are the same order */
  name: string
  request: Omit<CommandRequest, 'squads'>
  /** a gathering: where */
  at?: LaneId
}

export class BattlePlans implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  plan: PlanId | null = null
  part: Part = 'gather'
  /** parts begun since the siege began, for whoever shows them */
  turns = 0
  /** the last plan ended because the player gave everybody another order */
  taken = false
  private readonly members = new Map<string, Member>()
  /** squads the player has given a word of their own since the plan began: they are out of it for good */
  private readonly theirs = new Set<string>()
  private main: LaneId = 'left'
  private lure: LaneId = 'center'
  /** seconds in this part, and since the first party was ready */
  private t = 0
  private ready = 0
  private wait = 0
  private mine = false

  constructor(m: SiegeMatch) {
    this.match = m
    const { command } = m
    m.command = (r) => {
      const res = command.call(m, r)
      // the player's own word: those squads are out of the plan
      if (res.ok && !this.mine && this.plan) {
        for (const id of res.squads) {
          this.members.delete(id)
          this.theirs.add(id)
        }
        if (!this.members.size) {
          this.stop()
          this.taken = true
        }
      }
      return res
    }
  }

  /** Null: it is under way; else why not. */
  give(id: PlanId): string | null {
    const { match: m } = this
    if (m.stage === 'inner') return 'Only before the walls.'
    if (m.stage !== 'outer') return PROBLEM_TEXT['not-now']
    if (this.plan === id) return 'Under way already.'
    const squads = this.standing()
    if (!squads.length) return PROBLEM_TEXT['no-squads']
    if (squads.length < 2) return 'It takes two squads.'
    const { lanes } = m.ground.field
    const up = LANE_IDS.filter((l) => m.sectionShare(lanes[l].goal) > 0)
    if (id === 'pincer' && !(up.includes('left') && up.includes('right'))) return 'A side of the wall is down already.'
    const share = { left: 0, center: 0, right: 0 }
    const x = { left: 0, center: 0, right: 0 }
    for (const l of LANE_IDS) {
      share[l] = m.sectionShare(lanes[l].goal)
      x[l] = lanes[l].line.at(-1)!.x
    }
    const main = mainRoad(share, m.hero?.x ?? 0, x)
    if (!main) return PROBLEM_TEXT['no-target']
    this.stop()
    this.main = main
    this.lure = lureRoad(main)
    this.plan = id
    this.taken = false
    // (the attackers look along +z: their left is +x)
    squads.sort((a, b) => b.proxy.x - a.proxy.x).forEach((b, i) => this.members.set(b.id, { party: partyOf(id, i, squads.length), told: '' }))
    this.begin('gather')
    const wait = this.look()
    // (nobody can take it yet: they go on with what they were doing)
    if (wait > 0 && ![...this.members.values()].some((s) => s.told)) {
      this.stop()
      return `Ready in ${Math.ceil(wait)} s.`
    }
    return null
  }

  stop(): void {
    this.plan = null
    this.members.clear()
    this.theirs.clear()
  }

  private begin(part: Part): void {
    this.part = part
    this.t = this.ready = 0
    this.wait = 0
    this.turns++
  }

  step(dt: number): void {
    if (!this.plan) return
    if (this.match.stage !== 'outer') return this.stop()
    this.t += dt
    if (this.ready > 0) this.ready += dt
    if ((this.wait -= dt) > 0) return
    this.wait = PLAN.look
    this.enlist()
    if (this.plan) this.look()
  }

  private standing(): Band[] {
    const out: Band[] = []
    for (const b of this.match.bands.values()) if (b.q.side === 'attack' && b.q.members.length) out.push(b)
    return out
  }

  /** The fallen are struck off, and a squad that came up from the reserve joins the smaller party. */
  private enlist(): void {
    const { match: m, members } = this
    for (const id of members.keys()) if (!m.bands.get(id)?.q.members.length) members.delete(id)
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length || members.has(b.id) || this.theirs.has(b.id)) continue
      members.set(b.id, { party: this.plan === 'feint' ? 0 : this.count(0) <= this.count(1) ? 0 : 1, told: '' })
    }
    if (!members.size) this.stop()
  }

  private count(p: Party): number {
    let n = 0
    for (const [id, s] of this.members) if (s.party === p) n += this.match.bands.get(id)!.q.members.length
    return n
  }

  // ---- what each party is told ----

  /** The seconds until somebody who has still to be told can be; 0: everybody has their order. */
  private look(): number {
    if (this.part === 'gather' && this.formed()) this.begin('strike')
    return Math.max(this.tell(0, this.orderOf(0)), this.tell(1, this.orderOf(1)))
  }

  private orderOf(p: Party): Order {
    const { plan, part, main, lure } = this
    const { lanes } = this.match.ground.field
    const gather = (at: LaneId): Order => ({ name: `gather ${at}`, request: { command: 'regroup' }, at })
    const wall = (at: LaneId): Order => ({ name: `wall ${at}`, request: { command: 'attack-wall', target: lanes[at].goal } })
    if (plan === 'pincer') {
      const road: LaneId = p ? 'right' : 'left'
      return part === 'gather' ? gather(road) : { name: `flank ${road}`, request: { command: p ? 'flank-right' : 'flank-left' } }
    }
    if (plan === 'feint') {
      if (p === 1) return { name: `lure ${lure}`, request: { command: 'shield-march', lane: lure } }
      return part === 'gather' ? gather(main) : wall(main)
    }
    return part === 'gather' ? { name: `column ${main}`, request: { command: 'shield-march', lane: main } } : wall(main)
  }

  private tell(p: Party, o: Order): number {
    const squads: string[] = []
    for (const [id, s] of this.members) if (s.party === p && s.told !== o.name) squads.push(id)
    if (!squads.length) return 0
    const { ground } = this.match.commander
    const { rally } = ground
    if (o.at) ground.rally = [`${o.at}-1`]
    let res: CommandResult
    try {
      res = this.issue({ ...o.request, squads })
      // (that wall is down, or the road shut: the nearest that stands. One that cannot yet is asked again at the next look)
      if (!res.ok && res.reason !== 'cooldown' && res.reason !== 'not-now') res = this.issue({ command: 'attack-wall', squads })
    } finally {
      ground.rally = rally
    }
    if (!res.ok) return Math.max(res.wait, PLAN.look)
    for (const id of squads) this.members.get(id)!.told = o.name
    return 0
  }

  private issue(r: CommandRequest): CommandResult {
    this.mine = true
    try {
      return this.match.command(r)
    } finally {
      this.mine = false
    }
  }

  // ---- when the next part begins ----

  /** Has this party come to its place on that road, or past it? */
  private there(p: Party, road: LaneId): boolean {
    const at = this.match.ground.field.lanes[road].line[1]
    for (const [id, s] of this.members) {
      if (s.party !== p) continue
      const { x, z } = this.match.bands.get(id)!.proxy
      const dx = x - at.x
      const dz = z - at.z
      if (z < at.z && dx * dx + dz * dz > PLAN.near * PLAN.near) return false
    }
    return true
  }

  private formed(): boolean {
    if (this.plan === 'column') return this.t >= PLAN.column || this.nearWall(0, PLAN.storm)
    if (this.t >= PLAN.form) return true
    let a: boolean
    let b: boolean
    if (this.plan === 'pincer') {
      a = this.there(0, 'left')
      b = this.there(1, 'right')
    } else {
      a = this.there(0, this.main)
      b = this.nearWall(1, PLAN.lured)
    }
    if (a && b) return true
    if ((a || b) && !this.ready) this.ready = 1e-3
    return this.ready >= PLAN.wait
  }

  /** Is somebody of this party so near the wall, or nobody of it left? */
  private nearWall(p: Party, reach: number): boolean {
    let any = false
    for (const [id, s] of this.members) {
      if (s.party !== p) continue
      any = true
      if (this.match.bands.get(id)!.proxy.z > FACE - reach) return true
    }
    return !any
  }

  info(): Record<string, unknown> {
    return { id: 'siege-battle-plans', plan: this.plan, part: this.part, main: this.main, turns: this.turns, squads: Object.fromEntries([...this.members].map(([id, s]) => [id, `${s.party} ${s.told}`])), word: this.plan ? planOf(this.plan).word[this.part] : '' }
  }
}
