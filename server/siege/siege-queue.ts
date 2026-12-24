// Online sieges: the queue. An attacker is paired with a defender of about the same trophies; the longer somebody waits,
// the further apart the two may be. After `aiAfter` seconds alone they are told to play against the computer.
// It only hands out room codes: the siege itself is the room's business (as in `../matchmaker.ts`).

import { CLOSE, makeCode } from '../../src/net/protocol.ts'
import { Talk, shut, tell, type Clock, type Peer } from '../link.ts'
import { QUICK_CODE } from '../matchmaker.ts'
import { SIEGE_PROTOCOL, parseQueue, type QueueServerMsg, type SiegePlayer, type SiegeRole } from './protocol.ts'
import { bandAfter } from './trophies.ts'

export const QUEUE = {
  /** seconds without a rival until the computer takes the place */
  aiAfter: 30,
  /** a connection on which nothing came for this long is dead (s) */
  silent: 15,
  tickMs: 200,
} as const

interface Want {
  role: SiegeRole
  who: SiegePlayer
  since: number
  band: number
}

interface Waiting {
  peer: Peer
  talk: Talk
  heard: number
  want: Want | null
}

type Wanting = Waiting & { want: Want }

export interface SiegeQueueOptions {
  clock: Clock
  /** a whole number below n */
  rand: (n: number) => number
  aiAfter?: number
}

export class SiegeQueue {
  /** in the order they came */
  private readonly line = new Map<Peer, Waiting>()
  private readonly o: SiegeQueueOptions
  private readonly aiAfter: number
  private stop: (() => void) | null = null

  constructor(o: SiegeQueueOptions) {
    this.o = o
    this.aiAfter = o.aiAfter ?? QUEUE.aiAfter
  }

  waiting(role?: SiegeRole): number {
    let n = 0
    for (const w of this.line.values()) if (w.want && (!role || w.want.role === role)) n++
    return n
  }

  open(peer: Peer): void {
    const now = this.o.clock.now()
    this.line.set(peer, { peer, talk: new Talk(now), heard: now, want: null })
    this.stop ??= this.o.clock.every(QUEUE.tickMs, () => this.tick())
  }

  message(peer: Peer, raw: unknown): void {
    const w = this.line.get(peer)
    if (!w) return
    const now = this.o.clock.now()
    w.heard = now
    if (!w.talk.take(now)) return this.drop(peer, CLOSE.flood, 'too many messages')
    const m = parseQueue(raw)
    if (!m) return
    if (m.t === 'ping') return this.say(peer, { t: 'pong', c: m.c })
    if (m.v !== SIEGE_PROTOCOL) {
      this.say(peer, { t: 'refused', why: 'version' })
      return this.drop(peer, CLOSE.refused, 'version')
    }
    if (w.want) return
    w.want = { role: m.role, who: { name: m.name, faction: m.faction, trophies: m.trophies }, since: now, band: bandAfter(0) }
    if (!this.pair(w as Wanting, now)) this.queued(w as Wanting, now)
  }

  closed(peer: Peer): void {
    this.line.delete(peer)
    if (!this.line.size) this.close()
  }

  close(): void {
    this.stop?.()
    this.stop = null
  }

  private tick(): void {
    const now = this.o.clock.now()
    for (const w of [...this.line.values()]) {
      if (!this.line.has(w.peer)) continue // (paired a moment ago)
      if (now - w.heard > QUEUE.silent * 1000) {
        this.drop(w.peer, CLOSE.silent, 'silent')
        continue
      }
      if (!w.want) continue
      const waited = (now - w.want.since) / 1000
      const band = bandAfter(waited)
      const wider = band > w.want.band
      w.want.band = band
      // (who waits for whom only changes when a band does: a newcomer looks for a rival on arrival)
      if (wider && this.pair(w as Wanting, now)) continue
      if (waited >= this.aiAfter) {
        this.say(w.peer, { t: 'ai', role: w.want.role, why: 'no-rival' })
        this.drop(w.peer, CLOSE.bye, 'no rival')
      } else if (wider) this.queued(w as Wanting, now)
    }
  }

  /** The nearest rival within reach of either one's band (the first who came, of equals), so that waiting always helps. */
  private pair(w: Wanting, now: number): boolean {
    let best: Wanting | null = null
    let bestGap = Infinity
    for (const o of this.line.values()) {
      if (!o.want || o.want.role === w.want.role || now - o.heard > QUEUE.silent * 1000) continue
      const gap = Math.abs(o.want.who.trophies - w.want.who.trophies)
      if (gap < bestGap && gap <= Math.max(w.want.band, o.want.band)) {
        best = o as Wanting
        bestGap = gap
      }
    }
    if (!best) return false
    const room = makeCode(this.o.rand, QUICK_CODE)
    this.say(best.peer, { t: 'matched', room, role: best.want.role, rival: w.want.who })
    this.say(w.peer, { t: 'matched', room, role: w.want.role, rival: best.want.who })
    this.drop(best.peer, CLOSE.bye, 'matched')
    this.drop(w.peer, CLOSE.bye, 'matched')
    return true
  }

  private queued(w: Wanting, now: number): void {
    const waited = (now - w.want.since) / 1000
    this.say(w.peer, { t: 'queued', role: w.want.role, band: w.want.band, waited: Math.round(waited), aiIn: Math.max(0, Math.ceil(this.aiAfter - waited)) })
  }

  private say(peer: Peer, m: QueueServerMsg): void {
    tell(peer, m)
  }

  private drop(peer: Peer, code: number, reason: string): void {
    shut(peer, code, reason)
    this.closed(peer)
  }
}
