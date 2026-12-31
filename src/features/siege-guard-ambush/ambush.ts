// The ambush in one siege (pure, on the siege's own clock). `OuterGuard` stays as it is: its `step`, `give` and `stand` are laid
// over while the plugin is mounted, and all they add is for the order `ambush`. Squads are moved by the guard's own `send`; the
// surprise goes through `squadEffect`, where the siege asks what each squad of the defenders deals and takes.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { RoadId, Spot } from '../siege-field-army/rules.ts'
import { ORDERS, targetsOf, type GuardOrder, type OrderId } from '../siege-outer-guard/rules.ts'
import { OuterGuard } from '../siege-outer-guard/siege.ts'
import { AMBUSH as A, busiest, hides, springs, wayTo } from './rules.ts'

/** The guard knows its orders by name; this one is added to its list (`ORDERS`), so its tray and keys carry it like the rest. */
export const ID = 'ambush' as OrderId
export const ORDER: GuardOrder = { id: ID, name: 'Ambush', does: 'Hide, then strike', key: 'Digit0', said: 'Outer guard, off the road and out of sight!', now: 'lying in wait' }
export const SAID = {
  now: 'Now! Strike their flank!',
  back: 'The ambush is over. Outer guard, back to the wall!',
  late: 'Too late: they would be seen.',
} as const

type Unit = OuterGuard['units'][number]
/** What is used of the guard that is private there (the test says so if it changes). */
interface Inside {
  step(dt: number): void
  give(id: OrderId): string | null
  stand(front: number, across: number): void
  send(u: Unit, at: Spot, pace: number): void
  turnTo(id: OrderId): void
  tell(text: string): void
}

export class Ambush {
  readonly guard: OuterGuard
  readonly match: SiegeMatch
  road: RoadId = 'center'
  /** Seconds left of the strike (0: still hidden), of the surprise, and until they can hide again. */
  striking = 0
  surprise = 0
  wait = 0
  /** strikes made (for the checks) */
  sprung = 0
  private spots: Spot[] = []
  private readonly place = new Map<Unit, Spot>()
  private readonly from: Spot[] = []
  private readonly foes: Spot[] = []
  private readonly aims: number[] = []
  private readonly seen: { x: number; z: number; n: number }[] = []
  private readonly via: Spot = { x: 0, z: 0 }
  /** they have met: the surprise runs */
  private met = false
  private readonly effect = { damage: 1, taken: 1 }

  constructor(guard: OuterGuard) {
    this.guard = guard
    this.match = guard.match
    const { stances } = this.match
    const own = stances.squadEffect
    stances.squadEffect = (id) => {
      const e = own.call(stances, id)
      if (this.surprise <= 0 || !guard.units.some((u) => u.band.id === id)) return e
      this.effect.damage = e.damage * A.surprise.damage
      this.effect.taken = e.taken * A.surprise.taken
      return this.effect
    }
  }

  private get inside(): Inside {
    return this.guard as unknown as Inside
  }

  /** Why they cannot hide now; null: they can. */
  no(): string | null {
    if (this.wait > 0) return `They need ${Math.ceil(this.wait)} s before they can hide again.`
    this.look()
    return this.front() > FACE - A.before - A.early ? SAID.late : null
  }

  begin(): void {
    this.striking = this.surprise = 0
    this.spots.length = 0
    this.look()
    this.choose()
  }

  tick(dt: number): void {
    if (this.wait > 0) this.wait = Math.max(0, this.wait - dt)
    if (this.surprise > 0 && this.met) this.surprise = Math.max(0, this.surprise - dt)
    if (!this.striking) return
    if (this.guard.order !== ID) return this.stop()
    if ((this.striking -= dt) > 0) return
    this.stop()
    this.inside.turnTo('back')
    if (this.guard.left) this.inside.tell(SAID.back)
  }

  /** Four times a second, in place of the guard's own places. */
  stand(): void {
    this.look()
    if (!this.striking) {
      // (the attackers choose their road late: as long as there is time, the guard goes along)
      if (this.front() < FACE - A.before - A.early - 12) this.choose()
      if (springs(this.front(), this.near(), FACE)) this.spring()
    }
    if (this.striking && !this.met && this.near() < A.surprise.contact) this.meet()
    if (this.striking) this.strike()
    else this.hide()
  }

  private stop(): void {
    this.striking = this.surprise = 0
    this.wait = A.wait
    ORDER.now = 'lying in wait'
  }

  private spring(): void {
    this.sprung++
    this.striking = A.strike
    this.surprise = A.surprise.time
    this.met = false
    ORDER.now = 'striking their flank'
    this.inside.tell(SAID.now)
  }

  /** The first blows fall: whoever they come upon loses heart, and a squad that was shaken already runs. */
  private meet(): void {
    this.met = true
    const z = FACE - A.before
    for (const { q, proxy } of this.match.bands.values()) {
      if (q.side === 'attack' && Math.abs(proxy.z - z) < A.reach && this.nearest(proxy) < A.found) q.morale = Math.max(0, q.morale - A.surprise.shock)
    }
  }

  private look(): void {
    let n = 0
    for (const b of this.match.bands.values()) if (b.q.side === 'attack' && b.q.members.length) {
      const f = (this.seen[n++] ??= { x: 0, z: 0, n: 0 })
      f.x = b.proxy.x
      f.z = b.proxy.z
      f.n = b.q.members.length
    }
    this.seen.length = n
  }

  private front(): number {
    let z = -Infinity
    for (const f of this.seen) if (f.z > z) z = f.z
    return z
  }

  private near(): number {
    let best = Infinity
    for (const f of this.seen) best = Math.min(best, this.nearest(f))
    return best
  }

  /** From here to the nearest of the guard's squads (m). */
  private nearest(at: Spot): number {
    let best = Infinity
    for (const u of this.guard.units) if (u.band.q.members.length) {
      const dx = at.x - u.band.proxy.x
      const dz = at.z - u.band.proxy.z
      best = Math.min(best, dx * dx + dz * dz)
    }
    return Math.sqrt(best)
  }

  private choose(): void {
    const { field } = this.match.ground
    const road = busiest(this.seen, field.lanes)
    if (road === this.road && this.spots.length) return
    this.road = road
    this.spots = hides(field, road, this.guard.units.length, FACE)
    this.share()
  }

  /** Who hides where: in the order they stand across the field, so that nobody crosses the road to the far side for nothing. */
  private share(): void {
    this.place.clear()
    const units = this.guard.units.filter((u) => u.band.q.members.length).sort((a, b) => a.band.proxy.x - b.band.proxy.x)
    const spots = this.spots.slice(0, units.length).sort((a, b) => a.x - b.x || a.z - b.z)
    if (spots.length) units.forEach((u, i) => this.place.set(u, spots[Math.floor((i * spots.length) / units.length)]))
  }

  private hide(): void {
    for (const u of this.guard.units) {
      const at = u.band.q.members.length ? this.place.get(u) : undefined
      if (at) this.go(u, at, A.steal)
    }
  }

  private go(u: Unit, at: Spot, pace: number): void {
    this.inside.send(u, wayTo(this.match.ground.field, u.band.proxy, at, this.via), pace)
  }

  private strike(): void {
    const { from, foes, aims } = this
    from.length = foes.length = 0
    const z = FACE - A.before
    for (const f of this.seen) if (Math.abs(f.z - z) < A.reach) foes.push(f)
    for (const u of this.guard.units) if (u.band.q.members.length) from.push(u.band.proxy)
    targetsOf(from, foes, aims)
    let i = 0
    for (const u of this.guard.units) if (u.band.q.members.length) {
      const at = foes[aims[i++]]
      if (at) this.go(u, at, A.pace)
    }
  }
}

const mine = new WeakMap<OuterGuard, Ambush>()
export function ambushOf(g: OuterGuard): Ambush {
  let a = mine.get(g)
  if (!a) mine.set(g, (a = new Ambush(g)))
  return a
}

/** The order is there for every guard from now on, until `undo`. */
export function teach(): () => void {
  const proto = OuterGuard.prototype as unknown as Inside
  const { step, give, stand } = proto
  const list = ORDERS as GuardOrder[]
  if (![step, give, stand, proto.send, proto.turnTo, proto.tell].every((f) => typeof f === 'function')) throw new Error('siege-guard-ambush: the outer guard has changed')
  const steps = function (this: OuterGuard, dt: number): void {
    // (first the clock, so that the look of this very step knows what has begun or ended)
    if (dt > 0 && this.match.stage === 'outer') mine.get(this)?.tick(dt)
    step.call(this, dt)
  }
  const gives = function (this: OuterGuard, id: OrderId): string | null {
    if (id !== ID || this.shut || this.order === ID) return give.call(this, id)
    const a = ambushOf(this)
    const no = a.no()
    if (no) return no
    a.begin()
    return give.call(this, id)
  }
  const stands = function (this: OuterGuard, front: number, across: number): void {
    if (this.order === ID) ambushOf(this).stand()
    else stand.call(this, front, across)
  }
  list.push(ORDER)
  Object.assign(proto, { step: steps, give: gives, stand: stands })
  return () => {
    const at = list.indexOf(ORDER)
    if (at >= 0) list.splice(at, 1)
    if (proto.step === steps) proto.step = step
    if (proto.give === gives) proto.give = give
    if (proto.stand === stands) proto.stand = stand
  }
}
