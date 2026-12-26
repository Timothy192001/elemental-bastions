// The garrison of one raid under the two orders: gives them through the raid's own walls, then steers what they leave open
// (the wait behind the gate, the line in the field, the gate for men on their way in, crews that have fallen).
import { GARRISON, muzzleOf, type OrderPlan, type Post, type Soldier, type WallCannon } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import {
  ARMY, ORDER_OF, bears, gunnerPost, holdPlan, keptCannon, phaseOf, stanceOf, stepLine, type Facts, type Line, type Phase, type Stance,
} from './rules.ts'
import { leaveByGate } from './raid-watch.ts'

export interface Spot {
  x: number
  y: number
  z: number
}

export interface Shot {
  from: Spot
  /** unit vector out of the barrel */
  dir: Spot
  mine: boolean
}

/** s between two looks at the crews, and m from which the player walks over to their cannon */
const MEND = 1.5
export const WALK = 18

export class Army {
  stance: Stance | null = null
  phase: Phase | null = null
  /** cannons that fired since the last update */
  readonly shots: Shot[] = []
  /** the cannon kept for the player */
  kept: WallCannon | null = null
  readonly raid: CityDefense
  /** where the player is; set each frame */
  player: Spot | null = null
  private known: OrderPlan | null = null
  private field: { post: Post; x: number; z: number }[] = []
  /** spears that mend behind the gate, and the post each goes back to */
  private readonly resting = new Map<number, Post>()
  private readonly line: Line = { ahead: ARMY.form, aside: 0 }
  /** what each cannon's count was, in the order of the wall's list */
  private readonly since: Float64Array
  /** the cannons that reach the road, the nearest to the gate first: they are built in, so this is asked once */
  private readonly road: readonly WallCannon[]
  private readonly wanted: WallCannon[] = []
  /** who is outside now */
  private readonly afield: Soldier[] = []
  private readonly mark: Spot = { x: 0, y: 0, z: 0 }
  private free = false
  private recalled = 0
  private mending = 0
  private readonly last: Facts = { free: false, men: 0, out: 0, nearest: Infinity, guns: 0, crewed: 0, foes: 0 }

  constructor(raid: CityDefense) {
    this.raid = raid
    const { list } = raid.walls.cannons
    this.since = Float64Array.from(list, (c) => c.since)
    this.road = list.filter((c) => bears(c, this.gate)).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))
    this.adopt()
  }

  get facts(): Readonly<Facts> {
    return this.last
  }

  /** z of the gate's outer face */
  get gate(): number {
    return this.raid.walls.space.plan.gate.maxZ
  }

  /** Where the banner belongs: ahead of the line, or over the gate. The same object each time. */
  get banner(): Spot {
    const { space } = this.raid.walls
    const { mark, line } = this
    const out = this.stance === 'charge' && this.free
    mark.x = out ? line.aside : 0
    mark.z = this.gate + (out ? line.ahead : 2.5)
    mark.y = space.ground(mark.x, mark.z)
    return mark
  }

  /** False: that order stands already. */
  give(stance: Stance): boolean {
    if (this.raid.raid.over || (this.stance === stance && this.known === this.raid.walls.posts)) return false
    this.raid.order(ORDER_OF[stance])
    this.adopt()
    return true
  }

  /** Takes up the order that stands, whoever gave it. */
  private adopt(): void {
    const { walls } = this.raid
    this.stance = stanceOf(walls.order)
    this.phase = null
    this.field = []
    this.resting.clear()
    this.free = false
    this.recalled = this.mending = 0
    this.kept = null
    if (this.stance === 'charge') {
      this.line.ahead = ARMY.form
      this.line.aside = 0
      this.field = (walls.posts?.posts ?? []).filter((p) => !p.up).map((post) => ({ post, x: post.x, z: post.z }))
    } else if (this.stance === 'hold') {
      this.kept = keptCannon(walls.cannons.list, this.gate, this.player)
      walls.posts = holdPlan(walls.garrison.living, walls.space.plan, walls.cannons.list, this.kept?.id ?? null)
      walls.garrison.carryOut(walls.posts)
    }
    this.known = walls.posts
  }

  /** Once a frame, after the raid's own. `dt`: the raid's seconds (0 while it stands still). */
  update(dt: number): void {
    const { raid } = this
    this.listen()
    if (raid.walls.posts !== this.known) this.adopt()
    // (read only now: the order before it would shut the gate on a sally that the other bar has just given)
    const { stance } = this
    if (dt <= 0 || raid.raid.over) return
    // whoever is behind the walls has their wounds seen to
    for (const s of raid.walls.garrison.soldiers) if (s.hp > 0 && !this.outside(s)) s.hp = Math.min(GARRISON.health, s.hp + ARMY.mend * dt)
    if (stance === 'charge') this.charge(dt)
    else if (stance === 'hold') this.hold(dt)
    this.look()
  }

  private listen(): void {
    this.shots.length = 0
    const { list } = this.raid.walls.cannons
    for (let i = 0; i < list.length; i++) {
      const c = list[i]
      if (c.since < this.since[i] && c.since < 0.5) {
        const m = muzzleOf(c)
        const v = Math.hypot(m.v.x, m.v.y, m.v.z)
        this.shots.push({ from: { ...m.from }, dir: { x: m.v.x / v, y: m.v.y / v, z: m.v.z / v }, mine: c.gunner === 'player' })
      }
      this.since[i] = c.since
    }
  }

  private outside(s: Soldier): boolean {
    const { space } = this.raid.walls
    return s.z > space.plan.gate.minZ - 0.6 && !space.isUp(s.y)
  }

  private charge(dt: number): void {
    if (!this.free) {
      this.free = leaveByGate(this.raid)
      return
    }
    this.relieve()
    // the line forms up first
    if (this.phase !== 'engage' && this.phase !== 'field') return
    stepLine(this.line, this.raid.raid.raiders, this.gate, dt)
    for (const f of this.field) {
      f.post.x = f.x + this.line.aside
      // (the bows behind it never back into the gateway)
      f.post.z = Math.max(this.gate + ARMY.clear, f.z + this.line.ahead - ARMY.form)
    }
  }

  private hold(dt: number): void {
    const { walls } = this.raid
    let out = false
    for (const s of walls.garrison.soldiers) if (s.hp > 0 && this.outside(s)) out = true
    this.recalled += dt
    // (the walls themselves wait a while longer after this, but not for ever)
    walls.posts!.gate = out && this.recalled < ARMY.recall ? 'open' : 'shut'
    if ((this.mending -= dt) > 0 || out) return
    this.mending = MEND
    // (from here on now and then, not each frame)
    const men = walls.garrison.living
    if (walls.manning) this.kept = walls.manning
    for (const c of this.guns()) {
      if (c.gunner !== null || men.some((s) => s.post?.cannon === c.id)) continue
      const spare = men.filter((s) => s.role === 'guard' && s.post?.stance !== 'gunner')
      if (!spare.length) break
      this.send(spare.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a)), c)
    }
  }

  private send(s: Soldier, c: WallCannon): void {
    this.raid.walls.cannons.leave(s.id)
    this.walkTo(s, gunnerPost(s.id, c))
  }

  /** The wounded come in, one place each behind the gate, and go out again once they are fit. */
  private relieve(): void {
    const { garrison, space } = this.raid.walls
    for (const s of garrison.soldiers) {
      if (s.hp <= 0) continue
      const back = this.resting.get(s.id)
      if (back ? s.hp < ARMY.fit : s.role !== 'guard' || !s.post || s.hp >= ARMY.hurt) continue
      if (back) this.resting.delete(s.id)
      else this.resting.set(s.id, s.post!)
      const n = this.resting.size
      this.walkTo(s, back ?? { soldier: s.id, x: (n % 2 ? 1 : -1) * (2 + (n >> 1) * 1.2), z: space.plan.gate.minZ - 6, up: false, yaw: 0, stance: 'shield' })
    }
  }

  private walkTo(s: Soldier, post: Post): void {
    s.post = post
    s.path = null
    s.arrived = false
    s.stuck = s.retry = 0
  }

  /** The cannons this order wants a crew at. The same list each time. */
  private guns(): readonly WallCannon[] {
    const { wanted } = this
    wanted.length = 0
    for (const c of this.road) if (wanted.length < ARMY.crews && c !== this.kept && c.gunner !== 'player') wanted.push(c)
    return wanted
  }

  /** The cannon the player would walk to: on the wall, near enough, nobody of theirs at one yet. */
  get offered(): WallCannon | null {
    const p = this.player
    const { walls, raid } = this.raid
    if (this.stance !== 'hold' || !p || raid.over || walls.manning || !walls.space.isUp(p.y)) return null
    let best: WallCannon | null = null
    let least = Infinity
    for (const c of this.road) {
      const d = Math.sqrt((c.x - p.x) ** 2 + (c.z - p.z) ** 2)
      const cost = d - (c === this.kept ? 4 : 0)
      if (d >= WALK || cost >= least) continue
      best = c
      least = cost
    }
    return best
  }

  /** To the player's own cannon; a soldier who serves it goes to the one that was kept. */
  takeCannon(): boolean {
    const c = this.offered
    if (!c) return false
    const { walls } = this.raid
    const free = this.kept
    const s = walls.garrison.living.find((m) => m.post?.cannon === c.id)
    walls.dropThrow()
    walls.cannons.take(c, 'player')
    this.kept = c
    if (s && free && free !== c) this.send(s, free)
    return true
  }

  /** What the order has come to. */
  private look(): void {
    const { stance, gate, last, afield } = this
    if (!stance) return
    const { garrison } = this.raid.walls
    const { raiders } = this.raid.raid
    const hold = stance === 'hold'
    let men = 0
    let guards = 0
    afield.length = 0
    for (const s of garrison.soldiers) {
      if (s.hp <= 0) continue
      men++
      if (s.role === 'guard') guards++
      // (on their way out they count once they are through the gate, on their way in until they are)
      if (!this.outside(s) || (!hold && s.z <= gate)) continue
      afield.push(s)
    }
    let foes = 0
    let nearest = Infinity
    for (const f of raiders) {
      if (f.hp <= 0) continue
      foes++
      if (!afield.length) continue
      // (a champion's stand-in works its place out each time it is asked)
      const { x, z } = f
      for (const s of afield) nearest = Math.min(nearest, (x - s.x) ** 2 + (z - s.z) ** 2)
    }
    let guns = 0
    let crewed = 0
    if (hold) for (const c of this.guns()) {
      guns++
      if (typeof c.gunner === 'number') crewed++
    }
    last.free = this.free
    last.men = men
    last.out = afield.length
    last.nearest = Math.sqrt(nearest)
    last.foes = foes
    last.guns = Math.min(guns, guards)
    last.crewed = crewed
    this.phase = phaseOf(stance, this.phase, last)
  }
}
