// A tactic in a base siege: the opening formation as the walk-up begins, then what each squad is told, outside and inside
// the walls, and the siege's three waves. Taken in through `joinSieges`, so it runs with the siege's own steps. All of it
// goes through the siege's own orders; the first word of the player's own ends it, for theirs counts.
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LANE_IDS, type LaneId } from '../../bases/siege/field/index.ts'
import { orderUnit, type InnerZoneId } from '../../bases/siege/inner/index.ts'
import { DEFEND_STANCE, ROUND, SIEGE_WAVES, attackOrder, attackStand, defendStand, insideOrder, siegeWave, type Side, type Tactic, type Verdict } from './rules.ts'

export interface SiegeWords {
  wave(n: number, side: Side): void
  over(v: Verdict, side: Side, wave: number): void
}

/** Seconds between two looks. */
const LOOK = 0.5

export class SiegeTactic implements Followers {
  readonly figures = []
  readonly side: Side
  wave = 0
  /** The player has given an order of their own: the squads are theirs. */
  hands = false
  private readonly m: SiegeMatch
  private readonly tactic: Tactic
  private readonly say: SiegeWords | null
  private readonly told = new Set<string>()
  private readonly inside = new Map<string, string>()
  private readonly taken = new Set<InnerZoneId>()
  private rounded = false
  private burst = 0
  private n = 0
  private wait = 0
  private mine = false
  private over = false

  constructor(m: SiegeMatch, tactic: Tactic, say: SiegeWords | null = null) {
    this.m = m
    this.tactic = tactic
    this.say = say
    this.side = m.o.player === 'defender' ? 'defend' : 'attack'
    if (this.side === 'attack') {
      this.formAttack()
      this.listen()
    } else this.formDefense()
  }

  // ---- the opening formation ----

  private put(b: ReturnType<SiegeMatch['bands']['get']> & object, x: number, z: number): void {
    const { q } = b
    const [lead] = q.members
    if (!lead) return
    const dx = x - lead.x
    const dz = z - lead.z
    for (const s of q.members) {
      s.x += dx
      s.z += dz
      this.m.collide(s, s.radius, q.side === 'attack')
    }
    q.steps = 0
    q.home = { x, z }
    this.m.army.holdAt(q, x, z, { yaw: q.endYaw ?? undefined })
    b.proxy.x = x
    b.proxy.z = z
  }

  private squads(side: 'attack' | 'defend') {
    return [...this.m.bands.values()].filter((b) => b.q.side === side && b.q.members.length)
  }

  private formAttack(): void {
    const all = this.squads('attack')
    const front = this.m.ground.field.camp.maxZ
    all.forEach((b, i) => {
      const at = attackStand(this.tactic, i, all.length, front)
      this.put(b, at.x, at.z)
    })
  }

  private formDefense(): void {
    this.m.setStance(DEFEND_STANCE[this.tactic])
    this.squads('defend').forEach((b, i, all) => {
      const at = defendStand(this.tactic, i, all.length)
      this.put(b, at.x, FACE + at.back)
    })
  }

  /** Orders that are not ours. (Of a defense the enemy's commander gives them, and a tactic gives each of its own once.) */
  private listen(): void {
    const { m } = this
    const command = m.command.bind(m)
    m.command = (r) => {
      const res = command(r)
      if (res.ok && !this.mine) this.hands = true
      return res
    }
  }

  // ---- a tick ----

  step(dt: number): void {
    if (this.over || (this.wait -= dt) > 0 && !this.m.result) return
    this.wait = LOOK
    const { m } = this
    this.count()
    if (m.result) {
      this.over = true
      const won = m.result.winner === (this.side === 'attack' ? 'attacker' : 'defender')
      this.say?.over(won ? 'victory' : 'defeat', this.side, this.wave)
    } else if (this.side === 'defend') {
      if (this.tactic === 'flank' && m.stage === 'outer') this.round()
    } else if (!this.hands) {
      if (m.stage === 'outer') this.outside()
      else if (m.stage === 'inner') this.within()
    }
  }

  private count(): void {
    const { m } = this
    // (the relief comes in pairs: a wave's first ones close behind each other)
    if (m.inner && this.burst > 0 && m.inner.reliefWait > SIEGE_WAVES.close) {
      this.burst--
      m.inner.reliefWait = SIEGE_WAVES.close
    }
    if (m.inner) for (const z of m.inner.zones) if (z.taken) this.taken.add(z.id)
    const wave = siegeWave({ stage: m.stage, plaza: this.taken.has('plaza') }, this.wave)
    if (wave === this.wave) return
    this.wave = wave
    this.reinforce(wave)
    this.say?.wave(wave, this.side)
  }

  /** Each wave is harder than the last: an attack meets more of the relief, sooner; a defense meets the enemy's reserve. */
  private reinforce(wave: number): void {
    const s = this.m.inner
    if (!s) return
    if (this.side === 'attack') {
      s.relief += SIEGE_WAVES.relief[wave - 1] ?? 0
      this.burst = wave - 1
    } else if (wave === SIEGE_WAVES.waves) s.reserveWait = 0
  }

  private outside(): void {
    const { m, tactic } = this
    // (once all have been told, only a new squad is news)
    let news = false
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && !this.told.has(b.id)) news = true
    if (!news) return
    const lanes = m.ground.field.lanes
    const goals: Record<LaneId, string> = { left: lanes.left.goal, center: lanes.center.goal, right: lanes.right.goal }
    // one order for all who get the same: a march gathers its squads
    const groups = new Map<string, { r: ReturnType<typeof attackOrder>; squads: string[] }>()
    for (const b of this.squads('attack')) {
      if (this.told.has(b.id)) continue
      this.told.add(b.id)
      const r = attackOrder(tactic, this.n++, m.o.attacker, goals)
      const key = JSON.stringify(r)
      const g = groups.get(key) ?? { r, squads: [] }
      g.squads.push(b.id)
      groups.set(key, g)
    }
    this.mine = true
    try {
      for (const { r, squads } of groups.values()) {
        // (its road is shut, or its wall is down already: the nearest that stands)
        if (!m.command({ ...r, squads }).ok) m.command({ command: 'attack-wall', squads })
      }
    } finally {
      this.mine = false
    }
  }

  /** The enemy is at the wall and thinned out: one squad goes round and falls on their backs, once. */
  private round(): void {
    const { m } = this
    if (this.rounded) return
    const foes = this.squads('attack')
    const near = foes.filter((b) => b.proxy.z > FACE - ROUND.near)
    const { left, total } = m.own('attacker')
    if (!near.length || near.length < foes.length * ROUND.share || left > total * ROUND.left) return
    this.rounded = true
    const { lanes } = m.ground.field
    const x = near.reduce((n, b) => n + b.proxy.x, 0) / near.length
    const foot = (l: LaneId): number => Math.abs(lanes[l].line.at(-1)!.x - x)
    const at = LANE_IDS.reduce((a, l) => (foot(l) < foot(a) ? l : a))
    // (whoever the player has sent somewhere stays there)
    const free = m.lanes.squads.find((q) => q.phase === 'reserve')
    if (free) m.send(free.id, at, true)
  }

  private within(): void {
    const { m, tactic, inside } = this
    const s = m.inner!
    let i = -1
    for (const u of s.units) {
      if (u.side !== 'attacker') continue
      i++
      if (!u.soldiers) continue
      const to = insideOrder(tactic, i, this.taken)
      if (inside.get(u.id) === to) continue
      inside.set(u.id, to)
      orderUnit(s, u.id, to)
    }
  }
}
