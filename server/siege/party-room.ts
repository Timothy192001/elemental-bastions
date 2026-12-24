// Online sieges on PartyKit: a siege room (the `siege` party).

import { secureBelow } from '../../src/net/protocol.ts'
import { wallClock } from '../link.ts'
import { PartyPeers, type PartyConnection, type PartyRoom } from '../party.ts'
import { SiegeRoom } from './siege-room.ts'

export default class SiegeParty {
  private readonly room: PartyRoom
  private readonly peers = new PartyPeers()
  private siege: SiegeRoom | null = null

  constructor(room: PartyRoom) {
    this.room = room
  }

  onConnect(c: PartyConnection): void {
    this.siege ??= new SiegeRoom(this.room.id.toUpperCase(), { clock: wallClock, rand: secureBelow, onDone: () => (this.siege = null), onError: (e) => console.error(e) })
    this.siege.open(this.peers.open(c))
  }

  onMessage(message: unknown, c: PartyConnection): void {
    const p = this.peers.of(c)
    if (p) this.siege?.message(p, message)
  }

  onClose(c: PartyConnection): void {
    const p = this.peers.gone(c)
    if (p) this.siege?.closed(p)
  }

  onError(c: PartyConnection): void {
    this.onClose(c)
  }
}
