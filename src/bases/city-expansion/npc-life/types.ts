// The words this module shares (pure).
import type { FactionId } from '../../core/index.ts'

export type NpcRole = 'blacksmith' | 'sergeant' | 'market' | 'scout' | 'citizen'
export const NPC_ROLES: readonly NpcRole[] = ['blacksmith', 'sergeant', 'market', 'scout', 'citizen']

export const ROLE_TITLES: Readonly<Record<NpcRole, string>> = {
  blacksmith: 'Blacksmith',
  sergeant: 'Drill Sergeant',
  market: 'Market Master',
  scout: 'Wall Scout',
  citizen: 'Citizen',
}

/** What a body does. All but `walk` are poses of our own (poses.ts). */
export type ActId = 'idle' | 'ease' | 'hips' | 'greet' | 'talk' | 'hammer' | 'ledger' | 'lookout' | 'point' | 'walk'

export interface Point {
  x: number
  z: number
}

/** A place somebody goes to, which way they look there and what they do. Yaw as the game's: 0 looks along +z. */
export interface Station extends Point {
  yaw: number
  act: ActId
  /** Seconds they stay: least, most. */
  stay: readonly [number, number]
  /** Two citizens meet here and talk. */
  chat?: boolean
}

export interface Person {
  /** Unique in this city, e.g. `blacksmith`, `citizen-3`. */
  id: string
  role: NpcRole
  name: string
  stations: readonly Station[]
  /** Who they meet at `chat` stations. */
  partner: string | null
}

/** The ground the people live on. Another city than the starter base hands in its own (see `siteFromLayout`). */
export interface CitySite {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  walkable(x: number, z: number, radius: number): boolean
  /** Height of the ground; left out: flat. */
  heightAt?(x: number, z: number): number
  stations: Readonly<Record<Exclude<NpcRole, 'citizen'>, readonly Station[]>>
  /** Where citizens stroll to. */
  strolls: readonly Point[]
  /** Pairs of places facing each other. */
  chats: readonly (readonly [Point, Point])[]
  /** Places the self-counting bounties ask the player to visit. */
  wallPosts: readonly Point[]
  districts: readonly (Point & { id: string })[]
}

export interface SiegeRecord {
  won: boolean
  /** ms */
  at: number
}

/** What the people know of the player. */
export interface CityNews {
  /** 1-10 */
  baseLevel: number
  /** Newest last or first, either is fine; only the recent ones are talked about. */
  sieges?: readonly SiegeRecord[]
  /** The walls cannot be upgraded any further: nobody asks for it then. */
  wallsMaxed?: boolean
}

export type { FactionId }
