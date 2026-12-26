// The shield walls in the defence of a base siege (pure), told by the siege's own clock (`joinSieges`): one before each squad
// that stands, carried along wherever it goes, up on the ramparts too. A siege's thrown bolts are dealt in the tick they are thrown and only then seen to fly,
// so a wall is asked as the blow falls (`army.hit`, `onHero`), and the bolt is made to end at the wall. Volleys at the
// turrets fly by themselves (`counter.shots`) and are taken out of the air.
import type { FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { ShieldWalls, WALL, type Shielded, type Wall } from './rules.ts'

type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never

/** What the siege already sounds for each element as something of it wakes. */
const LIKE: Readonly<Record<FactionId, string>> = { flame: 'lava-pit', tide: 'frost-snare', stone: 'stone-spikes', gale: 'wind-mine' }
/** The way out of the base, and the most a wall turns from it to face whoever is nearest. */
const OUT = Math.PI
const TURN = 0.9
/** Bolts of one tick whose flight is still to be cut short. */
const CUTS = 16
/** a hand's height, and a chest's */
const HAND = 1.4
const CHEST = 1

export class SiegeShields implements Followers, Shielded {
  readonly figures: readonly Figure[] = []
  readonly match: SiegeMatch
  readonly walls = new ShieldWalls()
  private readonly ground: (x: number, z: number) => number
  private readonly cuts = Array.from({ length: CUTS }, () => ({ x: 0, z: 0, toX: 0, toZ: 0, lift: 0 }))
  private cut = 0
  /** whose each wall is */
  private readonly carriers: (Band | null)[] = Array.from({ length: WALL.most }, () => null)
  /** where a wall belongs now */
  private readonly place = { x: 0, z: 0, lift: 0, yaw: 0, half: 0 }
  private readonly undo: () => void

  constructor(match: SiegeMatch, ground: (x: number, z: number) => number) {
    this.match = match
    this.ground = ground
    const { army } = match
    const { hit } = army
    const { onHero } = match
    const mine: { hit: typeof hit; onHero: typeof onHero } = {
      hit: (id, blow) => (this.walls.left > 0 && this.saves(id, blow.fromX, blow.fromZ) ? null : hit.call(army, id, blow)),
      onHero: (damage, x, z, knock) => {
        const h = match.hero
        if (this.walls.left > 0 && h && this.stops(x, z, h.x, h.z, 0)) return
        onHero.call(match, damage, x, z, knock)
      },
    }
    army.hit = mine.hit
    match.onHero = mine.onHero
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays and only passes on)
      if (army.hit === mine.hit) army.hit = hit
      if (match.onHero === mine.onHero) match.onHero = onHero
    }
  }

  private saves(id: number, x: number, z: number): boolean {
    for (const b of this.match.bands.values()) {
      if (b.q.side !== 'defend') continue
      for (const s of b.q.members) if (s.id === id) return this.stops(x, z, s.x, s.z, b.bodies.get(id)?.lift ?? 0)
    }
    return false
  }

  private stops(ax: number, az: number, bx: number, bz: number, lift: number): boolean {
    if ((ax - bx) ** 2 + (az - bz) ** 2 < WALL.blade ** 2 || !this.walls.stop(ax, HAND, az, bx, lift + CHEST, bz)) return false
    this.met()
    if (this.cut < CUTS) {
      const c = this.cuts[this.cut++]
      c.x = ax
      c.z = az
      c.toX = this.walls.at.x
      c.toZ = this.walls.at.z
      c.lift = this.walls.at.lift
    }
    return true
  }

  /** The siege's own sound of a shield that is hit. */
  private met(): void {
    const { at } = this.walls
    this.match.events.push({ from: 'shield', e: { type: 'hit', squad: '', x: at.x, y: at.lift, z: at.z } as never })
  }

  hold(): boolean {
    const { match: m, walls } = this
    if (m.stage !== 'outer' || m.stances.stance !== 'lockdown' || walls.wait > 0) return false
    let n = 0
    for (const b of m.bands.values()) {
      if (b.q.side !== 'defend' || !b.q.members.length || b.q.broken || n >= WALL.most) continue
      if (!n) walls.call()
      const { place: p } = this
      this.seat(b)
      walls.add(p.x, this.ground(p.x, p.z) + p.lift, p.z, p.yaw, p.half, WALL.squad.tall, p.lift)
      this.carriers[n++] = b
      m.events.push({ from: 'traps', e: { type: 'triggered', kind: LIKE[m.o.defender], x: b.proxy.x, y: 1, z: b.proxy.z } as never })
    }
    return n > 0
  }

  /** Before a squad's front rank, as wide as it stands: into `place`. */
  private seat(b: Band): void {
    const S = WALL.squad
    const { place: p } = this
    const yaw = this.facing(b)
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    let front = -Infinity
    let lo = Infinity
    let hi = -Infinity
    p.lift = 0
    for (const s of b.q.members) {
      const f = s.x * sin + s.z * cos
      const a = s.x * cos - s.z * sin
      if (f > front) {
        front = f
        p.lift = b.bodies.get(s.id)?.lift ?? 0
      }
      lo = Math.min(lo, a)
      hi = Math.max(hi, a)
    }
    front += S.ahead
    const a = (lo + hi) / 2
    p.yaw = yaw
    p.half = Math.min(S.widest, Math.max(S.least, (hi - lo) / 2 + S.room))
    p.x = a * cos + front * sin
    p.z = front * cos - a * sin
    // (up on the ramparts it stands on the battlements, not in the air before them)
    if (b.onWall && p.lift > 3) p.z = Math.max(p.z, Math.min(FACE + 0.35, b.proxy.z - 0.5))
  }

  private carry(w: Wall, b: Band | null, dt: number): void {
    if (!b?.q.members.length || b.q.broken) return this.walls.drop(w)
    const { place: p } = this
    this.seat(b)
    const k = 1 - Math.exp(-WALL.squad.pace * dt)
    w.x += (p.x - w.x) * k
    w.z += (p.z - w.z) * k
    w.lift += (p.lift - w.lift) * k
    w.half += (p.half - w.half) * k
    w.yaw += Math.atan2(Math.sin(p.yaw - w.yaw), Math.cos(p.yaw - w.yaw)) * k
    w.y = this.ground(w.x, w.z) + w.lift
  }

  private facing(b: Band): number {
    // (behind the gate or up on the wall there is one way they can come from)
    if (b.onWall || b.proxy.z > FACE) return OUT
    let best = Infinity
    let yaw = OUT
    for (const f of this.match.bands.values()) {
      if (f.q.side !== 'attack' || !f.q.members.length) continue
      const dx = f.proxy.x - b.proxy.x
      const dz = f.proxy.z - b.proxy.z
      const d = dx * dx + dz * dz
      if (d < best) {
        best = d
        yaw = Math.atan2(dx, dz)
      }
    }
    const off = Math.atan2(Math.sin(yaw - OUT), Math.cos(yaw - OUT))
    return OUT + Math.min(TURN, Math.max(-TURN, off))
  }

  /** After the siege's own step, and before anybody has seen what happened in it. */
  step(dt: number): void {
    const { match: m, walls } = this
    if (this.cut) this.shorten()
    if (walls.left > 0) {
      if (m.stage !== 'outer') walls.dropAll()
      else {
        if (m.counter.shots.length) this.volleys(dt)
        for (let i = 0; i < walls.list.length; i++) {
          const w = walls.list[i]
          if (w.on && w.going < 0) this.carry(w, this.carriers[i], dt)
        }
      }
    }
    walls.step(dt)
  }

  /** The bolts that were stopped end at the wall and not in the soldier behind it. */
  private shorten(): void {
    for (const h of this.match.events) {
      if (h.from !== 'siege' || h.e.type !== 'thrown') continue
      const e = h.e as unknown as { x: number; z: number; tx: number; ty: number; tz: number }
      for (let i = 0; i < this.cut; i++) {
        const c = this.cuts[i]
        if (c.x !== e.x || c.z !== e.z) continue
        e.tx = c.toX
        e.tz = c.toZ
        e.ty = c.lift - CHEST
      }
    }
    this.cut = 0
  }

  private volleys(dt: number): void {
    const { shots, spare } = this.match.counter
    let kept = 0
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i]
      if (this.walls.stop(s.fromX, s.fromY, s.fromZ, s.toX, s.toY, s.toZ, 1 - (s.left + dt) / s.time, 1 - s.left / s.time)) {
        this.met()
        spare.push(s)
      } else shots[kept++] = s
    }
    shots.length = kept
  }

  info(): Record<string, unknown> {
    const { left, wait, calls, stopped, list } = this.walls
    return { id: 'elemental-shield-walls', left, wait, calls, stopped, walls: list.filter((w) => w.on).map((w) => ({ x: w.x, y: w.y, z: w.z, left: w.left })) }
  }

  dispose(): void {
    this.walls.dropAll()
    this.undo()
  }
}
