// Hears the War Horn (`src/features/war-gate-rally-horn`) by what it says of itself in its `info()`: how often it was blown
// and who answered. Asked now and then, for the answer is made anew each time. Without that feature nothing is ever heard.

export interface HornSaid {
  id?: unknown
  calls?: number
  /** a siege: the squads that answered */
  squads?: string[]
}

/** Seconds between two questions. The rally lasts ten: none is missed. */
export const ASK = 0.5

export class HornEar {
  private readonly ask: () => HornSaid | null | undefined
  private wait = 0
  private calls = 0

  constructor(ask: () => HornSaid | null | undefined) {
    this.ask = ask
  }

  /** What the horn says in the frame a new call is heard, else null. */
  listen(dt: number): HornSaid | null {
    if ((this.wait -= dt) > 0) return null
    this.wait = ASK
    const said = this.ask()
    const calls = said?.calls ?? 0
    if (!said || calls <= this.calls) return null
    this.calls = calls
    return said
  }
}
