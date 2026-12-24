import { wallClock } from '../../../../../server/link.ts'
import { secureBelow } from '../../../../net/protocol.ts'
import { SocialHub } from '../hub.ts'
import { PartyOf } from './rooms.ts'

export default class SocialParty extends PartyOf {
  constructor() {
    super(new SocialHub({ clock: wallClock, rand: secureBelow }))
  }
}
