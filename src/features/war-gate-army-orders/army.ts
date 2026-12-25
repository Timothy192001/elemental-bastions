// The garrison of one raid under the two orders: gives them through the raid's own walls, then steers what they leave open
// (the wait behind the gate, the line in the field, the gate for men on their way in, crews that have fallen).
import { GARRISON, muzzleOf, type OrderPlan, type Post, type Soldier, type WallCannon } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import {
  ARMY, ORDER_OF, bears, gunnerPost, holdPlan, keptCannon, phaseOf, stanceOf, stepLine, type Facts, type Line, type Phase, type Stance,
} from './rules.ts'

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
  private readonly since = new Map<string, number>()
  private free = false
  private recalled = 0
  private mending = 0
  private last: Facts = { free: false, men: 0, out: 0, nearest: Infinity, guns: 0, crewed: 0, foes: 0 }

  constructor(raid: CityDefense) {
    this.raid = raid
    for (const c of raid.walls.cannons.list) this.since.set(c.id, c.since)
    this.adopt()
  }

  get facts(): Readonly<Facts> {
    return this.last
  }

  /** z of the gate's outer face */
  get gate(): number {
    return this.raid.walls.space.plan.gate.maxZ
  }

  /** Where the banner belongs: ahead of the line, or over the gate. */
  get banner(): Spot {
    const { space } = this.raid.walls
    const z = this.gate + this.line.ahead
    return this.stance === 'charge' && this.free
      ? { x: this.line.aside, y: space.ground(this.line.aside, z), z }
      : { x: 0, y: space.ground(0, this.gate + 2.5), z: this.gate + 2.5 }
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
    const { raid, stance } = this
    this.listen()
    if (raid.walls.posts !== this.known) this.adopt()
    if (dt <= 0 || raid.raid.over) return
    // whoever is behind the walls has their wounds seen to
    for (const s of raid.walls.garrison.living) if (!this.outside(s)) s.hp = Math.min(GARRISON.health, s.hp + ARMY.mend * dt)
    if (stance === 'charge') this.charge(dt)
    else if (stance === 'hold') this.hold(dt)
    this.look()
  }

  private listen(): void {
    this.shots.length = 0
    for (const c of this.raid.walls.cannons.list) {
      if (c.since < this.since.get(c.id)! && c.since < 0.5) {
        const m = muzzleOf(c)
        const v = Math.hypot(m.v.x, m.v.y, m.v.z)
        this.shots.push({ from: { ...m.from }, dir: { x: m.v.x / v, y: m.v.y / v, z: m.v.z / v }, mine: c.gunner === 'player' })
      }
      this.since.set(c.id, c.since)
    }
  }

  private outside(s: Soldier): boolean {
    const { space } = this.raid.walls
    return s.z > space.plan.gate.minZ - 0.6 && !space.isUp(s.y)
  }

  private charge(dt: number): void {
    const { gate, walls } = this.raid
    if (!this.free) {
      this.free = gate.doorsFree && gate.portcullis.state === 'raised' && walls.space.gateWay
      // a way looked for while the gate is barred leads round by the back of the city: they wait for the front one
      for (const s of walls.garrison.living) {
        if (!s.post || s.post.up || s.arrived || this.outside(s)) continue
        s.path = null
        s.retry = this.free ? 0 : 1
      }
      return
    }
    this.relieve()
    // the line forms up first
    if (this.phase !== 'engage' && this.phase !== 'field') return
    stepLine(this.line, this.raid.raid.living, this.gate, dt)
    for (const f of this.field) {
      f.post.x = f.x + this.line.aside
      // (the bows behind it never back into the gateway)
      f.post.z = Math.max(this.gate + ARMY.clear, f.z + this.line.ahead - ARMY.form)
    }
  }

  private hold(dt: number): void {
    const { walls } = this.raid
    const men = walls.garrison.living
    const out = men.some((s) => this.outside(s))
    this.recalled += dt
    // (the walls themselves wait a while longer after this, but not for ever)
    walls.posts!.gate = out && this.recalled < ARMY.recall ? 'open' : 'shut'
    if ((this.mending -= dt) > 0 || out) return
    this.mending = MEND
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
    for (const s of garrison.living) {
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

  /** The cannons this order wants a crew at. */
  private guns(): WallCannon[] {
    const { cannons } = this.raid.walls
    return cannons.list.filter((c) => c !== this.kept && c.gunner !== 'player' && bears(c, this.gate))
      .sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, ARMY.crews)
  }

  /** The cannon the player would walk to: on the wall, near enough, nobody of theirs at one yet. */
  get offered(): WallCannon | null {
    const p = this.player
    const { walls, raid } = this.raid
    if (this.stance !== 'hold' || !p || raid.over || walls.manning || !walls.space.isUp(p.y)) return null
    const near = walls.cannons.list.filter((c) => bears(c, this.gate) && Math.hypot(c.x - p.x, c.z - p.z) < WALK)
    const cost = (c: WallCannon): number => Math.hypot(c.x - p.x, c.z - p.z) - (c === this.kept ? 4 : 0)
    return near.length ? near.reduce((a, b) => (cost(b) < cost(a) ? b : a)) : null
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

  private look(): void {
    if (!this.stance) return
    const men = this.raid.walls.garrison.living
    const foes = this.raid.raid.living
    // (on their way out they count once they are through the gate, on their way in until they are)
    const out = men.filter((s) => this.outside(s) && (this.stance === 'hold' || s.z > this.gate))
    const guns = this.stance === 'hold' ? this.guns() : []
    let nearest = Infinity
    for (const f of foes) for (const s of out) nearest = Math.min(nearest, Math.hypot(f.x - s.x, f.z - s.z))
    this.last = {
      free: this.free, men: men.length, out: out.length, nearest, foes: foes.length,
      guns: Math.min(guns.length, men.filter((s) => s.role === 'guard').length), crewed: guns.filter((c) => typeof c.gunner === 'number').length,
    }
    this.phase = phaseOf(this.stance, this.phase, this.last)
  }
}
