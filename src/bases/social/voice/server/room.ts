// The server's side of base voice chat: who is in a voice room, and the notes between them. It has the shape of the other
// rooms (`open` / `message` / `closed`), so whatever runs those runs this. No sound comes through here.
import { CLOSE } from '../../../../net/protocol.ts'
import { Talk, shut, tell, type Clock, type Peer } from '../../../../../server/link.ts'
import { VOICE_NET, VOICE_PROTOCOL, parseVoice, type IceServer, type JoinMsg, type VoicePeerInfo, type VoiceRefusal, type VoiceServerMsg } from '../protocol.ts'

export interface VoiceRoomOptions {
  clock: Clock
  /** how the pages find a way to each other; asked at every join, so passwords can be short-lived ones */
  ice?: () => IceServer[]
  /** is this person who they say, and may they be in this room? Left out: everybody is believed */
  allow?: (who: string, pass: string, room: string) => boolean
  most?: number
  /** the last one has left */
  onDone?: () => void
}

/** Only tells a page its own public address. Networks that need more need a TURN server: see the README. */
export const DEFAULT_ICE: IceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]

interface Member {
  peer: Peer
  talk: Talk
  heard: number
  /** 0 until they have joined */
  id: number
  who: string
  name: string
  key: string
  live: boolean
  blocked: Set<string>
}

export class VoiceRoom {
  readonly code: string
  private readonly o: VoiceRoomOptions
  private readonly all = new Map<Peer, Member>()
  private stop: (() => void) | null = null
  private last = 0

  constructor(code: string, o: VoiceRoomOptions) {
    this.code = code
    this.o = o
  }

  /** How many have joined. */
  get size(): number {
    let n = 0
    for (const m of this.all.values()) if (m.id) n++
    return n
  }

  open(peer: Peer): void {
    const now = this.o.clock.now()
    this.all.set(peer, { peer, talk: new Talk(now), heard: now, id: 0, who: '', name: '', key: '', live: false, blocked: new Set() })
    this.stop ??= this.o.clock.every(1000, () => this.sweep())
  }

  message(peer: Peer, raw: unknown): void {
    const m = this.all.get(peer)
    if (!m) return
    const now = this.o.clock.now()
    if (!m.talk.take(now)) return this.drop(m, CLOSE.flood, 'too many messages')
    const msg = parseVoice(raw)
    if (!msg) return
    m.heard = now
    if (msg.t === 'ping') return this.say(m, { t: 'pong', c: msg.c })
    if (msg.t === 'join') return m.id ? undefined : this.join(m, msg)
    if (!m.id) return
    switch (msg.t) {
      case 'note':
        for (const to of this.others(m)) if (to.id === msg.to) this.say(to, { t: 'note', from: m.id, d: msg.d })
        break
      case 'live':
        if (m.live === msg.on) break
        m.live = msg.on
        for (const to of this.others(m)) this.say(to, { t: 'live', id: m.id, on: msg.on })
        break
      case 'block':
        this.block(m, msg.who, msg.on)
    }
  }

  closed(peer: Peer): void {
    const m = this.all.get(peer)
    if (!m) return
    if (m.id) for (const to of this.others(m)) this.say(to, { t: 'out', id: m.id })
    this.all.delete(peer)
    if (this.all.size) return
    this.stop?.()
    this.stop = null
    this.o.onDone?.()
  }

  /** Everybody out. */
  finish(): void {
    for (const m of [...this.all.values()]) this.drop(m, CLOSE.bye, 'closed')
  }

  private join(m: Member, j: JoinMsg): void {
    if (j.v !== VOICE_PROTOCOL) return this.refuse(m, 'version')
    if (this.o.allow && !this.o.allow(j.who, j.pass, this.code)) return this.refuse(m, 'not-allowed')
    const before = [...this.all.values()].find((x) => x.id && x.who === j.who)
    if (before) {
      if (before.key !== j.key) return this.refuse(m, 'taken')
      this.drop(before, CLOSE.replaced, 'replaced')
    }
    if (this.size >= (this.o.most ?? VOICE_NET.most)) return this.refuse(m, 'full')
    m.id = ++this.last
    m.who = j.who
    m.name = j.name
    m.key = j.key
    m.blocked = new Set(j.blocked)
    const others = this.others(m)
    this.say(m, { t: 'welcome', id: m.id, peers: others.map(info), ice: this.o.ice?.() ?? DEFAULT_ICE })
    for (const to of others) this.say(to, { t: 'in', p: info(m) })
  }

  /** Two who are blocked, whoever did it, are not in the same room as far as either can tell. */
  private block(m: Member, who: string, on: boolean): void {
    if (who === m.who || (on && !m.blocked.has(who) && m.blocked.size >= VOICE_NET.blocked)) return
    const o = [...this.all.values()].find((x) => x.id && x.who === who)
    const was = o && apart(m, o)
    if (on) m.blocked.add(who)
    else m.blocked.delete(who)
    if (!o || was === apart(m, o)) return
    this.say(m, on ? { t: 'out', id: o.id } : { t: 'in', p: info(o) })
    this.say(o, on ? { t: 'out', id: m.id } : { t: 'in', p: info(m) })
  }

  private others(m: Member): Member[] {
    return [...this.all.values()].filter((x) => x !== m && x.id > 0 && !apart(m, x))
  }

  private sweep(): void {
    const now = this.o.clock.now()
    for (const m of [...this.all.values()]) if (now - m.heard > VOICE_NET.silent * 1000) this.drop(m, CLOSE.silent, 'silent')
  }

  private refuse(m: Member, why: VoiceRefusal): void {
    this.say(m, { t: 'refused', why })
    this.drop(m, CLOSE.refused, why)
  }

  private drop(m: Member, code: number, reason: string): void {
    shut(m.peer, code, reason)
    this.closed(m.peer)
  }

  private say(m: Member, msg: VoiceServerMsg): void {
    tell(m.peer, msg)
  }
}

const info = (m: Member): VoicePeerInfo => ({ id: m.id, who: m.who, name: m.name, live: m.live })
const apart = (a: Member, b: Member): boolean => a.blocked.has(b.who) || b.blocked.has(a.who)

/** All the voice rooms of a node server: `rooms.at(code)` is what a connection to /parties/voice/<code> is given to. */
export class VoiceRooms {
  private readonly rooms = new Map<string, VoiceRoom>()
  private readonly o: Omit<VoiceRoomOptions, 'onDone'>

  constructor(o: Omit<VoiceRoomOptions, 'onDone'>) {
    this.o = o
  }

  get size(): number {
    return this.rooms.size
  }

  at(code: string): VoiceRoom {
    const had = this.rooms.get(code)
    if (had) return had
    const made = new VoiceRoom(code, { ...this.o, onDone: () => void (this.rooms.get(code) === made && this.rooms.delete(code)) })
    this.rooms.set(code, made)
    return made
  }

  close(): void {
    for (const r of [...this.rooms.values()]) r.finish()
  }
}
