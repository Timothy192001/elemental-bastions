// What a wall cannon's tier gives and costs (pure): reach, loading and what its faction's shell does to whoever it finds.
// Prices and multipliers are those of `cannon-upgrades`; the shells they are laid over are the ones the raid shoots already.
import type { FactionId } from '../../bases/core/index.ts'
import { TIERS, type Arsenal, type CannonTier, type UpgradeRefusal } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { CANNON, CANNON_LOAD, CANNON_SHELLS } from '../../bases/city-expansion/wall-defense/wallCannons.ts'
import type { ShotSpec } from '../../bases/city-expansion/wall-defense/siegeShots.ts'

export interface Mount {
  /** the cannon's id on the ramparts (`WallCannon.id`) */
  id: string
  name: string
}

/** The four over the gate road, as somebody on the wall sees them who looks out, from the left. The four on the flanks are
 *  not sold: nothing ever comes where they can shoot. */
export const MOUNTS: readonly Mount[] = [
  { id: 'cannon-front-4', name: 'Far left' },
  { id: 'cannon-front-3', name: 'Left of the gate' },
  { id: 'cannon-front-2', name: 'Right of the gate' },
  { id: 'cannon-front-1', name: 'Far right' },
]
export const MOUNT_IDS: readonly string[] = MOUNTS.map((m) => m.id)

export const tierName = (t: CannonTier): string => (t === 1 ? 'City gun' : TIERS[t].name)

export const tierOf = (a: Arsenal, id: string): CannonTier => a.cannons.find((c) => c.id === id)?.tier ?? 1

/** Metres a second at the muzzle. This is the raid's own, before anything here touches it. */
const SPEED: number = CANNON.speed
export const speedAt = (t: CannonTier): number => SPEED * TIERS[t].speed

/** Seconds to load are this many times as long. */
export const loadAt = (t: CannonTier): number => TIERS[t].reload

const more = (v: number | undefined, k: number): number | undefined => (v === undefined ? undefined : v * k)

/** The faction's shell from a cannon of this tier: it burns, freezes, breaks or shoves more. Its damage and the width of its
 *  blast stay, so the ring on the ground that aims it goes on telling the truth. */
export function shellAt(f: FactionId, t: CannonTier): ShotSpec {
  const s = CANNON_SHELLS[f]
  if (t === 1) return s
  const k = TIERS[t].effect
  return {
    ...s,
    burn: more(s.burn, k), slow: more(s.slow, k), freeze: more(s.freeze, k), stagger: more(s.stagger, k), knock: more(s.knock, k), launch: more(s.launch, k),
    zone: more(s.zone, k), zoneDamage: more(s.zoneDamage, k), shards: s.shards && Math.round(s.shards * k),
  }
}

/** The ramparts' walk over the road (m); the test holds it against the walls. */
const WALK = 7

/** How far out it throws at its steepest (m). */
export function reachAt(t: CannonTier): number {
  const v = speedAt(t)
  const [s, c] = [Math.sin(CANNON.up), Math.cos(CANNON.up)]
  const high = WALK + CANNON.hinge + s * CANNON.muzzle
  const time = (v * s + Math.sqrt((v * s) ** 2 + 2 * CANNON.gravity * high)) / CANNON.gravity
  return c * CANNON.muzzle + v * c * time
}

/** One line of a cannon's card. */
export interface Stat {
  name: string
  now: string
  /** null: the last tier */
  then: string | null
}

const secs = (v: number): string => `${v.toFixed(1)} s`

const EFFECT: Readonly<Record<FactionId, { name: string; say: (s: ShotSpec) => string }>> = {
  flame: { name: 'Burn', say: (s) => secs(s.zone ?? 0) },
  tide: { name: 'Freeze', say: (s) => secs(s.freeze ?? 0) },
  stone: { name: 'Shards', say: (s) => String(s.shards ?? 0) },
  gale: { name: 'Shove', say: (s) => `${(s.knock ?? 0).toFixed(1)} m/s` },
}

export function statsOf(f: FactionId, t: CannonTier): Stat[] {
  const next = t < 3 ? ((t + 1) as CannonTier) : null
  const row = (name: string, say: (t: CannonTier) => string): Stat => ({ name, now: say(t), then: next && say(next) })
  return [
    row('Reach', (u) => `${Math.round(reachAt(u))} m`),
    row('Reload', (u) => secs(CANNON.reload * CANNON_LOAD[f] * loadAt(u))),
    row(EFFECT[f].name, (u) => EFFECT[f].say(shellAt(f, u))),
  ]
}

/** Why it cannot be bought now, for the player. */
export function refusalText(r: UpgradeRefusal): string {
  if (r.reason === 'gold') return `${r.missing.toLocaleString('en-US')} more gold needed`
  if (r.reason === 'city-level') return `Base level ${r.level} needed`
  return r.reason === 'top-tier' ? 'Fully upgraded' : 'No cannon stands here'
}
