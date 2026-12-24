import { wallClock } from '../../../../../server/link.ts'
import type { PartyRoom } from '../../../../../server/party.ts'
import { secureBelow } from '../../../../net/protocol.ts'
import { PresenceRoom } from '../../../social/presence/index.ts'
import { ownsBase } from '../server.ts'
import { PartyOf } from './rooms.ts'

export default class BaseParty extends PartyOf {
  constructor(room: PartyRoom) {
    super(new PresenceRoom({ clock: wallClock, rand: secureBelow, owns: (key) => ownsBase(room.id, key) }))
  }
}
