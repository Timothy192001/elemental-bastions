// Pure match-mode rules: what each mode is, which systems it switches on, how it is won or lost,
// and the numbers it runs on. No DOM, no Three, no I/O. game.ts reads the current mode from here
// instead of hard-coding "break the cores". Tests in modes.test.ts.

import { CAP, ELEMENTS, ORDER, STAT, type ElementId } from './elements.ts'
import { matchStatus, type MatchPhase } from './sim.ts'

export type ModeId = 'siege'

/** How a match is decided. `cores`: break every rival core; lose if yours falls. */
export type WinRule = 'cores'

/** Where a fallen player comes back. `core`: at home, and only while the home core stands. */
export type RespawnRule = 'core'

/** Which game systems a mode switches on. */
export interface ModeSystems {
  /** Bastion cores can be damaged and broken. */
  cores: boolean
  /** Walls and towers (B). */
  building: boolean
  /** Summon a soldier (Q). */
  summon: boolean
  /** Ore income. */
  ore: boolean
  /** Command posts (posts.ts). */
  posts: boolean
  /** Team tickets (posts.ts). */
  tickets: boolean
}

/** Soldier numbers per bastion. The player is not counted. */
export interface ModeBots {
  /** Most soldiers alive at once per bastion. */
  cap: number
  /** Soldiers each bastion starts with (one defender, two marching, one skirmisher). */
  start: number
  /** Seconds before the first reinforcement. */
  firstWave: number
  /** Seconds between reinforcements for the player's bastion. */
  playerEvery: number
  /** Seconds between reinforcements for the rival bastions. */
  rivalEvery: number
}

export interface ModeDef {
  id: ModeId
  name: string
  /** One line for the mode picker. */
  blurb: string
  win: WinRule
  respawn: RespawnRule
  /** Seconds a fallen player waits before coming back. */
  respawnDelay: number
  /** Match length in seconds; null = no limit. */
  timeLimit: number | null
  systems: ModeSystems
  bots: ModeBots
}

export const MODES: Record<ModeId, ModeDef> = {
  siege: {
    id: 'siege',
    name: 'Bastion Siege',
    blurb: 'Break the three rival cores. If yours falls, the march is over.',
    win: 'cores',
    respawn: 'core',
    respawnDelay: STAT.respawn,
    timeLimit: null,
    systems: { cores: true, building: true, summon: true, ore: true, posts: false, tickets: false },
    bots: { cap: CAP.soldiers, start: 4, firstWave: 11, playerEvery: 14, rivalEvery: 10 },
  },
}

/** Modes in the order the picker shows them. */
export const MODE_ORDER: readonly ModeId[] = ['siege']

export const DEFAULT_MODE: ModeId = 'siege'

export function isModeId(value: unknown): value is ModeId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MODES, value)
}

/** The mode for an id, falling back to the default (e.g. a saved choice from an older build). */
export function getMode(id: unknown): ModeDef {
  return MODES[isModeId(id) ? id : DEFAULT_MODE]
}

/** What the rules need to know about a match in progress. */
export interface MatchView {
  /** The player's bastion. */
  player: ElementId
  /** Core health per bastion. */
  cores: Record<ElementId, { hp: number; alive: boolean }>
}

/** Is the match still on, won or lost? */
export function modeStatus(mode: ModeDef, view: MatchView): MatchPhase {
  switch (mode.win) {
    case 'cores':
      return matchStatus(ORDER.map((id) => ({ faction: id, hp: view.cores[id].hp, player: id === view.player })))
  }
}

/** The objective line at the top of the HUD. */
export function objectiveLine(mode: ModeDef, view: MatchView): string {
  switch (mode.win) {
    case 'cores': {
      const mine = ELEMENTS[view.player]
      const rivals = ORDER.filter((id) => id !== view.player)
      const left = rivals.filter((id) => view.cores[id].alive)
      const fallen = rivals.filter((id) => !view.cores[id].alive)
      if (!view.cores[view.player].alive) return `${mine.bastion} has fallen.`
      if (left.length === rivals.length) return `Break the rival cores. ${mine.bastion} must stand.`
      if (left.length === 0) return `${mine.bastion} holds the field.`
      return `${fallen.map((id) => ELEMENTS[id].bastion).join(' and ')} fallen. ${left.length} still stand.`
    }
  }
}

/** Can a fallen fighter of `faction` come back yet? */
export function canRespawn(mode: ModeDef, view: MatchView, faction: ElementId, deadFor: number): boolean {
  if (deadFor < mode.respawnDelay) return false
  switch (mode.respawn) {
    case 'core':
      return view.cores[faction].alive
  }
}

/** Seconds until a bastion's next reinforcement after one arrives. */
export function reinforceEvery(mode: ModeDef, faction: ElementId, player: ElementId): number {
  return faction === player ? mode.bots.playerEvery : mode.bots.rivalEvery
}

/** Can a bastion still send reinforcements? */
export function canReinforce(mode: ModeDef, view: MatchView, faction: ElementId): boolean {
  return mode.systems.cores ? view.cores[faction].alive : true
}
