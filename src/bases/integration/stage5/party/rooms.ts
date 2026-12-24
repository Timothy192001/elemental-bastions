// The same rooms on PartyKit, where every address is a program of its own (server/partykit.json names the files next to
// this one). Not for the page.
import { PartyPeers, type PartyConnection } from '../../../../../server/party.ts'
import type { SocialRoom } from '../server.ts'

export class PartyOf {
  private readonly peers = new PartyPeers()
  private readonly to: SocialRoom

  constructor(to: SocialRoom) {
    this.to = to
  }

  onConnect(c: PartyConnection): void {
    this.to.open(this.peers.open(c))
  }
  onMessage(message: unknown, c: PartyConnection): void {
    const p = this.peers.of(c)
    if (p) this.to.message(p, message)
  }
  onClose(c: PartyConnection): void {
    const p = this.peers.gone(c)
    if (p) this.to.closed(p)
  }
  onError(c: PartyConnection): void {
    this.onClose(c)
  }
}
