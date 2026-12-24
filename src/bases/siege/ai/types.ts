// What the siege tells its two commanders, and what they can ask for.
// Lanes are plain strings, so a middle lane may be called 'middle' (EB 3.1) or 'center' (EB 3.3).
import type { StanceId } from '../../war-gate/index.ts'

export interface LaneView {
  id: string
  /** The wall section its road ends at. */
  section: string
  /** Metres from the camp to the wall. */
  length: number
  /** Traps on it that the side looking knows of and that have not gone off. */
  traps: number
}

export interface SectionView {
  id: string
  hp: number
}

export interface TurretView {
  id: string
  /** The lanes it can fire on. */
  lanes: readonly string[]
  hp: number
  dps: number
  range: number
}

export interface SquadView {
  id: string
  /** Null while it is on no lane: in the camp, or crossing. */
  lane: string | null
  /** Metres left to the wall. */
  left: number
  hp: number
  /** Damage a second against soldiers, and against walls and turrets. */
  dps: number
  siege: number
  /** Metres a second without a shield. */
  speed: number
  shielded: boolean
  /** Channeling a wall breach now. */
  breaching: boolean
}

/** A lane's id, the yard behind the gate, or the Citadel. */
export type Post = string
export const YARD: Post = 'yard'
export const CITADEL: Post = 'citadel'

export interface GuardView {
  id: string
  /** Where it stands or is walking to. */
  post: Post
  /** It has arrived there. */
  ready: boolean
  /** In front of the wall, not behind it. */
  out: boolean
  hp: number
  dps: number
}

/** The siege's own numbers, as far as a commander has to reckon with them. */
export interface RulesView {
  /** Shield March: share of the walking speed kept, and share of turret fire that still lands. */
  marchSpeed: number
  marchTaken: number
  /** Share of a turret's fire that lands on a squad at the wall's foot. */
  underWall: number
  /** Share of a blow that lands on guards behind the wall. */
  cover: number
  /** How near a squad goes to strike a turret. */
  turretReach: number
  /** A channeled breach hurts the wall this many times as much as plain blows. */
  breach: number
}

/**
 * The siege as it is now. Keep one and change it in place; the commanders only read it, and keep nothing from it.
 * An order shows in it at once: a guard's new `post`, a squad's `breaching`.
 */
export interface SiegeView {
  stage: 'outer' | 'inner' | 'closed'
  /** Seconds left in this stage. */
  timeLeft: number
  /** From the attackers' left to their right. */
  lanes: readonly LaneView[]
  sections: readonly SectionView[]
  turrets: readonly TurretView[]
  squads: readonly SquadView[]
  guards: readonly GuardView[]
  /** The attackers' hero is on their feet. */
  heroUp: boolean
  rules: RulesView
}

/** The orders of the attack commands (EB 3.10) that a commander uses, in the same shape. */
export interface AttackRequest {
  command: 'shield-march' | 'flank-left' | 'flank-right' | 'attack-wall' | 'focus-turrets' | 'follow-hero' | 'regroup'
  lane?: string
  target?: string
}

export interface AttackHost {
  /** Gives an order to every squad. `wait`: seconds until a refused one may be taken. `issueCommand`'s answer fits. */
  issue(request: AttackRequest): { ok: true } | { ok: false; wait: number }
  /** Has a squad at the wall channel a breach on a section, or stop (null). If it cannot yet, it is asked again. */
  breach(squad: string, section: string | null): void
}

export interface DefendHost {
  /** Sends a squad to a post; `out` to meet the attackers before the wall. */
  deploy(squad: string, post: Post, out: boolean): void
  /** The squad the turrets fire at whenever they can reach it; null leaves it to them. */
  focus(squad: string | null): void
}

/** Where a trap can lie. */
export interface TrapSpot {
  id: string
  lane: string
}

export interface DefencePlan {
  stance: StanceId
  /** The spots to arm. */
  traps: string[]
}
