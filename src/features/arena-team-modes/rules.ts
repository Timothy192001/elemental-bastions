// Team duels, pure: the sizes, where everybody starts, how hard the computer's fighters hit, their distance between two
// exchanges, the clock, and when a side is beaten.
import type { ElementId } from '../../game/elements.ts'

export type TeamSize = 1 | 2 | 3
export const SIZES: readonly TeamSize[] = [1, 2, 3]

export const SIZE_TEXT: Readonly<Record<TeamSize, { tag: string; name: string; note: string }>> = {
  1: { tag: '1v1', name: 'Duel', note: 'You against one rival, in rounds.' },
  2: { tag: '2v2', name: 'Squad', note: 'You and an ally against two.' },
  3: { tag: '3v3', name: 'Skirmish', note: 'You and two allies against three.' },
}

export const toSize = (v: unknown): TeamSize => (v === 2 || v === 3 ? v : 1)

export const TEAM = {
  /** seconds a team fight may take; then the side with more health left wins */
  time: 180,
  /** seconds between the last fall and the end screen */
  ending: 1.6,
  /** seconds a line stays in the middle of the screen */
  call: 1.8,
  /** the two lines: this far from the middle (m), and this far between neighbours */
  line: 5,
  gap: 3.2,
  /** everybody's health, the player's too, against a captain's: with three about, blows come from more than one side */
  health: { 1: 1, 2: 2, 3: 2.6 } as Readonly<Record<TeamSize, number>>,
  /** the computer's blows, against a captain's. (A duel's foe has 0.6: `DUEL.foeDamage`.) */
  damage: { 1: 0.6, 2: 0.48, 3: 0.4 } as Readonly<Record<TeamSize, number>>,
  /** ... and the enemies' by difficulty */
  hard: { recruit: 0.75, samurai: 1, shogun: 1.2, master: 1.4 } as Readonly<Record<string, number>>,
} as const

/** How the game's own bot brain (`BRAIN`) is set for the length of a team fight: a foe is seen across the whole ring, the
 *  nearest comes first, the player is not everybody's favourite, and two on one body are enough. */
export const MINDS = { engageRange: 46, leashRange: 46, wDist: 3, wPlayer: 0, wCrowd: 0.55, crowdFree: 1 } as const

/** The least share of the blows they see coming that the computer's fighters step out of, whatever the difficulty. */
export const DODGES = 0.25

/** Puts `values` into a shared table; what comes back puts the old ones back. */
export function lace(table: Record<string, number>, values: Readonly<Record<string, number>>): () => void {
  const was = Object.keys(values).map((k) => [k, table[k]] as const)
  Object.assign(table, values)
  return () => {
    for (const [k, v] of was) table[k] = v
  }
}

export interface Mark { x: number; z: number; yaw: number }

/** Where fighter `i` of a side starts, round `c`. The player is number 0: in the middle of three. */
export function markOf(side: 'mine' | 'theirs', size: TeamSize, i: number, c: { x: number; z: number }): Mark {
  const s = side === 'mine' ? -1 : 1
  const at = size === 3 ? [0, -1, 1][i] : i - (size - 1) / 2
  // (the wings of three stand a step back)
  const back = size === 3 && i > 0 ? 1.2 : 0
  return { x: c.x + s * (TEAM.line + back), z: c.z + at * TEAM.gap, yaw: (-s * Math.PI) / 2 }
}

export const hitScale = (side: 'mine' | 'theirs', size: TeamSize, difficulty: string): number =>
  TEAM.damage[size] * (side === 'theirs' ? (TEAM.hard[difficulty] ?? 1) : 1)

/** The distance a fighter keeps between two exchanges, and how much longer than usual they take over it (s): `rest` at
 *  least, up to `more` besides. A cool-down of `chain` s or more means the exchange is over, not just a blow. */
export const SPACING = { from: 0.35, near: 3.4, step: 1.7, chain: 0.6, rest: 0.35, more: 0.7 } as const

/** What is added to a cool-down that went from `was` to `now` in this frame. */
export const restAfter = (was: number, now: number, roll: number): number =>
  now >= SPACING.chain && now > was + 0.2 ? SPACING.rest + SPACING.more * roll : 0

/** How fast (m/s) somebody `d` m from their target steps away from it now. `rest`: seconds until their next blow. */
export function stepOut(d: number, rest: number, busy: boolean): number {
  if (busy || rest < SPACING.from || d >= SPACING.near) return 0
  return SPACING.step * Math.min(1, (SPACING.near - d) / 0.8)
}

/** How fast (m/s) somebody `r` m from the ring's middle, of radius `ring`, is brought back towards it. */
export const stepIn = (r: number, ring: number): number => Math.max(0, Math.min(5, (r - (ring - 4)) * 1.5))

export interface Health { hp: number; maxHp: number; alive: boolean }

export const shareOf = (h: Health): number => (h.alive && h.maxHp > 0 ? Math.max(0, Math.min(1, h.hp / h.maxHp)) : 0)
export const standing = (side: readonly Health[]): number => side.reduce((n, h) => n + (h.alive ? 1 : 0), 0)

/** Who has won: a side is beaten when all of it is down, whoever is left on the other. A tie is not a win. */
export function verdict(mine: readonly Health[], theirs: readonly Health[], left: number): 'win' | 'lose' | null {
  if (!standing(mine)) return 'lose'
  if (!standing(theirs)) return 'win'
  if (left > 0) return null
  const sum = (s: readonly Health[]): number => s.reduce((n, h) => n + shareOf(h), 0)
  return sum(mine) > sum(theirs) + 1e-6 ? 'win' : 'lose'
}

export const clock = (left: number): string => {
  const s = Math.max(0, Math.ceil(left))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** What the computer's fighters are called, three for each side they can be on. */
export const NAMES: Readonly<Record<ElementId, readonly [string, string, string]>> = {
  fire: ['Ember', 'Cinder', 'Brand'],
  water: ['Marsh', 'Rill', 'Current'],
  earth: ['Flint', 'Slate', 'Boulder'],
  air: ['Zephyr', 'Drift', 'Squall'],
}

export interface EndText { kicker: string; title: string; body: string }

export function endText(size: TeamSize, won: boolean, left: number, timeUp: boolean): EndText {
  const { tag } = SIZE_TEXT[size]
  return {
    kicker: `${tag} ${won ? 'won' : 'lost'}`,
    title: won ? 'Your team stands' : 'Your team has fallen',
    body: timeUp
      ? `Time ran out, and ${won ? 'your side' : 'the other side'} had more health left.`
      : won
        ? `All ${size === 2 ? 'two' : 'three'} rivals are down. ${left} of ${size} of yours still stand${left === 1 ? 's' : ''}.`
        : `${left} of their ${size} still stand${left === 1 ? 's' : ''}.`,
  }
}
