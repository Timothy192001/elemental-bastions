// What is seen where a blow lands (pure: numbers and rules only). Tests: tests/blow-contact.vitest.ts.
import { ELEMENTS, ORDER, type ElementId } from '../../game/elements.ts'

/** the numbers the shader knows a look by; `PLAIN`: nobody's colour (dust only) */
export const LOOK: Readonly<Record<ElementId, number>> = { fire: 0, water: 1, earth: 2, air: 3 }
export const PLAIN = 4

/** the kinds of piece; also the shader's numbers */
export const PUFF = 0, SLIVER = 1, GRAIN = 2, FLASH = 3

type Range = readonly [number, number]
export interface Piece {
  /** seconds it lives */
  readonly life: Range
  /** m/s it leaves with */
  readonly speed: Range
  /** how far off the blow's way it may go (radians) */
  readonly spread: number
  /** m: a puff's and the flash's half width when grown, half a sliver's or grain's width */
  readonly size: Range
}
export const PIECES: readonly Piece[] = [
  /* PUFF   */ { life: [0.34, 0.52], speed: [1.7, 3.6], spread: 1.35, size: [0.3, 0.48] },
  /* SLIVER */ { life: [0.15, 0.28], speed: [6, 13], spread: 1.45, size: [0.008, 0.015] },
  /* GRAIN  */ { life: [0.34, 0.6], speed: [2, 5.2], spread: 1.45, size: [0.013, 0.026] },
  /* FLASH  */ { life: [0.055, 0.055], speed: [0, 0], spread: 0, size: [0.17, 0.17] },
]

/** How many of each a blow throws. `quiet`: another feature draws sparks for the same blow (README.md). */
export const COUNT = { full: [4, 9, 8, 1], quiet: [3, 2, 6, 0] } as const
export type Weight = keyof typeof COUNT

export const CONTACT = {
  /** a blow lands on the skin, this far before the middle of a body (m) */
  skin: 0.26,
  /** this near the player (m along the ground) it is the player who was struck */
  self: 0.45,
  /** lower than this over the ground it is no blow but a hard landing (m) */
  low: 0.6,
  /** a foe struck within this of the player was struck by them (m): it says which way the blow went */
  reach: 7,
  /** farther from the camera than this nothing is drawn (m): it would be less than a pixel */
  far: 55,
} as const

/** Fights in which the player's own blows, and those they take, already have a star of sparks (combat-impact-polish). */
const STARS: ReadonlySet<string> = new Set(['practice', 'duel', 'trial', 'trial2'])

/** `struck`: the player was hit. In a base siege only the player's own blows on others have sparks (combat-vfx-polish). */
export const weightOf = (mode: string, struck: boolean): Weight => (STARS.has(mode) || (mode === 'siege' && !struck) ? 'quiet' : 'full')

/** Whose colour the game asked for. */
export function lookOf(color: number): number {
  for (let i = 0; i < ORDER.length; i++) if (ELEMENTS[ORDER[i]].accent === color) return LOOK[ORDER[i]]
  return PLAIN
}

/** Pieces of a kind after the frame budget and Reduce Motion have had their say. Puffs always stay: they are the blow. */
export function piecesOf(weight: Weight, kind: number, share: number, calm: boolean): number {
  const n = COUNT[weight][kind]
  if (kind === FLASH) return calm ? 0 : n
  if (kind === PUFF || !n) return n
  return Math.max(1, Math.round(n * Math.min(1, Math.max(0, share)) * (calm ? 0.5 : 1)))
}
