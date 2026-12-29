// The player's guard outside the wall in one siege they defend (pure, on the siege's own clock through `joinSieges`). They are
// squads of the match like any other of the defenders: they strike and are struck, and the siege draws, counts and mourns
// them. Where a squad goes is written as one of the siege's own stance orders, which the match carries out as it does those of
// the squads behind the wall: it turns on foes close by and goes back to its place.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { slotSpot } from '../../bases/siege/squads/formation.ts'
import { layOut } from '../../bases/siege/squads/squad.ts'
import { acrossAt, givesGround, placeOf, roadAt, type Post, type RoadId, type Roads, type Spot } from '../siege-field-army/rules.ts'
import { GUARD as G, clearOf, fitFor, footOf, guardPosts, orderOf, reliefFor, secondLine, targetsOf, type OrderId } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type StandingOrder = SiegeMatch['stances']['orders'] extends Map<string, infer O> ? O : never
interface Kit { role: 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'; tier: 1 | 2 | 3; levy: boolean }

/** What is used of the match that is private there (the test says so if it changes). */
interface Inside {
  join(side: 'defender', c: { id: string; order: 'hold'; men: Kit[] }, x: number, z: number, yaw: number): Band
  all: Record<'attacker' | 'defender', Kit[]>
}

/** Their squads' names start with this. */
export const PREFIX = 'guard-'
/** And the squads that come against them because of them. */
export const RELIEF = 'storm-'
/** Facing the attackers. */
const YAW = Math.PI

/** One squad, shield first. Levies are nobody's loss when the siege is counted up. */
const levies = (): Kit[] => Array.from({ length: G.size }, (_, k): Kit => ({ role: k === 0 ? 'shieldbearer' : k < G.size - 1 ? 'vanguard' : 'ranged', tier: 1, levy: true }))

interface Unit {
  band: Band
  post: Post
  /** written here, read by the match */
  order: StandingOrder
  /** the first line's squad has given ground: it is one of the second line from now on */
  fallenBack: boolean
}

export const LINES = {
  first: 'Your outer guard gives ground!',
  spent: 'Your outer guard has regrouped.',
  lost: 'Your outer guard has fallen. Man the wall!',
} as const

export class OuterGuard implements Followers {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly units: Unit[] = []
  order: OrderId = 'hold'
  /** Seconds left of a sortie, and until the next may be ordered. */
  charging = 0
  wait = 0
  /** The announcer. */
  say: (text: string) => void = () => {}
  readonly said: string[] = []
  private readonly roads: Roads
  private look = 0
  private home = true
  /** squads of the attackers' relief that have come up */
  private readonly came = new Set<string>()
  private readonly spots: Spot[] = []
  private readonly foes: Spot[] = []
  private readonly aims: number[] = []

  constructor(m: SiegeMatch) {
    this.match = m
    this.roads = m.ground.field.lanes
    const inside = m as unknown as Partial<Inside>
    if (typeof inside.join !== 'function' || !inside.all?.defender || !inside.all.attacker) throw new Error('siege-outer-guard: the match takes nobody in')
  }

  /**
   * They take the field, and the attackers bring more squads in reserve for it. Not in the constructor: whoever else sets up
   * this siege (the War Gate's tactics) places all defenders it finds, and these have places of their own.
   */
  post(): void {
    const { match: m } = this
    if (this.units.length) return
    const inside = m as unknown as Inside
    for (const [i, post] of guardPosts((m.o.wallLevel + m.o.turretLevel) / 2).entries()) {
      const at = placeOf(post, this.roads, FACE)
      const men = levies()
      inside.all.defender.push(...men)
      const band = inside.join('defender', { id: `${PREFIX}${i + 1}`, order: 'hold', men }, at.x, at.z, YAW)
      this.drawUp(band, at)
      // (a squad that breaks runs for the wall's foot, and comes back from there)
      band.q.home = footOf(post.road, 0, 1, this.roads, FACE)
      // ('march': on its way or in its place, with no bonus of a stance)
      const order: StandingOrder = { task: 'march', x: at.x, z: at.z, pace: 1, yaw: YAW, onWall: false, there: true, target: null }
      m.stances.orders.set(band.id, order)
      this.units.push({ band, post, order, fallenBack: false })
    }
    for (let i = 1; i <= reliefFor(this.units.length); i++) {
      const men = levies()
      inside.all.attacker.push(...men)
      m.waiting.push({ id: `${RELIEF}${i}`, order: 'hold', men })
    }
  }

  /** In line across the road from the first picture on, and not in the wedge a squad is made in. */
  private drawUp({ q }: Band, at: Spot): void {
    q.spread = 1
    layOut(q)
    q.members.forEach((s, i) => {
      slotSpot(at.x, at.z, q.hx, q.hz, q.slots[i], s)
      s.hp = s.maxHp *= G.health
      this.match.collide(s, s.radius, false)
    })
  }

  get left(): number {
    let n = 0
    for (const u of this.units) n += u.band.q.members.length
    return n
  }

  get total(): number {
    return this.units.length * G.size
  }

  /** Why nothing can be ordered at all; null: something can. */
  get shut(): string | null {
    const { stage } = this.match
    if (stage === 'inner') return 'They are inside: the outer guard fights with the rest.'
    if (stage !== 'outer') return 'Not now.'
    return this.left ? null : 'Your outer guard has fallen.'
  }

  /** Null: they do it; else why not. */
  give(id: OrderId): string | null {
    const no = this.shut
    if (no) return no
    if (id === this.order) return id === 'charge' ? 'They are out already.' : 'They are doing that already.'
    if (id === 'charge' && this.wait > 0) return `They need ${Math.ceil(this.wait)} s to form up again.`
    if (id === 'charge' && !this.inReach().length) return 'Nobody is in reach yet.'
    if (id === 'charge') this.charging = G.charge.time
    else if (this.order === 'charge') this.spend()
    this.turnTo(id)
    this.tell(orderOf(id).said)
    return null
  }

  private spend(): void {
    this.charging = 0
    this.wait = G.charge.wait
  }

  private turnTo(id: OrderId): void {
    this.order = id
    this.look = 0
    // forward again: whoever is fit for it, but nobody runs through the attackers to a place behind them
    if (id === 'hold') {
      const { front } = this.foremost()
      for (const u of this.units) u.fallenBack = givesGround(u.band.q.members.length, G.size, front, placeOf(u.post, this.roads, FACE).z) || !fitFor(u.band.q.members.length, G.size)
    }
  }

  step(dt: number): void {
    const { match: m } = this
    if (!(dt > 0)) return
    if (m.phase === 'breach_transition') return this.dismiss()
    if (m.stage === 'inner') return this.leave()
    if (m.stage !== 'outer' || !this.units.length) return
    if (this.order === 'charge' && (this.charging -= dt) <= 0) {
      this.spend()
      this.turnTo('hold')
      if (this.left) this.tell(LINES.spent)
    } else if (this.wait > 0) this.wait = Math.max(0, this.wait - dt)
    if ((this.look -= dt) > 0) return
    this.look = G.look
    this.greet()
    const { front, across } = this.foremost()
    if (this.order === 'charge') this.charge()
    else this.stand(front, across)
    for (const u of this.units) if (!u.band.q.members.length) m.stances.orders.delete(u.band.id)
    if (!this.left) this.once(LINES.lost)
  }

  /** The attackers' relief are levies too: no stronger man for man than the guard they came for. */
  private greet(): void {
    for (const b of this.match.bands.values()) {
      if (!b.id.startsWith(RELIEF) || this.came.has(b.id)) continue
      this.came.add(b.id)
      for (const s of b.q.members) {
        s.maxHp *= G.health
        s.hp = Math.min(s.hp, s.maxHp)
      }
    }
  }

  /** The foremost of the attackers, squads and hero alike. */
  private foremost(): { front: number; across: number } {
    const { match: m } = this
    let front = -Infinity
    let across = 0
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > front) {
      front = b.proxy.z
      across = b.proxy.x
    }
    const h = m.leader('attacker')
    if (h?.up && h.z > front) {
      front = h.z
      across = h.x
    }
    return { front, across }
  }

  private stand(front: number, across: number): void {
    const { units, roads } = this
    const back = this.order === 'back'
    const line = back ? FACE - G.foot.front : placeOf({ road: 'center', line: 'second' }, roads, FACE).z
    const road: RoadId | null = front > line - G.shown ? roadAt(across, front, roads) : null
    let n = 0
    for (const u of units) {
      const left = u.band.q.members.length
      if (!left) continue
      if (!back && u.post.line === 'first' && !u.fallenBack && givesGround(left, G.size, front, placeOf(u.post, roads, FACE).z)) {
        u.fallenBack = true
        this.once(LINES.first)
      }
      if (back || this.behind(u)) n++
    }
    let k = 0
    for (const u of units) {
      if (!u.band.q.members.length) continue
      // (while nobody is near, at the foot of their own road: two are at most on one)
      if (back) this.send(u, road ? this.open(footOf(road, k++, n, roads, FACE), road) : this.open(footOf(u.post.road, u.post.line === 'first' ? 0 : 1, 2, roads, FACE), u.post.road), G.back)
      else if (!this.behind(u)) this.send(u, placeOf(u.post, roads, FACE), 1)
      // (each on its own road until it is seen which one they take)
      else this.send(u, this.open(road ? secondLine(road, k++, n, roads, FACE) : secondLine(u.post.road, 0, 1, roads, FACE), road ?? u.post.road), 1)
    }
  }

  /** A place with a rock on it is none: a little nearer to the middle of the road there is room. */
  private open(at: Spot, road: RoadId): Spot {
    return clearOf(this.match.ground.field, at, acrossAt(this.roads[road].line, at.z))
  }

  private behind(u: Unit): boolean {
    return u.fallenBack || u.post.line === 'second'
  }

  /** The attackers a sortie may go for. */
  private inReach(): readonly Spot[] {
    const { foes } = this
    foes.length = 0
    for (const b of this.match.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > FACE - G.charge.reach) foes.push(b.proxy)
    return foes
  }

  private charge(): void {
    const { spots, aims } = this
    const foes = this.inReach()
    spots.length = 0
    for (const u of this.units) if (u.band.q.members.length) spots.push(u.band.proxy)
    targetsOf(spots, foes, aims)
    let i = 0
    for (const u of this.units) {
      if (!u.band.q.members.length) continue
      const at = foes[aims[i++]]
      // (nobody in reach any more: they come up to the first line and wait there)
      if (at) this.send(u, at, G.charge.pace)
      else this.send(u, placeOf({ road: u.post.road, line: 'first' }, this.roads, FACE), G.charge.pace)
    }
  }

  private send({ band, order: o }: Unit, at: Spot, pace: number): void {
    // (nobody is led through the wall, or up against it)
    const z = Math.min(at.z, FACE - G.foot.back / 2)
    o.pace = pace
    o.there = (band.proxy.x - o.x) ** 2 + (band.proxy.z - o.z) ** 2 < G.there * G.there
    if ((o.x - at.x) ** 2 + (o.z - z) ** 2 < G.same * G.same) return
    o.x = at.x
    o.z = z
  }

  /** The wall is down. Whoever the attackers brought for the guard alone, and never needed, does not come in on top. */
  private dismiss(): void {
    const { waiting } = this.match
    for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i].id.startsWith(RELIEF)) waiting.splice(i, 1)
  }

  /** The fight is inside: whoever is left fights there with the garrison, but is not counted as one of its soldiers. */
  private leave(): void {
    if (!this.home) return
    this.home = false
    const { garrison } = this.match
    for (const u of this.units) for (const k of u.band.bodies.values()) {
      const i = garrison.indexOf(k)
      if (i >= 0) garrison.splice(i, 1)
    }
  }

  private tell(text: string): void {
    this.said.push(text)
    this.say(text)
  }

  private once(text: string): void {
    if (!this.said.includes(text)) this.tell(text)
  }

  info(): Record<string, unknown> {
    return {
      id: 'siege-outer-guard', left: this.left, of: this.total, order: this.order, charging: +this.charging.toFixed(1), wait: +this.wait.toFixed(1), said: [...this.said],
      squads: this.units.map((u) => ({ id: u.band.id, n: u.band.q.members.length, x: +u.band.proxy.x.toFixed(1), z: +u.band.proxy.z.toFixed(1), toX: +u.order.x.toFixed(1), toZ: +u.order.z.toFixed(1) })),
    }
  }
}
