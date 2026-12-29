// The light on a fighter who cannot be hit just now. Pure.

export const LIGHT = {
  /** a warm white (linear). Nearly without a colour of its own: on black hair or a dark robe a coloured edge looks like paint */
  colour: [1, 0.92, 0.8] as const,
  /** its strength on the body's edges at most. For comparison (captain.ts `RIM`): a foe's team colour 0.55, a hard hit's flash 1.1 */
  most: 0.62,
  /** seconds of the game's own clock: how soon it is there, and over how long it goes before the fighter can be hit again */
  rise: 0.1,
  fade: 0.4,
} as const

const LEFT = 0
const RISEN = 1

/** One fighter's light. It runs on what the game says is left of the time, so it stands still when the game does. */
export class Safe {
  /** what was left at the last picture (s), and how far the light has come up (0..1). In a list: a broken number kept in a
   *  field leaves garbage at each picture */
  private readonly n = new Float64Array(2)

  /** `left`: seconds until this fighter can be hit; 0 = they can. The share of the light that shows, 0..1. */
  step(left: number): number {
    const { n } = this
    if (!(left > 0)) {
      n[LEFT] = n[RISEN] = 0
      return 0
    }
    // (time that is added on the way does not start it anew)
    if (n[LEFT] > left) n[RISEN] = Math.min(1, n[RISEN] + (n[LEFT] - left) / LIGHT.rise)
    n[LEFT] = left
    const k = Math.min(n[RISEN], left / LIGHT.fade)
    return k * k * (3 - 2 * k)
  }
}
