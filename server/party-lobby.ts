// Online 1v1 on PartyKit: the quick-match queue (one room of the `lobby` party, whoever asks for it).

import { secureBelow } from '../src/net/protocol.ts'
import { Matchmaker } from './matchmaker.ts'
import { wallClock } from './link.ts'
import { PartyPeers, type PartyConnection } from './party.ts'

export default class LobbyParty {
  private readonly peers = new PartyPeers()
  private readonly queue = new Matchmaker({ clock: wallClock, rand: secureBelow })

  onConnect(c: PartyConnection): void {
    this.queue.open(this.peers.open(c))
  }

  onMessage(message: unknown, c: PartyConnection): void {
    const p = this.peers.of(c)
    if (p) this.queue.message(p, message)
  }

  onClose(c: PartyConnection): void {
    const p = this.peers.gone(c)
    if (p) this.queue.closed(p)
  }

  onError(c: PartyConnection): void {
    this.onClose(c)
  }
}
