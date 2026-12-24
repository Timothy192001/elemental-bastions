// The hero of the raid as the adapters move them. Their body is posed inside the city's own frame (`BaseHero.update`), and
// everything that goes under or over that pose has to happen right there: while a raid is on, that one method is wrapped.
import { BaseHero } from '../../bases/hero/index.ts'
import type { DefenseArena } from './arena-defense.ts'
import type { HeroSeat, Links } from './types.ts'

const TURN = 14
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class CityHeroSeat implements HeroSeat {
  readonly before: HeroSeat['before'] = new Set()
  readonly after: HeroSeat['after'] = new Set()
  body: BaseHero | null = null
  private readonly arena: DefenseArena
  private readonly links: Links
  private readonly own: typeof BaseHero.prototype.update
  private readonly mine: typeof BaseHero.prototype.update
  /** where a strike, a flip or an ultimate holds them; null: the walker's */
  private spot: { x: number; y: number; z: number; vy: number } | null = null
  private want: number | null = null

  constructor(arena: DefenseArena, links: Links) {
    this.arena = arena
    this.links = links
    const seat = this
    const own = (this.own = BaseHero.prototype.update)
    this.mine = BaseHero.prototype.update = function (this: BaseHero, dt: number, level = 0): void {
      if (!seat.isMine(this) || !(dt > 0)) return own.call(this, dt, level)
      seat.settle(dt)
      for (const f of seat.before) f(this, dt)
      own.call(this, dt, level)
      for (const f of seat.after) f(this, dt)
    }
  }

  /** The one that stands in the raid's own scene, where the raid's walker is (visitors have bodies of their own). */
  private isMine(hero: BaseHero): boolean {
    const w = this.arena.walker
    if (!w) return false
    if (hero !== this.body) {
      const p = hero.root.position
      if (Math.hypot(p.x - w.x, p.z - w.z) > 0.05) return false
      let top = hero.root.parent
      while (top?.parent) top = top.parent
      if (top !== this.arena.scene) return false
      this.take(hero)
    }
    return true
  }

  /** The hero as the host names them. */
  take(hero: BaseHero): void {
    this.body = hero
    this.arena.limbs = (i, out) => hero.captain.animator.limbEnd(i, out)
  }

  get manning(): boolean {
    return !!this.arena.defense.walls.manning
  }

  get afield(): boolean {
    const w = this.arena.walker
    return !!this.arena.me && !!w && !this.manning && w.z > this.arena.gateFace && w.y < 0.6
  }

  floor(x: number, z: number): number {
    return this.arena.floor(x, z, (this.arena.walker?.y ?? 0) + 0.3)
  }

  private get busy(): boolean {
    const l = this.links
    return !!(l.striking?.() || l.flipping?.() || l.surging?.())
  }

  shift(dx: number, dz: number): void {
    const w = this.arena.walker
    if (!w) return
    const at = (this.spot ??= { x: w.x, y: w.y, z: w.z, vy: 0 })
    const to = this.arena.defense.walls.space.move(at.x, at.z, at.y, dx, dz, 0.45)
    at.x = to.x
    at.z = to.z
    this.write()
  }

  put(x: number, y: number, z: number, vy: number): void {
    this.spot = { x, y, z, vy }
    this.write()
  }

  face(yaw: number): void {
    this.want = yaw
  }

  /** Before the body is posed: whoever is busy stays where the move has them, whatever the walker did this frame. */
  private settle(dt: number): void {
    const w = this.arena.walker!
    if (!this.busy || !this.arena.me) this.spot = null
    else {
      this.spot ??= { x: w.x, y: w.y, z: w.z, vy: 0 }
      this.write()
      if (this.body) this.body.state.speed = this.body.state.turnRate = 0
    }
    if (this.want === null) return
    w.yaw += wrap(this.want - w.yaw) * (1 - Math.exp(-TURN * dt))
    if (this.body) this.body.root.rotation.y = w.yaw
    this.want = null
  }

  private write(): void {
    const w = this.arena.walker
    const at = this.spot
    if (!w || !at) return
    const floor = this.arena.floor(at.x, at.z, at.y)
    const up = at.y - floor
    w.x = at.x
    w.y = at.y
    w.z = at.z
    w.mv.vx = w.mv.vz = 0
    w.mv.vy = at.vy
    w.mv.y = up
    w.mv.grounded = up < 0.05
    this.body?.root.position.set(at.x, at.y, at.z)
  }

  dispose(): void {
    // (somebody may have wrapped it again after us: theirs stays)
    if (BaseHero.prototype.update === this.mine) BaseHero.prototype.update = this.own
    this.before.clear()
    this.after.clear()
    this.body = null
  }
}
