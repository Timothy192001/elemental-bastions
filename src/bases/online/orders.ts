// Online sieges: the player's orders on their way to the server, until each one is answered. Pure.
//
// The duel's `InputBuffer` throws away what a dropped connection swallowed (a punch from five seconds ago is no longer
// wanted). An order still is, for a while: it goes out again under its old number, so the server cannot carry it out twice.

export const ORDERS = {
  /** unanswered at most: more are refused here */
  most: 12,
  /** an order older than this is not sent again after a reconnect (ms) */
  keep: 5000,
} as const

/** `taken`: carried out while the connection was down, so what the server said to it is not known. */
export type OrderEnd = 'ok' | 'refused' | 'taken' | 'lost'

export interface PendingOrder<C> {
  readonly s: number
  readonly c: C
  /** page clock when it was given (ms) */
  readonly at: number
}

export class OrderBuffer<C> {
  /** given and not answered yet, oldest first: show these as "on its way" */
  readonly pending: PendingOrder<C>[] = []
  /** from an order to its answer (ms, smoothed); 0 = not known yet */
  delay = 0
  /** an order is settled; `why` is the server's reason for a refusal */
  onend: ((o: PendingOrder<C>, end: OrderEnd, why: string) => void) | null = null
  private next = 1

  /** Null: too many unanswered already. */
  give(c: C, now: number): PendingOrder<C> | null {
    if (this.pending.length >= ORDERS.most) return null
    const o = { s: this.next++, c, at: now }
    this.pending.push(o)
    return o
  }

  answer(s: number, ok: boolean, why: string, now: number): void {
    const i = this.pending.findIndex((o) => o.s === s)
    if (i < 0) return
    const [o] = this.pending.splice(i, 1)
    this.delay += (now - o.at - this.delay) * (this.delay ? 0.1 : 1)
    this.onend?.(o, ok ? 'ok' : 'refused', why)
  }

  /** A new connection, on which the server has taken orders up to `taken`. Returns the ones to send again. */
  resume(taken: number, now: number): readonly PendingOrder<C>[] {
    this.next = Math.max(this.next, taken + 1)
    for (const o of this.pending.splice(0)) {
      if (o.s <= taken) this.onend?.(o, 'taken', '')
      else if (now - o.at > ORDERS.keep) this.onend?.(o, 'lost', '')
      else this.pending.push(o)
    }
    return this.pending
  }

  /** The siege is over, or lost to this player: nothing more is answered. */
  drop(): void {
    for (const o of this.pending.splice(0)) this.onend?.(o, 'lost', '')
  }

  clear(): void {
    this.pending.length = 0
    this.next = 1
    this.delay = 0
  }
}
