// The squad shields' look, pure (no Three.js, no DOM): how big a shield is for a squad, how it rises, takes hits,
// cracks and breaks. What it blocks and how much it can take is decided by the shield march rules, not here.
// Drawn by visuals.ts.
import type { FactionId } from '../../core/index.ts'
import { clamp } from '../../core/index.ts'

export type ShieldTier = 'low' | 'medium' | 'high'

/** One squad's shield, as the rules know it this frame. */
export interface ShieldView {
  id: number
  faction: FactionId
  /** middle of the squad on the ground (m), and the way it marches: 0 faces +Z, as in the rest of the game */
  x: number
  y: number
  z: number
  yaw: number
  /** soldiers still standing in the squad: the shield grows and shrinks with them */
  troops: number
  /** what is left of the shield, 0..1; at 0 it breaks */
  strength: number
  /** held up now; false lowers it */
  up: boolean
  /** the player marches behind it: drawn a little clearer, so the field shows through */
  mine?: boolean
}

export const MARCH = {
  /** metres from the squad's middle to its shield: `base` + `perRoot` x the root of the troops */
  reach: { base: 1.8, perRoot: 0.95 },
  height: { base: 2.7, perRoot: 0.32 },
  /** squads past this size get no bigger shield */
  mostTroops: 80,
  /** how far round the squad the three walls go (radians); Gale's dome goes all the way */
  arc: 1.9,
  /** seconds to rise, to be lowered, to break */
  rise: 0.55,
  lower: 0.4,
  breaking: 0.75,
  /** how fast the drawn size and strength follow the real ones (1/s) */
  ease: 5,
  /** a blow's ring and flash (s) */
  hit: 0.7,
  /** drawn whole up to here, gone past `far` (m from the camera) */
  fadeFrom: 110,
  far: 140,
  /** Stone: a stride of the marching slabs (m), and how high they heave (m) */
  stride: 1.7,
  heave: 0.16,
} as const

/**
 * What each picture quality draws. Only counts change with it, never a program, so a phone can change tier in the
 * middle of a march without a freeze. `rich` turns on the finer layers of the shaders.
 */
export const SHIELD_TIERS = {
  low: { most: 8, layers: 1, slab: 2.1, shards: 5, motes: 0.3, glow: false, rich: 0 },
  medium: { most: 12, layers: 2, slab: 1.55, shards: 9, motes: 0.65, glow: true, rich: 1 },
  high: { most: 16, layers: 2, slab: 1.3, shards: 13, motes: 1, glow: true, rich: 1 },
} as const satisfies Record<ShieldTier, unknown>

const root = (troops: number): number => Math.sqrt(clamp(troops, 1, MARCH.mostTroops))

/** Metres from the squad's middle to its shield. */
export function shieldReach(troops: number): number {
  return MARCH.reach.base + MARCH.reach.perRoot * root(troops)
}

/** Metres tall. Gale's dome closes over the squad's heads, so it stands higher. */
export function shieldHeight(faction: FactionId, troops: number): number {
  const wall = MARCH.height.base + MARCH.height.perRoot * root(troops)
  return faction === 'gale' ? Math.max(wall, shieldReach(troops) * 0.8) : wall
}

/** Radians of the circle round the squad a shield covers. */
export function shieldArc(faction: FactionId): number {
  return faction === 'gale' ? Math.PI * 2 : MARCH.arc
}

/** A blow on the shield: where (angle from straight ahead, share of the height), how long ago, how hard (0..1). */
export interface Blow {
  a: number
  v: number
  age: number
  power: number
}

/** One shield as it is drawn. */
export interface Track {
  id: number
  faction: FactionId
  x: number
  y: number
  z: number
  yaw: number
  troops: number
  strength: number
  /** 0 down, 1 fully up */
  level: number
  broken: boolean
  /** 0..1 through breaking */
  breakT: number
  /** metres marched (Stone's slabs heave with it) */
  walked: number
  mine: boolean
  seed: number
  hits: [Blow, Blow]
  /** distance to the camera, and particles owed (visuals.ts) */
  d: number
  owed: number
  /** reported this frame */
  seen: boolean
}

const blow = (): Blow => ({ a: 0, v: 0, age: 9, power: 0 })

export function makeTrack(): Track {
  return {
    id: -1, faction: 'flame', x: 0, y: 0, z: 0, yaw: 0, troops: 1, strength: 1, level: 0, broken: false, breakT: 0,
    walked: 0, mine: false, seed: 0, hits: [blow(), blow()], d: 0, owed: 0, seen: false,
  }
}

/** Starts a (reused) track on a squad's shield. */
export function beginTrack(t: Track, v: ShieldView): void {
  t.id = v.id
  t.faction = v.faction
  t.x = v.x
  t.y = v.y
  t.z = v.z
  t.yaw = v.yaw
  t.troops = v.troops
  t.strength = clamp(v.strength, 0, 1)
  t.level = 0
  t.broken = false
  t.breakT = 0
  t.walked = 0
  t.mine = !!v.mine
  // a fixed number per squad, 0..1, so no two shields move alike
  t.seed = (Math.abs(v.id) * 0.61803 + 0.17) % 1
  t.hits[0].age = t.hits[1].age = 9
  t.owed = 0
}

/**
 * One frame. A shield that is down (`isDown`) is done with: raised again, it begins anew. `v` null: the squad is no longer reported, so its shield goes down where it last stood.
 */
export function stepTrack(t: Track, v: ShieldView | null, dt: number): void {
  const M = MARCH
  for (const h of t.hits) if (h.age < 9) h.age += dt
  const k = 1 - Math.exp(-M.ease * dt)
  if (v) {
    // (a jump across the field is a new place, not a march)
    const went = Math.hypot(v.x - t.x, v.z - t.z)
    if (went < 3) t.walked += went
    t.x = v.x
    t.y = v.y
    t.z = v.z
    t.yaw = v.yaw
    t.mine = !!v.mine
    t.troops += (Math.max(1, v.troops) - t.troops) * k
    if (v.strength > 0 && !t.broken) t.strength += (Math.min(1, v.strength) - t.strength) * k
  }
  if (t.broken) {
    t.breakT = Math.min(1, t.breakT + dt / M.breaking)
    if (t.breakT >= 1) t.level = 0
    return
  }
  if (v && v.strength <= 0) {
    if (t.level > 0) {
      t.broken = true
      t.strength = 0
    }
    return
  }
  const up = !!v && v.up
  t.level = clamp(t.level + (up ? dt / M.rise : -dt / M.lower), 0, 1)
}

/** Nothing of it is left to draw. */
export function isDown(t: Track): boolean {
  return t.level <= 0
}

/** A blow from world point (x, y, z). It takes the place of the older of the two kept. */
export function strike(t: Track, x: number, y: number, z: number, power: number): void {
  const h = t.hits[0].age >= t.hits[1].age ? t.hits[0] : t.hits[1]
  let a = Math.atan2(x - t.x, z - t.z) - t.yaw
  a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2
  const half = shieldArc(t.faction) / 2
  h.a = clamp(a, -half, half)
  h.v = clamp((y - t.y) / shieldHeight(t.faction, t.troops), 0.08, 0.92)
  h.age = 0
  h.power = clamp(power, 0, 1)
}

/** How brightly blow `h` still shows: 1 as it lands, 0 after `MARCH.hit`. */
export function blowGlow(h: Blow): number {
  const u = 1 - h.age / MARCH.hit
  return u > 0 ? u * u * h.power : 0
}

/** Drawn cover by distance: 1 near, 0 past `far`. */
export function farFade(d: number): number {
  return clamp((MARCH.far - d) / (MARCH.far - MARCH.fadeFrom), 0, 1)
}

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}

/** Stone: how many slabs stand side by side along the wall. */
export function slabCount(troops: number, slabWidth: number): number {
  return Math.max(4, Math.round((MARCH.arc * shieldReach(troops)) / slabWidth))
}

/** The most slabs a tier ever needs in one shield. */
export function mostSlabs(tier: ShieldTier): number {
  return slabCount(MARCH.mostTroops, SHIELD_TIERS[tier].slab)
}

export interface Slab {
  /** angle from straight ahead */
  a: number
  /** share of the shield's height above the ground (0 = under it) */
  h: number
  /** width and lean of its own */
  w: number
  lean: number
  /** cracked this far, 0..1 */
  crack: number
}

/**
 * Stone's slab i of n into `out`. They burst up middle first; as strength goes they crack, and from the ends inward
 * snap off short; broken, they topple outward and sink.
 */
export function slabAt(out: Slab, t: Track, i: number, n: number): Slab {
  const r = hash(i * 3.7 + t.seed * 91)
  const side = Math.abs(((i + 0.5) / n) * 2 - 1)
  out.a = ((i + 0.5) / n - 0.5) * MARCH.arc
  const up = clamp(t.level * 1.35 - side * 0.35, 0, 1)
  // out quickly, a little past its place, and back
  const s = 1 - up
  let h = up <= 0 ? 0 : 1 - s * s * s + Math.sin(up * Math.PI) * 0.07
  h *= 0.86 + 0.2 * r - side * side * 0.14
  // snapped: the ends go first, the middle never (it falls when the shield does)
  const lost = 0.62 - (1 - side) * 0.55 - r * 0.12
  if (t.strength < lost) h *= 1 - 0.5 * clamp((lost - t.strength) * 9, 0, 1)
  // marching: neighbours heave in turn
  h += (MARCH.heave / 3) * Math.max(0, Math.sin((t.walked / MARCH.stride) * Math.PI * 2 + i * 2.1)) * up
  out.lean = (r - 0.5) * 0.12 - 0.05
  out.crack = clamp((1 - t.strength) * (0.85 + 0.5 * r) - 0.04, 0, 1)
  if (t.broken) {
    const b = clamp(t.breakT * 1.3 - r * 0.3, 0, 1)
    out.lean += b * b * 1.35
    out.crack = 1
    h *= 1 - b * b * b
  }
  out.h = h
  out.w = 0.92 + 0.28 * hash(i * 5.3 + 2 + t.seed * 17)
  return out
}
