// The prisoner cage: every number, where it stands, and its words. Pure.
import { makeRng } from '../../bases/core/index.ts'

export const CAGE = {
  /** its middle in the base's own layout (m): in the courtyard between the Gate Court and the Plaza, beside the avenue */
  x: -8.5,
  z: 16.5,
  health: 360,
  /** half a side, how high its bars are, and how high its deck lies (m) */
  half: 1.6,
  tall: 2.6,
  deck: 0.24,
  /** what of it is solid, and as wide it is for a blow (m) */
  solid: 1.95,
  /** seconds: a blow's shudder; the sides fall; it all lies there; it sinks away */
  shudder: 0.28,
  fall: 0.6,
  lies: 5,
  sinks: 2,
} as const

export const CAPTIVE = {
  least: 2,
  most: 3,
  /** against a soldier of the first tier: health, and strength of a blow */
  toughness: 1.3,
  power: 1.5,
  /** they turn to a hero this near (m), and this quickly (a share a second) */
  notice: 14,
  turn: 4,
  /** m a second they come down from the deck */
  stepDown: 0.6,
} as const

export const RESCUE = {
  /** gold for each captive freed, once the siege is won */
  gold: 20,
  /** seconds inside the walls before the announcer tells of the cage (the siege's own words come first) */
  tell: 4,
} as const

/** Where they stand in the cage, from its middle (m). */
export const PLACES: readonly (readonly [number, number])[] = [[-0.75, 0.45], [0.75, 0.45], [0, -0.7]]

/** Two or three, the same in the same siege. (a stream of its own: nothing else in the siege moves for it) */
export function captivesOf(seed: number): number {
  return CAPTIVE.least + Math.floor(makeRng(seed * 131 + 17)() * (CAPTIVE.most - CAPTIVE.least + 1))
}

const COUNT = ['No', 'One', 'Two', 'Three']

export const tellWords = (n: number): string => `${COUNT[n]} of ours are caged beside the avenue. Break the cage!`
export const freeWords = (n: number): string => `${COUNT[n]} captives are free and join the assault!`

/** The line on the summary. `paid`: gold that went into the purse; null when nothing is due. (Kept
 *  short: a phone held upright shows six letters of a value.) */
export function rowOf(freed: number, held: number, paid: number | null): { label: string; value: string } {
  if (paid) return { label: 'Rescue bonus, gold', value: `+${paid}` }
  return { label: paid === null ? 'Captives freed' : 'Captives freed, vault full', value: `${freed} of ${held}` }
}
