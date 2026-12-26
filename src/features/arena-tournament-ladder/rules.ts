// The Championship Ladder, pure: twelve bouts in four tiers, what opens them, medals and trophies, who waits there and what
// they say, and the save. No DOM, no storage.
import { arenaFight } from '../../bases/integration/stage2/fights.ts'
import { ARENA_DIFFICULTY_NAMES, ARENA_MODES, arenaConfig, type ArenaModeId } from '../../bases/arena-gate/index.ts'
import { FACTION_NAMES, makeRng, toElement, type FactionId } from '../../bases/core/index.ts'
import type { Difficulty } from '../../game/bot-skill.ts'
import { rivalFullName } from '../../game/rival.ts'
import { NAMES } from '../arena-team-modes/rules.ts'

export type BoutMode = Exclude<ArenaModeId, 'training'>
export type Medal = 'bronze' | 'silver' | 'gold'
export type BoutId = `${FactionId}-${BoutMode}`

export interface Tier {
  house: FactionId
  difficulty: Difficulty
  /** Who fights for this house when the player is of it: a duel tells its two sides apart by their element. */
  guest: FactionId
}

/** From the easiest to the hardest. */
export const TIERS: readonly Tier[] = [
  { house: 'tide', difficulty: 'recruit', guest: 'flame' },
  { house: 'stone', difficulty: 'samurai', guest: 'gale' },
  { house: 'flame', difficulty: 'shogun', guest: 'tide' },
  { house: 'gale', difficulty: 'master', guest: 'stone' },
]

export const MODES: readonly BoutMode[] = ['1v1', '2v2', '3v3']
export const MEDAL: Readonly<Record<BoutMode, Medal>> = { '1v1': 'bronze', '2v2': 'silver', '3v3': 'gold' }

export interface Bout { id: BoutId; tier: Tier; mode: BoutMode; medal: Medal }

/** All twelve, in the order they are fought. */
export const BOUTS: readonly Bout[] = TIERS.flatMap((tier) => MODES.map((mode): Bout => ({ id: `${tier.house}-${mode}`, tier, mode, medal: MEDAL[mode] })))

/** The bouts that are won. */
export type Won = readonly BoutId[]

export const isWon = (won: Won, b: Bout): boolean => won.includes(b.id)
/** The first one still to win; null: the ladder is climbed. */
export const nextBout = (won: Won): Bout | null => BOUTS.find((b) => !isWon(won, b)) ?? null
/** A bout is open once every one before it is won; one that is won stays open. */
export const isOpen = (won: Won, b: Bout): boolean => isWon(won, b) || nextBout(won) === b
export const hasTrophy = (won: Won, house: FactionId): boolean => BOUTS.every((b) => b.tier.house !== house || isWon(won, b))
export const isChampion = (won: Won): boolean => nextBout(won) === null

/** With this bout won, in the ladder's order; the very same list when it was won before, or is not open. */
export const winBout = (won: Won, b: Bout): Won =>
  isWon(won, b) || !isOpen(won, b) ? won : BOUTS.filter((x) => x === b || isWon(won, x)).map((x) => x.id)

export const stepBout = (b: Bout, by: number): Bout => BOUTS[(BOUTS.indexOf(b) + by + BOUTS.length) % BOUTS.length]

// ---- who waits there ----------------------------------------------------------------------------------------------------

export const foeOf = (b: Bout, own: FactionId): FactionId => (b.tier.house === own ? b.tier.guest : b.tier.house)

/** A challenger's words before the bout: alone, as a pair, as three. */
const LINES: Readonly<Record<FactionId, readonly [string, string, string]>> = {
  tide: ['The water is calm. You will not be.', 'One of us pulls, the other drowns you.', 'Three currents, and you between them.'],
  stone: ['Push all you like. I was here first.', 'A wall has two sides. Meet both.', 'You came to climb a mountain. It is awake.'],
  flame: ['I only need one spark. You brought me dry wood.', 'One lights it, the other feeds it. You burn.', 'Bring your friends closer. It is warmer that way.'],
  gale: ['You will hear me after I have hit you.', 'Watch one of us, and the other is behind you.', 'Nobody leaves this ring as champion.'],
}

export function challengers(b: Bout, own: FactionId): { foe: FactionId; names: string; line: string } {
  const foe = foeOf(b, own)
  const i = MODES.indexOf(b.mode)
  const el = toElement(foe)
  // (in a team fight the bars at the top call them by these names)
  const names = i === 0 ? rivalFullName(el) : i === 1 ? NAMES[el].slice(0, 2).join(' and ') : `${NAMES[el][0]}, ${NAMES[el][1]} and ${NAMES[el][2]}`
  return { foe, names, line: LINES[foe][i] }
}

/** What the gate's base fight draws its foe from is one random number; this one (0..1) draws `foe` for a player of `own`. */
export function drawFor(own: FactionId, foe: FactionId): number {
  const config = arenaConfig('1v1', 'recruit', own)
  for (let seed = 1; seed < 1000; seed++) if (arenaFight(config, makeRng(seed)).foe === foe) return seed / 2 ** 32
  throw new Error(`no draw gives ${foe} against ${own}`)
}

// ---- words --------------------------------------------------------------------------------------------------------------

const MEDAL_NAME: Readonly<Record<Medal, string>> = { bronze: 'Bronze medal', silver: 'Silver medal', gold: 'Gold medal' }
export const medalName = (m: Medal): string => MEDAL_NAME[m]
export const boutName = (b: Bout): string => `${FACTION_NAMES[b.tier.house]} ${b.mode}`
export const skillName = (t: Tier): string => ARENA_DIFFICULTY_NAMES[t.difficulty]
export const perSide = (b: Bout): number => ARENA_MODES[b.mode].perSide

/** The line under the challenger: what is at stake, or what is still in the way. */
export function stakes(won: Won, b: Bout): string {
  const next = nextBout(won)
  if (!isOpen(won, b)) return `Locked. Win ${boutName(next!)} first.`
  if (isWon(won, b)) return `${medalName(b.medal)} won. Fight it again any time.`
  return b.medal === 'gold' ? `For the gold medal and the ${FACTION_NAMES[b.tier.house]} trophy.` : `For the ${b.medal} medal.`
}

/** Under the end screen's title. `before` and `after`: what was won before this bout and after it. */
export function resultLine(before: Won, after: Won, b: Bout, victory: boolean): string {
  if (!victory) return `Championship: ${boutName(b)} is still to be won.`
  if (after === before) return `Championship: ${boutName(b)} won again.`
  if (isChampion(after)) return 'Champion of the Arena! All twelve medals and all four trophies are yours.'
  const cup = hasTrophy(after, b.tier.house) ? ` and the ${FACTION_NAMES[b.tier.house]} trophy` : ''
  return `Championship: ${medalName(b.medal)}${cup} won. Next: ${boutName(nextBout(after)!)}.`
}

// ---- the save -----------------------------------------------------------------------------------------------------------

export const LADDER_KEY = 'eb_arena_ladder_v1'
const VERSION = 1

export const writeWon = (won: Won): string => JSON.stringify({ version: VERSION, won })

/** Whatever was stored, made safe: known bouts, each once, in the ladder's order. */
export function readWon(text: string | null): Won {
  try {
    const v = JSON.parse(text ?? 'null') as { version?: unknown; won?: unknown } | null
    if (v?.version !== VERSION || !Array.isArray(v.won)) return []
    const list: unknown[] = v.won
    return BOUTS.filter((b) => list.includes(b.id)).map((b) => b.id)
  } catch {
    return []
  }
}
