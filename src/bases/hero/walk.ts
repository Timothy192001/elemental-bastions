import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'

export interface GaitMix { move: number; jog: number; run: number }

/** Post-drive hook for wall charging. Trial 2 already wrote the complete pose. */
export class CityWalk {
  readonly mix: GaitMix = { move: 0, jog: 0, run: 0 }

  update(_dt: number, _body: MotionBody, _state: CaptainState): boolean {
    return false
  }
}
