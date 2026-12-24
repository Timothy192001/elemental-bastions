// Online sieges on PartyKit: the queue (one room of the `siegelobby` party, whoever asks for it).

import { secureBelow } from '../../src/net/protocol.ts'
import { wallClock } from '../link.ts'
import { PartyPeers, type PartyConnection } from '../party.ts'
import { SiegeQueue } from './siege-queue.ts'

export default class SiegeLobbyParty {
  private readonly peers = new PartyPeers()
  private readonly queue = new SiegeQueue({ clock: wallClock, rand: secureBelow })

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
