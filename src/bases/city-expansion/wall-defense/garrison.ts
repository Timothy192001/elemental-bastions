// The garrison that carries the orders out (pure): real walks up real stairs, a post each, bows, staffs, spears, and
// gunners at the cannons. An army with its own soldiers leaves this out and reads the posts (`WallDefense.posts`).
import type { FactionId } from '../../core/index.ts'
import { type Vec3, lobOver } from './ballistics.ts'
import { RampartRoutes, type WayPoint } from './rampartRoutes.ts'
import type { RampartSpace } from './rampartWalkway.ts'
import type { ShotSpec, SiegeShots, WallBlow, WallFoe } from './siegeShots.ts'
import type { OrderPlan, Post, RosterEntry, SoldierRole } from './soldierOrders.ts'
import type { WallCannons } from './wallCannons.ts'

export const GARRISON = {
  radius: 0.32,
  run: 4.6,
  accel: 14,
  health: 100,
  /** how near a post counts as there (m) */
  there: 0.18,
  bow: { range: 46, every: 2.4, speed: 40, gravity: 9, damage: 13 },
  staff: { range: 34, every: 4.2, speed: 24, gravity: 14, damage: 24, radius: 2.2 },
  spear: { reach: 2.1, every: 1.25, damage: 16, chase: 9, field: 16 },
  /** ways worked out a step, at most */
  routes: 2,
} as const

export interface Soldier extends RosterEntry {
  yaw: number
  vx: number
  vz: number
  hp: number
  post: Post | null
  /** the way still to go; null: not worked out yet */
  path: WayPoint[] | null
  arrived: boolean
  /** seconds to the next blow, and since the last (for the arms) */
  wait: number
  since: number
  stuck: number
  /** seconds until a way is looked for again */
  retry: number
  /** metres run, for the legs */
  stride: number
}

const LOB: Readonly<Record<FactionId, Pick<ShotSpec, 'look' | 'burn' | 'slow' | 'stagger' | 'knock'>>> = {
  flame: { look: 'ember', burn: 2 },
  tide: { look: 'ice', slow: 2 },
  stone: { look: 'rock', stagger: 0.4 },
  gale: { look: 'crescent', knock: 4 },
}

export class Garrison {
  readonly soldiers: Soldier[] = []
  breachersFirst = false
  readonly routes: RampartRoutes
  private readonly faction: FactionId
  private readonly space: RampartSpace
  private readonly shots: SiegeShots
  private readonly cannons: WallCannons
  private readonly hit: (blow: WallBlow) => void

  constructor(o: { faction: FactionId; space: RampartSpace; shots: SiegeShots; cannons: WallCannons; hit: (blow: WallBlow) => void; count: number }) {
    this.faction = o.faction
    this.space = o.space
    this.shots = o.shots
    this.cannons = o.cannons
    this.hit = o.hit
    this.routes = new RampartRoutes(o.space)
    // two bows and a staff to two spears; they fall in on the avenue behind the gate
    const roles: SoldierRole[] = ['archer', 'guard', 'archer', 'guard', 'caster']
    const z0 = o.space.plan.gate.minZ - 9
    for (let i = 0; i < o.count; i++) {
      const x = ((i % 5) - 2) * 1.2
      const z = z0 - Math.floor(i / 5) * 1.3
      const at = o.space.clearGround(x, z, GARRISON.radius)
      this.soldiers.push({
        id: i + 1, role: roles[i % 5], x: at.x, y: o.space.floorAt(at.x, at.z, 0), z: at.z, yaw: 0, vx: 0, vz: 0, hp: GARRISON.health,
        post: null, path: null, arrived: true, wait: (i % 7) * 0.3, since: 99, stuck: 0, retry: 0, stride: i,
      })
    }
  }

  get living(): Soldier[] {
    return this.soldiers.filter((s) => s.hp > 0)
  }

  /** Damage from the enemy. True: they fell. */
  hurt(id: number, damage: number): boolean {
    const s = this.soldiers.find((o) => o.id === id)
    if (!s || s.hp <= 0) return false
    s.hp = Math.max(0, s.hp - damage)
    if (s.hp > 0) return false
    this.cannons.leave(id)
    return true
  }

  carryOut(plan: OrderPlan): void {
    this.breachersFirst = plan.breachersFirst
    for (const s of this.soldiers) {
      const post = plan.posts.find((p) => p.soldier === s.id) ?? null
      if (post?.cannon === undefined || !this.cannons.list.some((c) => c.id === post.cannon && c.gunner === s.id)) this.cannons.leave(s.id)
      s.post = post
      s.path = post ? null : []
      s.arrived = !post
      s.stuck = s.retry = 0
    }
  }

  step(dt: number, foes: readonly WallFoe[]): void {
    let routes: number = GARRISON.routes
    for (const s of this.soldiers) {
      if (s.hp <= 0) continue
      s.wait = Math.max(0, s.wait - dt)
      s.since += dt
      s.retry -= dt
      if (s.post && !s.path && routes > 0 && s.retry <= 0) {
        routes--
        // (null: shut out, or in: asked again in a while)
        s.path = this.routes.route(s, s.post)
        s.retry = 1
      }
      const foe = this.target(s, foes)
      this.walk(s, foe, dt)
      this.fight(s, foe)
      const c = s.post?.cannon
      if (c !== undefined && s.arrived) {
        const gun = this.cannons.list.find((o) => o.id === c)
        if (gun && gun.gunner === null) this.cannons.take(gun, s.id)
      }
    }
  }

  private target(s: Soldier, foes: readonly WallFoe[]): WallFoe | null {
    if (s.post?.stance === 'gunner') return null
    const range = s.role === 'archer' ? GARRISON.bow.range : s.role === 'caster' ? GARRISON.staff.range : s.post?.stance === 'charge' ? GARRISON.spear.field : GARRISON.spear.chase
    let best: WallFoe | null = null
    let bestD = Infinity
    for (const f of foes) {
      const d = Math.hypot(f.x - s.x, f.z - s.z)
      if (d > range || (s.role === 'guard' && Math.abs((f.y ?? this.space.ground(f.x, f.z)) - s.y) > 1.5)) continue
      const score = d - (f.breacher ? (this.breachersFirst ? 1000 : 6) : 0)
      if (score < bestD) {
        best = f
        bestD = score
      }
    }
    return best
  }

  private walk(s: Soldier, foe: WallFoe | null, dt: number): void {
    const G = GARRISON
    let wantX = 0
    let wantZ = 0
    let look: number | null = null
    // spears go for whoever is near, once they stand where they were sent
    const hunt = foe && s.role === 'guard' && s.arrived ? Math.hypot(foe.x - s.x, foe.z - s.z) : 0
    if (foe && hunt > 0) {
      look = Math.atan2(foe.x - s.x, foe.z - s.z)
      const stay = (foe.r ?? 0.45) + 1.2
      const leash = !s.post || Math.hypot(foe.x - s.post.x, foe.z - s.post.z) < (s.post.stance === 'charge' ? G.spear.field : G.spear.chase)
      if (hunt > stay && leash && s.post?.stance !== 'shield') {
        wantX = Math.sin(look) * G.run
        wantZ = Math.cos(look) * G.run
      }
    } else if (s.path?.length) {
      const p = s.path[0]
      const last = s.path.length === 1
      const d = Math.hypot(p.x - s.x, p.z - s.z)
      if (d < (last ? G.there : 0.45)) {
        s.path.shift()
        if (last) s.arrived = true
      } else {
        const v = last ? Math.min(G.run, Math.max(0.5, d * 5)) : G.run
        wantX = ((p.x - s.x) / d) * v
        wantZ = ((p.z - s.z) / d) * v
      }
    } else if (s.arrived && s.post) {
      const dx = s.post.x - s.x
      const dz = s.post.z - s.z
      const d = Math.hypot(dx, dz)
      if (d > 3) {
        // chased off their post: walk back properly
        s.path = null
        s.arrived = false
      } else if (d > 0.25) {
        wantX = dx * 2
        wantZ = dz * 2
      }
      look = s.post.yaw
      if (foe && s.role !== 'guard') look = Math.atan2(foe.x - s.x, foe.z - s.z)
      const gun = s.post.cannon && this.cannons.list.find((c) => c.gunner === s.id)
      if (gun) look = gun.out + gun.yaw
    }
    // room for each other; somebody at their post does not give way
    if (!s.arrived || hunt > 0)
      for (const o of this.soldiers) {
        if (o === s || o.hp <= 0 || Math.abs(o.y - s.y) > 1.2) continue
        const dx = s.x - o.x
        const dz = s.z - o.z
        const d = Math.hypot(dx, dz)
        if (d > 0.72 || d < 1e-4) continue
        // (past on the right, so two that meet head on do not stand)
        const k = ((0.72 - d) / d) * 5 * (s.stuck > 1.2 ? 0.2 : 1)
        wantX += dx * k + dz * k * 0.6
        wantZ += dz * k - dx * k * 0.6
      }
    const most = G.accel * dt
    const ax = wantX - s.vx
    const az = wantZ - s.vz
    const a = Math.hypot(ax, az)
    const k = a > most ? most / a : 1
    s.vx += ax * k
    s.vz += az * k
    const to = this.space.move(s.x, s.z, s.y, s.vx * dt, s.vz * dt, G.radius)
    const went = Math.hypot(to.x - s.x, to.z - s.z)
    s.x = to.x
    s.z = to.z
    s.y = this.space.floorAt(s.x, s.z, s.y)
    s.stride += went
    if (s.path?.length) {
      s.stuck = went < 0.3 * G.run * dt ? s.stuck + dt : Math.max(0, s.stuck - dt * 2)
      if (s.stuck > 2.5) {
        s.stuck = s.retry = 0
        s.path = null
      }
    }
    if (went > 0.6 * dt && look === null) look = Math.atan2(s.vx, s.vz)
    if (look !== null) {
      const d = Math.atan2(Math.sin(look - s.yaw), Math.cos(look - s.yaw))
      s.yaw += d * (1 - Math.exp(-10 * dt))
    }
  }

  private fight(s: Soldier, foe: WallFoe | null): void {
    if (!foe || s.wait > 0 || !s.arrived) return
    const G = GARRISON
    const d = Math.hypot(foe.x - s.x, foe.z - s.z)
    if (s.role === 'guard') {
      if (d > G.spear.reach + (foe.r ?? 0.45)) return
      s.wait = G.spear.every
      s.since = 0
      this.hit({ foe: foe.id, damage: G.spear.damage, faction: this.faction, source: 'troop', x: s.x, z: s.z, dirX: (foe.x - s.x) / (d || 1), dirZ: (foe.z - s.z) / (d || 1) })
      return
    }
    const W = s.role === 'archer' ? G.bow : G.staff
    const t = d / W.speed
    const x = foe.x + (foe.vx ?? 0) * t
    const z = foe.z + (foe.vz ?? 0) * t
    const to: Vec3 = { x, y: (foe.y ?? this.space.ground(x, z)) + 0.9, z }
    const way = Math.atan2(x - s.x, z - s.z)
    const from: Vec3 = { x: s.x + Math.sin(way) * 0.4, y: s.y + (s.role === 'archer' ? 1.6 : 2.2), z: s.z + Math.cos(way) * 0.4 }
    const lob = lobOver(this.space, from, to, W.speed, W.gravity)
    s.wait = W.every * (0.9 + ((s.id * 37) % 20) / 100)
    if (!lob.clear) return
    s.since = 0
    const spec: ShotSpec = s.role === 'archer'
      ? { faction: this.faction, source: 'troop', look: 'arrow', damage: G.bow.damage, radius: 0.35, gravity: W.gravity, size: 0.16 }
      : { faction: this.faction, source: 'troop', damage: G.staff.damage, radius: G.staff.radius, gravity: W.gravity, size: 0.3, ...LOB[this.faction] }
    this.shots.fire(spec, from, lob.v)
  }
}
