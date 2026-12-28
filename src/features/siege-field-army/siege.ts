// The base's army outside its walls in one siege the player attacks (pure, on the siege's own clock through `joinSieges`).
// They are squads of the match like any other of the defenders: they strike and are struck, by soldiers and by the hero, and
// the siege draws, counts and mourns them. What the match has no rules for is where they go, and that is all that is here.
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { slotSpot } from '../../bases/siege/squads/formation.ts'
import { layOut } from '../../bases/siege/squads/squad.ts'
import { FIELD_ARMY as F, acrossAt, givesGround, placeOf, postsFor, roadAt, type Post, type RoadId, type Roads, type Spot } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
interface Kit { role: 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'; tier: 1 | 2 | 3; levy: boolean }

/** What is used of the match that is private there (the test says so if it changes). */
interface Inside {
  join(side: 'defender', c: { id: string; order: 'hold'; men: Kit[] }, x: number, z: number, yaw: number): Band
  all: Record<'attacker' | 'defender', Kit[]>
}

/** Their squads' names start with this. */
export const PREFIX = 'field-'
/** And the squads that march with the player because of them. */
export const RELIEF = 'relief-'
/** Facing the attackers. */
const YAW = Math.PI

/** One squad of them, shield first. Levies are nobody's loss when the siege is counted up. */
const levies = (): Kit[] => Array.from({ length: F.size }, (_, k): Kit => ({ role: k === 0 ? 'shieldbearer' : k < F.size - 1 ? 'vanguard' : 'ranged', tier: 1, levy: true }))

interface Unit {
  band: Band
  post: Post
  /** its own place, and the one it was last sent to */
  at: Spot
  to: Spot
  fallenBack: boolean
}

export const LINES = {
  met: 'Their army holds the field. Break it before the wall!',
  first: 'Their first line gives way!',
  won: 'The field is yours. On to the wall!',
} as const
export type Line = keyof typeof LINES

export class FieldArmy implements Followers {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly units: Unit[] = []
  /** The announcer. */
  say: (text: string) => void = () => {}
  readonly said: Line[] = []
  private readonly roads: Roads
  private wait = 0
  private clock = 0

  constructor(m: SiegeMatch) {
    this.match = m
    this.roads = m.ground.field.lanes
    const inside = m as unknown as Partial<Inside>
    if (typeof inside.join !== 'function' || !inside.all?.defender || !inside.all.attacker) throw new Error('siege-field-army: the match takes nobody in')
    for (const [i, post] of postsFor((m.o.wallLevel + m.o.turretLevel) / 2).entries()) {
      const at = placeOf(post, this.roads, FACE)
      const men = levies()
      inside.all.defender.push(...men)
      const band = inside.join.call(m, 'defender', { id: `${PREFIX}${i + 1}`, order: 'hold', men }, at.x, at.z, YAW)
      this.drawUp(band, at)
      // (a squad that breaks runs for the second line, and comes back from there)
      band.q.home = placeOf({ road: post.road, line: 'second' }, this.roads, FACE)
      const u: Unit = { band, post, at, to: { x: NaN, z: NaN }, fallenBack: false }
      this.units.push(u)
      this.send(u, at.x, at.z)
    }
    // the player's own army is the larger for it: squads in reserve, who come up as the match brings up any other
    for (let i = 1; i <= Math.round(this.units.length * F.relief); i++) {
      const men = levies()
      inside.all.attacker.push(...men)
      m.waiting.push({ id: `${RELIEF}${i}`, order: 'hold', men })
    }
    this.hide()
  }

  /** In line across the road from the first picture on, and not in the wedge a squad is made in. */
  private drawUp({ q }: Band, at: Spot): void {
    q.spread = 1
    layOut(q)
    q.members.forEach((s, i) => {
      slotSpot(at.x, at.z, q.hx, q.hz, q.slots[i], s)
      s.hp = s.maxHp *= F.health
      this.match.collide(s, s.radius, false)
    })
  }

  /** The base's commander reckons with the squads it can send about. These it cannot, so it does not see them. */
  private hide(): void {
    const { match: m } = this
    const { view } = m
    m.view = () => {
      const v = view.call(m)
      v.guards = v.guards.filter((g) => !g.id.startsWith(PREFIX))
      return v
    }
  }

  get left(): number {
    let n = 0
    for (const u of this.units) n += u.band.q.members.length
    return n
  }

  step(dt: number): void {
    const { match: m, units } = this
    if (m.stage !== 'outer' || !(dt > 0)) return
    this.clock += dt
    if ((this.wait -= dt) > 0) return
    this.wait = F.look

    // the foremost of the attackers, squads and hero alike
    let front = -Infinity
    let across = 0
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > front) {
      front = b.proxy.z
      across = b.proxy.x
    }
    const h = m.hero
    if (h?.up && h.z > front) {
      front = h.z
      across = h.x
    }
    const second = placeOf({ road: 'center', line: 'second' }, this.roads, FACE).z
    const road = front > second - F.shown ? roadAt(across, front, this.roads) : null
    let n = 0
    for (const u of units) if (u.band.q.members.length && this.behind(u)) n++
    let k = 0
    for (const u of units) {
      if (!u.band.q.members.length) continue
      if (!this.behind(u) && givesGround(u.band.q.members.length, F.size, front, u.at.z)) u.fallenBack = true
      if (this.behind(u)) this.stand(u, road ?? u.post.road, road ? k++ - (n - 1) / 2 : 0)
      const foe = this.near(u)
      if (foe) this.send(u, foe.x, foe.z)
      else this.send(u, u.at.x, u.at.z)
    }
    this.tell()
  }

  /** Is it part of the second line by now? */
  private behind(u: Unit): boolean {
    return u.fallenBack || u.post.line === 'second'
  }

  /** Its place in the second line: on this road, so many squads to the side of its middle. */
  private stand(u: Unit, road: RoadId, side: number): void {
    const z = placeOf({ road, line: 'second' }, this.roads, FACE).z
    u.at = { x: acrossAt(this.roads[road].line, z) + side * F.beside, z }
  }

  /** Whom this squad goes for: the nearest squad of the attackers or their hero, close by and not far from its place. */
  private near(u: Unit): Spot | null {
    const { match: m } = this
    const { proxy } = u.band
    let best: Spot | null = null
    let reach = F.notice ** 2
    const look = (p: Spot): void => {
      const d = (p.x - proxy.x) ** 2 + (p.z - proxy.z) ** 2
      if (d >= reach || (p.x - u.at.x) ** 2 + (p.z - u.at.z) ** 2 > F.leash ** 2) return
      reach = d
      best = p
    }
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) look(b.proxy)
    if (m.hero?.up) look(m.hero)
    return best
  }

  private send(u: Unit, x: number, z: number): void {
    // (nobody is led through the wall, or up against it)
    const to = Math.min(z, FACE - F.foot / 2)
    if (Math.hypot(u.to.x - x, u.to.z - to) < F.same) return
    u.to = { x, z: to }
    this.match.army.holdAt(u.band.q, x, to, { yaw: YAW, shape: 'line' })
  }

  /** The three things worth a word, each once. */
  private tell(): void {
    if (this.clock > 2.5) this.once('met')
    if (this.units.every((u) => this.behind(u) || !u.band.q.members.length)) this.once('first')
    if (!this.left) this.once('won')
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
      id: 'siege-field-army', left: this.left, of: this.units.length * F.size, said: [...this.said],
      squads: this.units.map((u) => ({ id: u.band.id, line: this.behind(u) ? 'second' : 'first', n: u.band.q.members.length, x: +u.band.proxy.x.toFixed(1), z: +u.band.proxy.z.toFixed(1) })),
    }
  }
}
