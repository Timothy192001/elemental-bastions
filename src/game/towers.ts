// Pure tower rules (MASTER_PLAN 5.3): each bastion's towers fight in their element's way, and every shot is
// telegraphed (the tower's crystal glows and, for lobbed shots, a ring marks where it will land) so a player
// who watches can dodge. Shots do not home in any more: they fly to where the target was heading.
import type { Cue } from './element-sfx.ts'
import type { ElementId } from './elements.ts'

export type TowerShot = 'lob' | 'bolt'

export interface TowerType {
  /** what the player calls it */
  name: string
  shot: TowerShot
  /** glow before the shot (s): the warning */
  windup: number
  /** one whole cycle, wind-up included (s) */
  period: number
  /** bolts: speed (m/s); lobs: speed over the ground (m/s) */
  speed: number
  damage: number
  /** lobs burst on the ground; bolts hit the first foe they touch (radius of that touch) */
  splash: number
  /** how far ahead of a moving target it aims (share of the true lead, 0..1) */
  lead: number
  range: number
  /** how far shots fly before they are spent (s) */
  life: number
  /** knockback / burn / slow multipliers on the element strike */
  knock: number
  burn: number
  slow: number
  /** size of the shot mesh */
  size: number
  sfx: { windup: Cue; fire: Cue; land: Cue }
}

/** Gravity for lobbed shots (m/s²): a bit floatier than the world's so the arc reads. */
export const LOB_GRAVITY = 18

export const TOWERS: Record<ElementId, TowerType> = {
  fire: {
    name: 'Brazier',
    shot: 'lob',
    windup: 0.85,
    period: 1.6,
    speed: 15,
    damage: 17,
    splash: 2.6,
    lead: 0.7,
    range: 18,
    life: 3,
    knock: 0.45,
    burn: 0.7,
    slow: 0.4,
    size: 1.6,
    sfx: { windup: 'ignite', fire: 'flame', land: 'fireHit' },
  },
  earth: {
    name: 'Stone Catapult',
    shot: 'lob',
    windup: 1.1,
    period: 2.0,
    speed: 13,
    damage: 22,
    splash: 3,
    lead: 0.6,
    range: 19,
    life: 3.4,
    knock: 0.9,
    burn: 0.4,
    slow: 0.5,
    size: 2,
    sfx: { windup: 'groan', fire: 'grind', land: 'quake' },
  },
  water: {
    name: 'Ice Spring',
    shot: 'bolt',
    windup: 0.6,
    period: 1.1,
    speed: 30,
    damage: 12,
    splash: 0.6,
    lead: 0.85,
    range: 17.5,
    life: 1.2,
    knock: 0.35,
    burn: 0.55,
    slow: 1,
    size: 1.1,
    sfx: { windup: 'crack', fire: 'hiss', land: 'shatter' },
  },
  air: {
    name: 'Gale Spire',
    shot: 'bolt',
    windup: 0.45,
    period: 0.9,
    speed: 34,
    damage: 9,
    splash: 0.7,
    lead: 0.9,
    range: 17.5,
    life: 1.1,
    knock: 0.8,
    burn: 0.55,
    slow: 0.65,
    size: 1,
    sfx: { windup: 'rustle', fire: 'blade', land: 'thump' },
  },
}

/** Damage per second if every shot lands (the old homing towers: 13 every 1.2 s). */
export function towerDps(t: TowerType): number {
  return t.damage / t.period
}

export interface TowerState {
  phase: 'idle' | 'windup' | 'cool'
  t: number
}

export function makeTower(): TowerState {
  return { phase: 'idle', t: 0.4 }
}

/**
 * One tick of a tower. `hasTarget`: a foe is in range. Returns 'start' when a wind-up begins, 'fire' when the
 * shot leaves, 'cancel' when the target left during the wind-up, else null.
 */
export function stepTower(s: TowerState, type: TowerType, dt: number, hasTarget: boolean): 'start' | 'fire' | 'cancel' | null {
  s.t -= dt
  if (s.phase === 'windup') {
    if (!hasTarget) {
      s.phase = 'idle'
      s.t = 0.2
      return 'cancel'
    }
    if (s.t <= 0) {
      s.phase = 'cool'
      s.t = Math.max(0.05, type.period - type.windup)
      return 'fire'
    }
    return null
  }
  if (s.t > 0) return null
  if (s.phase === 'cool') {
    s.phase = 'idle'
    s.t = 0
  }
  if (!hasTarget) return null
  s.phase = 'windup'
  s.t = type.windup
  return 'start'
}

/** How bright the crystal is while winding up (0 idle .. 1 about to fire), with a flicker in the last 0.2 s. */
export function windupGlow(s: TowerState, type: TowerType): number {
  if (s.phase !== 'windup') return 0
  const k = 1 - Math.max(0, s.t) / type.windup
  const flick = s.t < 0.2 ? 0.15 * Math.sin(s.t * 90) : 0
  return Math.min(1, Math.max(0, k * k + flick))
}

/**
 * Where to aim: the target's spot after the shot's flight time, scaled by `lead` (1 = a perfect intercept).
 * Distances in metres, speeds in m/s; `speed` is the shot's speed over the ground.
 */
export function leadAim(
  fromX: number,
  fromZ: number,
  tx: number,
  tz: number,
  tvx: number,
  tvz: number,
  speed: number,
  lead: number,
): { x: number; z: number } {
  let t = Math.hypot(tx - fromX, tz - fromZ) / speed
  // two refinements are plenty at these speeds
  for (let i = 0; i < 2; i++) t = Math.hypot(tx + tvx * t - fromX, tz + tvz * t - fromZ) / speed
  return { x: tx + tvx * t * lead, z: tz + tvz * t * lead }
}

/** Starting velocity for a lob from (x, y, z) that lands at (tx, ty, tz), moving `speed` over the ground. */
export function lobVelocity(
  x: number,
  y: number,
  z: number,
  tx: number,
  ty: number,
  tz: number,
  speed: number,
  g = LOB_GRAVITY,
): { vx: number; vy: number; vz: number; time: number } {
  const d = Math.hypot(tx - x, tz - z)
  const time = Math.max(0.35, d / speed)
  return {
    vx: (tx - x) / time,
    vz: (tz - z) / time,
    vy: (ty - y) / time + 0.5 * g * time,
    time,
  }
}

/** Share of a lob's damage at distance d from where it bursts: full in the middle, half at the edge. */
export function splashShare(d: number, radius: number): number {
  if (d > radius) return 0
  return 1 - 0.5 * (d / radius)
}

/**
 * Each of a bastion's two starter towers hits for this share of its type's damage, so the pair together are
 * a little stronger than the single tower the gate had before (built towers hit in full).
 */
export const STARTER_DAMAGE = 0.6

/** Two starter towers per bastion, one each side of its gate (side offset in metres, + = the base's right). */
export const STARTER_SIDES = [5, -5] as const
