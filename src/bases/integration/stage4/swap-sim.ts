// The server's part of an online siege today: it hands each player the other's checked loadout. The siege itself is then
// played on each device, the computer leading the rival's side, so there is nothing to step and nobody wins in the room.
import type { MakeSiegeSim, SiegeSim } from '../../../../server/siege/sim.ts'
import { readLoadout, type Loadout } from './loadout.ts'

export interface SwapState { rival: Loadout }

export const swapSim: MakeSiegeSim = ({ sides }): SiegeSim => {
  const seen = { attack: { rival: readLoadout(sides.defend.loadout) }, defend: { rival: readLoadout(sides.attack.loadout) } }
  return { command: () => 'not-now', step: () => [], snapshot: (role): SwapState => seen[role], outcome: () => null }
}
