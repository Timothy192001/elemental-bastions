// The Hollow Legion (MASTER_PLAN 9.4): the horde of Last Stand. Pure rules, no DOM or Three.
//
// Four kinds of enemy, all in the Legion's colours (dark iron, bone, a sickly violet glow) so the horde
// reads as one army at any distance:
//   raider  (55%)  charges the nearest hero or gate, punch combos;
//   slinger (20%)  hangs back 15-25 m and throws element shots, softer;
//   brute   (15%)  big (x1.4), slow, hard to stop, goes for the gates and the Heartstone, staggers heroes;
//   warlord (1 a wave from wave 5) a full captain with 8x health, Shogun skill, a crown of smoke.
// The rest of a wave's share (10%) are raiders too.

export type LegionKind = 'raider' | 'slinger' | 'brute' | 'warlord'
export const LEGION_KINDS: readonly LegionKind[] = ['raider', 'slinger', 'brute', 'warlord']

export interface LegionStats {
  /** Multipliers on a soldier's own numbers. */
  hp: number
  damage: number
  speed: number
  /** Body size (the crowd soldier's scale). */
  size: number
  /** Knockback taken (brutes barely move). */
  knockTaken: number
}

export const LEGION = {
  share: { slinger: 0.2, brute: 0.15 },
  stats: {
    raider: { hp: 1, damage: 1, speed: 1.05, size: 1, knockTaken: 1 },
    slinger: { hp: 0.75, damage: 0.7, speed: 1, size: 0.95, knockTaken: 1.15 },
    brute: { hp: 2.6, damage: 1.5, speed: 0.72, size: 1.4, knockTaken: 0.35 },
    warlord: { hp: 8, damage: 1.8, speed: 1, size: 1.12, knockTaken: 0.3 },
  } as Record<LegionKind, LegionStats>,
  /** Slingers keep between these distances from their target and throw. */
  slingBand: [15, 25] as const,
  /** A warlord leads every wave from this one. */
  warlordFrom: 5,
  /** Warlords are spawned once this share of a wave is out (they lead the second half). */
  warlordAt: 0.4,
  /** A brute's blow staggers a hero (seconds of stun). */
  bruteStagger: 0.45,
  /** Look: how strongly the Legion tint replaces the element armour (shader `aAnim.w`). */
  tint: { raider: 1, slinger: 0.85, brute: 1, warlord: 1 } as Record<LegionKind, number>,
  /** Violet glow (linear RGB) per kind, added to the armour. */
  glow: {
    raider: [0.016, 0.004, 0.03],
    slinger: [0.04, 0.01, 0.07],
    brute: [0.024, 0.005, 0.04],
    warlord: [0.06, 0.012, 0.1],
  } as Record<LegionKind, readonly [number, number, number]>,
  /** The Legion palette (hex), for the warlord's captain and the HUD. */
  iron: 0x2b2a33,
  bone: 0xd8d0bc,
  violet: 0x8a4fd8,
}

/** A soldier's kind from a roll in [0, 1): slingers, then brutes, the rest raiders. */
export function pickLegion(roll: number): Exclude<LegionKind, 'warlord'> {
  const r = Number.isFinite(roll) ? roll : 0
  if (r < LEGION.share.slinger) return 'slinger'
  if (r < LEGION.share.slinger + LEGION.share.brute) return 'brute'
  return 'raider'
}

/** Does this wave have a warlord? */
export function hasWarlord(wave: number): boolean {
  return wave >= LEGION.warlordFrom
}

/**
 * Is it time to send the wave's warlord? `sent` of `size` soldiers are out so far; `done` says the
 * warlord already came.
 */
export function warlordDue(wave: number, sent: number, size: number, done: boolean): boolean {
  if (done || !hasWarlord(wave) || size <= 0) return false
  return sent >= Math.floor(size * LEGION.warlordAt)
}

export function legionStats(kind: LegionKind): LegionStats {
  return LEGION.stats[kind]
}

/**
 * Where a slinger wants to stand: on the line to its target, inside the band. Returns null when it is
 * already inside the band (stand and throw).
 */
export function slingSpot(sx: number, sz: number, tx: number, tz: number): { x: number; z: number } | null {
  const dx = sx - tx
  const dz = sz - tz
  const d = Math.hypot(dx, dz)
  const [near, far] = LEGION.slingBand
  if (d >= near && d <= far) return null
  const want = d < near ? near + 1 : far - 1
  if (d < 1e-6) return { x: tx + want, z: tz }
  return { x: tx + (dx / d) * want, z: tz + (dz / d) * want }
}

/** Brutes ignore heroes unless one stands right in their way; everyone else fights what is near. */
export function bruteIgnores(dist: number): boolean {
  return dist > 3.5
}

/**
 * The warlord's War Slam (9.4 extra): a slow wind-up under a violet warning ring, then the ground pound of
 * his element plus his element's Art (fire ring, water tide, air gale; earth is the pound alone). `windup`
 * is longer than a hero's Art so heroes and the player can get out; `every` is the wait between slams.
 */
export const WARLORD = {
  slam: { windup: 1.1, reach: 6, every: [9, 14] as const, first: 5, near: 4.5 },
  /** The boss bar shows while a warlord lives; it names him with his element. */
  title: 'Warlord',
} as const

/** Whether the warlord starts a slam: ready, and a foe within `near` m (the burst reaches `reach`). */
export function warlordSlams(ready: boolean, dist: number): boolean {
  return ready && Number.isFinite(dist) && dist <= WARLORD.slam.near
}

/** Seconds until the next slam from a roll in [0, 1). */
export function warlordSlamWait(roll: number): number {
  const r = Number.isFinite(roll) ? Math.min(1, Math.max(0, roll)) : 0.5
  const [a, b] = WARLORD.slam.every
  return a + (b - a) * r
}
