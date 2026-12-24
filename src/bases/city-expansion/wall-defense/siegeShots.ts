// Everything in the air and what it does where it comes down (pure): the player's throws, cannon shells, the garrison's
// arrows. The owner of the enemies is told who is hit and how; nothing here changes them.
import type { FactionId } from '../../core/index.ts'
import type { Vec3 } from './ballistics.ts'
import type { HitEffects } from './elevatedAiming.ts'

export type ShotLook = 'ember' | 'flame' | 'ice' | 'wave' | 'rock' | 'crescent' | 'gust' | 'magma' | 'frost' | 'shatter' | 'shard' | 'shock' | 'arrow'
export type ShotSource = 'player' | 'cannon' | 'troop'

/** An enemy, as the module needs to know them. The array may be the owner's own objects. */
export interface WallFoe {
  id: number
  x: number
  z: number
  /** feet; left out: on the ground */
  y?: number
  vx?: number
  vz?: number
  /** a ram, a sapper: whoever is there to break the wall */
  breacher?: boolean
  /** how wide (m; left out: 0.45) */
  r?: number
}

export interface WallBlow extends HitEffects {
  foe: number
  damage: number
  faction: FactionId
  source: ShotSource
  /** where it came from, and which way it pushes (unit, over the ground) */
  x: number
  z: number
  dirX: number
  dirZ: number
}

export interface ShotSpec extends HitEffects {
  faction: FactionId
  source: ShotSource
  look: ShotLook
  damage: number
  radius: number
  gravity: number
  /** drawn size (m) */
  size: number
  /** runs on along the ground after it lands */
  roll?: number
  rollSpeed?: number
  /** leaves ground that goes on hurting (magma) or slowing (frost): seconds, and damage a second */
  zone?: number
  zoneDamage?: number
  /** breaks into this many smaller ones */
  shards?: number
}

export interface Shot {
  id: number
  spec: ShotSpec
  p: Vec3
  v: Vec3
  age: number
}

export interface Roller {
  id: number
  spec: ShotSpec
  x: number
  z: number
  dirX: number
  dirZ: number
  left: number
  length: number
  hit: Set<number>
}

export interface Zone {
  id: number
  spec: ShotSpec
  x: number
  z: number
  radius: number
  left: number
  life: number
  tick: number
}

export interface Impact extends Vec3 {
  spec: ShotSpec
  hits: number
}

export interface ShotsHost {
  foes: () => readonly WallFoe[]
  hit: (blow: WallBlow) => void
}

export const SHOTS = {
  most: 160,
  /** what the edge of a blast still does */
  edge: 0.4,
  /** a body is struck between its feet and this high (m) */
  tall: 1.9,
  zoneTick: 0.5,
  shardSpeed: 9,
} as const

export class SiegeShots {
  readonly flying: Shot[] = []
  readonly rollers: Roller[] = []
  readonly zones: Zone[] = []
  /** what came down in the last step */
  readonly impacts: Impact[] = []
  private next = 1
  private readonly host: ShotsHost
  private readonly ground: (x: number, z: number) => number
  private readonly solidAt: (x: number, y: number, z: number) => boolean

  constructor(host: ShotsHost, ground: (x: number, z: number) => number, solidAt: (x: number, y: number, z: number) => boolean = () => false) {
    this.host = host
    this.ground = ground
    this.solidAt = solidAt
  }

  fire(spec: ShotSpec, from: Vec3, v: Vec3): Shot {
    if (this.flying.length >= SHOTS.most) this.flying.shift()
    const shot: Shot = { id: this.next++, spec, p: { x: from.x, y: from.y, z: from.z }, v: { x: v.x, y: v.y, z: v.z }, age: 0 }
    this.flying.push(shot)
    return shot
  }

  clear(): void {
    this.flying.length = this.rollers.length = this.zones.length = this.impacts.length = 0
  }

  step(dt: number): void {
    this.impacts.length = 0
    if (!(dt > 0)) return
    const foes = this.host.foes()
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const s = this.flying[i]
      // half a metre at a time, so a fast lance never skips a thin body
      const n = Math.min(24, Math.max(1, Math.ceil((Math.hypot(s.v.x, s.v.y, s.v.z) * dt) / 0.5)))
      const h = dt / n
      for (let k = 0; k < n; k++) {
        s.p.x += s.v.x * h
        s.p.z += s.v.z * h
        s.p.y += s.v.y * h - 0.5 * s.spec.gravity * h * h
        s.v.y -= s.spec.gravity * h
        s.age += h
        if (this.lands(s, foes)) {
          this.flying.splice(i, 1)
          break
        }
      }
      if (s.age > 12) {
        const at = this.flying.indexOf(s)
        if (at >= 0) this.flying.splice(at, 1)
      }
    }
    for (let i = this.rollers.length - 1; i >= 0; i--) {
      const r = this.rollers[i]
      const go = Math.min(r.left, (r.spec.rollSpeed ?? 10) * dt)
      r.x += r.dirX * go
      r.z += r.dirZ * go
      r.left -= go
      for (const f of foes) {
        if (r.hit.has(f.id) || (f.y ?? this.ground(f.x, f.z)) > this.ground(r.x, r.z) + 1.5) continue
        const along = (f.x - r.x) * r.dirX + (f.z - r.z) * r.dirZ
        const across = Math.abs((f.x - r.x) * r.dirZ - (f.z - r.z) * r.dirX)
        // (the front, and the metre it covered in this step)
        if (across > r.spec.radius + (f.r ?? 0.45) || along > 0.8 || along < -0.8 - go) continue
        r.hit.add(f.id)
        this.blow(r.spec, f, r.x, r.z, 1, r.dirX, r.dirZ)
      }
      if (r.left <= 0 || this.solidAt(r.x, this.ground(r.x, r.z) + 0.5, r.z)) this.rollers.splice(i, 1)
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]
      z.left -= dt
      z.tick -= dt
      if (z.tick <= 0) {
        z.tick += SHOTS.zoneTick
        for (const f of foes) {
          if (Math.hypot(f.x - z.x, f.z - z.z) > z.radius || (f.y ?? 0) > this.ground(z.x, z.z) + 1.5) continue
          const { faction, source, burn, slow } = z.spec
          this.host.hit({ foe: f.id, damage: (z.spec.zoneDamage ?? 0) * SHOTS.zoneTick, faction, source, x: z.x, z: z.z, dirX: 0, dirZ: 0, burn, slow })
        }
      }
      if (z.left <= 0) this.zones.splice(i, 1)
    }
  }

  private lands(s: Shot, foes: readonly WallFoe[]): boolean {
    const { p, spec } = s
    const ground = this.ground(p.x, p.z)
    let direct = p.y <= ground || (s.age > 0.12 && this.solidAt(p.x, p.y, p.z))
    if (!direct)
      for (const f of foes) {
        const feet = f.y ?? this.ground(f.x, f.z)
        if (p.y < feet || p.y > feet + SHOTS.tall || Math.hypot(f.x - p.x, f.z - p.z) > (f.r ?? 0.45) + spec.size * 0.5) continue
        direct = true
        break
      }
    if (!direct) return false
    p.y = Math.max(p.y, ground)
    const flat = Math.hypot(s.v.x, s.v.z) || 1
    const dirX = s.v.x / flat
    const dirZ = s.v.z / flat
    const struck = new Set<number>()
    for (const f of foes) {
      const feet = f.y ?? this.ground(f.x, f.z)
      const up = Math.max(0, feet - p.y, p.y - feet - SHOTS.tall)
      const d = Math.max(0, Math.hypot(f.x - p.x, f.z - p.z) - (f.r ?? 0.45))
      if (Math.hypot(d, up) > spec.radius) continue
      struck.add(f.id)
      const k = d < 1e-3 ? null : Math.hypot(f.x - p.x, f.z - p.z)
      this.blow(spec, f, p.x, p.z, 1 - (1 - SHOTS.edge) * Math.min(1, d / spec.radius), k ? (f.x - p.x) / k : dirX, k ? (f.z - p.z) / k : dirZ)
    }
    this.impacts.push({ x: p.x, y: p.y, z: p.z, spec, hits: struck.size })
    if (spec.roll) this.rollers.push({ id: this.next++, spec, x: p.x, z: p.z, dirX, dirZ, left: spec.roll, length: spec.roll, hit: struck })
    if (spec.zone) this.zones.push({ id: this.next++, spec, x: p.x, z: p.z, radius: spec.radius * 0.8, left: spec.zone, life: spec.zone, tick: SHOTS.zoneTick })
    if (spec.shards) {
      const small: ShotSpec = { ...spec, look: 'shard', damage: spec.damage * 0.3, radius: spec.radius * 0.35, size: spec.size * 0.4, shards: 0, zone: 0, gravity: 18 }
      for (let i = 0; i < spec.shards; i++) {
        // a fan ahead of where it struck
        const a = Math.atan2(dirX, dirZ) + ((i + 0.5) / spec.shards - 0.5) * 3.2
        this.fire(small, { x: p.x + Math.sin(a) * 0.4, y: p.y + 0.5, z: p.z + Math.cos(a) * 0.4 }, { x: Math.sin(a) * SHOTS.shardSpeed, y: 5 + (i % 3) * 1.4, z: Math.cos(a) * SHOTS.shardSpeed })
      }
    }
    return true
  }

  private blow(spec: ShotSpec, f: WallFoe, x: number, z: number, share: number, dirX: number, dirZ: number): void {
    const { faction, source, burn, slow, freeze, stagger } = spec
    this.host.hit({
      foe: f.id, faction, source, x, z, dirX, dirZ, burn, slow, freeze, stagger,
      damage: spec.damage * share,
      knock: spec.knock && spec.knock * share,
      launch: spec.launch && spec.launch * share,
    })
  }
}
