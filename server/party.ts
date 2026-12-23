// Online 1v1 on PartyKit (or anything that speaks its server interface): this file is a duel room, `party-lobby.ts` the
// quick-match queue. `partykit.json` names both. The few types it needs are written down here, so that the repository
// does not have to install PartyKit; `npx partykit deploy` brings its own.

import { secureBelow } from '../src/net/protocol.ts'
import { DuelRoom } from './duel-room.ts'
import { wallClock, type Peer } from './link.ts'

export interface PartyConnection {
  id: string
  send(text: string): void
  close(code?: number, reason?: string): void
}
export interface PartyRoom {
  id: string
}

/** Peers for PartyKit's connections, one each. */
export class PartyPeers {
  private readonly peers = new Map<string, Peer>()
  open(c: PartyConnection): Peer {
    const p: Peer = { send: (text) => c.send(text), close: (code, reason) => c.close(code, reason) }
    this.peers.set(c.id, p)
    return p
  }
  of(c: PartyConnection): Peer | undefined {
    return this.peers.get(c.id)
  }
  gone(c: PartyConnection): Peer | undefined {
    const p = this.peers.get(c.id)
    this.peers.delete(c.id)
    return p
  }
}

export default class DuelParty {
  private readonly room: PartyRoom
  private readonly peers = new PartyPeers()
  private duel: DuelRoom | null = null

  constructor(room: PartyRoom) {
    this.room = room
  }

  onConnect(c: PartyConnection): void {
    // (a room that has closed starts afresh with the next one who comes)
    this.duel ??= new DuelRoom(this.room.id.toUpperCase(), { clock: wallClock, rand: secureBelow, onDone: () => (this.duel = null) })
    this.duel.open(this.peers.open(c))
  }

  onMessage(message: unknown, c: PartyConnection): void {
    const p = this.peers.of(c)
    if (p) this.duel?.message(p, message)
  }

  onClose(c: PartyConnection): void {
    const p = this.peers.gone(c)
    if (p) this.duel?.closed(p)
  }

  onError(c: PartyConnection): void {
    this.onClose(c)
  }
}
