// Throwing the elements from the wall (pure): where the reticle lies on the ground, how far it may, and the arc there.
import { boostOf } from '../../../game/hold-charge.ts'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { type Lob, type Vec3, lobOver } from './ballistics.ts'
import type { RampartSpace } from './rampartWalkway.ts'

/** What a hit does besides its damage. Seconds, metres and m/s. */
export interface HitEffects {
  /** pushed away from the middle (m/s) */
  knock?: number
  /** thrown up (m/s) */
  launch?: number
  stagger?: number
  burn?: number
  slow?: number
  freeze?: number
}

export interface WallAbility extends HitEffects {
  id: string
  faction: FactionId
  name: string
  /** thrown high, thrown flat, many small ones in a stream, or something that runs on along the ground */
  kind: 'lob' | 'flat' | 'stream' | 'wave'
  speed: number
  gravity: number
  /** the reach from level ground, and how wide it bites where it lands (m) */
  range: number
  radius: number
  damage: number
  cooldown: number
  /** the arms' wind-up before it leaves the hands (s) */
  windup: number
  /** streams: how many, and how long between two (s) */
  count?: number
  every?: number
  /** waves: how far they run on from where they land, and how fast */
  roll?: number
  rollSpeed?: number
  /** held before it was thrown: this many times as big (left out: 1) */
  big?: number
}

type Own = Omit<WallAbility, 'faction'>
const own = (faction: FactionId, a: Own, b: Own): readonly [WallAbility, WallAbility] => [{ faction, ...a }, { faction, ...b }]

/** Two throws a faction: one to pick somebody out, one to break up a crowd. */
export const WALL_ABILITIES: Readonly<Record<FactionId, readonly [WallAbility, WallAbility]>> = {
  flame: own('flame',
    { id: 'cinder-lob', name: 'Cinder Lob', kind: 'lob', speed: 24, gravity: 16, range: 34, radius: 3.2, damage: 34, cooldown: 1.6, windup: 0.26, burn: 3 },
    { id: 'furnace-breath', name: 'Furnace Breath', kind: 'stream', speed: 24, gravity: 9, range: 22, radius: 1.7, damage: 6, cooldown: 5, windup: 0.18, count: 18, every: 0.07, burn: 2 }),
  tide: own('tide',
    { id: 'frost-lance', name: 'Frost Lance', kind: 'flat', speed: 46, gravity: 8, range: 40, radius: 1.3, damage: 42, cooldown: 1.4, windup: 0.22, slow: 2.5 },
    { id: 'breaker-wave', name: 'Breaker Wave', kind: 'wave', speed: 20, gravity: 16, range: 26, radius: 3, damage: 26, cooldown: 6, windup: 0.34, knock: 7, slow: 2, roll: 13, rollSpeed: 11 }),
  stone: own('stone',
    { id: 'rampart-boulder', name: 'Rampart Boulder', kind: 'lob', speed: 22, gravity: 20, range: 31, radius: 2.6, damage: 52, cooldown: 2, windup: 0.34, knock: 6, stagger: 0.6 },
    { id: 'quakefall', name: 'Quakefall', kind: 'lob', speed: 17, gravity: 26, range: 25, radius: 5.4, damage: 30, cooldown: 6.5, windup: 0.42, launch: 5, stagger: 1.1 }),
  gale: own('gale',
    { id: 'keen-crescent', name: 'Keen Crescent', kind: 'flat', speed: 42, gravity: 5, range: 38, radius: 1.8, damage: 32, cooldown: 1.1, windup: 0.18, knock: 3 },
    { id: 'downdraft', name: 'Downdraft', kind: 'wave', speed: 28, gravity: 10, range: 28, radius: 3.8, damage: 16, cooldown: 5.5, windup: 0.26, knock: 13, launch: 4, roll: 9, rollSpeed: 16 }),
}

/** A throw that was held and charged to `level` (0..1): wider, harder, further along the ground. At 0 the throw as it is. */
export function chargedThrow(a: WallAbility, level: number): WallAbility {
  if (level <= 0) return a
  const { size, damage, push } = boostOf(a.faction, level)
  return {
    ...a, big: size, radius: a.radius * size, damage: a.damage * damage,
    ...(a.knock ? { knock: a.knock * push } : null),
    ...(a.launch ? { launch: a.launch * push } : null),
    ...(a.roll ? { roll: a.roll * push } : null),
  }
}

export const AIMING = {
  /** height over the target gives this much more reach a metre, up to `bonusMost` */
  bonus: 0.05,
  bonusMost: 0.45,
  /** hands lift the throw this high over the feet, and this far ahead: over a merlon's top */
  hand: 2.2,
  ahead: 0.45,
  /** nearer than this it does not go (m) */
  least: 2.5,
  /** an enemy this near the reticle draws it in (m; a thumb is not exact) */
  magnet: 1.6,
} as const

/** Reach at a height above the target: 1 on level ground. */
export function elevationBonus(height: number): number {
  return 1 + Math.max(0, Math.min(AIMING.bonusMost, height * AIMING.bonus))
}

export interface AimRay {
  from: Vec3
  /** any length */
  dir: Vec3
}

/** Where a look meets the ground: walked along, then halved in. Null when it goes over the horizon. */
export function rayToGround(ray: AimRay, ground: (x: number, z: number) => number, most = 220): Vec3 | null {
  const l = Math.hypot(ray.dir.x, ray.dir.y, ray.dir.z) || 1
  const dx = ray.dir.x / l
  const dy = ray.dir.y / l
  const dz = ray.dir.z / l
  const above = (t: number): number => ray.from.y + dy * t - ground(ray.from.x + dx * t, ray.from.z + dz * t)
  let a = 0
  for (let t = 1; t <= most; t += 1) {
    if (above(t) > 0) {
      a = t
      continue
    }
    let b = t
    for (let i = 0; i < 14; i++) {
      const m = (a + b) / 2
      if (above(m) > 0) a = m
      else b = m
    }
    const x = ray.from.x + dx * b
    const z = ray.from.z + dz * b
    return { x, y: ground(x, z), z }
  }
  return null
}

export interface AimTarget {
  id: number
  x: number
  z: number
}

export interface Aim extends Lob {
  ability: WallAbility
  from: Vec3
  /** the middle of the reticle, on the ground */
  point: Vec3
  /** the reach from where they stand (m), and whether the look went past it (the reticle then waits at its edge) */
  range: number
  far: boolean
  /** the enemy it was drawn to */
  foe: number | null
}

/** The whole aim for a thrower whose feet are at `feet`. */
export function aimFrom(space: RampartSpace, ability: WallAbility, feet: Vec3, ray: AimRay, foes: readonly AimTarget[] = []): Aim {
  const { ground } = space
  let hit = rayToGround(ray, ground)
  if (!hit) {
    // over the horizon: as far as it goes, that way
    const l = Math.hypot(ray.dir.x, ray.dir.z) || 1
    hit = { x: feet.x + (ray.dir.x / l) * 200, y: 0, z: feet.z + (ray.dir.z / l) * 200 }
  }
  let foe: number | null = null
  let near: number = AIMING.magnet
  for (const f of foes) {
    const d = Math.hypot(f.x - hit.x, f.z - hit.z)
    if (d < near) {
      near = d
      foe = f.id
      hit = { x: f.x, y: 0, z: f.z }
    }
  }
  let dx = hit.x - feet.x
  let dz = hit.z - feet.z
  let d = Math.hypot(dx, dz)
  if (d < 1e-3) {
    dx = ray.dir.x
    dz = ray.dir.z
    d = Math.hypot(dx, dz) || 1
  }
  const look = { x: dx / d, z: dz / d }
  const range = ability.range * elevationBonus(feet.y - ground(hit.x, hit.z))
  const far = d > range
  const reach = Math.max(AIMING.least, Math.min(range, d))
  if (far) foe = null
  // (never inside the masonry: an aim laid on the wall comes down at its foot)
  const at = space.clearGround(feet.x + look.x * reach, feet.z + look.z * reach, 0.3)
  const point = { x: at.x, y: ground(at.x, at.z), z: at.z }
  const from = { x: feet.x + look.x * AIMING.ahead, y: feet.y + AIMING.hand, z: feet.z + look.z * AIMING.ahead }
  return { ability, from, point, range, far, foe, ...lobOver(space, from, point, ability.speed, ability.gravity) }
}

/** Cool-downs and the wind-up of the player's throws. */
export class WallCaster {
  readonly ready: [number, number] = [0, 0]
  private pending: { ability: WallAbility; slot: 0 | 1; t: number; left: number } | null = null
  readonly faction: FactionId

  constructor(faction: FactionId) {
    if (!FACTION_IDS.includes(faction)) throw new Error(`No faction ${String(faction)}`)
    this.faction = faction
  }

  get casting(): WallAbility | null {
    return this.pending?.ability ?? null
  }

  /** which of the two is under way */
  get slot(): 0 | 1 | null {
    return this.pending?.slot ?? null
  }

  /** `level`: how far it was charged (0..1). */
  start(slot: 0 | 1, level = 0): boolean {
    if (this.pending || this.ready[slot] > 0) return false
    const ability = chargedThrow(WALL_ABILITIES[this.faction][slot], level)
    this.ready[slot] = ability.cooldown
    this.pending = { ability, slot, t: ability.windup, left: ability.count ?? 1 }
    return true
  }

  cancel(): void {
    this.pending = null
  }

  /** How many throws of the pending ability leave the hands in this step (a stream follows the reticle as it moves). */
  step(dt: number): { ability: WallAbility; throws: number } | null {
    this.ready[0] = Math.max(0, this.ready[0] - dt)
    this.ready[1] = Math.max(0, this.ready[1] - dt)
    const p = this.pending
    if (!p) return null
    p.t -= dt
    let throws = 0
    while (p.t <= 0 && p.left > 0) {
      p.left--
      throws++
      p.t += p.ability.every ?? 0
    }
    if (!p.left) this.pending = null
    return throws ? { ability: p.ability, throws } : null
  }
}
