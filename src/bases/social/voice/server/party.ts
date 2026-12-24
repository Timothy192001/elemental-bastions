// A voice room on PartyKit: `"voice": "../src/bases/social/voice/server/party.ts"` in `server/partykit.json`.
import { wallClock } from '../../../../../server/link.ts'
import { PartyPeers, type PartyConnection, type PartyRoom } from '../../../../../server/party.ts'
import { VoiceRoom } from './room.ts'

export default class VoiceParty {
  private readonly peers = new PartyPeers()
  private readonly voice: VoiceRoom

  constructor(room: PartyRoom) {
    this.voice = new VoiceRoom(room.id.toUpperCase(), { clock: wallClock })
  }

  onConnect(c: PartyConnection): void {
    this.voice.open(this.peers.open(c))
  }

  onMessage(message: unknown, c: PartyConnection): void {
    const p = this.peers.of(c)
    if (p) this.voice.message(p, message)
  }

  onClose(c: PartyConnection): void {
    const p = this.peers.gone(c)
    if (p) this.voice.closed(p)
  }

  onError(c: PartyConnection): void {
    this.onClose(c)
  }
}
