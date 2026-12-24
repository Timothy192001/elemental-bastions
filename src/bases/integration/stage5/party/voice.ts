import { wallClock } from '../../../../../server/link.ts'
import type { PartyRoom } from '../../../../../server/party.ts'
import { VoiceRoom } from '../../../social/voice/server/index.ts'
import { maySpeak } from '../server.ts'
import { PartyOf } from './rooms.ts'

export default class VoiceParty extends PartyOf {
  constructor(room: PartyRoom) {
    super(new VoiceRoom(room.id.toUpperCase(), { clock: wallClock, allow: maySpeak }))
  }
}
