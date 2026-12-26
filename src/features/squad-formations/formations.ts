// Who stands where (pure): a shield wall, a wedge and a skirmish line, each drawn up in its own way by each of the four
// factions; which of them an order means, and how the enemy answers it.
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CommandId } from '../../bases/siege/commands/index.ts'
import type { StanceId } from '../../bases/war-gate/index.ts'

export type Tactic = 'wall' | 'wedge' | 'skirmish'
export const TACTICS: readonly Tactic[] = ['wall', 'wedge', 'skirmish']

/** Metres right of and behind the leader, as the siege squads have it. */
export interface Place { right: number; back: number }

/** What each faction calls its own. */
export const NAMES: Readonly<Record<FactionId, Readonly<Record<Tactic, string>>>> = {
  stone: { wall: 'Bulwark', wedge: 'Ram', skirmish: 'Stepping Stones' },
  tide: { wall: 'Breakwater', wedge: 'Breaker', skirmish: 'Ripple' },
  flame: { wall: 'Hearth Ring', wedge: 'Spearhead', skirmish: 'Sparks' },
  gale: { wall: 'Windbreak', wedge: 'Swallow', skirmish: 'Drift' },
}

/** Most in one rank of a shield wall; whoever is over stands `RANK` m behind. */
const ABREAST = 7
const RANK = 1.4

/** `s`: files from the leader, right positive. `k`: the same without its side. */
type Draw = (s: number, k: number) => readonly [right: number, back: number]

const WALL: Readonly<Record<Exclude<FactionId, 'stone'>, Draw>> = {
  // wings swept back, as water runs round a pier
  tide: (s, k) => [s * 1.22, 0.22 * k * k],
  // wings forward, round whoever comes at the middle
  flame: (s, k) => [s * 1.22, -0.2 * k * k],
  // a slanted screen
  gale: (s) => [s * 1.15, s * 0.6],
}
const WEDGE: Readonly<Record<Exclude<FactionId, 'stone'>, Draw>> = {
  // a curling front that falls away ever steeper
  tide: (s, k) => [s * 1.2, 0.3 * k * (k + 1)],
  // narrow and deep
  flame: (s, k) => [s * 0.75, 1.5 * k],
  // long flat wings
  gale: (s, k) => [s * 1.75, 0.65 * k],
}
const SKIRMISH: Readonly<Record<FactionId, Draw>> = {
  // two rows, every other one set back
  stone: (s, k) => [s * 1.6, k % 2 ? 1.9 : 0],
  // a wave across the road
  tide: (s) => [s * 2, 1.1 * Math.sin(s * 1.5)],
  // thrown out unevenly, further back the further out
  flame: (s, k) => [s * 1.8, 0.7 * k + (k % 2 ? 1.5 : 0)],
  // the widest, on a slant
  gale: (s) => [s * 2.4, s * 0.85],
}

/** The places of `n` soldiers, the leader's first and at 0, 0. No two are nearer than 1.2 m at `scale` 1. */
export function placesOf(faction: FactionId, tactic: Tactic, n: number, scale = 1): Place[] {
  return Array.from({ length: n }, (_, i) => {
    let at: readonly [number, number]
    if (faction === 'stone' && tactic !== 'skirmish') {
      // blocks: two ranks shoulder to shoulder, or a column of pairs behind the leader
      if (tactic === 'wedge') at = [Math.sign(fileOf(i)) * 0.65, Math.ceil(i / 2) * 1.35]
      else {
        const wide = Math.min(ABREAST, Math.ceil(n / 2) | 1)
        at = [fileOf(i % wide) * 1.22, Math.floor(i / wide) * RANK]
      }
    } else if (tactic === 'wall') {
      const s = fileOf(i % ABREAST)
      const [right, back] = WALL[faction as 'tide'](s, Math.abs(s))
      at = [right, back + Math.floor(i / ABREAST) * RANK]
    } else {
      const s = fileOf(i)
      at = (tactic === 'wedge' ? WEDGE[faction as 'tide'] : SKIRMISH[faction])(s, Math.abs(s))
    }
    return { right: at[0] * scale, back: at[1] * scale }
  })
}

/** 0, right, left, further right ... */
const fileOf = (i: number): number => Math.ceil(i / 2) * (i % 2 ? 1 : -1) || 0

// ---- what an order means ----

const BY_COMMAND: Readonly<Record<CommandId, Tactic>> = {
  'attack-wall': 'wedge', 'shield-march': 'wall', regroup: 'wall', 'follow-hero': 'wall',
  'flank-left': 'skirmish', 'flank-right': 'skirmish', scatter: 'skirmish', 'focus-turrets': 'skirmish',
}
export const ofCommand = (c: CommandId): Tactic => BY_COMMAND[c]

/** A squad that holds a base: on a road of its own it screens, else it does as the stance says. */
export const ofPost = (stance: StanceId, road: boolean): Tactic => (road ? 'skirmish' : stance === 'sally' ? 'wedge' : 'wall')

const BY_ORDER: Readonly<Record<SoldierOrder, Tactic>> = {
  'forward-sally': 'wedge', 'lockdown-gate': 'wall', 'hold-ramparts': 'wall', 'man-cannons': 'wall', 'focus-breachers': 'skirmish',
}
export const ofOrder = (o: SoldierOrder): Tactic => BY_ORDER[o]

/** Shields against a charge, room between men against a closed wall, a charge through a thin line. */
const ANSWER: Readonly<Record<Tactic, Tactic>> = { wedge: 'wall', wall: 'skirmish', skirmish: 'wedge' }
export const answerTo = (t: Tactic): Tactic => ANSWER[t]

/** Seconds until the enemy has seen it. */
export const SEEN = 1.4
