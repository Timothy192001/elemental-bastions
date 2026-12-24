// Shared types of the living citizens. Pure.
import type { FactionId } from '../../core/index.ts'

export type CitizenRole = 'merchant' | 'smith' | 'guard' | 'recruit' | 'villager'
export const CITIZEN_ROLES: readonly CitizenRole[] = ['merchant', 'smith', 'guard', 'recruit', 'villager']

export type CitizenActivity = 'idle' | 'walk' | 'work' | 'converse'

/** What a waypoint is for: `pass` is only walked through (a street corner). */
export type WaypointActivity = 'idle' | 'work' | 'converse' | 'pass'

/** A place on the ground. Yaw is the game's: 0 looks along +z, `atan2(x, z)`. */
export interface CitizenWaypoint {
  id: string
  x: number
  z: number
  /** Which way to look while standing here; left out: whichever way they came. */
  yaw?: number
  activity: WaypointActivity
  /** Whose place it is. Left out: any strolling villager's. */
  role?: CitizenRole
  /** Guards walk round the waypoints of their own patrol, in list order. A patrol of one is a standing post. */
  patrol?: string
  /**
   * Waypoints a clear straight walk away (either end may name the other). With no links in the whole list everybody
   * walks straight from place to place; with any, only along links.
   */
  links?: readonly string[]
  /** How long to stay, seconds [least, most]. */
  stay?: readonly [number, number]
  /** False: the district already draws the anvil or table that this worker stands at. */
  prop?: boolean
}

export interface PlanePoint {
  x: number
  z: number
}

/** One citizen as the rest of the game sees them. */
export interface Citizen {
  readonly id: number
  readonly role: CitizenRole
  x: number
  z: number
  yaw: number
  /** m/s over the ground */
  speed: number
  state: CitizenActivity
  /** Has stopped for the player and is looking at them. */
  attending: boolean
  /** Who they are talking with, or -1. */
  partner: number
  /** Whose turn it is in a conversation. */
  speaking: boolean
  /** The waypoint they stand at or are walking to. */
  waypoint: string
}

export type { FactionId }
