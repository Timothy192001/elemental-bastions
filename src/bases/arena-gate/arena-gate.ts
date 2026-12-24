// The arena doors inside a base: what can be fought there, what it pays, and one visit from the doors to the
// match and back. Pure: no page, and only types from the game.
import type { Difficulty } from '../../game/bot-skill.ts'
import { FACTION_IDS, type FactionId } from '../core/index.ts'

export type ArenaModeId = '1v1' | '2v2' | '3v3' | 'training'

export interface ArenaMode {
  id: ArenaModeId
  name: string
  /** The short form on the door. */
  tag: string
  blurb: string
  /** Fighters on each side, the player included. */
  perSide: number
  /** Skill Points for a win on the easiest difficulty. */
  points: number
}

export const ARENA_MODE_IDS: readonly ArenaModeId[] = ['1v1', '2v2', '3v3', 'training']

export const ARENA_MODES: Readonly<Record<ArenaModeId, Readonly<ArenaMode>>> = {
  '1v1': { id: '1v1', name: 'Duel', tag: '1v1', blurb: 'You against one rival.', perSide: 1, points: 10 },
  '2v2': { id: '2v2', name: 'Squad', tag: '2v2', blurb: 'You and an ally against two.', perSide: 2, points: 16 },
  '3v3': { id: '3v3', name: 'Skirmish', tag: '3v3', blurb: 'Two allies at your side, three foes ahead.', perSide: 3, points: 24 },
  training: { id: 'training', name: 'Free Training', tag: 'Practice', blurb: 'A sparring partner and no clock.', perSide: 1, points: 0 },
}

export const ARENA_DIFFICULTIES: readonly Difficulty[] = ['recruit', 'samurai', 'shogun', 'master']

/** The words the game's own match setup uses (the test keeps the two in step). */
export const ARENA_DIFFICULTY_NAMES: Readonly<Record<Difficulty, string>> = {
  recruit: 'Easy',
  samurai: 'Medium',
  shogun: 'Hard',
  master: 'Master',
}

export const ARENA_REWARD = {
  /** A win's Skill Points, times this. */
  difficulty: { recruit: 1, samurai: 1.5, shogun: 2, master: 3 } as Readonly<Record<Difficulty, number>>,
  /** Shares of a win's points. Walking out of a match pays nothing. */
  draw: 0.5,
  loss: 0.25,
} as const

/** Skill Points for each way a match can end. */
export interface ArenaReward {
  win: number
  draw: number
  loss: number
}

export function arenaReward(mode: ArenaModeId, difficulty: Difficulty): ArenaReward {
  const win = Math.round(ARENA_MODES[mode].points * ARENA_REWARD.difficulty[difficulty])
  return { win, draw: Math.round(win * ARENA_REWARD.draw), loss: Math.round(win * ARENA_REWARD.loss) }
}

/** Everything the game needs to start the match; plain data, safe to store or send. */
export interface ArenaConfig {
  mode: ArenaModeId
  difficulty: Difficulty
  /** The player's side. */
  faction: FactionId
  /** Computer fighters beside the player. */
  allies: number
  foes: number
  reward: ArenaReward
}

export function arenaConfig(mode: ArenaModeId, difficulty: Difficulty, faction: FactionId): ArenaConfig {
  const { perSide } = ARENA_MODES[mode]
  return { mode, difficulty, faction, allies: perSide - 1, foes: perSide, reward: arenaReward(mode, difficulty) }
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T)

/** What is wrong with a config, in one line, or null when it can be played. Its numbers must be the table's own. */
export function arenaConfigProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return 'Not an arena config'
  const c = value as { [K in keyof ArenaConfig]?: unknown }
  if (!oneOf(ARENA_MODE_IDS, c.mode)) return `Unknown arena mode: ${String(c.mode)}`
  if (!oneOf(ARENA_DIFFICULTIES, c.difficulty)) return `Unknown difficulty: ${String(c.difficulty)}`
  if (!oneOf(FACTION_IDS, c.faction)) return `Unknown faction: ${String(c.faction)}`
  const right = arenaConfig(c.mode, c.difficulty, c.faction)
  if (c.allies !== right.allies || c.foes !== right.foes) return `Wrong number of fighters for ${c.mode}`
  const r = c.reward as Partial<ArenaReward> | null | undefined
  if (!r || r.win !== right.reward.win || r.draw !== right.reward.draw || r.loss !== right.reward.loss) {
    return `Wrong reward for ${c.mode} on ${c.difficulty}`
  }
  return null
}

/** How a match ended. 'left': the player walked out, or it never started. */
export type ArenaOutcome = 'win' | 'draw' | 'loss' | 'left'

export interface ArenaReturn {
  config: ArenaConfig
  outcome: ArenaOutcome
  /** Skill Points earned, to be added to the player's by whoever keeps them. */
  points: number
}

export function pointsFor(config: ArenaConfig, outcome: ArenaOutcome): number {
  return outcome === 'left' ? 0 : arenaReward(config.mode, config.difficulty)[outcome]
}

export type ArenaPlace = 'base' | 'doors' | 'match'

/** One player's way through the doors: base -> doors -> match -> base. A step out of order does nothing. */
export class ArenaVisit {
  mode: ArenaModeId = '1v1'
  difficulty: Difficulty = 'samurai'
  faction: FactionId = 'stone'
  private at: ArenaPlace = 'base'
  private playing: ArenaConfig | null = null

  get place(): ArenaPlace {
    return this.at
  }

  get config(): ArenaConfig {
    return arenaConfig(this.mode, this.difficulty, this.faction)
  }

  open(): boolean {
    if (this.at !== 'base') return false
    this.at = 'doors'
    return true
  }

  leave(): boolean {
    if (this.at !== 'doors') return false
    this.at = 'base'
    return true
  }

  launch(): ArenaConfig | null {
    if (this.at !== 'doors') return null
    this.at = 'match'
    this.playing = this.config
    return this.playing
  }

  /** The match is over. Pays once: null when there was no match to come back from. */
  finish(outcome: ArenaOutcome): ArenaReturn | null {
    const config = this.playing
    if (!config) return null
    this.playing = null
    this.at = 'base'
    return { config, outcome, points: pointsFor(config, outcome) }
  }
}

export type GateKey = 'launch' | 'leave' | { mode: ArenaModeId } | { difficulty: Difficulty }

function step<T>(list: readonly T[], now: T, by: number): T {
  return list[(list.indexOf(now) + by + list.length) % list.length]
}

/** What a key does at the doors. Left / right move along the row that has the focus, up / down always the difficulty. */
export function gateKey(key: string, mode: ArenaModeId, difficulty: Difficulty, onDifficulty = false): GateKey | null {
  if (key === 'Enter') return 'launch'
  if (key === 'Escape') return 'leave'
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const by = key === 'ArrowRight' ? 1 : -1
    return onDifficulty ? { difficulty: step(ARENA_DIFFICULTIES, difficulty, by) } : { mode: step(ARENA_MODE_IDS, mode, by) }
  }
  if (key === 'ArrowUp') return { difficulty: step(ARENA_DIFFICULTIES, difficulty, 1) }
  if (key === 'ArrowDown') return { difficulty: step(ARENA_DIFFICULTIES, difficulty, -1) }
  if (/^[1-4]$/.test(key)) return { mode: ARENA_MODE_IDS[Number(key) - 1] }
  return null
}
