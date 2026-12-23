// Online 1v1: the quick-match queue. Whoever waits is paired with the next one who comes; after `NET.botAfter` seconds
// alone they are sent to a room with an AI bot. It only hands out room codes: the match itself is the room's business.

import { CLOSE, NET, PROTOCOL, makeCode, parseLobby, type LobbyServerMsg, type NetElement } from '../src/net/protocol.ts'
import { Talk, shut, tell, type Clock, type Peer } from './link.ts'

/** Quick rooms have longer codes than friends' rooms, and other lengths never mix: nobody types their way into one. */
export const QUICK_CODE = 12
const SILENT = 15

interface Waiting {
  peer: Peer
  talk: Talk
  heard: number
  /** set once they have asked for a match */
  want: { name: string; el: NetElement; since: number } | null
}

export class Matchmaker {
  private readonly line = new Map<Peer, Waiting>()
  private stop: (() => void) | null = null
  private readonly o: { clock: Clock; rand: (n: number) => number; botAfter?: number }

  constructor(o: { clock: Clock; rand: (n: number) => number; botAfter?: number }) {
    this.o = o
  }

  get waiting(): number {
    return [...this.line.values()].filter((w) => w.want).length
  }

  open(peer: Peer): void {
    const now = this.o.clock.now()
    this.line.set(peer, { peer, talk: new Talk(now), heard: now, want: null })
    this.stop ??= this.o.clock.every(200, () => this.tick())
  }

  message(peer: Peer, raw: unknown): void {
    const w = this.line.get(peer)
    if (!w) return
    const now = this.o.clock.now()
    w.heard = now
    if (!w.talk.take(now)) return this.drop(peer, CLOSE.flood, 'too many messages')
    const m = parseLobby(raw)
    if (!m) return
    if (m.t === 'ping') return tell(peer, { t: 'pong', c: m.c } satisfies LobbyServerMsg)
    if (m.v !== PROTOCOL) {
      tell(peer, { t: 'refused', why: 'version' } satisfies LobbyServerMsg)
      return this.drop(peer, CLOSE.refused, 'version')
    }
    if (w.want) return
    const other = [...this.line.values()].find((o) => o.want)
    w.want = { name: m.name, el: m.el, since: now }
    if (!other) return tell(peer, { t: 'queued', wait: this.botAfter } satisfies LobbyServerMsg)
    const room = makeCode(this.o.rand, QUICK_CODE)
    this.send(other, room, 'quick', w.want.name)
    this.send(w, room, 'quick', other.want!.name)
  }

  closed(peer: Peer): void {
    this.line.delete(peer)
    if (!this.line.size) {
      this.stop?.()
      this.stop = null
    }
  }

  private get botAfter(): number {
    return this.o.botAfter ?? NET.botAfter
  }

  private tick(): void {
    const now = this.o.clock.now()
    for (const w of [...this.line.values()]) {
      if (now - w.heard > SILENT * 1000) this.drop(w.peer, CLOSE.silent, 'silent')
      else if (w.want && now - w.want.since >= this.botAfter * 1000) this.send(w, makeCode(this.o.rand, QUICK_CODE), 'bot', 'AI')
    }
  }

  private send(w: Waiting, room: string, mode: 'quick' | 'bot', foe: string): void {
    tell(w.peer, { t: 'matched', room, mode, foe } satisfies LobbyServerMsg)
    this.drop(w.peer, CLOSE.bye, 'matched')
  }

  private drop(peer: Peer, code: number, reason: string): void {
    shut(peer, code, reason)
    this.closed(peer)
  }
}
