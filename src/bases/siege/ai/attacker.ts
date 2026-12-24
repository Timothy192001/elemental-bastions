// The computer's attacking commander: which lane, under shields or not, turrets first or not, and when to breach.
// It gives the player's own orders (EB 3.10) through its host and never moves anyone itself.
import { makeRng, type Rng } from '../../core/index.ts'
import { WAYS, covers, forecast, sum, type Way } from './forecast.ts'
import { aiSkill, type AiSkill } from './skill.ts'
import type { AttackHost, AttackRequest, LaneView, SiegeView, SquadView } from './types.ts'

export const ATTACKER = {
  /** Another plan has to be this much better to change over; after `changes` of them without a blow landing, no more. */
  margin: 0.15,
  changes: 2,
  /** Seconds without getting anywhere before a plan is given up, and for how long it then stays off the list. */
  stuck: 12,
  avoid: 40,
  /** Seconds the first squads at the wall wait for the rest before they breach all the same. */
  gatherWait: 10,
  /** A squad this near the wall is at it (m). */
  atWall: 3.5,
  /** Below this many seconds left everybody breaches, whoever is hitting them. */
  lastPush: 25,
  /** The least wait after an order was refused. */
  retry: 1,
} as const

export interface AttackPlan {
  lane: string
  way: Way
}

const alive = (s: SquadView): boolean => s.hp > 0
const keyOf = (p: AttackPlan): string => `${p.way}:${p.lane}`

export class AttackCommander {
  readonly skill: AiSkill
  /** What it is doing now; null before the first order and inside the walls. */
  plan: AttackPlan | null = null
  private readonly host: AttackHost
  private readonly rng: Rng
  /** Its lasting misjudgement of each plan. */
  private readonly bias = new Map<string, number>()
  /** Plans off the list until then. */
  private readonly until = new Map<string, number>()
  private clock = 0
  private next = 0
  /** The turret the plan is after. */
  private turret: string | null = null
  private changes = 0
  /** Lowest seen: what still stands, and what this plan still has to walk. */
  private standing = Infinity
  private walk = Infinity
  private movedAt = 0
  private atWallSince: number | null = null
  /** Whether it thought of screening this plan's breach. */
  private screens = false
  private inside: 'follow-hero' | 'regroup' | null = null

  constructor(host: AttackHost, options: { trophies: number; seed: number }) {
    this.host = host
    this.skill = aiSkill(options.trophies)
    this.rng = makeRng(options.seed)
  }

  /** Once a tick. It looks at the siege every `skill.think` seconds and does nothing in between. */
  step(dt: number, v: SiegeView): void {
    if (!(dt > 0)) return
    this.clock += dt
    if (this.clock < this.next || v.stage === 'closed' || !v.squads.some(alive)) return
    this.next = this.clock + this.skill.think
    if (v.stage === 'inner') return this.leadInside(v)
    this.watch(v)
    this.choose(v)
    this.timeBreach(v)
  }

  private leadInside(v: SiegeView): void {
    this.plan = null
    const command = v.heroUp ? 'follow-hero' : 'regroup'
    if (this.inside !== command && this.host.issue({ command }).ok) this.inside = command
  }

  private watch(v: SiegeView): void {
    const standing = sum(v.sections, (s) => s.hp) + sum(v.turrets, (t) => t.hp) + sum(v.guards, (g) => g.hp)
    const walk = sum(v.squads, (s) => (alive(s) ? s.left : 0))
    if (standing < this.standing - 1) {
      this.standing = standing
      this.movedAt = this.clock
      this.changes = 0
    }
    if (walk < this.walk - 1) {
      this.walk = walk
      this.movedAt = this.clock
    }
  }

  private worth(v: SiegeView, lane: LaneView, way: Way): number {
    const key = keyOf({ lane: lane.id, way })
    let bias = this.bias.get(key)
    if (bias === undefined) this.bias.set(key, (bias = (this.rng() * 2 - 1) * this.skill.error))
    return forecast(v, lane, way) + bias
  }

  /** Whether the plan still has something to do. */
  private holds(v: SiegeView, p: AttackPlan): boolean {
    const section = v.lanes.find((l) => l.id === p.lane)?.section
    if (!v.sections.some((s) => s.id === section && s.hp > 0)) return false
    return p.way !== 'turrets' || v.turrets.some((t) => t.id === this.turret && t.hp > 0)
  }

  private choose(v: SiegeView): void {
    const now = this.plan
    const holds = now !== null && this.holds(v, now)
    const stuck = this.clock - this.movedAt > ATTACKER.stuck
    if (now && holds) {
      if (stuck) this.until.set(keyOf(now), this.clock + ATTACKER.avoid)
      else if (this.changes >= ATTACKER.changes) return
    }
    const options: (AttackPlan & { worth: number })[] = []
    let current = -Infinity
    for (const lane of v.lanes) {
      if (!v.sections.some((s) => s.id === lane.section && s.hp > 0)) continue
      const guns = v.turrets.some((t) => covers(t, lane.id))
      for (const way of WAYS) {
        if (way !== 'rush' && !guns) continue
        const worth = this.worth(v, lane, way)
        if (now && keyOf(now) === keyOf({ lane: lane.id, way })) current = worth
        options.push({ lane: lane.id, way, worth })
      }
    }
    options.sort((a, b) => b.worth - a.worth)
    for (const o of options) {
      const same = now !== null && o.lane === now.lane && o.way === now.way
      if (holds && !stuck && (same || o.worth < current + ATTACKER.margin)) return
      if ((this.until.get(keyOf(o)) ?? 0) > this.clock) continue
      if (this.order(v, o)) {
        if (holds) this.changes++
        return
      }
    }
  }

  private order(v: SiegeView, p: AttackPlan): boolean {
    const i = v.lanes.findIndex((l) => l.id === p.lane)
    let turret: string | null = null
    let request: AttackRequest
    if (p.way === 'march') request = { command: 'shield-march', lane: p.lane }
    else if (p.way === 'turrets') {
      // the one that is soonest silenced for what it deals
      let best = Infinity
      for (const t of v.turrets) {
        if (!covers(t, p.lane) || t.hp / t.dps >= best) continue
        best = t.hp / t.dps
        turret = t.id
      }
      if (turret === null) return false
      request = { command: 'focus-turrets', target: turret }
    } else if (v.lanes.length > 1 && i === 0) request = { command: 'flank-left' }
    else if (v.lanes.length > 1 && i === v.lanes.length - 1) request = { command: 'flank-right' }
    else request = { command: 'attack-wall', target: v.lanes[i].section }
    const answer = this.host.issue(request)
    if (!answer.ok) {
      this.until.set(keyOf(p), this.clock + Math.max(ATTACKER.retry, answer.wait))
      return false
    }
    for (const s of v.squads) if (s.breaching) this.host.breach(s.id, null)
    this.plan = { lane: p.lane, way: p.way }
    this.turret = turret
    this.walk = Infinity
    this.movedAt = this.clock
    this.atWallSince = null
    this.screens = this.rng() < this.skill.care
    return true
  }

  /** Breach once enough are there, with enough of them left free to hold off the guards. */
  private timeBreach(v: SiegeView): void {
    const p = this.plan
    const lane = p && p.way !== 'turrets' ? v.lanes.find((l) => l.id === p.lane) : undefined
    if (!lane) return
    const here = v.squads.filter((s) => alive(s) && s.lane === lane.id && s.left <= ATTACKER.atWall)
    if (!here.length) {
      this.atWallSince = null
      return
    }
    this.atWallSince ??= this.clock
    const share = sum(here, (s) => s.hp) / sum(v.squads, (s) => Math.max(0, s.hp))
    const go = share >= this.skill.gather || this.clock - this.atWallSince >= ATTACKER.gatherWait || v.timeLeft < ATTACKER.lastPush
    let screen = 0
    if (v.timeLeft >= ATTACKER.lastPush && this.screens) {
      for (const g of v.guards) if (g.hp > 0 && g.ready && g.post === lane.id) screen += Math.sqrt(g.hp * g.dps)
    }
    // the best wall-breakers channel, the others screen them
    here.sort((a, b) => a.siege - a.dps - (b.siege - b.dps))
    for (const s of here) {
      const free = screen > 0
      if (free) screen -= Math.sqrt(s.hp * s.dps)
      // one that was refused, or broken off by a blow, is asked for again at the next look
      if (s.breaching !== (go && !free)) this.host.breach(s.id, s.breaching ? null : lane.section)
    }
  }
}
