// One soldier of a siege squad, and what a blow does to them (pure). The rules are the game's: how heavy a hit is and when it
// staggers (hurt.ts), when it floors (react.ts), and which reaction the body answers with (src/combat/hit-reactions).
// The fields for that carry the same names as on the game's `Fighter`, so the crowd and the captains can be fed from them.
import type { CrowdLook } from '../../../game/army.ts'
import { hitWeight, staggerTime, staggers } from '../../../game/hurt.ts'
import { REACT, downTime, hitSide, knocksDown, type HitSide } from '../../../game/react.ts'
import type { Tier } from '../../../combat/hit-reactions/config.ts'
import { ReactionMachine, gettingUpSafely, tierOf } from '../../../combat/hit-reactions/machine.ts'
import type { FactionId } from '../../core/index.ts'
import { SQUADS } from './config.ts'
import type { Mover } from './steering.ts'

export interface Soldier extends Mover {
  readonly id: number
  readonly squad: number
  /** 0 = the leader */
  rank: number
  yaw: number
  radius: number
  hp: number
  maxHp: number
  alive: boolean
  deadT: number
  /** the shove of a blow (m/s), on top of the walk */
  kx: number
  kz: number
  /** m/s really covered, for the walking clip (0 against a wall) */
  pace: number
  /** seconds of not being able to do anything */
  stunT: number
  /** seconds into a knockdown, -1 standing */
  downT: number
  sinceDown: number
  sinceStagger: number
  staggerLen: number
  /** seconds since the last hit; how many so far, staggers so far, and the last one's side and weight */
  hitT: number
  hitsN: number
  staggersN: number
  hitSideV: HitSide
  lastWeight: number
  /** the body's answer: phase, beats and pose */
  readonly reaction: ReactionMachine
}

export interface Blow {
  damage: number
  /** shove, m/s (`REACT.down.knock` and up floors) */
  knock: number
  /** where it came from */
  fromX: number
  fromZ: number
  faction?: FactionId | null
  finisher?: boolean
}

export interface Struck {
  tier: Tier
  weight: number
  staggered: boolean
  floored: boolean
  killed: boolean
}

export function makeSoldier(id: number, squad: number, x: number, z: number, yaw: number, radius: number, hp: number): Soldier {
  return {
    id, squad, rank: 0, x, z, yaw, vx: 0, vz: 0, radius, hp, maxHp: hp, speed: 0,
    mode: 'arrive', tx: x, tz: z, near: [],
    alive: true, deadT: 0, kx: 0, kz: 0, pace: 0, stunT: 0,
    downT: -1, sinceDown: Infinity, sinceStagger: Infinity, staggerLen: 0,
    hitT: Infinity, hitsN: 0, staggersN: 0, hitSideV: 'front', lastWeight: 0,
    reaction: new ReactionMachine(),
  }
}

/** On their feet and able to walk. */
export const isFit = (s: Soldier): boolean => s.alive && s.stunT <= 0 && s.downT < 0

/** A blow lands. Null: nobody there to hit (fallen, or getting up). Use `SiegeSquads.hit`, which also tells the squad. */
export function strike(s: Soldier, b: Blow): Struck | null {
  if (!s.alive || gettingUpSafely(s.downT)) return null
  const toX = b.fromX - s.x
  const toZ = b.fromZ - s.z
  const d = Math.hypot(toX, toZ)
  const weight = hitWeight(b.damage, s.maxHp, b.knock, b.finisher)
  s.hp = Math.max(0, s.hp - b.damage)
  if (d > 1e-6) {
    s.kx -= (toX / d) * b.knock
    s.kz -= (toZ / d) * b.knock
  }
  s.hitT = 0
  s.hitsN++
  s.lastWeight = weight
  s.hitSideV = hitSide(s.yaw, toX, toZ)
  if (s.hp <= 0) {
    s.alive = false
    s.deadT = 0
    s.vx = s.vz = 0
    s.reaction.reset()
    return { tier: 'down', weight, staggered: false, floored: false, killed: true }
  }
  const floored = knocksDown(b.knock, false, s.sinceDown)
  const staggered = staggers(weight, s.sinceStagger, floored || s.downT >= 0)
  if (floored) {
    s.downT = s.sinceDown = 0
    s.stunT = downTime()
  } else if (staggered) {
    s.sinceStagger = 0
    s.staggersN++
    s.staggerLen = staggerTime(weight)
    s.stunT = Math.max(s.stunT, s.staggerLen)
  }
  const tier = tierOf(weight, staggered, floored)
  s.reaction.hit({ tier, side: s.hitSideV, essence: b.faction ?? null })
  return { tier, weight, staggered, floored, killed: false }
}

/** The clocks of one soldier move on. */
export function stepSoldier(s: Soldier, dt: number): void {
  const fade = Math.exp(-SQUADS.shoveFade * dt)
  s.kx *= fade
  s.kz *= fade
  if (!s.alive) {
    s.deadT += dt
    return
  }
  s.hitT += dt
  s.sinceStagger += dt
  s.sinceDown += dt
  s.stunT = Math.max(0, s.stunT - dt)
  if (s.downT >= 0) {
    s.downT += dt
    if (s.downT >= downTime()) s.downT = -1
  }
  s.reaction.step(dt, false, s.reaction.blow?.tier === 'down' ? s.downT : undefined)
}

/** Fills what army.ts `crowdPose` reads. `stride` and `idle` are the drawing side's own clocks (army.ts `gaitCycles`). */
export function soldierLook(s: Soldier, stride: number, idle: number, out: CrowdLook): CrowdLook {
  out.alive = s.alive
  out.deadT = s.deadT
  out.downT = s.downT
  out.fall = REACT.down.fall
  out.lie = REACT.down.lie
  out.rise = REACT.down.rise
  out.sinceStagger = s.sinceStagger
  out.staggerLen = s.staggerLen
  out.hitT = s.hitT
  out.swing = -1
  out.speed = s.pace
  out.stride = stride
  out.idle = idle
  return out
}
