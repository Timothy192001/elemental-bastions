// The squads of one base siege in their factions' formations (pure). Nobody is given another order, pace or blow: the siege
// still says where a squad goes, this only where each soldier of it stands. Told by the siege itself (`joinSieges`), so it
// runs on the siege's clock.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { assignSlots, slotSpot, type Slot, type Spot, type Squad } from '../../bases/siege/squads/index.ts'
import { SEEN, answerTo, ofCommand, ofPost, placesOf, type Tactic } from './formations.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never

/** One squad's places. It lays `slots` out anew itself whenever its shape changes or somebody falls: the plain ones come in
 *  by the setter, and the faction's go out by the getter. */
class Drawn {
  tactic: Tactic | null = null
  /** what its side last asked of it */
  asked: Tactic | null = null
  private readonly q: Squad
  private plain: Slot[]
  private own: Slot[]

  constructor(q: Squad) {
    this.q = q
    this.plain = this.own = q.slots
    Object.defineProperty(q, 'slots', { configurable: true, enumerable: true, get: () => this.own, set: (s: Slot[]) => this.lay(s) })
  }

  private lay(plain: Slot[]): void {
    this.plain = plain
    const { q, tactic } = this
    if (!tactic) {
      this.own = plain
      return
    }
    // (in a gate or on a narrow road everybody goes in the column they went in before)
    const k = q.narrow
    this.own = placesOf(q.faction, tactic, plain.length).map((p, i) => ({ right: p.right + (plain[i].right - p.right) * k, back: p.back + (plain[i].back - p.back) * k }))
  }

  take(tactic: Tactic | null): void {
    if (tactic === this.tactic) return
    this.tactic = tactic
    this.lay(this.plain)
    this.fallIn()
  }

  /** Everybody behind the leader to the place that suits them best. */
  private fallIn(): void {
    const { q, own } = this
    q.reach = own.reduce((far, s) => Math.max(far, Math.hypot(s.right, s.back)), 0)
    const [lead, ...rest] = q.members
    if (!lead || own.length !== q.members.length) return
    const spots = rest.map((_, i): Spot => slotSpot(lead.x, lead.z, q.hx, q.hz, own[i + 1], { x: 0, z: 0 }))
    const to = assignSlots(rest, spots)
    rest.forEach((s, i) => {
      s.rank = to[i] + 1
      q.members[s.rank] = s
    })
  }

  free(): void {
    Object.defineProperty(this.q, 'slots', { configurable: true, enumerable: true, writable: true, value: this.plain })
  }
}

export class SiegeFormations implements Followers {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  /** what the player's squads were last told; null until an attacker's first order */
  call: Tactic | null = null
  private readonly drawn = new Map<string, Drawn>()
  private answer: Tactic | null = null
  private wait = 0

  constructor(match: SiegeMatch) {
    this.match = match
  }

  /** The formation a squad is in; null: none of ours (on the wall, or inside the base). */
  tacticOf(squad: string): Tactic | null {
    return this.match.stage === 'outer' ? this.drawn.get(squad)?.tactic ?? null : null
  }

  step(dt: number): void {
    const { match: m, drawn } = this
    if (m.stage !== 'outer') return
    const mine = m.o.player === 'attacker' ? 'attack' : m.o.player === 'defender' ? 'defend' : null
    let call = this.call
    for (const b of m.bands.values()) {
      if (!b.q.members.length) continue
      let d = drawn.get(b.id)
      if (!d) drawn.set(b.id, (d = new Drawn(b.q)))
      const own = this.ordered(b, d.tactic)
      if (b.q.side !== mine) {
        d.take(own && this.answer ? this.answer : own)
        continue
      }
      // (a base's first stance counts: the drawer shows it as given, and does not give it twice)
      const asked = b.onWall ? 'wall' : own
      if (asked && asked !== d.asked) call = d.asked = asked
      d.take(own)
    }
    if (call !== this.call) {
      this.call = call
      this.wait = SEEN
    }
    if (this.call && this.wait > 0 && (this.wait -= dt) <= 0) this.answer = answerTo(this.call)
  }

  /** What a squad's own orders ask for. */
  private ordered(b: Band, was: Tactic | null): Tactic | null {
    const { match: m } = this
    if (b.q.side === 'attack') {
      const c = m.commander.orders.get(b.id)?.command
      // (an order that is carried out leaves them as they are)
      return c ? ofCommand(c) : was
    }
    return b.onWall ? null : ofPost(m.stances.stance, postOf(m, b.id) === 'road')
  }

  info(): Record<string, unknown> {
    return { id: 'squad-formations', call: this.call, answer: this.answer, squads: [...this.drawn].map(([id, d]) => `${id}:${d.tactic}`) }
  }

  dispose(): void {
    for (const d of this.drawn.values()) d.free()
    this.drawn.clear()
  }
}

function postOf(m: SiegeMatch, id: string): string | null {
  for (const q of m.lanes.squads) if (q.id === id) return q.phase === 'reserve' ? null : q.post?.line ?? null
  return null
}
