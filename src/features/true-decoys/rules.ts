// What of a fighter is left behind for a moment, and whose body it is taken from. No three.js, no page: tests/true-decoys.vitest.ts.

/** What is left: Stone's statue, Flame's burnt shell, Tide's water, Gale's wind, and the after-image of a perfect dodge. */
export const KINDS = ['earth', 'fire', 'water', 'air', 'ghost'] as const
export type Kind = (typeof KINDS)[number]

export const DECOY = {
  /** the most bones a body may have (a fighter's has 97); more, and it is not copied */
  bones: 256,
  /** the most pieces of clothing and gear that are copied; a dressed fighter has 11 */
  parts: 20,
  /** m from where the game says they stood within which their drawn body is looked for */
  near: 1.6,
  /** m that a body facing the other way counts as further off: at arm's length two fighters stand inside `near` */
  turned: 0.8,
  /** a decoy throws a shadow for this share of its time: until it comes apart */
  whole: 0.26,
} as const

/** How well a drawn body fits where the game says a fighter stood: metres, less is better; past `DECOY.near` it is not them. */
export function misfit(dx: number, dz: number, turn: number): number {
  const far = Math.sqrt(dx * dx + dz * dz)
  return far > DECOY.near ? Infinity : far + DECOY.turned * 0.5 * (1 - Math.cos(turn))
}

/** 0 as it is left behind, 1 as it is gone. */
export const share = (t: number, life: number): number => (life > 0 ? Math.min(1, Math.max(0, t / life)) : 1)

/** Does it still throw the shadow of a whole body? Water, wind and an after-image never do. */
export const shades = (kind: Kind, k: number): boolean => (kind === 'earth' || kind === 'fire') && k < DECOY.whole
