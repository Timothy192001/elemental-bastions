// The player's own army before the walls in one base siege they defend (pure, on the siege's own clock by `joinSieges`).
// They are squads of the match like the garrison's: they strike and are struck, and the siege draws, counts and mourns
// them. The match has no rules for where they go; that, and the three orders for it, is all that is here.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { slotSpot } from '../../bases/siege/squads/formation.ts'
import { layOut } from '../../bases/siege/squads/squad.ts'
import { FIELD_ARMY as F, acrossAt, givesGround, placeOf, postsFor, roadAt, type Post, type RoadId, type Roads, type Spot } from '../siege-field-army/rules.ts'
import { HOME, LINES, restWord, type Line, type OrderId } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
interface Kit { role: 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'; tier: 1 | 2 | 3; levy: boolean }

/** What is used of the match that is private there (the test says so if it changes). */
interface Inside {
  join(side: 'defender', c: { id: string; order: 'hold'; men: Kit[] }, x: number, z: number, yaw: number): Band
  all: Record<'attacker' | 'defender', Kit[]>
}

/** Their squads' names start with this, and those of the squads the attackers bring along for them. */
export const PREFIX = 'home-'
export const RELIEF = 'storm-'
/** Facing the attackers. */
const YAW = Math.PI

/** One squad, shield first. Levies are nobody's loss when the siege is counted up. */
const levies = (): Kit[] => Array.from({ length: F.size }, (_, k): Kit => ({ role: k === 0 ? 'shieldbearer' : k < F.size - 1 ? 'vanguard' : 'ranged', tier: 1, levy: true }))

interface Unit {
  band: Band
  post: Post
  /** its own place, and the one it was last sent to */
  at: Spot
  to: Spot
  fallenBack: boolean
}

const ROADS: Readonly<Record<RoadId, string>> = { left: 'Left road', center: 'Center road', right: 'Right road' }

export interface Mark {
  place: string
  fighting: boolean
  goal: { kind: 'hold' | 'push'; x: number; z: number; yaw: number; there: boolean }
}

export class HomeArmy implements Followers {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly units: Unit[] = []
  order: OrderId = 'line'
  /** The announcer. */
  say: (text: string) => void = () => {}
  readonly said: Line[] = []
  private readonly roads: Roads
  private readonly inside: Inside
  private out = false
  private wait = 0
  private clock = 0
  /** seconds a countercharge still lasts, and until the next can be had */
  private charge = 0
  private rest = 0
  /** what stood before the countercharge, and stands again after it */
  private before: OrderId = 'line'

  constructor(m: SiegeMatch) {
    this.match = m
    this.roads = m.ground.field.lanes
    this.inside = m as unknown as Inside
    if (typeof this.inside.join !== 'function' || !this.inside.all?.defender || !this.inside.all.attacker) throw new Error('siege-home-army: the match takes nobody in')
    this.listen()
  }

  /** They march out with the siege's first step: until then other features still draw the garrison up behind the gate. */
  private marchOut(): void {
    this.out = true
    const { match: m, inside } = this
    for (const [i, post] of postsFor((m.o.wallLevel + m.o.turretLevel) / 2).entries()) {
      const at = placeOf(post, this.roads, FACE)
      const men = levies()
      inside.all.defender.push(...men)
      const band = inside.join.call(m, 'defender', { id: `${PREFIX}${i + 1}`, order: 'hold', men }, at.x, at.z, YAW)
      this.drawUp(band, at)
      // (a squad that breaks runs for the wall, and comes back from there)
      band.q.home = placeOf({ road: post.road, line: 'second' }, this.roads, FACE)
      const u: Unit = { band, post, at, to: { x: NaN, z: NaN }, fallenBack: false }
      this.units.push(u)
      this.send(u, at.x, at.z)
    }
    // the attackers are more for it: squads in reserve, who come up as the match brings up any other
    for (let i = 1; i <= Math.round(this.units.length * HOME.relief); i++) {
      const men = levies()
      inside.all.attacker.push(...men)
      m.waiting.push({ id: `${RELIEF}${i}`, order: 'hold', men })
    }
  }

  /** In line across the road at once, and not in the wedge a squad is made in. */
  private drawUp({ q }: Band, at: Spot): void {
    q.spread = 1
    layOut(q)
    q.members.forEach((s, i) => {
      slotSpot(at.x, at.z, q.hx, q.hz, q.slots[i], s)
      s.hp = s.maxHp *= F.health
      this.match.collide(s, s.radius, false)
    })
  }

  /**
   * The siege's own orders that concern them too. The squad cards and road buttons know only the garrison; a Sally is
   * for everybody; and the enemy's commander sees whom it has before it, on the road where they stand.
   */
  private listen(): void {
    const { match: m } = this
    const { send, recall, setStance, view } = m
    m.send = (id, lane, outside) => {
      const u = this.unit(id)
      if (!u) return send.call(m, id, lane, outside)
      if (m.stage !== 'outer') return 'The fight is inside the walls now.'
      u.post = { road: lane, line: 'first' }
      this.forward(u)
      return null
    }
    m.recall = (id) => {
      const u = this.unit(id)
      if (!u) return recall.call(m, id)
      u.post = { road: u.post.road, line: 'second' }
    }
    m.setStance = (stance) => {
      const no = setStance.call(m, stance)
      if (!no && stance === 'sally' && this.out) this.give('strike')
      return no
    }
    m.view = () => {
      const v = view.call(m)
      if (m.stage === 'outer') for (const g of v.guards) {
        const u = this.unit(g.id)
        if (!u) continue
        g.post = roadAt(u.band.proxy.x, u.band.proxy.z, this.roads)
        g.out = g.ready = true
      }
      return v
    }
  }

  /** What the squads' row and the rings on the ground say of one of them; null: it is none of these. */
  mark(id: string): Mark | null {
    const u = this.unit(id)
    if (!u) return null
    const { x, z } = u.to
    const strike = this.order === 'strike'
    const dx = u.band.proxy.x - x
    const dz = u.band.proxy.z - z
    return {
      place: strike ? 'Charge' : this.behind(u) ? 'Under guns' : ROADS[u.post.road],
      fighting: this.near(u) !== null,
      goal: { kind: strike ? 'push' : 'hold', x, z, yaw: YAW, there: dx * dx + dz * dz < HOME.there * HOME.there },
    }
  }

  private unit(id: string): Unit | undefined {
    return id.startsWith(PREFIX) ? this.units.find((u) => u.band.id === id) : undefined
  }

  get left(): number {
    let n = 0
    for (const u of this.units) n += u.band.q.members.length
    return n
  }

  /** Null: given; else why not. */
  give(id: OrderId): string | null {
    const { stage } = this.match
    if (stage === 'inner') return 'They are inside: every squad fights where it stands.'
    if (stage !== 'outer' || !this.out) return 'Not now.'
    if (!this.left) return 'Nobody of the field army is left.'
    if (id === this.order) return 'That is their order already.'
    if (id === 'strike') {
      if (this.rest > 0) return restWord(this.rest)
      if (!this.foremost()) return 'Nobody is there to charge.'
      this.before = this.order
      this.charge = HOME.strike.lasts
      this.rest = HOME.strike.lasts + HOME.strike.rest
    }
    this.order = id
    if (id === 'line') for (const u of this.units) this.forward(u)
    this.wait = 0
    return null
  }

  /** Up to its own place again, as long as it is fit for it. */
  private forward(u: Unit): void {
    if (u.band.q.members.length <= F.size * HOME.yields) return
    u.fallenBack = false
    u.at = placeOf(u.post, this.roads, FACE)
    this.wait = 0
  }

  step(dt: number): void {
    if (!(dt > 0)) return
    if (!this.out) this.marchOut()
    const { match: m, units } = this
    if (m.stage !== 'outer') return
    this.clock += dt
    this.rest = Math.max(0, this.rest - dt)
    if (this.charge > 0 && (this.charge -= dt) <= 0) this.turnBack()
    if ((this.wait -= dt) > 0) return
    this.wait = HOME.look
    const first = this.foremost()
    if (!first && this.order === 'strike') this.turnBack()
    if (this.order === 'strike' && first) this.strike(first)
    else {
      const front = first ? first.z : -Infinity
      const second = placeOf({ road: 'center', line: 'second' }, this.roads, FACE).z
      const road = first && front > second - F.shown ? roadAt(first.x, front, this.roads) : null
      let n = 0
      for (const u of units) if (u.band.q.members.length && this.behind(u)) n++
      let k = 0
      for (const u of units) {
        const { length } = u.band.q.members
        if (!length) continue
        if (!this.behind(u) && (length <= F.size * HOME.yields || givesGround(length, F.size, front, u.at.z))) u.fallenBack = true
        if (!this.behind(u) && this.idle(u, front)) u.fallenBack = true
        if (this.behind(u)) this.stand(u, road ?? u.post.road, road ? k++ - (n - 1) / 2 : 0)
        const foe = this.near(u)
        if (foe) this.send(u, foe.x, foe.z)
        else this.send(u, u.at.x, u.at.z)
      }
    }
    this.tell()
  }

  private turnBack(): void {
    this.charge = 0
    this.order = this.before
    this.wait = 0
  }

  /** All of them at one squad, side by side, but not into the attackers' camp. */
  private strike(foe: Spot): void {
    const camp = this.match.ground.field.camp.maxZ + HOME.strike.camp
    let n = 0
    for (const u of this.units) if (u.band.q.members.length) n++
    let k = 0
    for (const u of this.units) if (u.band.q.members.length) this.send(u, foe.x + (k++ - (n - 1) / 2) * HOME.abreast, Math.max(camp, foe.z))
  }

  /** The attackers' squad, or their hero, that is nearest to the wall. */
  private foremost(): Spot | null {
    let best: Spot | null = null
    for (const b of this.match.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!best || b.proxy.z > best.z)) best = b.proxy
    if (best) return best
    const h = this.match.leader('attacker')
    return h?.up ? h : null
  }

  /** Is it part of the second line by now? */
  private behind(u: Unit): boolean {
    return this.order === 'back' || u.fallenBack || u.post.line === 'second'
  }

  /** The attackers are close to the first line, and none of them is on this squad's road. */
  private idle(u: Unit, front: number): boolean {
    if (front < u.at.z - HOME.chosen) return false
    for (const b of this.match.bands.values()) {
      if (b.q.side === 'attack' && b.q.members.length && roadAt(b.proxy.x, b.proxy.z, this.roads) === u.post.road) return false
    }
    return true
  }

  /** Its place in the second line: on this road, so many squads to the side of its middle. */
  private stand(u: Unit, road: RoadId, side: number): void {
    const z = placeOf({ road, line: 'second' }, this.roads, FACE).z
    u.at.x = acrossAt(this.roads[road].line, z) + side * F.beside
    u.at.z = z
  }

  /** Whom this squad goes for: the nearest squad of the attackers or their hero, close by and not far from its place. */
  private near(u: Unit): Spot | null {
    const { proxy } = u.band
    const leash = HOME.leash[this.order === 'back' ? 'back' : 'line']
    let best: Spot | null = null
    let reach = HOME.notice * HOME.notice
    const look = (p: Spot): void => {
      const d = (p.x - proxy.x) * (p.x - proxy.x) + (p.z - proxy.z) * (p.z - proxy.z)
      if (d >= reach || (p.x - u.at.x) * (p.x - u.at.x) + (p.z - u.at.z) * (p.z - u.at.z) > leash * leash) return
      reach = d
      best = p
    }
    for (const b of this.match.bands.values()) if (b.q.side === 'attack' && b.q.members.length) look(b.proxy)
    const h = this.match.leader('attacker')
    if (h?.up) look(h)
    return best
  }

  private send(u: Unit, x: number, z: number): void {
    // (nobody is led through the wall, or up against it)
    const to = Math.min(z, FACE - F.foot / 2)
    const dx = u.to.x - x
    const dz = u.to.z - to
    if (dx * dx + dz * dz < HOME.same * HOME.same) return
    u.to.x = x
    u.to.z = to
    this.match.army.holdAt(u.band.q, x, to, { yaw: YAW, shape: 'line' })
  }

  /** The three things worth a word, each once. */
  private tell(): void {
    if (this.clock > 2.5) this.once('met')
    if (this.order === 'line' && this.units.every((u) => this.behind(u) || !u.band.q.members.length)) this.once('first')
    if (!this.left) this.once('lost')
  }

  private once(line: Line): void {
    if (this.said.includes(line)) return
    // (what is over already needs no word any more)
    if (line === 'first' && !this.left) return
    this.said.push(line)
    this.say(LINES[line])
  }

  info(): Record<string, unknown> {
    return {
      id: 'siege-home-army', order: this.order, rest: +this.rest.toFixed(1), left: this.left, of: this.units.length * F.size, said: [...this.said],
      squads: this.units.map((u) => ({ id: u.band.id, road: u.post.road, line: this.behind(u) ? 'second' : 'first', n: u.band.q.members.length, x: +u.band.proxy.x.toFixed(1), z: +u.band.proxy.z.toFixed(1) })),
    }
  }
}
