import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { MATCH } from '../../bases/integration/stage3/match.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { clamp, inside, laneAt, roads, roadX, survey, type Bay, type Post } from './ground.ts'
import { Ranks } from './ranks.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
interface Party { lane: string | null; action: string | null; request: CommandRequest | null }
export interface Orders { find(id: string): Party | undefined }
interface Command {
  lead(b: Band): void
  guide(b: Band): void
}

// A destination belongs to one squad for the entire battle. The host still
// owns steering, collision, losses, rout, recovery and the actual attacks.
class Unit {
  band!: Band
  lane = 0
  post = 0
  action = 'advance'
  readonly route = [{ x: 0, z: 0 }]
  readonly home = { x: 0, z: 0 }
  readonly hold = { x: 0, z: 0 }
  request: CommandRequest | null = null
  file = 0
  power = 0
  counter = 0
  recover = 0
  retreat = false
  anchor: Post | null = null
  native = false
  watch = false
  patrol = false
  charge = false
}

function nearest(posts: Post[], z: number): number {
  let j = 0
  for (let i = 1; i < posts.length; i++) if (Math.abs(posts[i].z - z) < Math.abs(posts[j].z - z)) j = i
  return j
}

const taken = ['Center secured', 'Left secured', 'Right secured']
const reply = ['Counterattack in the center!', 'Counterattack on the left!', 'Counterattack on the right!']

export class Lane {
  posts: Post[]
  held = 0
  front: number
  foe: number
  /** the nearest to the attackers' camp that defenders have come on this road */
  reach = Infinity
  squads = 0
  attack = 0
  defense = 0
  lead: Unit | null = null
  guard: Unit | null = null
  pause = 0
  captured = 0
  lost = 0
  constructor(posts: Post[]) {
    this.posts = posts
    this.front = posts[0].z
    this.foe = posts[1].z
  }
}

export class Lines implements Followers {
  readonly match: SiegeMatch
  readonly lanes: Lane[] = []
  readonly ranks: Ranks
  readonly figures: Ranks['figures']
  private readonly units: Unit[] = []
  private readonly byId = new Map<string, Unit>()
  private readonly undo: (() => void)[] = []
  private orders?: Orders
  private tick = 0
  private started = false
  private quiet = 5
  private active = true
  say?: (text: string) => void

  constructor(m: SiegeMatch, followers: readonly Followers[], cuts: readonly Bay[], tier: string, orders?: Orders) {
    this.match = m
    this.orders = orders
    const field = m.ground.field
    for (let j = 0; j < 3; j++) this.lanes.push(new Lane(survey(m, j, cuts)))
    let slot = 0
    for (const b of m.bands.values()) {
      const attack = b.q.side === 'attack'
      if (!attack && !b.id.startsWith('field-') && !b.id.startsWith('outwatch-')) continue
      const u = new Unit()
      u.band = b
      u.lane = attack ? slot === 0 ? 2 : slot === 3 ? 1 : 0 : laneAt(field, b.proxy.x, b.proxy.z)
      if (attack) slot++
      const posts = this.lanes[u.lane].posts
      u.post = attack ? 0 : nearest(posts, b.proxy.z)
      u.watch = b.id.startsWith('outwatch-wing')
      u.patrol = b.id === 'outwatch-scouts'
      // The scouts screen the line. One bow team occupies the nearer
      // firing bay while the other covers the far mouth from the road.
      if (u.patrol || u.watch) u.post = nearest(posts, field.lanes.center.line[1].z)
      if (b.id.startsWith('field-') && u.post > 1 && posts[u.post - 1].bay &&
        posts[u.post].z - posts[u.post - 1].z < 12) u.post--
      u.hold.x = b.proxy.x
      u.hold.z = b.proxy.z
      this.units.push(u)
      this.byId.set(b.id, u)
    }
    // All reinforcements are known at muster, including the relief levies.
    for (const c of m.waiting) {
      const u = new Unit()
      this.byId.set(c.id, u)
    }
    this.ranks = new Ranks(m, this.lanes, tier)
    this.figures = this.ranks.figures
    this.install(followers)
  }

  private install(followers: readonly Followers[]): void {
    const m = this.match
    const cmd = m as unknown as Command
    const lead = cmd.lead, guide = cmd.guide
    const direct = cmd.lead = b => {
      const u = this.byId.get(b.id)
      if (!this.active || !this.started || !u?.band || u.native || b.march.up || b.channel || m.stage !== 'outer') {
        lead.call(m, b)
      } else this.move(u)
    }
    const defend = cmd.guide = b => {
      const u = this.byId.get(b.id)
      if (!this.active || !this.started || !u || m.stage !== 'outer') guide.call(m, b)
      else this.move(u)
    }
    this.undo.push(() => {
      if (cmd.lead === direct) cmd.lead = lead
      if (cmd.guide === defend) cmd.guide = guide
    })

    // These two optional followers write competing destinations after the
    // match tick. Keep their muster, figures and roll calls. Only retire the
    // old patrols on this instance, never the wall commander's reserves.
    for (const f of followers) {
      const patrol = f as Followers & { units?: { band?: Band }[]; posts?: { band?: Band }[] }
      if (!patrol.units?.[0]?.band?.id.startsWith('field-') && !patrol.posts?.[0]?.band?.id.startsWith('outwatch-')) continue
      const step = f.step
      const owned = Object.hasOwn(f, 'step')
      const wait = f.step = (dt: number) => {
        if (!this.active || m.stage !== 'outer') step.call(f, dt)
      }
      this.undo.push(() => {
        if (f.step !== wait) return
        if (owned) f.step = step
        else Reflect.deleteProperty(f, 'step')
      })
    }
    const army = m.army, hit = army.hit
    const shield = army.hit = (id, blow) => {
      const s = this.active && m.stage === 'outer' ? army.soldier(id) : null
      if (!s || Math.abs(blow.fromZ - s.z) < 3) return hit.call(army, id, blow)
      const posts = this.lanes[laneAt(m.ground.field, s.x, s.z)].posts
      for (let i = 1; i < posts.length - 1; i++) {
        const p = posts[i]
        if (!inside(p, s.x, s.z)) continue
        const side = army.squadOf(s)?.side
        if ((side === 'attack') !== (blow.fromZ > s.z)) break
        const damage = blow.damage, knock = blow.knock
        try {
          blow.damage *= p.bay ? 0.72 : 0.87
          blow.knock *= 0.65
          return hit.call(army, id, blow)
        } finally {
          blow.damage = damage
          blow.knock = knock
        }
      }
      return hit.call(army, id, blow)
    }
    this.undo.push(() => { if (army.hit === shield) army.hit = hit })
    this.ranks.guide(followers)
  }

  private move(u: Unit): void {
    const b = u.band, q = b.q
    b.goal = null
    b.chasing = false
    q.speed = MATCH.speed * (u.charge ? 1.09 : 1)
    q.shape = 'line'
    if (q.route !== u.route) {
      q.route = u.route
      q.arrived = false
      q.leg = q.broken ? -1 : 0
    }
    q.home = u.home
    const p = u.anchor
    if (!p?.bay || q.spread < 0.99 || q.broken) return
    // Keep both ends inside the firing step. Align with the actual bank.
    const gap = Math.min(1.28, p.width / Math.max(1, q.slots.length - 1))
    q.reach = gap * Math.ceil(q.slots.length / 2)
    for (let i = 0; i < q.slots.length; i++) {
      q.slots[i].right = Math.ceil(i / 2) * (i % 2 ? gap : -gap)
      q.slots[i].back = 0
    }
  }

  private send(u: Unit, x: number, z: number, p: Post | null = null): void {
    const q = u.band.q, g = u.route[0]
    if (u.anchor?.bay && u.anchor !== p) q.laidSpread = -1
    u.anchor = p
    q.endYaw = (q.side === 'attack' ? 0 : Math.PI) + (p?.yaw ?? 0)
    if (p?.bay && q.members.length % 2 === 0) {
      const offset = Math.min(1.28, p.width / (q.members.length - 1)) * 0.5
      x -= Math.cos(q.endYaw) * offset
      z += Math.sin(q.endYaw) * offset
    }
    if (Math.abs(g.x - x) + Math.abs(g.z - z) < 0.32) return
    g.x = x
    g.z = z
    if (!q.broken) q.arrived = false
  }

  private enlist(): void {
    const m = this.match
    for (let i = 0; i < m.scene.squads.length; i++) {
      const id = m.scene.squads[i].id
      const u = this.byId.get(id)
      if (!u || u.band) continue
      const b = m.bands.get(id)
      if (!b) continue
      u.band = b
      u.lane = laneAt(m.ground.field, b.proxy.x, b.proxy.z)
      this.units.push(u)
    }
  }

  private read(u: Unit): void {
    const b = u.band, m = this.match, field = m.ground.field
    const request = m['told'].get(b.id)
    const order = m.commander.orders.get(b.id)
    const party = this.orders?.find(b.id)
    const action = party?.request === request ? party?.action : null
    const command = request?.command
    if (request && u.request !== request) {
      u.request = request
      u.recover = 0
      u.retreat = false
      const plan = m.commander.plans.get(b.id)
      const target = plan?.target?.id
      const road = party?.request === request ? party.lane : null
      if (road || target) {
        u.lane = road ? road === 'left' ? 1 : road === 'right' ? 2 : 0
          : target === field.lanes.left.goal ? 1 : target === field.lanes.right.goal ? 2 : 0
      }
      if (command === 'regroup' && !action && request.squads && plan && Math.abs(plan.end.z - field.lanes.center.line[1].z) < 8) {
        // A plan can muster a detachment at the fork before its flank order.
        u.lane = laneAt(field, plan.end.x, plan.end.z)
        u.hold.x = plan.end.x
        u.hold.z = plan.end.z
      } else if (command === 'regroup' && action !== 'center') {
        const posts = this.lanes[u.lane].posts
        const p = posts[nearest(posts, b.proxy.z)]
        const near = Math.abs(p.z - b.proxy.z) < 8
        u.hold.x = near ? p.x : b.proxy.x
        u.hold.z = near ? p.z : b.proxy.z
      }
    }
    u.action = action ?? command ?? 'advance'
    u.charge = action === 'charge' || command === 'scatter' || command === 'attack-wall'
    u.native = command === 'shield-march' || command === 'focus-turrets' ||
      order?.task === 'attack' || !!b.channel || b.march.up
  }

  private count(): void {
    const m = this.match, field = m.ground.field
    for (let j = 0; j < 3; j++) {
      const l = this.lanes[j]
      l.lead = l.guard = null
      l.attack = l.defense = l.squads = 0
    }
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i], b = u.band, q = b.q
      if (!q.members.length) continue
      const attack = q.side === 'attack'
      if (attack) this.read(u)
      const l = this.lanes[u.lane]
      if (attack) u.file = l.squads++
      let strength = 0
      for (let k = 0; k < q.members.length; k++) strength += q.members[k].hp / 100
      u.power = q.broken ? 0 : strength * (0.45 + 0.55 * q.morale)
      if (attack) {
        if (Math.abs(b.proxy.x - roadX(field, u.lane, b.proxy.z)) > 18) continue
        // Keep a routed squad in sight for pursuit only if nobody still
        // fighting on this road can lead the line.
        const lead = l.lead?.band
        if (!lead || (lead.q.broken === q.broken ? b.proxy.z > lead.proxy.z : !q.broken)) l.lead = u
      } else if (!q.broken && (!l.guard || b.proxy.z < l.guard.band.proxy.z)) l.guard = u
    }
    for (let j = 0; j < 3; j++) {
      const l = this.lanes[j]
      l.front = l.lead?.band.proxy.z ?? l.posts[0].z
      l.foe = l.guard?.band.proxy.z ?? field.wall.faceZ
      if (l.foe < l.reach) l.reach = l.foe
    }
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i], b = u.band
      if (!b.q.members.length) continue
      const l = this.lanes[u.lane]
      if (b.q.side === 'attack') {
        if (l.front - b.proxy.z < 14 && Math.abs(b.proxy.x - roadX(field, u.lane, b.proxy.z)) < 18) l.attack += u.power
      } else if (b.proxy.z - l.foe < 14) l.defense += u.power
    }
    const h = m.hero
    if (h?.up) {
      const l = this.lanes[laneAt(field, h.x, h.z)]
      if (Math.abs(h.z - l.front) < 12) l.attack += 2.5
    }
  }

  private ground(j: number, dt: number): void {
    const l = this.lanes[j], posts = l.posts
    l.pause -= dt
    const next = posts[l.held + 1]
    if (next && l.lead && !l.lead.band.q.broken && l.attack > 0 && l.front >= next.z - 1.8 && l.foe > next.z + 4) {
      l.held++
      l.captured++
      l.pause = 1.4
      // The first bay is the attackers' own trench. Walking into ground
      // no defender has ever held is not a success to call out.
      if (this.quiet <= 0 && l.held < posts.length - 1 && l.reach <= next.z + 4) {
        this.say?.(taken[j])
        this.quiet = 9
      }
    } else if (l.held && l.guard && l.foe <= posts[l.held].z + 1.8 && l.front < posts[l.held].z - 4) {
      l.held--
      l.lost++
      l.pause = 0
      if (this.quiet <= 0) {
        this.say?.(reply[j])
        this.quiet = 8
      }
    }
  }

  private direct(u: Unit, dt: number): void {
    const b = u.band, q = b.q, l = this.lanes[u.lane], posts = l.posts
    const x = b.proxy.x, z = b.proxy.z, attack = q.side === 'attack'
    const field = this.match.ground.field
    const last = posts.length - 1
    if (!q.broken && !u.retreat) {
      let k = nearest(posts, z)
      if (attack && posts[k].z > z - 5) k--
      if (!attack && posts[k].z < z + 5) k++
      const p = posts[clamp(k, 0, last)]
      u.home.x = p.x
      u.home.z = p.z
    }
    if (q.broken) {
      u.retreat = true
      u.recover = 2
      return
    }
    if (u.native) return
    if (u.retreat) {
      if (Math.abs(z - u.home.z) < 3 || (u.recover -= dt) <= 0) u.retreat = false
      else return this.send(u, u.home.x, u.home.z)
    }
    if (!attack) {
      u.counter -= dt
      if (l.front > posts[u.post].z + 9 && u.post < last) u.post++
      else if (l.guard === u && u.post > 1 && l.front < posts[u.post - 1].z - 4 &&
        z < posts[u.post - 1].z + 3 && u.counter > 0) u.post--
      const p = posts[u.post]
      const h = this.match.hero
      const hero = h?.up && Math.abs(h.x - x) < 9 && Math.abs(h.z - z) < 10 ? h : null
      const foe = hero ?? l.lead?.band.proxy
      const weak = l.defense > l.attack * 1.18 || l.lead?.band.q.broken
      if (l.guard === u && weak && l.lead && l.front > posts[0].z + 12 && z - l.front < 22 && u.counter < -3) {
        u.counter = 6
        if (this.quiet <= 0) {
          this.say?.(reply[u.lane])
          this.quiet = 8
        }
      }
      const ranged = u.watch
      if (u.patrol && l.front < p.z - 16 && u.counter <= 0) return this.send(u, u.hold.x, u.hold.z)
      if (u.patrol && l.front < p.z - 5 && foe) return this.send(u, foe.x, foe.z + 1)
      if (foe && !ranged && (u.counter > 0 || (Math.abs(foe.z - p.z) < 5 && Math.abs(foe.x - p.x) < 9))) {
        const to = Math.max(p.z - 17, foe.z + 1.1)
        return this.send(u, foe.x, Math.min(to, p.z + 7))
      }
      if (ranged && (!p.bay || Math.abs(u.hold.x - p.x) > 10)) return this.send(u, u.hold.x, Math.max(u.hold.z, p.z + 3))
      if (p.bay && b.id === 'outwatch-wall') return this.send(u, roadX(field, u.lane, p.z), p.z)
      if (u.patrol) return this.send(u, roadX(field, u.lane, p.z - 3), p.z - 3)
      return this.send(u, p.x, p.z, p)
    }

    const o = this.match.commander.orders.get(b.id)
    const rally = u.action === 'rally' || u.action === 'follow-hero'
    if (rally && o) {
      const h = this.match.hero
      if (h?.up && Math.abs(h.z - z) < 7 && Math.abs(h.x - x) < 8 && q.calmT > 1.5) q.calmT = Math.max(q.calmT, 3)
      return this.send(u, o.x, o.z)
    }
    if (u.action === 'hold' || u.action === 'regroup') {
      const p = posts[nearest(posts, u.hold.z)]
      if (u.hold.z === p.z && u.file) return this.send(u, roadX(field, u.lane, p.z), p.z - 2.7 * u.file)
      return this.send(u, u.hold.x, u.hold.z, u.hold.z === p.z ? p : null)
    }
    // Follow the commander's road links across ridges and into the breach.
    // Close the last metres to the enemy's actual line, including a bay
    // outside the roadway, before returning to the planned route.
    const target = l.guard?.band.proxy
    const contact = target && Math.abs(target.x - x) < 15 && Math.abs(target.z - z) < 13
    if (contact && l.attack < l.defense * 0.66 && !u.charge && z > posts[0].z + 10) {
      u.retreat = true
      u.recover = 5
      return this.send(u, u.home.x, u.home.z)
    }
    if (contact && (u.charge || l.attack >= l.defense * 0.86 || target.z < z + 5)) {
      return this.send(u, target.x, target.z - 1.05)
    }
    if (u.request && o) return this.send(u, o.x, o.z)
    const next = posts[Math.min(l.held + 1, last - 1)]
    const stand = posts[Math.min(l.held, last - 1)]
    const p = l.pause > 0 || (contact && l.attack < l.defense) ? stand : next
    if (Math.abs(x - roadX(field, u.lane, z)) > 14 && z < posts[0].z + 6) {
      return this.send(u, posts[0].x, posts[0].z)
    }
    if (p.z - z > 13) {
      const ahead = z + 10
      return this.send(u, roadX(field, u.lane, ahead), ahead)
    }
    if (u.file) return this.send(u, roadX(field, u.lane, p.z), p.z - 2.7 * u.file)
    this.send(u, p.x, p.z, p)
  }

  step(dt: number): void {
    if (!this.active || !(dt > 0)) return
    const m = this.match
    if (m.stage !== 'outer' || m.result) {
      if (m.phase !== 'intro_cutscene') this.figures.length = 0
      return
    }
    this.quiet -= dt
    this.tick -= dt
    if (this.tick <= 0) {
      const elapsed = 0.16 - this.tick
      this.tick = 0.16
      this.enlist()
      this.count()
      this.started = true
      for (let j = 0; j < 3; j++) this.ground(j, elapsed)
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i]
        if (u.band.q.members.length) this.direct(u, elapsed)
      }
    }
    this.ranks.step(dt)
  }

  info() {
    return { id: 'siege-bf-battle-line-ai', ranks: this.figures.length,
      lanes: this.lanes.map((l, j) => ({ road: roads[j], front: l.front, enemy: l.foe, held: l.held,
        taken: l.captured, lost: l.lost, posts: l.posts, attack: l.attack, defense: l.defense })) }
  }

  dispose(): void {
    this.active = false
    this.ranks.dispose()
    this.figures.length = 0
    while (this.undo.length) this.undo.pop()!()
  }
}
