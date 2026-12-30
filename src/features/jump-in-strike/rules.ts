// A Punch pressed in a jump, kept until there is ground to strike from. Pure: no page, no three.js, nothing made in a tick.
import { canPound } from '../../game/kit.ts'

export const JUMP_IN = {
  /** seconds a press waits at most: a whole jump on flat ground takes 0.7 */
  keep: 0.8,
  /** the game strikes from here down, falling (`punchFooting` in game.ts); a press handed over any higher would run out */
  reach: 0.5,
} as const

/** What is read of the player in a tick. */
export interface JumpInSight {
  /** Punch is held down */
  down: boolean
  grounded: boolean
  /** metres over the ground, and upward speed */
  y: number
  vy: number
  /** jumps used since the ground was left */
  airJumps: number
  /** something else has the body or was asked for: Block, a move, a stun, a flight, a heavy, a blow under
   *  way, no fight going on */
  busy: boolean
}

export class JumpIn {
  /** seconds the press still waits (0: there is none) */
  left = 0
  private was = false
  private jumps = 0

  clear(): void {
    this.left = 0
    this.jumps = 0
  }

  /** One tick; true once per press, in the tick in which the blow is to be asked for. */
  step(dt: number, s: JumpInSight): boolean {
    const pressed = s.down && !this.was
    this.was = s.down
    if (s.busy) {
      this.clear()
      return false
    }
    // (another jump is a change of mind; from the second one on, Punch high up is the Ground Pound)
    if (s.airJumps > this.jumps) this.left = 0
    this.jumps = s.airJumps
    if (this.left > 0) this.left = Math.max(0, this.left - dt)
    if (pressed && !s.grounded && !canPound(s.grounded, s.airJumps > 0, s.y)) this.left = JUMP_IN.keep
    if (this.left <= 0 || !(s.grounded || (s.vy <= 0 && s.y < JUMP_IN.reach))) return false
    this.left = 0
    return true
  }
}
