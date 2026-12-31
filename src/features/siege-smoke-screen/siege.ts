// One siege's smoke screens (pure, on the siege's own clock through `joinSieges`). While a bank lies over a road nobody can aim
// into it or out of it. The turrets do not find who is in there, squads and hero alike, and the archers in there do not find a
// turret; what is thrown from further off than an arm's length misses, either way. Who burns or is frozen shows through to the
// turrets until that is over. Blades, walls, orders and everything on the other roads go on as they were.
import type { FactionId } from '../../bases/core/index.ts'
import { PROBLEM_TEXT } from '../../bases/siege/commands/index.ts'
import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LANE_IDS, type LaneId } from '../../bases/siege/field/index.ts'
import { SCREEN, acrossAt, beginsAt, smokeRoad, within, type Roads, type State } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Side = 'attacker' | 'defender'
interface Spot { readonly x: number; readonly z: number }
type Hero = ReturnType<SiegeMatch['leader']>

/** What is used of the match that is private there (the test says so if it changes). */
interface Inside {
  shoot(dt: number): void
  of(side: 'attack' | 'defend'): Iterable<Band>
  blows(dt: number): void
  wound(b: Band, s: Spot, damage: number, knock: number, x: number, z: number, faction: FactionId | null, shake?: boolean): boolean
  hitLeader(side: Side, damage: number, x: number, z: number, knock?: number): void
}

export class SmokeScreen implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  /** The road it lies over; null when there is none. */
  road: LaneId | null = null
  /** Where on that road it begins (z); it ends `SCREEN.deep` further on. */
  from = 0
  /** And how far beside the road's middle it runs (x). */
  beside = 0
  /** Seconds since the order. */
  t = 0
  /** Banks laid since the siege began, for whoever draws them. */
  laid = 0
  /** Shots that went astray in them. */
  missed = 0
  private wait = 0
  private readonly roads: Roads
  /** Only while the turrets look for a target. */
  private aiming = false
  /** And only while soldiers trade blows. */
  private throwing = false
  private readonly hidden = new Set<string>()

  constructor(m: SiegeMatch) {
    this.match = m
    this.roads = m.ground.field.lanes
    const inside = m as unknown as Inside
    if ([inside.shoot, inside.of, inside.blows, inside.wound, inside.hitLeader].some((f) => typeof f !== 'function')) throw new Error('siege-smoke-screen: the turrets cannot be blinded')
    const { shoot, of, blows, wound, hitLeader } = inside
    const { leader } = m
    inside.shoot = (dt) => {
      if (!this.thick) return shoot.call(m, dt)
      this.hide()
      this.aiming = true
      try {
        shoot.call(m, dt)
      } finally {
        this.aiming = false
      }
    }
    inside.of = (side) => (this.aiming && side === 'attack' && this.hidden.size ? this.seen(of.call(m, side)) : of.call(m, side))
    // (only what soldiers throw at each other and at a hero goes astray: the hero's own moves, traps and turrets do not)
    inside.blows = (dt) => {
      this.throwing = this.thick
      try {
        blows.call(m, dt)
      } finally {
        this.throwing = false
      }
    }
    inside.wound = (b, s, damage, knock, x, z, faction, shake) => {
      if (this.throwing && this.blind(x, z, s)) {
        this.missed++
        return false
      }
      return wound.call(m, b, s, damage, knock, x, z, faction, shake)
    }
    inside.hitLeader = (side, damage, x, z, knock) => {
      const h = side === 'attacker' ? m.hero : null
      if (h && this.throwing && this.blind(x, z, h)) this.missed++
      else hitLeader.call(m, side, damage, x, z, knock)
    }
    m.leader = (side: Side): Hero => {
      const h = leader.call(m, side)
      return this.aiming && side === 'attacker' && h && this.covers(h.x, h.z) ? null : h
    }
  }

  /** Is this a shot into the smoke or out of it? */
  private blind(x: number, z: number, at: Spot): boolean {
    if ((at.x - x) ** 2 + (at.z - z) ** 2 <= SCREEN.arm ** 2) return false
    return this.covers(at.x, at.z) || this.covers(x, z)
  }

  /** It is up, and hides who stands in it. */
  get thick(): boolean {
    return this.road !== null && this.t >= SCREEN.rise
  }

  get state(): State {
    return this.road !== null ? 'on' : this.wait > 0 ? 'wait' : 'ready'
  }

  /** Seconds this state still lasts. */
  get left(): number {
    return this.road !== null ? SCREEN.rise + SCREEN.life - this.t : Math.max(0, this.wait)
  }

  covers(x: number, z: number): boolean {
    return this.thick && within(this.roads[this.road!].line, this.from, this.beside, x, z)
  }

  /** The middle of the bank at this depth. */
  across(z: number): number {
    return this.road ? acrossAt(this.roads[this.road].line, z) + this.beside : 0
  }

  /** Null: it is laid; else why not. */
  give(): string | null {
    const { match: m } = this
    if (m.stage === 'inner') return 'Only before the walls.'
    if (m.stage !== 'outer') return PROBLEM_TEXT['not-now']
    if (this.road) return 'The smoke is up.'
    if (this.wait > 0) return `Ready in ${Math.ceil(this.wait)} s.`
    const near = { left: 0, center: 0, right: 0 }
    const front = { left: -Infinity, center: -Infinity, right: -Infinity }
    const at = { left: 0, center: 0, right: 0 }
    let first: LaneId = 'center'
    let any = false
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length) continue
      any = true
      const { x, z } = b.proxy
      if (z < FACE - SCREEN.reach) continue
      const road = this.roadAt(x, z)
      near[road] += b.q.members.length
      if (z > front[road]) {
        front[road] = z
        at[road] = x - acrossAt(this.roads[road].line, z)
      }
      if (z >= Math.max(front.left, front.center, front.right)) first = road
    }
    if (!any) return PROBLEM_TEXT['no-squads']
    const road = smokeRoad(near, first)
    if (!road) return 'Too far from their lines.'
    this.road = road
    this.from = beginsAt(front[road], FACE)
    this.beside = Math.max(-SCREEN.aside, Math.min(SCREEN.aside, at[road]))
    this.t = 0
    this.wait = SCREEN.again
    this.laid++
    return null
  }

  private roadAt(x: number, z: number): LaneId {
    let best: LaneId = 'center'
    let near = Infinity
    for (const id of LANE_IDS) {
      const d = Math.abs(x - acrossAt(this.roads[id].line, z))
      if (d < near) {
        near = d
        best = id
      }
    }
    return best
  }

  private hide(): void {
    const { hidden, match: m } = this
    hidden.clear()
    for (const b of m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length || !this.covers(b.proxy.x, b.proxy.z)) continue
      const st = m.turrets.status.get(b.id)
      if (!st || (st.burnLeft <= 0 && st.chillLeft <= 0)) hidden.add(b.id)
    }
  }

  private *seen(all: Iterable<Band>): Generator<Band> {
    for (const b of all) if (!this.hidden.has(b.id)) yield b
  }

  step(dt: number): void {
    if (this.wait > 0) this.wait -= dt
    if (!this.road) return
    this.t += dt
    if (this.t >= SCREEN.rise + SCREEN.life || this.match.stage !== 'outer') this.road = null
  }

  info(): Record<string, unknown> {
    return { id: 'siege-smoke-screen', state: this.state, road: this.road, from: +(this.from - FACE).toFixed(0), beside: +this.beside.toFixed(1), left: +this.left.toFixed(1), laid: this.laid, missed: this.missed, hidden: this.thick ? [...this.hidden] : [] }
  }
}
