// Tide's signature wall-breach. The Tidal Surge drives water into the foot of a wall until it is soaked through and
// weak; the Flash-Freeze turns that water to ice inside its cracks, and the wall shatters open.
// Pure: no DOM, no Three. The walls are reached only through `TideBreachHost`, so they stay the one owner of their health.
import type { Cue } from '../../../../game/element-sfx.ts'
import type { SiegeCue } from '../../../../game/siege-sfx.ts'
import { clamp, type FactionId } from '../../../core/index.ts'
import { FACTION_MULTIPLIERS } from '../../../factions/stats/index.ts'

export const TIDE_BREACH = {
  /** Off the wielder's 100 stamina; the caller takes it when `startTideBreach` returns null. */
  stamina: 60,
  /** Seconds from the cast until it is ready again, before Tide's own cooldown multiplier. */
  cooldown: 45,
  /** Share of the cooldown left to wait when it is broken off, or the wall falls to someone else first. */
  brokenCooldown: 0.5,
  /** Metres from the wall's outer face: where it can be started, and how far off the surge can still be held. */
  range: 14,
  leash: 18,
  surge: {
    time: 3,
    /** Share of the wall's full health the water takes, and the share it always leaves for the ice. */
    damage: 0.35,
    leaves: 0.12,
    /** A flinch shorter than this (s) does not break the surge. */
    grace: 0.4,
  },
  freeze: {
    time: 1.2,
    /** The ice bites this many times, evenly spread; each takes this share of full health. */
    bites: 3,
    damage: 0.03,
    leaves: 0.02,
  },
  shatter: {
    /** How long the burst shows. */
    time: 0.7,
    /** The last blow as a multiple of the health left: enough to get through any resistance under 99%. */
    force: 1000,
    /** Ice and stone flung inward: metres round the wall's middle, and damage to a defender caught in it. */
    radius: 6,
    damage: 45,
  },
  /** Surge and ice damage is held to health above the floor over this, so no element bonus can fell the wall early. */
  safety: 2,
} as const

/** Tide's cooldown in seconds, its faction multiplier included. */
export const TIDE_BREACH_COOLDOWN = TIDE_BREACH.cooldown * FACTION_MULTIPLIERS.tide.cooldown

/** What the breach reads of a wall part (the siege walls' `WallPart` fits as it is). */
export interface BreachWall {
  readonly id: string
  readonly box: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
  /** Which way is out of the base. */
  readonly outX: number
  readonly outZ: number
  readonly maxHp: number
  readonly hp: number
}

export interface TideBreachHost {
  wall(id: string): BreachWall | null | undefined
  /** One blow on the wall: 'tide' for the ice, null (plain force) for the water's pressure and the shatter. */
  hit(id: string, damage: number, element: 'tide' | null): void
}

export interface BreachWielder {
  faction: FactionId
  x: number
  z: number
  stamina: number
  /** Alive and free to act: not stunned, floored or carried. */
  able: boolean
}

export type BreachPhase = 'idle' | 'surge' | 'freeze' | 'shatter'

export type BreachDeny = 'faction' | 'busy' | 'cooldown' | 'unable' | 'no-wall' | 'inside' | 'range' | 'stamina'

/** Short lines for the button. */
export const BREACH_DENY_TEXT: Readonly<Record<BreachDeny, string>> = {
  faction: 'Only Tide can wield this',
  busy: 'Already surging',
  cooldown: 'Not ready yet',
  unable: 'You cannot act',
  'no-wall': 'No standing wall here',
  inside: 'Strike from outside the wall',
  range: 'Move closer to the wall',
  stamina: 'Not enough stamina',
}

export type BreachEvent =
  | 'surge' // the water starts
  | 'freeze' // soaked through: the ice starts
  | 'crack' // the ice bites deeper (`TIDE_BREACH.freeze.bites` times)
  | 'shatter' // the burst
  | 'opened' // the wall is down, by this breach
  | 'held' // the wall withstood even the shatter
  | 'broken' // the wielder was stopped, or let go of the surge
  | 'too-late' // the wall fell to someone else, or is gone
  | 'ready' // the cooldown is over

/** What the game's own sounds play for an event: `audio.element` / `audio.siege`. */
export const BREACH_CUES: Readonly<Partial<Record<BreachEvent, { element?: Cue; siege?: SiegeCue }>>> = {
  surge: { element: 'wave' },
  freeze: { element: 'ice-freeze', siege: 'iceForm' },
  crack: { element: 'crack' },
  shatter: { element: 'ice-shatter' },
  opened: { siege: 'collapse' },
  broken: { element: 'splash' },
}

export interface TideBreach {
  phase: BreachPhase
  /** Seconds into the phase. */
  t: number
  wallId: string
  cooldownLeft: number
  /** Seconds the wielder has been unable to hold the surge. */
  slipping: number
  bites: number
  /** What happened in the last `stepTideBreach`: one array, used again every tick. */
  readonly events: BreachEvent[]
}

export const makeTideBreach = (): TideBreach => ({
  phase: 'idle',
  t: 0,
  wallId: '',
  cooldownLeft: 0,
  slipping: 0,
  bites: 0,
  events: [],
})

/** Metres from a point to the wall's box, 0 inside it. */
function distanceTo(w: BreachWall, x: number, z: number): number {
  return Math.hypot(x - clamp(x, w.box.minX, w.box.maxX), z - clamp(z, w.box.minZ, w.box.maxZ))
}

/** Whether a point is on the wall's outer side. */
function isOutside(w: BreachWall, x: number, z: number): boolean {
  const { minX, maxX, minZ, maxZ } = w.box
  return (x - (minX + maxX) / 2) * w.outX + (z - (minZ + maxZ) / 2) * w.outZ > 0
}

const stands = (w: BreachWall | null | undefined): w is BreachWall => !!w && w.hp > 0

/** Why the breach cannot be started on this wall now, or null when it can. */
export function tideBreachDenies(b: TideBreach, who: BreachWielder, wall: BreachWall | null | undefined): BreachDeny | null {
  if (who.faction !== 'tide') return 'faction'
  if (b.phase !== 'idle') return 'busy'
  if (b.cooldownLeft > 0) return 'cooldown'
  if (!who.able) return 'unable'
  if (!stands(wall)) return 'no-wall'
  if (!isOutside(wall, who.x, who.z)) return 'inside'
  if (distanceTo(wall, who.x, who.z) > TIDE_BREACH.range) return 'range'
  if (who.stamina < TIDE_BREACH.stamina) return 'stamina'
  return null
}

/** Starts the breach. Null means it is under way: take `TIDE_BREACH.stamina` from the wielder. */
export function startTideBreach(b: TideBreach, who: BreachWielder, host: TideBreachHost, wallId: string): BreachDeny | null {
  const no = tideBreachDenies(b, who, host.wall(wallId))
  if (no) return no
  b.phase = 'surge'
  b.t = b.slipping = b.bites = 0
  b.wallId = wallId
  b.cooldownLeft = TIDE_BREACH_COOLDOWN
  return null
}

function stop(b: TideBreach, why: 'broken' | 'too-late'): void {
  b.phase = 'idle'
  b.t = 0
  b.cooldownLeft = Math.min(b.cooldownLeft, TIDE_BREACH_COOLDOWN * TIDE_BREACH.brokenCooldown)
  b.events.push(why)
}

/** The wielder lets go of the surge. Once the ice has started nothing stops it. */
export function releaseTideBreach(b: TideBreach): boolean {
  if (b.phase !== 'surge') return false
  b.slipping = Infinity
  return true
}

/** Takes a share of the wall's full health, but never below `leaves`. */
function weaken(host: TideBreachHost, wall: BreachWall, share: number, leaves: number, element: 'tide' | null): void {
  const room = (wall.hp - wall.maxHp * leaves) / TIDE_BREACH.safety
  const damage = Math.min(wall.maxHp * share, room)
  if (damage > 0) host.hit(wall.id, damage, element)
}

/** One tick, `dt` seconds. Call it every tick, also while idle: it runs the cooldown. Read `b.events` afterwards. */
export function stepTideBreach(b: TideBreach, dt: number, who: BreachWielder, host: TideBreachHost): void {
  b.events.length = 0
  let left = Number.isFinite(dt) ? Math.max(0, dt) : 0
  const waiting = b.cooldownLeft > 0
  b.cooldownLeft = Math.max(0, b.cooldownLeft - left)

  while (b.phase !== 'idle' && left > 0) {
    if (b.phase === 'shatter') {
      b.t += left
      if (b.t >= TIDE_BREACH.shatter.time) {
        b.phase = 'idle'
        b.t = 0
      }
      break
    }
    const wall = host.wall(b.wallId)
    if (!stands(wall)) {
      stop(b, 'too-late')
      break
    }
    if (b.phase === 'surge') {
      const { time, damage, leaves, grace } = TIDE_BREACH.surge
      if (b.t === 0) b.events.push('surge')
      const holds = who.able && isOutside(wall, who.x, who.z) && distanceTo(wall, who.x, who.z) <= TIDE_BREACH.leash
      if (holds && b.slipping !== Infinity) b.slipping = 0
      else b.slipping += left
      if (b.slipping > grace) {
        stop(b, 'broken')
        break
      }
      const step = Math.min(left, time - b.t)
      left -= step
      b.t += step
      weaken(host, wall, (damage * step) / time, leaves, null)
      if (b.t >= time - 1e-9) {
        b.phase = 'freeze'
        b.t = 0
        b.events.push('freeze')
      }
    } else {
      const { time, bites, damage, leaves } = TIDE_BREACH.freeze
      // To the next bite, so a slow frame still takes them one by one.
      const next = (time * (b.bites + 1)) / bites
      const step = Math.min(left, next - b.t)
      left -= step
      b.t += step
      if (b.t < next - 1e-9) continue
      b.bites++
      b.events.push('crack')
      weaken(host, wall, damage, leaves, 'tide')
      if (b.bites < bites) continue
      b.phase = 'shatter'
      b.t = 0
      b.events.push('shatter')
      host.hit(b.wallId, wall.hp * TIDE_BREACH.shatter.force, null)
      b.events.push(stands(host.wall(b.wallId)) ? 'held' : 'opened')
    }
  }
  if (waiting && b.cooldownLeft === 0) b.events.push('ready')
}

/** How the breach looks now, each 0-1. */
export interface BreachLook {
  /** The jet from the wielder to the wall. */
  jet: number
  /** Water standing at the wall's foot. */
  flood: number
  /** How dark and soaked the wall is, from the foot up. */
  soak: number
  /** Ice over the soaked part, and how wide it has forced the cracks. */
  ice: number
  cracks: number
  /** The burst's age, 0 when there is none. */
  burst: number
}

export const makeBreachLook = (): BreachLook => ({ jet: 0, flood: 0, soak: 0, ice: 0, cracks: 0, burst: 0 })

const smooth = (u: number): number => {
  const k = clamp(u, 0, 1)
  return k * k * (3 - 2 * k)
}

/** Fills `out` for this frame; nothing is allocated. */
export function tideBreachLook(b: TideBreach, out: BreachLook): BreachLook {
  out.jet = out.flood = out.soak = out.ice = out.cracks = out.burst = 0
  if (b.phase === 'surge') {
    const u = b.t / TIDE_BREACH.surge.time
    out.jet = smooth(u * 8)
    out.flood = smooth(u * 1.6)
    out.soak = smooth(u)
  } else if (b.phase === 'freeze') {
    const u = b.t / TIDE_BREACH.freeze.time
    out.jet = 1 - smooth(u * 6)
    out.flood = out.soak = 1
    out.ice = smooth(u * 1.8)
    // The cracks jump with every bite and creep in between.
    out.cracks = clamp((b.bites * 0.7) / TIDE_BREACH.freeze.bites + u * 0.3, 0, 1)
  } else if (b.phase === 'shatter') {
    const u = clamp(b.t / TIDE_BREACH.shatter.time, 0, 1)
    out.flood = out.ice = 1 - smooth(u)
    out.soak = out.cracks = 1
    out.burst = u
  }
  return out
}

/** How ready the breach is, 0-1, for the button's ring. */
export const tideBreachReady = (b: TideBreach): number => 1 - clamp(b.cooldownLeft / TIDE_BREACH_COOLDOWN, 0, 1)
