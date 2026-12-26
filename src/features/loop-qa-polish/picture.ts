// The match field's picture, taken by the phone and given back. Pure.
//
// three.js draws on as soon as it has its picture again, but three things it leaves: a fight that is on goes on unseen
// meanwhile; the light of the sky, which was painted on the card itself, is gone and every fighter stays dark; and a
// picture that never comes back leaves a black field for good.

export const PICTURE = {
  /** s on the screen without a picture after which it is not coming back */
  patience: 5,
} as const

/** What is on the screen in this frame. */
export interface Field {
  readonly hidden: boolean
  readonly phase: string
  readonly mode: string
  readonly paused: boolean
}

export interface Hands {
  /** hold the fight */
  pause(): void
  /** paint the light of the sky again */
  relight(): void
  /** true: it is not coming back (said again each time a fight is held without it); false: it came back after all */
  gone(on: boolean): void
}

export class Picture {
  private away = false
  private dull = false
  private told = false
  private since = 0
  private readonly hands: Hands

  constructor(hands: Hands) {
    this.hands = hands
  }

  lost(): void {
    this.away = true
    this.since = 0
  }

  back(): void {
    this.away = false
    this.dull = true
    if (this.told) this.hands.gone(false)
    this.told = false
  }

  /** Every frame, real seconds. */
  step(f: Field, dt: number): void {
    if (f.hidden) return
    if (this.away) {
      const unseen = f.phase === 'play' && !f.paused
      if (unseen) this.hands.pause()
      this.since += dt
      // (told again when the player has pressed Resume: the pause menu opens with words of its own)
      if (this.since < PICTURE.patience || (this.told && !unseen)) return
      this.told = true
      this.hands.gone(true)
    } else if (this.dull && f.mode !== 'city' && f.mode !== 'visit') {
      // (those two draw by themselves, under a light of their own that the field's would upset)
      this.dull = false
      this.hands.relight()
    }
  }
}
