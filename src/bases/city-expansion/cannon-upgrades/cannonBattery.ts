// The cannons at work (pure): they swing, load, kick and shoot; shells fly their arc, burst, burn and run on as waves.
// It tells the host who is hit and how, and changes nobody. No chance in it: the same calls give the same siege.
// y up, yaw `atan2(x, z)` as everywhere in the game. Foes and blows have the shape the upper-wall defense uses.
import { clamp } from '../../core/index.ts'
import type { FactionId } from '../../core/index.ts'
import { type Arsenal, type CannonTier, TIERS, ammoAt } from './cannonTiers.ts'
import type { AmmoEffects, AmmoId, AmmoSpec } from './elementalAmmoTypes.ts'

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** An enemy. The array may be the owner's own objects. */
export interface CannonFoe {
  id: number
  x: number
  z: number
  /** Feet; left out: on the ground. */
  y?: number
  vx?: number
  vz?: number
  /** A ram, a sapper: whoever is there to break the wall. */
  breacher?: boolean
  /** How wide (m; left out: 0.45). */
  r?: number
}

export interface CannonBlow extends AmmoEffects {
  foe: number
  damage: number
  faction: FactionId
  source: 'cannon'
  cannon: string
  ammo: AmmoId
  /** 'ground' for each half second in a burning pool. */
  by: 'shell' | 'wave' | 'ground'
  /** Where it came from, and which way it pushes (unit, over the ground). */
  x: number
  z: number
  dirX: number
  dirZ: number
}

export interface BatteryHost {
  foes: () => readonly CannonFoe[]
  hit: (blow: CannonBlow) => void
  /** Height of the ground. */
  ground: (x: number, z: number) => number
  /** Masonry a shell bursts on. */
  solidAt?: (x: number, y: number, z: number) => boolean
}

/** A bastion's platform: its middle, its floor, and the way out from the wall. */
export interface CannonMount {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  /** How far down it can look (radians, below 0) where a high sill is in the way; left out: `BATTERY.down`. */
  down?: number
}

export const BATTERY = {
  /** The trunnions over the platform and the mouth ahead of them (m), by tier. */
  hinge: { 1: 1.15, 2: 1.28, 3: 1.38 },
  muzzle: { 1: 1.55, 2: 1.95, 3: 2.3 },
  /** How far it swings to a side, down and up (radians), and how fast a gunner turns it (rad/s). */
  yaw: 0.95,
  down: -0.5,
  up: 1.22,
  slewYaw: 0.9,
  slewPitch: 0.6,
  /** A gunner fires when this near the mark (radians), and looks round for a better one this often (s). */
  true: 0.015,
  think: 0.4,
  /** What the rim of a blast still does. */
  edge: 0.4,
  /** A body is struck between its feet and this high (m). */
  tall: 1.9,
  zoneTick: 0.5,
  /** A shell that never lands is gone after this long (s). */
  life: 12,
  most: 200,
} as const

export interface Cannon {
  readonly id: string
  readonly faction: FactionId
  tier: CannonTier
  ammo: AmmoId
  /** The ammunition at this tier. */
  spec: AmmoSpec
  /** The trunnions at rest. */
  x: number
  y: number
  z: number
  readonly floor: number
  readonly out: number
  readonly down: number
  /** From `out`, and up (radians). */
  yaw: number
  pitch: number
  /** Seconds until it is loaded, of `loadTime`. */
  load: number
  loadTime: number
  /** Seconds since the last projectile left. */
  since: number
  /** 'gunner' picks its own marks; 'player' is swung and fired by hand; null: nobody there, nobody loads. */
  crew: 'gunner' | 'player' | null
  /** Shots of a volley still to come, and seconds to the next. */
  volley: number
  next: number
  think: number
  target: number | null
}

export interface Shell {
  readonly id: number
  readonly cannon: string
  readonly spec: AmmoSpec
  readonly p: Vec3
  readonly v: Vec3
  age: number
  /** Whom a piercing one has been through. */
  readonly met: Set<number>
}

export interface Wave {
  readonly id: number
  readonly cannon: string
  readonly spec: AmmoSpec
  x: number
  z: number
  readonly dirX: number
  readonly dirZ: number
  left: number
  readonly met: Set<number>
}

export interface Pool {
  readonly id: number
  readonly cannon: string
  readonly spec: AmmoSpec
  readonly x: number
  readonly z: number
  readonly radius: number
  left: number
  tick: number
}

/** What happened in a step, for looks, sounds and the camera. */
export type CannonEvent =
  /** `n`: which projectile of a volley (0 the first). */
  | { type: 'fired'; cannon: string; tier: CannonTier; spec: AmmoSpec; n: number; from: Vec3; dir: Vec3 }
  /** `wall`: it burst on masonry, not on the ground. */
  | { type: 'impact'; cannon: string; tier: CannonTier; spec: AmmoSpec; at: Vec3; dirX: number; dirZ: number; hits: number; wall: boolean }
  /** A piercing blade went through somebody. */
  | { type: 'cut'; spec: AmmoSpec; at: Vec3; dirX: number; dirZ: number }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const toward = (from: number, to: number, most: number): number => from + clamp(to - from, -most, most)

// ---- arcs ----

/** The angle (radians up) that carries a shot of `speed` over `flat` metres to `rise`, the lower or the higher one; null: too far. */
export function pitchFor(flat: number, rise: number, speed: number, g: number, high = false): number | null {
  const s2 = speed * speed
  const d = s2 * s2 - g * (g * flat * flat + 2 * rise * s2)
  return d < 0 ? null : Math.atan2(s2 + (high ? 1 : -1) * Math.sqrt(d), g * flat)
}

export const flightAt = (from: Vec3, v: Vec3, g: number, t: number): Vec3 => ({
  x: from.x + v.x * t, y: from.y + v.y * t - 0.5 * g * t * t, z: from.z + v.z * t,
})

export function muzzleOf(c: Cannon): { from: Vec3; dir: Vec3 } {
  const a = c.out + c.yaw
  const flat = Math.cos(c.pitch)
  const dir = { x: Math.sin(a) * flat, y: Math.sin(c.pitch), z: Math.cos(a) * flat }
  const m = BATTERY.muzzle[c.tier]
  return { from: { x: c.x + dir.x * m, y: c.y + dir.y * m, z: c.z + dir.z * m }, dir }
}

export interface Lay {
  yaw: number
  pitch: number
}

/** The aim that hits a point by the higher or the lower arc; null when it is out of reach or out of the swing. */
function layBy(c: Cannon, x: number, y: number, z: number, high: boolean): Lay | null {
  const yaw = wrap(Math.atan2(x - c.x, z - c.z) - c.out)
  if (Math.abs(yaw) > BATTERY.yaw) return null
  const far = Math.hypot(x - c.x, z - c.z)
  const m = BATTERY.muzzle[c.tier]
  // The shell leaves at the mouth, which moves with the pitch: a few rounds settle it.
  let pitch = high ? 1 : 0
  for (let i = 0; i < 12; i++) {
    const flat = far - Math.cos(pitch) * m
    const p = flat > 0.5 ? pitchFor(flat, y - c.y - Math.sin(pitch) * m, c.spec.speed, c.spec.gravity, high) : null
    if (p === null) return null
    pitch = p
  }
  return pitch >= c.down && pitch <= BATTERY.up ? { yaw, pitch } : null
}

/** The aim that hits a point. A mortar shoots straight at what is too near to drop one on. */
export function layOn(c: Cannon, x: number, y: number, z: number): Lay | null {
  return (c.spec.arc === 'high' ? layBy(c, x, y, z, true) : null) ?? layBy(c, x, y, z, false)
}

// ---- the kick ----

export interface Recoil {
  /** Metres back along the platform's rails. */
  slide: number
  /** How far the mouth jumps up (radians). */
  jump: number
  /** 0-1: how hard the carriage is pressed down. */
  squat: number
}

/**
 * The kick `since` seconds after a shot: thrown back in a few hundredths, held a moment by the ropes or the cylinders,
 * then run out again slowly. The steeper it shoots, the less it runs back and the harder it is pressed down.
 */
export function recoilAt(since: number, tier: CannonTier, kick: number, pitch: number, out: Recoil = { slide: 0, jump: 0, squat: 0 }): Recoil {
  const t = TIERS[tier]
  const back = 0.08
  const hold = back + 0.1
  out.slide = out.jump = out.squat = 0
  if (!(since >= 0) || since >= t.settle) return out
  let k = 1
  if (since < back) k = Math.sin((since / back) * Math.PI * 0.5)
  else if (since > hold) {
    const u = (since - hold) / (t.settle - hold)
    k = 1 - u * u * (3 - 2 * u)
  }
  const flat = Math.cos(pitch)
  out.slide = t.kick * kick * k * flat
  const shock = since < back ? since / back : Math.exp(-(since - back) * 9) * Math.max(0, 1 - since / t.settle)
  out.jump = 0.075 * kick * shock * flat
  out.squat = kick * shock * (0.35 + 0.65 * Math.abs(Math.sin(pitch)))
  return out
}

export const recoilOf = (c: Cannon, out?: Recoil): Recoil => recoilAt(c.since, c.tier, c.spec.kick, c.pitch, out)

// ---- the battery ----

/** Does a shell that burst `up` metres over the ground reach it? One broken on a ram's roof does; high on a wall, not. */
export const marksGround = (up: number, wall: boolean): boolean => up <= (wall ? 1.5 : 3)

export class CannonBattery {
  readonly faction: FactionId
  readonly cannons: readonly Cannon[]
  readonly shells: Shell[] = []
  readonly waves: Wave[] = []
  readonly pools: Pool[] = []
  /** What happened in the last step. */
  readonly events: CannonEvent[] = []
  /** What a cyclone drives them away from. */
  gate: { x: number; z: number } | null
  private readonly host: BatteryHost
  private readonly early: CannonEvent[] = []
  private ids = 1

  /** One cannon for every mount the arsenal knows. */
  constructor(arsenal: Arsenal, mounts: readonly CannonMount[], host: BatteryHost, gate: { x: number; z: number } | null = null) {
    this.faction = arsenal.faction
    this.host = host
    this.gate = gate
    this.cannons = mounts.flatMap((m, i) => {
      const fit = arsenal.cannons.find((c) => c.id === m.id)
      if (!fit) return []
      const spec = ammoAt(fit.ammo, fit.tier)
      const c: Cannon = {
        id: m.id, faction: arsenal.faction, tier: fit.tier, ammo: fit.ammo, spec,
        x: m.x, y: m.y + BATTERY.hinge[fit.tier], z: m.z, floor: m.y, out: m.yaw, down: m.down ?? BATTERY.down,
        yaw: 0, pitch: 0.1, load: 0, loadTime: spec.reload, since: 99, crew: 'gunner', volley: 0, next: 0,
        // (they do not all look round in the same tick)
        think: (i % 5) * 0.08, target: null,
      }
      return [c]
    })
  }

  get(id: string): Cannon | null {
    return this.cannons.find((c) => c.id === id) ?? null
  }

  /** After an upgrade or a change of ammunition. A cannon that changed starts loading anew. */
  refit(arsenal: Arsenal): void {
    for (const c of this.cannons) {
      const fit = arsenal.cannons.find((x) => x.id === c.id)
      if (!fit || (fit.tier === c.tier && fit.ammo === c.ammo)) continue
      c.tier = fit.tier
      c.ammo = fit.ammo
      c.spec = ammoAt(fit.ammo, fit.tier)
      c.y = c.floor + BATTERY.hinge[fit.tier]
      c.load = c.loadTime = c.spec.reload
      c.since = 99
      c.volley = 0
      c.target = null
    }
  }

  /** A player's hands on it (radians). */
  swing(c: Cannon, yaw: number, pitch: number): void {
    c.yaw = clamp(c.yaw + yaw, -BATTERY.yaw, BATTERY.yaw)
    c.pitch = clamp(c.pitch + pitch, c.down, BATTERY.up)
  }

  /** Lets go. False while it is loading. */
  fire(c: Cannon): boolean {
    if (c.load > 0 || c.volley > 0) return false
    c.load = c.loadTime = c.spec.reload
    if (c.spec.every > 0) {
      c.volley = c.spec.count
      c.next = 0
      this.volley(c, 0)
    } else {
      for (let i = 0; i < c.spec.count; i++) this.launch(c, i)
      this.shot(c, 0)
    }
    return true
  }

  /** The way its shell would go now, from the mouth to the ground, for a preview. */
  arc(c: Cannon, points = 24): Vec3[] {
    const { from, dir } = muzzleOf(c)
    const { speed: s, gravity: g } = c.spec
    const v = { x: dir.x * s, y: dir.y * s, z: dir.z * s }
    let a = 0
    let b: number = BATTERY.life
    for (let t = 0.05; t < b; t += 0.05) {
      const p = flightAt(from, v, g, t)
      if (p.y <= this.host.ground(p.x, p.z) || this.host.solidAt?.(p.x, p.y, p.z)) b = t
      else a = t
    }
    for (let i = 0; i < 10; i++) {
      const m = (a + b) / 2
      const p = flightAt(from, v, g, m)
      if (p.y <= this.host.ground(p.x, p.z) || this.host.solidAt?.(p.x, p.y, p.z)) b = m
      else a = m
    }
    return Array.from({ length: points }, (_, i) => flightAt(from, v, g, (b * i) / (points - 1)))
  }

  clear(): void {
    this.shells.length = this.waves.length = this.pools.length = this.events.length = this.early.length = 0
    for (const c of this.cannons) {
      c.volley = 0
      c.target = null
    }
  }

  step(dt: number): void {
    this.events.length = 0
    this.events.push(...this.early.splice(0))
    if (!(dt > 0)) return
    const foes = this.host.foes()
    this.fly(dt, foes)
    this.run(dt, foes)
    this.burn(dt, foes)
    for (const c of this.cannons) this.serve(c, dt, foes)
    this.events.push(...this.early.splice(0))
  }

  // ---- crews ----

  private serve(c: Cannon, dt: number, foes: readonly CannonFoe[]): void {
    c.since += dt
    if (c.volley > 0) this.volley(c, dt)
    if (c.crew === null) return
    c.load = Math.max(0, c.load - dt)
    if (c.crew !== 'gunner') return
    c.think -= dt
    let foe = c.target === null ? undefined : foes.find((f) => f.id === c.target)
    let at = foe && this.lead(c, foe)
    if (c.think <= 0 || !at) {
      if (c.think <= 0) c.think = BATTERY.think
      foe = this.choose(c, foes)
      at = foe && this.lead(c, foe)
      c.target = foe?.id ?? null
    }
    if (!at) return
    c.yaw = toward(c.yaw, at.yaw, BATTERY.slewYaw * dt)
    c.pitch = toward(c.pitch, at.pitch, BATTERY.slewPitch * dt)
    if (c.load <= 0 && c.volley <= 0 && Math.abs(c.yaw - at.yaw) < BATTERY.true && Math.abs(c.pitch - at.pitch) < BATTERY.true) this.fire(c)
  }

  /** The aim ahead of somebody who walks. (One arc or the other all the way: their flights take very different times.) */
  private lead(c: Cannon, f: CannonFoe): Lay | null {
    return (c.spec.arc === 'high' ? this.leadBy(c, f, true) : null) ?? this.leadBy(c, f, false)
  }

  private leadBy(c: Cannon, f: CannonFoe, high: boolean): Lay | null {
    let at: Lay | null = null
    let t = 0
    for (let i = 0; i < 5; i++) {
      const x = f.x + (f.vx ?? 0) * t
      const z = f.z + (f.vz ?? 0) * t
      // (a blast at their feet, a blade at their chest)
      at = layBy(c, x, (f.y ?? this.host.ground(x, z)) + (c.spec.pierces ? 1 : 0.3), z, high)
      if (!at) return null
      if (!f.vx && !f.vz) return at
      const flat = Math.hypot(x - c.x, z - c.z) - Math.cos(at.pitch) * BATTERY.muzzle[c.tier]
      t = flat / (c.spec.speed * Math.cos(at.pitch))
    }
    return at
  }

  private choose(c: Cannon, foes: readonly CannonFoe[]): CannonFoe | undefined {
    let best: CannonFoe | undefined
    let least = Infinity
    for (const f of foes) {
      let score = Math.hypot(f.x - c.x, f.z - c.z)
      if (c.spec.wants === 'breachers' && f.breacher) score -= 1000
      if (c.spec.wants === 'crowd') for (const o of foes) if (Math.hypot(o.x - f.x, o.z - f.z) < c.spec.radius) score -= 5
      if (score < least && this.lead(c, f)) {
        best = f
        least = score
      }
    }
    return best
  }

  // ---- shooting ----

  private volley(c: Cannon, dt: number): void {
    c.next -= dt
    while (c.volley > 0 && c.next <= 1e-9) {
      const n = c.spec.count - c.volley
      this.launch(c, n)
      this.shot(c, n)
      c.volley--
      c.next += c.spec.every
    }
  }

  private shot(c: Cannon, n: number): void {
    c.since = 0
    this.early.push({ type: 'fired', cannon: c.id, tier: c.tier, spec: c.spec, n, ...muzzleOf(c) })
  }

  private launch(c: Cannon, n: number): void {
    const { from, dir } = muzzleOf(c)
    const { speed: s, count, spread, every } = c.spec
    // A volley fans from side to side; a scatter fills its cone evenly, turned a little for every shell.
    let side = 0
    let up = 0
    if (count > 1 && every > 0) side = spread * ((n / (count - 1)) * 2 - 1)
    else if (count > 1) {
      const a = n * 2.39996 + this.ids
      const r = spread * Math.sqrt((n + 0.5) / count)
      side = Math.cos(a) * r
      up = Math.sin(a) * r
    }
    const yaw = Math.atan2(dir.x, dir.z) + side
    const pitch = c.pitch + up
    if (this.shells.length >= BATTERY.most) this.shells.shift()
    this.shells.push({
      id: this.ids++, cannon: c.id, spec: c.spec, p: { ...from }, age: 0, met: new Set(),
      v: { x: Math.sin(yaw) * Math.cos(pitch) * s, y: Math.sin(pitch) * s, z: Math.cos(yaw) * Math.cos(pitch) * s },
    })
  }

  private fly(dt: number, foes: readonly CannonFoe[]): void {
    const { ground, solidAt } = this.host
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i]
      const { p, v, spec } = s
      // half a metre at a time, so a fast lance never skips a thin body
      const n = clamp(Math.ceil((Math.hypot(v.x, v.y, v.z) * dt) / 0.5), 1, 64)
      const h = dt / n
      let done = false
      for (let k = 0; k < n && !done; k++) {
        p.x += v.x * h
        p.z += v.z * h
        p.y += v.y * h - 0.5 * spec.gravity * h * h
        v.y -= spec.gravity * h
        s.age += h
        const floor = ground(p.x, p.z)
        const wall = s.age > 0.1 && p.y > floor && !!solidAt?.(p.x, p.y, p.z)
        done = wall || p.y <= floor
        if (!done)
          for (const f of foes) {
            const feet = f.y ?? ground(f.x, f.z)
            const wide = (f.r ?? 0.45) + (spec.pierces ? spec.radius : spec.size * 0.5)
            if (p.y < feet || p.y > feet + BATTERY.tall || Math.hypot(f.x - p.x, f.z - p.z) > wide) continue
            if (!spec.pierces) {
              done = true
              break
            }
            if (s.met.has(f.id)) continue
            s.met.add(f.id)
            const flat = Math.hypot(v.x, v.z) || 1
            this.blow(s, f, p.x, p.z, 1, v.x / flat, v.z / flat, 'shell')
            this.events.push({ type: 'cut', spec, at: { x: f.x, y: p.y, z: f.z }, dirX: v.x / flat, dirZ: v.z / flat })
          }
        if (done) this.burst(s, foes, wall)
      }
      if (done || s.age > BATTERY.life) this.shells.splice(i, 1)
    }
  }

  private burst(s: Shell, foes: readonly CannonFoe[], wall: boolean): void {
    const { spec, p, v } = s
    const { ground } = this.host
    p.y = Math.max(p.y, ground(p.x, p.z))
    const flat = Math.hypot(v.x, v.z) || 1
    const dirX = v.x / flat
    const dirZ = v.z / flat
    const met = new Set<number>()
    if (!spec.pierces)
      for (const f of foes) {
        const feet = f.y ?? ground(f.x, f.z)
        const up = Math.max(0, feet - p.y, p.y - feet - BATTERY.tall)
        const far = Math.hypot(f.x - p.x, f.z - p.z)
        const d = Math.hypot(Math.max(0, far - (f.r ?? 0.45)), up)
        if (d > spec.radius) continue
        met.add(f.id)
        let ax = far > 0.05 ? (f.x - p.x) / far : dirX
        let az = far > 0.05 ? (f.z - p.z) / far : dirZ
        if (spec.fromGate) {
          const gx = this.gate ? f.x - this.gate.x : dirX
          const gz = this.gate ? f.z - this.gate.z : dirZ
          const g = Math.hypot(gx, gz)
          ax = g > 0.05 ? gx / g : dirX
          az = g > 0.05 ? gz / g : dirZ
        }
        this.blow(s, f, p.x, p.z, 1 - (1 - BATTERY.edge) * (d / spec.radius), ax, az, 'shell')
      }
    const tier = this.get(s.cannon)?.tier ?? 1
    this.events.push({ type: 'impact', cannon: s.cannon, tier, spec, at: { ...p }, dirX, dirZ, hits: met.size, wall })
    if (!marksGround(p.y - ground(p.x, p.z), wall)) return
    if (spec.wave) this.waves.push({ id: this.ids++, cannon: s.cannon, spec, x: p.x, z: p.z, dirX, dirZ, left: spec.wave.run, met })
    if (spec.zone) this.pools.push({ id: this.ids++, cannon: s.cannon, spec, x: p.x, z: p.z, radius: spec.radius * 0.8, left: spec.zone.time, tick: BATTERY.zoneTick })
  }

  private run(dt: number, foes: readonly CannonFoe[]): void {
    const { ground, solidAt } = this.host
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]
      const { speed, half, run } = w.spec.wave!
      const go = Math.min(w.left, speed * dt)
      w.x += w.dirX * go
      w.z += w.dirZ * go
      w.left -= go
      for (const f of foes) {
        if (w.met.has(f.id) || (f.y ?? ground(f.x, f.z)) > ground(w.x, w.z) + 1.5) continue
        const along = (f.x - w.x) * w.dirX + (f.z - w.z) * w.dirZ
        const across = Math.abs((f.x - w.x) * w.dirZ - (f.z - w.z) * w.dirX)
        // (its front, and the ground it covered in this step)
        if (across > half + (f.r ?? 0.45) || along > 0.8 || along < -0.8 - go) continue
        w.met.add(f.id)
        this.blow(w, f, w.x, w.z, 0.5 + 0.5 * (w.left / run), w.dirX, w.dirZ, 'wave')
      }
      if (w.left <= 0 || solidAt?.(w.x, ground(w.x, w.z) + 0.5, w.z)) this.waves.splice(i, 1)
    }
  }

  private burn(dt: number, foes: readonly CannonFoe[]): void {
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const z = this.pools[i]
      z.left -= dt
      z.tick -= dt
      while (z.tick <= 1e-9 && z.left > -BATTERY.zoneTick) {
        z.tick += BATTERY.zoneTick
        for (const f of foes) {
          if (Math.hypot(f.x - z.x, f.z - z.z) > z.radius + (f.r ?? 0.45)) continue
          if ((f.y ?? this.host.ground(f.x, f.z)) > this.host.ground(z.x, z.z) + 1.5) continue
          this.host.hit({
            foe: f.id, damage: z.spec.zone!.dps * BATTERY.zoneTick, faction: z.spec.faction, source: 'cannon', cannon: z.cannon, ammo: z.spec.id,
            by: 'ground', x: z.x, z: z.z, dirX: 0, dirZ: 0, burn: z.spec.burn,
          })
        }
      }
      if (z.left <= 0) this.pools.splice(i, 1)
    }
  }

  private blow(s: { cannon: string; spec: AmmoSpec }, f: CannonFoe, x: number, z: number, share: number, dirX: number, dirZ: number, by: CannonBlow['by']): void {
    const a = s.spec
    this.host.hit({
      foe: f.id, faction: a.faction, source: 'cannon', cannon: s.cannon, ammo: a.id, by, x, z, dirX, dirZ,
      damage: a.damage * share * (f.breacher ? a.breacherK : 1),
      knock: a.knock && a.knock * share,
      launch: a.launch && a.launch * share,
      stagger: a.stagger, burn: a.burn, slow: a.slow,
      freeze: a.freezesBreachersOnly && !f.breacher ? undefined : a.freeze,
    })
  }
}
