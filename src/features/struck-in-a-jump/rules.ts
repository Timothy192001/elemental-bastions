// Who sent this body up: its own legs, or a blow? Pure: no DOM, no three.js. See README.md.
import type { CaptainState } from '../../game/captain.ts'

export type Rising = Pick<CaptainState, 'grounded' | 'vy' | 'jumped' | 'doubleJumped' | 'flipped' | 'staggers'>

/** A body in the air only loses upward speed. One that gains more than this from one look to the next (m/s) without
 *  having jumped was thrown. */
export const THROWN = 0.5

/** The hardest flinch (0..1) that the motion graph lays over what the body does (`GRAPH.strong` in motion-graph.ts, 0.55,
 *  takes the whole body): the jump goes on under it, and lands as a jump does. */
export const FLINCH = 0.54

export class OwnJump {
  /** in the air by its own jump, and nothing has thrown it since */
  own = false
  /** a blow that staggers has met it up there: that one does knock it out of its jump */
  hard = false
  private vy = 0
  private staggers = 0

  clear(): void {
    this.own = this.hard = false
    this.vy = this.staggers = 0
  }

  /** Once for each look at the body. True while a rise is the fighter's own, so that a blow only makes them flinch. */
  see(s: Rising): boolean {
    if (s.jumped || s.doubleJumped || s.flipped) {
      this.own = true
      this.hard = false
    } else if (s.grounded) this.own = this.hard = false
    else {
      if (s.vy > this.vy + THROWN) this.own = false
      // (counted from the last look, so an old stagger on the ground does not follow the fighter up)
      if (this.own && s.staggers > this.staggers) this.hard = true
    }
    this.vy = s.vy
    this.staggers = s.staggers
    return this.own && !this.hard
  }
}
