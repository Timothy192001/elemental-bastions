// When the hero of a siege is down, how long until they are up again, and for how long their return is told. Pure: it goes by
// the match's own clock, so a pause or a slow second is counted as the game counts it.

/** How long "Back in the fight" stays (s of the match). */
export const BACK = 1.6
/** The ring round the number goes down in this many steps: the page is written to for each. */
export const RING = 40

export type Told = 'down' | 'back' | null

export class Fall {
  told: Told = null
  /** whole seconds until they are up; 0: any moment now */
  left = 0
  /** what is left of the ring, 0..RING */
  ring = 0
  private readonly delay: number
  /** when they fell, or got up again (s of the match) */
  private at = 0

  /** `delay`: seconds a hero lies there */
  constructor(delay: number) {
    this.delay = delay
  }

  /** `t`: the match's clock (s). True: what there is to tell has changed. */
  step(t: number, up: boolean): boolean {
    const { told, left, ring } = this
    if (!up) {
      if (told !== 'down') this.at = t
      this.told = 'down'
      const rest = Math.max(0, this.delay - (t - this.at))
      this.left = Math.ceil(rest)
      this.ring = Math.ceil((rest / this.delay) * RING)
    } else if (told === 'down') {
      this.told = 'back'
      this.at = t
      this.left = this.ring = 0
    } else if (told === 'back' && t - this.at >= BACK) this.told = null
    return told !== this.told || left !== this.left || ring !== this.ring
  }
}
