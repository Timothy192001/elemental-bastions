// Online sieges: what the page and the siege server say to each other (EB 4.1). Pure (no DOM, no node, no three.js) and
// shared by both sides, as `../protocol.ts` is for Online 1v1.
//
// The page only says what its player WANTS and what they bring. Where everybody is, what falls and who won come from
// the server. Health, damage and speed are never taken from a page: it names levels and troops, the server looks up
// what they are worth.
//
// Metres round the base's middle, the War Gate faces +z; yaw is the game's, `atan2(x, z)`. Seconds unless it says ms.
import type { FactionId } from '../../bases/core/index.ts'
import type { StanceId } from '../../bases/war-gate/index.ts'
import { PROTOCOL, type ClientMsg } from '../protocol.ts'

/** Goes up whenever the messages below change in a way an old page or server would misunderstand. */
export const SIEGE_REVISION = 1
/** What travels as `v`. Hero input is Online 1v1's own message, so a new `PROTOCOL` makes a new version here too. */
export const SIEGE_PROTOCOL = PROTOCOL * 1000 + SIEGE_REVISION

export const SIEGE_NET = {
  /** the longest message each side reads (characters) */
  maxFromPage: 8192,
  maxFromServer: 65536,
  /** the server tells the pages how things stand this often */
  snapHz: 15,
  /** most of each in one message */
  squads: 12,
  squadSize: 6,
  turrets: 32,
  parts: 64,
  events: 128,
  maxLevel: 10,
  maxTier: 3,
  /** nothing in a siege is farther from the base's middle than this (m) */
  far: 1000,
} as const

export type SiegeSide = 'attacker' | 'defender'
export type SiegeLane = 'left' | 'middle' | 'right'
export type SiegePhase = 'intro_cutscene' | 'stage1_outer_siege' | 'breach_transition' | 'stage2_inner_citadel' | 'results'
export type TroopRole = 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'
export type WallKind = 'wall' | 'gate'
export type WallState = 'intact' | 'cracked' | 'burning' | 'frozen' | 'breached'
export type SquadTask = 'hold' | 'gather' | 'march' | 'advance' | 'attack' | 'follow' | 'fallback'

/** The attacker's orders to squads, and the defender's: two of them are the War Gate's stances. */
export type AttackCommand =
  | 'shield-march' | 'scatter' | 'flank-left' | 'flank-right' | 'focus-turrets' | 'attack-wall' | 'regroup' | 'follow-hero'
export type DefendCommand = StanceId | 'regroup' | 'follow-hero'
export type SiegeCommandId = AttackCommand | DefendCommand

export const COMMANDS_OF: Readonly<Record<SiegeSide, readonly SiegeCommandId[]>> = {
  attacker: ['shield-march', 'scatter', 'flank-left', 'flank-right', 'focus-turrets', 'attack-wall', 'regroup', 'follow-hero'],
  defender: ['sally', 'lockdown', 'regroup', 'follow-hero'],
}

/** Whether this side has that order at all. A message does not say who sent it, so the server asks this itself. */
export const mayCommand = (side: SiegeSide, c: SiegeCommandId): boolean => COMMANDS_OF[side].includes(c)

/** Why the server did not carry out an order. */
export type CommandRefusal =
  | 'not-yours' | 'not-now' | 'no-squads' | 'unknown-squad' | 'needs-two' | 'cooldown'
  | 'unknown-lane' | 'unknown-target' | 'target-down' | 'no-target' | 'no-hero' | 'no-way'

// ---- what the two bring ------------------------------------------------------------------------------------------

export interface TroopStack {
  role: TroopRole
  /** 1-3 */
  tier: number
  count: number
}
/** One squad: 1 to `squadSize` soldiers over all its stacks. */
export interface SquadPlan {
  id: string
  troops: TroopStack[]
}
export interface AttackSquadPlan extends SquadPlan {
  lane: SiegeLane
}
/** A place for a turret; what it shoots follows from the base's faction. */
export interface TurretPlan {
  id: string
  x: number
  z: number
  yaw: number
}
/** The base as its owner sends it in. */
export interface BasePlan {
  faction: FactionId
  /** with the faction, all `starterBaseLayout` needs to lay out the same base on every device */
  seed: number
  /** each 1-10 */
  level: number
  walls: number
  turretLevel: number
  stance: StanceId
  turrets: TurretPlan[]
  garrison: SquadPlan[]
}

// ---- how the base stands -----------------------------------------------------------------------------------------

export interface WallSnap {
  id: string
  hp: number
  st: WallState
}
export interface WallInfo extends WallSnap {
  kind: WallKind
  max: number
}
export interface TurretSnap {
  id: string
  /** 0 = destroyed */
  hp: number
}
export interface TurretInfo extends TurretSnap, TurretPlan {
  max: number
}
/** A way in: its middle, its clear width, and which way is out (length 1). */
export interface BreachSnap {
  id: string
  kind: WallKind
  /** the element that broke it; null for plain weapons */
  el: FactionId | null
  x: number
  z: number
  width: number
  outX: number
  outZ: number
}
/** Everything about the base at one moment: at the start, and again for a player who comes back. */
export interface BaseSnap {
  faction: FactionId
  seed: number
  level: number
  stance: StanceId
  walls: WallInfo[]
  turrets: TurretInfo[]
  /** the ways in so far, in the order they fell */
  breaches: BreachSnap[]
}

// ---- page -> server ----------------------------------------------------------------------------------------------

export type SiegeLobbyClientMsg =
  /** `rating` and `level` only choose the opponent */
  | { t: 'queue'; v: number; name: string; faction: FactionId; side: SiegeSide; rating: number; level: number }
  | { t: 'unqueue' }
  | { t: 'ping'; c: number; r: number }

export type SiegeClientMsg =
  /** `token`: the seat of an earlier connection, else empty */
  | { t: 'join'; v: number; name: string; faction: FactionId; side: SiegeSide; token: string }
  /** what each brings, once, before the siege begins */
  | { t: 'base'; base: BasePlan }
  | { t: 'army'; squads: AttackSquadPlan[] }
  /** `n` counts up; the server's `ordered` names it. All squads when `squads` is left out. */
  | { t: 'command'; n: number; c: SiegeCommandId; squads?: string[]; lane?: SiegeLane; target?: string }
  /** the hero: Online 1v1's own input message */
  | Extract<ClientMsg, { t: 'input' }>
  /** would skip the scene that plays; it ends once both would */
  | { t: 'skip' }
  | { t: 'retreat' }
  /** `c`: the page's clock, sent back as it is; `r`: the round trip it measured last (ms) */
  | { t: 'ping'; c: number; r: number }
  | { t: 'leave' }

// ---- server -> page ----------------------------------------------------------------------------------------------

export type SiegeRefusal = 'version' | 'no-room' | 'taken' | 'gone' | 'busy' | 'bad'

export interface SiegeRival {
  name: string
  faction: FactionId
  rating: number
  level: number
  /** the computer plays it */
  ai: boolean
}

export type SiegeLobbyServerMsg =
  /** `searching`: the others in the queue; `waits`: how long the last few searches took */
  | { t: 'queued'; v: number; searching: number; waits: number[] }
  | { t: 'matched'; room: string; side: SiegeSide; rival: SiegeRival }
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: SiegeRefusal }

export interface SquadSnap {
  id: string
  side: SiegeSide
  faction: FactionId
  /** soldiers standing, and how many set out */
  n: number
  of: number
  /** share of the squad's health, of its shields' strength, and its morale: 0-1 */
  hp: number
  sh: number
  mo: number
  /** shields up */
  up: boolean
  /** its leader; the others stand in formation around them */
  x: number
  z: number
  yaw: number
  /** m/s */
  vx: number
  vz: number
  task: SquadTask
  /** the wall part or turret it is after */
  target: string | null
}

export interface HeroSnap {
  side: SiegeSide
  /** connected now */
  on: boolean
  /** 0-1; 0 = down */
  hp: number
  x: number
  y: number
  z: number
  yaw: number
  vx: number
  vz: number
}

/** What happened since the last snapshot, in order. */
export type SiegeNetEvent =
  | { k: 'phase'; to: SiegePhase }
  /** a wall part or the gate is open; `first` opens the second stage */
  | { k: 'breach'; first: boolean; at: BreachSnap }
  | { k: 'turret-down'; id: string }
  | { k: 'fell'; squad: string; count: number }
  | { k: 'shield'; squad: string; up: boolean; broken: boolean }
  /** guard post number `post` is cleared */
  | { k: 'post'; post: number }
  | { k: 'order'; side: SiegeSide; c: SiegeCommandId; squads: string[] }

export interface SiegeSnapMsg {
  t: 'snap'
  /** the room's clock (ms): what the page's interpolation runs on */
  ms: number
  ph: SiegePhase
  /** left in this phase */
  left: number
  /** how much of the Citadel is taken, 0-1 */
  capture: number
  /** every squad with somebody standing; one that is missing is lost */
  squads: SquadSnap[]
  heroes: HeroSnap[]
  /** only what changed since the last snapshot (or since `base`); mostly empty */
  walls: WallSnap[]
  turrets: TurretSnap[]
  ev: SiegeNetEvent[]
  /** only for the one who gets it: the last input frame played */
  ack: number
  /** the siege stands still: who is away, and how long the other one still waits */
  hold: { who: SiegeSide; left: number } | null
}

export type SiegeEndReason = 'citadel-captured' | 'troops-lost' | 'time-up' | 'retreat' | 'forfeit'

export interface SiegeResultMsg {
  t: 'result'
  winner: SiegeSide
  reason: SiegeEndReason
  endedIn: SiegePhase
  /** the attacked base, and how much of it was brought down (0-100): what loot is worked out from */
  defenderLevel: number
  destructionPct: number
  /** 0-1 */
  captured: number
  stage1Time: number
  stage2Time: number
  squads: { id: string; side: SiegeSide; deployed: number; survivors: number }[]
  turretsDestroyed: number
  guardsFelled: number
  /** the wall parts that fell, in order */
  breaches: string[]
}

export type SiegeServerMsg =
  | { t: 'welcome'; v: number; side: SiegeSide; token: string; room: string; resumed: boolean; ack: number; rival: SiegeRival | null }
  | { t: 'base'; base: BaseSnap }
  /** the answer to `command` number `n`: null = given, else why not and how long until it can be */
  | { t: 'ordered'; n: number; why: CommandRefusal | null; wait: number }
  | SiegeSnapMsg
  | SiegeResultMsg
  | { t: 'pong'; c: number }
  | { t: 'refused'; why: SiegeRefusal }
