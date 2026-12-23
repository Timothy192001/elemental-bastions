// Online 1v1: what the player does, cut into numbered frames for the server. Pure.
//
// Held things (the stick, sprint, Block) are sampled when a frame is taken; pressed things wait in line, so that two
// buttons between two frames become two frames and neither is lost. Frames the server has not answered yet are kept:
// they say how long a button takes to count, and after a dropped connection they are thrown away (a punch from five
// seconds ago is no longer wanted).

import type { BendMoveId, BendStance } from '../game/bending-moves.ts'
import type { InputFrame } from './protocol.ts'

export interface Held {
  x: number
  z: number
  sprint: boolean
  guard: boolean
}

type Press = { m?: BendMoveId; j?: true; p?: true }

/** Presses waiting at most: hammering a button does not queue up seconds of moves. */
const MOST = 4
const r3 = (v: number): number => Math.round(v * 1000) / 1000 || 0

export class InputBuffer {
  readonly held: Held = { x: 0, z: 0, sprint: false, guard: false }
  stance: BendStance | undefined
  /** from a button to the server's answer to it (ms, smoothed); 0 = not known yet */
  delay = 0
  private presses: Press[] = []
  private sent: { s: number; at: number }[] = []
  private next = 1

  move(id: BendMoveId): void {
    this.press({ m: id })
  }
  jump(): void {
    this.press({ j: true })
  }
  punch(): void {
    this.press({ p: true })
  }
  private press(p: Press): void {
    if (this.presses.length < MOST) this.presses.push(p)
  }

  /** Everything that has to go out now: one frame per waiting press, or one with what is held. */
  take(now: number): InputFrame[] {
    const out: InputFrame[] = []
    const h = this.held
    do {
      const f: InputFrame = { s: this.next++, x: r3(h.x), z: r3(h.z), sp: h.sprint, g: h.guard, ...this.presses.shift() }
      if (this.stance) f.st = this.stance
      this.sent.push({ s: f.s, at: now })
      out.push(f)
    } while (this.presses.length)
    if (this.sent.length > 240) this.sent.splice(0, this.sent.length - 240)
    return out
  }

  /** The server has played everything up to frame `s`. */
  ack(s: number, now: number): void {
    let at = -1
    while (this.sent.length && this.sent[0].s <= s) at = this.sent.shift()!.at
    if (at >= 0) this.delay += (now - at - this.delay) * (this.delay ? 0.1 : 1)
  }

  get unanswered(): number {
    return this.sent.length
  }

  /** A new connection: go on after frame `s`, with nothing old in the line. */
  resume(s: number): void {
    this.next = Math.max(this.next, s + 1)
    this.presses.length = 0
    this.sent.length = 0
  }
}
