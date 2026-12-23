// The pool of soft cards every flame, roll of smoke and breath of wind is made of (`plume-visuals.ts`), for whoever wants
// to let one go. Types and one slot only, so `fx.ts` and the rules' tests can read it without the graphics behind it.
import type { Plumes } from './plume-visuals.ts'

let now: Plumes | null = null

export function setPlumes(p: Plumes | null): void {
  now = p
}

/** The pool of the game that is running (none in a node test: whoever asks draws the older sprites, or nothing). */
export function plumes(): Plumes | null {
  return now
}
