// The newest events, kept on the device: when it is full the oldest go. Storage may be missing, blocked or full; then
// it lives in memory for this visit. Pure but for the storage it is given.

import { cleanEvent, type PlayEvent } from './events.ts'

export interface KeyStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const RING = { key: 'eb_telemetry', size: 500 }

interface Kept {
  next: number
  /** everything up to this number has been sent, or was recorded before sharing was allowed */
  sent: number
  share: boolean
  events: PlayEvent[]
  /** the match being played, as a `drop` that is recorded if the page never comes back to finish it */
  open: PlayEvent | null
}

const fresh = (): Kept => ({ next: 1, sent: 0, share: false, events: [], open: null })

export class Ring {
  private mem = fresh()

  private store: KeyStore | null
  readonly size: number

  constructor(store: KeyStore | null, size: number = RING.size) {
    this.store = store
    this.size = size
  }

  /** Read again before each change, so two tabs add to one list. */
  private read(): Kept {
    let raw: string | null
    try {
      raw = this.store?.getItem(RING.key) ?? null
    } catch {
      return this.mem
    }
    if (raw === null) return this.mem
    try {
      const v = JSON.parse(raw) as Partial<Record<keyof Kept, unknown>>
      const events = (Array.isArray(v.events) ? v.events : []).map(cleanEvent).filter((e) => e !== null).slice(-this.size)
      const last = events.reduce((m, e) => Math.max(m, e.n), 0)
      const next = Math.max(last + 1, Number.isSafeInteger(v.next) ? (v.next as number) : 1)
      const sent = Number.isSafeInteger(v.sent) ? Math.min(next - 1, Math.max(0, v.sent as number)) : next - 1
      this.mem = { next, sent, share: v.share === true, events, open: cleanEvent(v.open) }
    } catch {
      this.mem = fresh() // (damaged: start again)
    }
    return this.mem
  }

  private write(k: Kept): void {
    this.mem = k
    try {
      this.store?.setItem(RING.key, JSON.stringify(k))
    } catch {
      // an older copy left in the storage would hide what is in memory from the next read
      this.store = null
    }
  }

  add(e: Omit<PlayEvent, 'n'>): PlayEvent | null {
    const k = this.read()
    const c = cleanEvent({ ...e, n: k.next })
    if (c) this.write({ ...k, next: k.next + 1, events: [...k.events, c].slice(-this.size) })
    return c
  }

  events(): PlayEvent[] {
    return [...this.read().events]
  }

  get open(): PlayEvent | null {
    return this.read().open
  }

  setOpen(e: Omit<PlayEvent, 'n'> | null): void {
    this.write({ ...this.read(), open: e && cleanEvent({ ...e, n: 1 }) })
  }

  get share(): boolean {
    return this.read().share
  }

  /** What was recorded before the player said yes stays on the device. */
  setShare(on: boolean): void {
    const k = this.read()
    this.write({ ...k, share: on, sent: on && !k.share ? k.next - 1 : k.sent })
  }

  unsent(most: number): PlayEvent[] {
    const k = this.read()
    return k.share ? k.events.filter((e) => e.n > k.sent).slice(0, most) : []
  }

  markSent(upTo: number): void {
    const k = this.read()
    this.write({ ...k, sent: Math.min(k.next - 1, Math.max(k.sent, upTo)) })
  }

  /** Forgets the events; the numbering and the player's choice stay. */
  clear(): void {
    const k = this.read()
    this.write({ ...k, sent: k.next - 1, events: [], open: null })
  }
}
