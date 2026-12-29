// Who gets through the War Gate of a base siege, for the hero who defends it. Pure. Metres; the base lies behind the wall's
// outer face (`FACE`), the attackers come from before it.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LAYOUT } from '../../bases/layout/index.ts'

export const OPEN = {
  /** Share the doors are drawn up from which somebody walks under them: 2.4 m clear, and a hero stands 1.8 m tall. */
  doors: 0.6,
  /** How far in from the wall's face somebody is in the gateway, with the iron coming down on them. (Against a shut gate a hero
   *  stands 3.9 m in at the least, and is not.) */
  deep: 3.6,
  /** So near the face the hero can strike whoever is before the gate; then they strike back. */
  threshold: 2.4,
} as const

export interface Place { x: number; z: number }

const across = (h: Place): boolean => Math.abs(h.x) < LAYOUT.gateHalf
/** In the gateway, between the wall's outer face and the yard. */
export const inGateway = (h: Place): boolean => across(h) && h.z > FACE - 0.4 && h.z < FACE + OPEN.deep
/** Inside still, but within reach of whoever stands before the gate. */
export const atThreshold = (h: Place): boolean => across(h) && h.z >= FACE && h.z < FACE + OPEN.threshold

/** May the defending hero go through? What is drawn decides: the doors are up, and no iron hangs in the way.
 *  Whom the iron came down on (`caught`) is not walled in with it: the way back into the yard stays free. */
export const mayPass = (doors: number, ironLow: boolean, caught: boolean): boolean => doors >= OPEN.doors && (!ironLow || caught)
