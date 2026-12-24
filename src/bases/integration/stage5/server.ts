// Every room a visit needs, for whoever runs a server (server/node.ts; `party/` for PartyKit):
// /parties/base/<ID> who walks about in a base, /parties/voice/<ID> its voices, /parties/social/<any> the hub.
import type { Clock, Peer } from '../../../../server/link.ts'
import { PresenceHub } from '../../social/presence/index.ts'
import { VoiceRooms } from '../../social/voice/server/index.ts'
import { SocialHub } from './hub.ts'
import { proves } from './identity.ts'
import { SOCIAL } from './protocol.ts'

export interface SocialRoom {
  open(peer: Peer): void
  message(peer: Peer, raw: unknown): void
  closed(peer: Peer): void
}

/** For the socket library: a message longer than this ends the connection. */
export const SOCIAL_MAX_MESSAGE = SOCIAL.maxMessage

/** Whose base is this key for; may this player speak under that id. */
export const ownsBase = (base: string, key: string): boolean => proves(key, base)
export const maySpeak = (who: string, pass: string): boolean => proves(pass, who)

const PATH = /^\/parties\/(base|voice|social)\/([A-Za-z0-9]{1,32})\/?$/

export class SocialRooms {
  readonly hub: SocialHub
  private readonly presence: PresenceHub
  private readonly voice: VoiceRooms

  constructor(o: { clock: Clock; rand: (n: number) => number }) {
    this.hub = new SocialHub(o)
    this.presence = new PresenceHub({ ...o, owns: ownsBase })
    this.voice = new VoiceRooms({ clock: o.clock, allow: maySpeak })
  }

  /** What this address leads to; null: it is none of these, 'full': no room for another base. */
  at(url: string | undefined): SocialRoom | 'full' | null {
    const m = PATH.exec((url ?? '').split('?')[0])
    if (!m) return null
    const code = m[2].toUpperCase()
    if (m[1] === 'social') return this.hub
    return m[1] === 'base' ? (this.presence.room(code) ?? 'full') : this.voice.size < 300 ? this.voice.at(code) : 'full'
  }

  close(): void {
    this.hub.finish()
    this.presence.finish()
    this.voice.close()
  }
}
