// A base's room on PartyKit: name this file in server/partykit.json, "parties": { "base": ... }. Not for the page.
import { wallClock } from '../../../../server/link.ts'
import { PartyPeers, type PartyConnection, type PartyRoom } from '../../../../server/party.ts'
import { secureBelow } from '../../../net/protocol.ts'
import { PresenceRoom } from './room.ts'

export default class PresenceParty {
  private readonly peers = new PartyPeers()
  private readonly room = new PresenceRoom({ clock: wallClock, rand: secureBelow })

  constructor(_room: PartyRoom) {}

  onConnect(c: PartyConnection): void {
    this.room.open(this.peers.open(c))
  }
  onMessage(message: unknown, c: PartyConnection): void {
    const p = this.peers.of(c)
    if (p) this.room.message(p, message)
  }
  onClose(c: PartyConnection): void {
    const p = this.peers.gone(c)
    if (p) this.room.closed(p)
  }
  onError(c: PartyConnection): void {
    this.onClose(c)
  }
}
