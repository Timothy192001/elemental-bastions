// The four ultimates: every number, where each one's front has got to, and who it meets. Pure. The effects are drawn from
// the same functions, so what is seen is what hits.
import { clamp, type FactionId } from '../../core/index.ts'

export interface Ultimate {
  name: string
  /** one line for a card or a tip */
  line: string
  /** `round`: all about the fighter · `ahead`: a front that runs out the way they face */
  shape: 'round' | 'ahead'
  /** seconds from the press to the blow, on the ground */
  windup: number
  /** seconds from the blow until the front sets off, and until it is all the way out */
  delay: number
  run: number
  /** how far it reaches (m); `half`: half its width at the fighter and at the end (`ahead` only) */
  reach: number
  half: readonly [number, number]
  /** seconds of effect after the blow, and until the fighter is free again */
  life: number
  recover: number
  /** damage in blows of the fighter's own, and the share of it left at the very edge */
  damage: number
  edge: number
  /** thrown back (m/s), up (m/s) and held (s) */
  push: number
  lift: number
  stun: number
  /** the body: the motion library's clip and the mark in it that is the blow, and one every body has */
  clip: string
  mark: string
  orElse: string
}

export const ULTIMATES: Readonly<Record<FactionId, Ultimate>> = {
  flame: {
    name: 'Solar Eruption', line: 'A small sun is driven into the ground and bursts all round.',
    shape: 'round', windup: 0.8, delay: 0, run: 0.42, reach: 8, half: [0, 0], life: 1.7, recover: 0.75,
    damage: 5, edge: 0.6, push: 11, lift: 4, stun: 0.6, clip: 'Fire_Combustion_Blast', mark: 'combustion', orElse: 'Kata_GroundWave',
  },
  tide: {
    name: 'Glacier Tidal Wave', line: 'A breaking wave runs out ahead and freezes where it stops.',
    shape: 'ahead', windup: 0.9, delay: 0, run: 0.85, reach: 13, half: [2.4, 5.4], life: 2.6, recover: 0.8,
    damage: 4.5, edge: 0.75, push: 7, lift: 1.5, stun: 1.4, clip: 'Water_Tsunami_Finisher', mark: 'surge', orElse: 'Kata_Tide',
  },
  stone: {
    name: 'Tectonic Shatter', line: 'The ground breaks in rings and its plates rear up.',
    shape: 'round', windup: 0.85, delay: 0, run: 0.5, reach: 8.5, half: [0, 0], life: 2.4, recover: 0.85,
    damage: 5, edge: 0.7, push: 5, lift: 8, stun: 0.8, clip: 'Earth_Finisher', mark: 'slam', orElse: 'Kata_StompPunch',
  },
  gale: {
    name: 'Tempest Vortex', line: 'A whirlwind draws everyone in, then flings them away.',
    shape: 'round', windup: 0.7, delay: 0.95, run: 0.22, reach: 9, half: [0, 0], life: 2.1, recover: 1.35,
    damage: 4.2, edge: 0.8, push: 14, lift: 6, stun: 0.5, clip: 'Air_Cyclone_Spin', mark: 'cyclone', orElse: 'Kata_Cannon',
  },
}

/** What coming down off a wall adds, for each metre of the drop and at most. */
export const FROM_HEIGHT = { reach: 0.025, reachMost: 0.2, damage: 0.03, damageMost: 0.25 } as const

/** How the Tempest Vortex draws in: speed at its edge and near its middle (m/s), and where it lets go (m). */
export const VORTEX = { edge: 3.5, middle: 8, calm: 1.4 } as const

/** Somebody this much higher or lower than the blow is out of it (m). */
export const ULTIMATE_HIGH = 4

/** One ultimate that has gone off. */
export interface Blast {
  faction: FactionId
  x: number
  /** the ground it struck */
  y: number
  z: number
  /** the way ahead, 0 = +Z */
  yaw: number
  /** how far down the fighter came for it (m), 0 from the ground */
  drop: number
}

export const blastReach = (f: FactionId, drop = 0): number =>
  ULTIMATES[f].reach * (1 + clamp(drop * FROM_HEIGHT.reach, 0, FROM_HEIGHT.reachMost))

/** How far out the front is, `age` seconds after the blow (m): quick at first, slowing as it spends itself. */
export function blastFront(f: FactionId, age: number, reach: number): number {
  const u = ULTIMATES[f]
  const t = clamp((age - u.delay) / u.run, 0, 1)
  return reach * (1 - (1 - t) ** (u.shape === 'ahead' ? 1.35 : 1.8))
}

/** Half the width of a front that runs ahead, `out` metres on. */
export function blastHalf(f: FactionId, out: number, reach: number): number {
  const [a, b] = ULTIMATES[f].half
  return a + (b - a) * clamp(out / reach, 0, 1)
}

export interface Foe {
  id: number
  x: number
  y: number
  z: number
  /** how thick they are (m) */
  r?: number
}

/** How far into the blast somebody stands (m), or null if it passes them by whatever its age. */
export function blastDistance(b: Blast, foe: Foe): number | null {
  if (Math.abs(foe.y - b.y) > ULTIMATE_HIGH) return null
  const reach = blastReach(b.faction, b.drop), r = foe.r ?? 0.4
  const dx = foe.x - b.x, dz = foe.z - b.z
  if (ULTIMATES[b.faction].shape === 'round') {
    const d = Math.max(0, Math.hypot(dx, dz) - r)
    return d <= reach ? d : null
  }
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw)
  const ahead = dx * s + dz * c, left = dx * c - dz * s
  const d = Math.max(0, ahead - r)
  // (somebody pressed against the fighter's back is not in front of them)
  return ahead >= -0.2 && d <= reach && Math.abs(left) - r <= blastHalf(b.faction, d, reach) ? d : null
}

export interface BlastHit {
  id: number
  damage: number
  /** thrown (m/s) */
  pushX: number
  pushZ: number
  lift: number
  stun: number
}

/** What the blast does to somebody `d` metres into it. */
export function blastHit(b: Blast, foe: Foe, d: number): BlastHit {
  const u = ULTIMATES[b.faction]
  const far = clamp(d / blastReach(b.faction, b.drop), 0, 1)
  const more = 1 + clamp(b.drop * FROM_HEIGHT.damage, 0, FROM_HEIGHT.damageMost)
  let wx = Math.sin(b.yaw), wz = Math.cos(b.yaw)
  if (u.shape === 'round') {
    const dx = foe.x - b.x, dz = foe.z - b.z, l = Math.hypot(dx, dz)
    if (l > 1e-4) [wx, wz] = [dx / l, dz / l]
  }
  return { id: foe.id, damage: u.damage * more * (1 - (1 - u.edge) * far), pushX: wx * u.push, pushZ: wz * u.push, lift: u.lift, stun: u.stun }
}

/** The way the Tempest Vortex draws somebody, `age` seconds after the blow (m/s); null when it does not. */
export function vortexPull(b: Blast, foe: Foe, age: number): { x: number; z: number } | null {
  if (b.faction !== 'gale' || age < 0 || age >= ULTIMATES.gale.delay || Math.abs(foe.y - b.y) > ULTIMATE_HIGH) return null
  const dx = b.x - foe.x, dz = b.z - foe.z, d = Math.hypot(dx, dz), reach = blastReach('gale', b.drop)
  if (d > reach || d <= VORTEX.calm) return null
  const v = VORTEX.middle + (VORTEX.edge - VORTEX.middle) * (d / reach)
  // round as well as in
  return { x: ((dx + dz * 0.6) / d) * v, z: ((dz - dx * 0.6) / d) * v }
}
