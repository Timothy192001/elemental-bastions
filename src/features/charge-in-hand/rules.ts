// How much of the glare round a pair of fists is left (pure). 1 = as its own feature draws it, 0 = not drawn.

export interface Share {
  /** the white-hot ball round a fist */
  readonly ball: number
  /** how wide that ball is */
  readonly wide: number
  /** the light under the fists on the ground */
  readonly ground: number
  /** the thin streak along the forearm */
  readonly arm: number
  /** the real light it throws on arms, robe and face */
  readonly light: number
}

/** While a move charges the hands hold the element itself (`charged-techniques`): nothing white lies over it. */
export const HELD: Share = { ball: 0, wide: 1, ground: 0.4, arm: 0, light: 0.2 }
/** As a move goes off: a spark at the knuckles, not a ball over the chest. */
export const CAST: Share = { ball: 0.3, wide: 0.6, ground: 0.6, arm: 0.6, light: 0.6 }

/** Flame held in the hands: less heat in its middle (its shader's own measure, 1 at a full charge), and a little less of it. */
export const FIRE = { cooler: 1.2, shows: 0.9 } as const

/** What is left of the light that follows behind a fighter's shoulder while they charge or cast: 65 cm from the cloth, it was
 *  chosen at noon, and in the evening a pale robe was one white patch under it. */
export const SHOULDER = 0.35

/** Seconds two readings of the same clock may differ by. */
const SAME = 1e-4

/**
 * Follows the cast effects' note of the player's hands through a charge. A charge writes a new `left` in every tick; one that
 * is lost only runs that note out, for a third of a second, and must not flare up then. A cast writes a new one.
 */
export class Holding {
  private on = false
  private left = 0

  /** `left`: the note's seconds as it is drawn now; `dt`: what it will lose in this draw. True: these hands hold a charge, or the rest of one. */
  look(charging: boolean, left: number, dt: number): boolean {
    this.on = charging || (this.on && Math.abs(left - this.left) < SAME)
    this.left = left - dt
    return this.on
  }
}
