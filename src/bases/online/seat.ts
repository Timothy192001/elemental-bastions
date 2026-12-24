// Online sieges: who has a side, its player or the computer. Pure; the server keeps one per side.
//
// The siege goes on while a player is away: their squads carry on with the orders they have. Whoever is back within
// `NET.grace` seconds has their side again; after that the computer has it to the end.

import { NET } from '../../net/protocol.ts'
import type { SeatState } from './wire.ts'

export class SiegeSeat {
  /** the last order taken from this seat (`welcome.cmd`) */
  cmd = 0
  /** when the connection dropped (ms); NaN = here */
  private gone = NaN
  private computer: boolean

  constructor(ai = false) {
    this.computer = ai
  }

  get ai(): boolean {
    return this.computer
  }

  /** The connection is gone. */
  drop(now: number): void {
    if (Number.isNaN(this.gone)) this.gone = now
  }

  /** The player is on the line again (with the right token). False: too late (`refused`, 'ai'). */
  back(now: number): boolean {
    this.step(now)
    if (this.computer) return false
    this.gone = NaN
    return true
  }

  /** Left on purpose: no waiting. True the moment the computer takes over. */
  leave(): boolean {
    const first = !this.computer
    this.computer = true
    return first
  }

  /** Every tick. True once: the moment the computer takes over. */
  step(now: number): boolean {
    return now - this.gone >= NET.grace * 1000 && this.leave()
  }

  /** Is order `s` a new one? One that came twice, over two connections, counts once. */
  fresh(s: number): boolean {
    if (!Number.isSafeInteger(s) || s <= this.cmd) return false
    this.cmd = s
    return true
  }

  /** For the `seats` message. */
  state(now: number): SeatState {
    const away = !Number.isNaN(this.gone)
    return { on: !this.computer && !away, ai: this.computer, left: away && !this.computer ? Math.max(0, Math.ceil(NET.grace - (now - this.gone) / 1000)) : 0 }
  }
}
