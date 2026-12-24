// The Elemental Wall Cannons (pure): who stands at them, how they swing, load, kick and what they throw.
import type { FactionId } from '../../core/index.ts'
import { type Vec3, landing, pitchFor } from './ballistics.ts'
import type { Bastion } from './rampartWalkway.ts'
import type { ShotSpec, SiegeShots, WallFoe } from './siegeShots.ts'

export const CANNON = {
  /** the barrel's hinge over the platform, and how far ahead of it the shell leaves (m) */
  hinge: 1.55,
  muzzle: 1.95,
  /** how far it swings to a side, down and up (radians), and how fast (rad/s) */
  yaw: 0.87,
  down: -0.24,
  up: 0.6,
  slewYaw: 1.5,
  slewPitch: 0.9,
  speed: 34,
  gravity: 14,
  /** seconds to load: with a gunner, and a player's quicker hands */
  reload: 5.5,
  playerReload: 4,
  /** the kick: metres back, seconds to come forward again */
  kick: 0.55,
  kickTime: 0.9,
  /** where its gunner stands (m behind the hinge), and from how near it can be taken */
  stand: 1.9,
  reach: 2.1,
  /** radians a pixel of drag */
  look: 0.0022,
  /** a gunner lets go when this near its mark (radians) */
  true: 0.02,
} as const

export const CANNON_NAMES: Readonly<Record<FactionId, { gun: string; shell: string }>> = {
  flame: { gun: 'Slagmaw', shell: 'Magma shell' },
  tide: { gun: 'Rimecaller', shell: 'Frost mortar' },
  stone: { gun: 'Gravelord', shell: 'Iron-shatter boulder' },
  gale: { gun: 'Skybreaker', shell: 'Shockwave blast' },
}

export const CANNON_SHELLS: Readonly<Record<FactionId, ShotSpec>> = {
  flame: { faction: 'flame', source: 'cannon', look: 'magma', damage: 70, radius: 4.6, gravity: CANNON.gravity, size: 0.62, burn: 4, knock: 4, zone: 6, zoneDamage: 12 },
  tide: { faction: 'tide', source: 'cannon', look: 'frost', damage: 55, radius: 5.4, gravity: CANNON.gravity, size: 0.62, freeze: 1.8, slow: 4, zone: 5 },
  stone: { faction: 'stone', source: 'cannon', look: 'shatter', damage: 95, radius: 3.4, gravity: CANNON.gravity, size: 0.72, knock: 7, stagger: 1, shards: 7 },
  gale: { faction: 'gale', source: 'cannon', look: 'shock', damage: 48, radius: 7, gravity: CANNON.gravity, size: 0.66, knock: 15, launch: 6 },
}

/** Seconds to load are this many times `CANNON`'s: Gale's light shells go in quicker, so that it strikes and shoves more
 *  often where the others strike harder. */
export const CANNON_LOAD: Readonly<Record<FactionId, number>> = { flame: 1, tide: 1, stone: 1, gale: 0.86 }

export type Gunner = 'player' | number

export interface WallCannon {
  id: string
  /** the hinge, and the way out from the wall */
  x: number
  y: number
  z: number
  out: number
  /** from `out` (+ = to its left, as yaw goes), and up */
  yaw: number
  pitch: number
  /** seconds until it is loaded, of `loadTime` */
  load: number
  loadTime: number
  /** seconds since it fired */
  since: number
  gunner: Gunner | null
}

export interface Muzzle {
  from: Vec3
  v: Vec3
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const toward = (from: number, to: number, most: number): number => from + clamp(to - from, -most, most)

export const makeCannon = (b: Bastion): WallCannon => ({
  id: b.id.replace('bastion', 'cannon'),
  x: b.mount.x, y: b.mount.y + CANNON.hinge, z: b.mount.z, out: b.mount.yaw,
  yaw: 0, pitch: 0.06, load: 0, loadTime: CANNON.reload, since: 99, gunner: null,
})

export function muzzleOf(c: WallCannon): Muzzle {
  const a = c.out + c.yaw
  const flat = Math.cos(c.pitch)
  const d = { x: Math.sin(a) * flat, y: Math.sin(c.pitch), z: Math.cos(a) * flat }
  const { muzzle: m, speed: s } = CANNON
  return { from: { x: c.x + d.x * m, y: c.y + d.y * m, z: c.z + d.z * m }, v: { x: d.x * s, y: d.y * s, z: d.z * s } }
}

/** Where its gunner stands, facing along the barrel: they walk round with it. */
export function gunnerSpot(c: WallCannon, back: number = CANNON.stand): { x: number; y: number; z: number; yaw: number } {
  // (part of the swing only: the platform is not that wide)
  const a = c.out + c.yaw * 0.6
  return { x: c.x - Math.sin(a) * back, y: c.y - CANNON.hinge, z: c.z - Math.cos(a) * back, yaw: c.out + c.yaw }
}

/** How far back the barrel is from its kick (m). */
export function recoilOf(c: WallCannon): number {
  const t = c.since
  if (t >= CANNON.kickTime) return 0
  const hit = 0.07
  if (t < hit) return CANNON.kick * Math.sin((t / hit) * Math.PI * 0.5)
  const u = (t - hit) / (CANNON.kickTime - hit)
  return CANNON.kick * (1 - u) ** 2 * (1 + 2 * u)
}

/** The swing that hits a point (radians from `out`, and up); null when it cannot. */
export function layOn(c: WallCannon, x: number, y: number, z: number): { yaw: number; pitch: number } | null {
  const yaw = wrap(Math.atan2(x - c.x, z - c.z) - c.out)
  if (Math.abs(yaw) > CANNON.yaw) return null
  // the shell leaves at the muzzle, which moves with the pitch: a few rounds settle it
  let pitch: number | null = 0
  for (let i = 0; i < 5; i++) {
    const flat: number = Math.hypot(x - c.x, z - c.z) - Math.cos(pitch) * CANNON.muzzle
    pitch = flat > 1 ? pitchFor(flat, y - c.y - Math.sin(pitch) * CANNON.muzzle, CANNON.speed, CANNON.gravity) : null
    if (pitch === null) return null
  }
  return pitch < CANNON.down || pitch > CANNON.up ? null : { yaw, pitch }
}

export interface CannonShot {
  cannon: WallCannon
  from: Vec3
  v: Vec3
}

export class WallCannons {
  readonly list: WallCannon[]
  readonly faction: FactionId
  /** what fired in the last step */
  readonly fired: CannonShot[] = []
  /** a gunner's first mark: the ones who break walls */
  breachersFirst = false
  private readonly shots: SiegeShots
  private readonly ground: (x: number, z: number) => number
  private readonly early: CannonShot[] = []

  constructor(faction: FactionId, bastions: readonly Bastion[], shots: SiegeShots, ground: (x: number, z: number) => number) {
    this.faction = faction
    this.list = bastions.map(makeCannon)
    this.shots = shots
    this.ground = ground
  }

  get mine(): WallCannon | null {
    return this.list.find((c) => c.gunner === 'player') ?? null
  }

  /** The cannon a player at this spot could take: one a soldier serves is handed over. */
  near(x: number, y: number, z: number): WallCannon | null {
    let best: WallCannon | null = null
    let bestD: number = CANNON.reach
    for (const c of this.list) {
      const s = gunnerSpot(c)
      const d = Math.hypot(s.x - x, s.z - z)
      if (Math.abs(s.y - y) < 1 && d < bestD) {
        best = c
        bestD = d
      }
    }
    return best
  }

  take(c: WallCannon, gunner: Gunner): void {
    for (const o of this.list) if (o.gunner === gunner) o.gunner = null
    c.gunner = gunner
  }

  leave(gunner: Gunner): void {
    for (const c of this.list) if (c.gunner === gunner) c.gunner = null
  }

  /** The player's hands on it: pixels of drag, right and down. */
  swing(c: WallCannon, dx: number, dy: number): void {
    c.yaw = clamp(c.yaw - dx * CANNON.look, -CANNON.yaw, CANNON.yaw)
    c.pitch = clamp(c.pitch - dy * CANNON.look, CANNON.down, CANNON.up)
  }

  fire(c: WallCannon): boolean {
    if (c.load > 0) return false
    const m = muzzleOf(c)
    this.shots.fire(CANNON_SHELLS[this.faction], m.from, m.v)
    c.loadTime = c.load = (c.gunner === 'player' ? CANNON.playerReload : CANNON.reload) * CANNON_LOAD[this.faction]
    c.since = 0
    this.early.push({ cannon: c, ...m })
    return true
  }

  /** Where it would strike now. */
  mark(c: WallCannon): Vec3 & { time: number } {
    const m = muzzleOf(c)
    return landing(m.from, m.v, CANNON.gravity, this.ground)
  }

  step(dt: number, foes: readonly WallFoe[]): void {
    this.fired.length = 0
    this.fired.push(...this.early.splice(0))
    for (const c of this.list) {
      c.since += dt
      // nobody there: nobody loads
      if (c.gunner !== null) c.load = Math.max(0, c.load - dt)
      if (typeof c.gunner !== 'number') continue
      const at = this.choose(c, foes)
      if (!at) continue
      c.yaw = toward(c.yaw, at.yaw, CANNON.slewYaw * 0.6 * dt)
      c.pitch = toward(c.pitch, at.pitch, CANNON.slewPitch * 0.6 * dt)
      if (c.load <= 0 && Math.abs(c.yaw - at.yaw) < CANNON.true && Math.abs(c.pitch - at.pitch) < CANNON.true) this.fire(c)
    }
    this.fired.push(...this.early.splice(0))
  }

  private choose(c: WallCannon, foes: readonly WallFoe[]): { yaw: number; pitch: number } | null {
    let best: { yaw: number; pitch: number } | null = null
    let bestD = Infinity
    for (const f of foes) {
      const d = Math.hypot(f.x - c.x, f.z - c.z)
      const score = d - (this.breachersFirst && f.breacher ? 1000 : f.breacher ? 12 : 0)
      if (score >= bestD) continue
      // ahead of somebody who walks
      const t = d / CANNON.speed
      const x = f.x + (f.vx ?? 0) * t
      const z = f.z + (f.vz ?? 0) * t
      const lay = layOn(c, x, (f.y ?? this.ground(f.x, f.z)) + 0.4, z)
      if (!lay) continue
      best = lay
      bestD = score
    }
    return best
  }
}
