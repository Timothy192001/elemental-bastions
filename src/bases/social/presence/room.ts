// The server's side: one room per base that has somebody in it. Like the duel's room it knows nothing of sockets:
// whoever runs it (server/node.ts, party.ts, a test) hands it `Peer`s and a clock.
import { shut, Talk, tell, type Clock, type Peer } from '../../../../server/link.ts'
import { MOVE_FEEL } from '../../../game/move-feel.ts'
import { CLOSE, makeCode } from '../../../net/protocol.ts'
import { clamp } from '../../core/index.ts'
import { WALKER } from '../../walker/index.ts'
import { PRESENCE, PRESENCE_PROTOCOL, parsePresence, readBaseId, roundTo, type PresenceAt, type PresenceHello, type PresenceRefusal, type PresenceServerMsg, type PresenceStep, type PresenceWho } from './protocol.ts'

/** How far a page may say it went: a sprint and a little, saved up over a hiccup of the network (m/s, m). */
const PACE = { speed: WALKER.speed * MOVE_FEEL.sprint * 1.15, saved: 12 }
/** Connections that have not said who they are yet, at most. */
const STRANGERS = 8

interface Sitter {
  who: PresenceWho
  token: string
  peer: Peer | null
  /** when the connection dropped (ms) */
  left: number
  /** metres it may still go, and when that was worked out */
  reach: number
  reachAt: number
  /** room clock minus page clock, by its quickest messages (NaN: not known yet) */
  offset: number
  stamp: number
  moving: boolean
  fresh: boolean
}
interface Conn {
  sitter: Sitter | null
  talk: Talk
  heard: number
  since: number
}

export interface PresenceRoomOptions {
  clock: Clock
  /** a whole number below n that nobody can guess */
  rand: (n: number) => number
  /** visitors at a time, the owner not counted */
  capacity?: number
  /** does this key belong to the owner of this base? Left out: nobody is the owner */
  owns?: (key: string) => boolean
  /** the room is empty and done with */
  onDone?: () => void
}

export class PresenceRoom {
  private readonly o: PresenceRoomOptions
  private readonly conns = new Map<Peer, Conn>()
  private readonly sitters = new Map<number, Sitter>()
  private readonly born: number
  private cap: number
  private nextId = 1
  private stop: (() => void) | null = null

  constructor(o: PresenceRoomOptions) {
    this.o = o
    this.born = o.clock.now()
    this.cap = clamp(Math.floor(o.capacity ?? PRESENCE.visitors), 0, PRESENCE.mostVisitors)
  }

  get capacity(): number {
    return this.cap
  }
  /** Visitors here now, those with a dropped connection included; the owner is not one. */
  get visitors(): number {
    let n = 0
    for (const s of this.sitters.values()) if (!s.who.host) n++
    return n
  }
  get everybody(): number {
    return this.sitters.size
  }

  open(peer: Peer): void {
    const now = this.now()
    let strangers = 0
    for (const c of this.conns.values()) if (!c.sitter) strangers++
    if (strangers >= STRANGERS) {
      tell(peer, { t: 'refused', why: 'busy' } satisfies PresenceServerMsg)
      return shut(peer, CLOSE.refused, 'busy')
    }
    this.conns.set(peer, { sitter: null, talk: new Talk(now), heard: now, since: now })
    this.stop ??= this.o.clock.every(1000 / PRESENCE.snapHz, () => this.tick())
  }

  message(peer: Peer, raw: unknown): void {
    const c = this.conns.get(peer)
    if (!c) return
    const now = this.now()
    c.heard = now
    if (!c.talk.take(now)) return this.drop(peer, CLOSE.flood, 'flood')
    const m = parsePresence(raw)
    if (!m) {
      if (!c.sitter) this.refuse(peer, 'bad')
      return
    }
    if (m.t === 'ping') return this.say(peer, { t: 'pong', c: m.c })
    if (m.t === 'hello') {
      if (!c.sitter) this.hello(peer, c, m)
      return
    }
    if (!c.sitter) return
    if (m.t === 'at') this.walk(c.sitter, m, now)
    else {
      const s = c.sitter
      this.conns.delete(peer)
      shut(peer, CLOSE.bye, 'bye')
      this.remove(s)
      this.settle()
    }
  }

  closed(peer: Peer): void {
    const c = this.conns.get(peer)
    if (!c) return
    this.conns.delete(peer)
    if (c.sitter) this.away(c.sitter)
    this.settle()
  }

  /** Everybody out (the server stops). */
  finish(): void {
    for (const p of [...this.conns.keys()]) shut(p, CLOSE.bye, 'bye')
    this.conns.clear()
    this.sitters.clear()
    this.settle()
  }

  // ---- coming in ------------------------------------------------------------------------------------------------

  private hello(peer: Peer, c: Conn, m: PresenceHello): void {
    if (m.v !== PRESENCE_PROTOCOL) return this.refuse(peer, 'version')
    const now = this.now()
    const host = m.key !== '' && (this.o.owns?.(m.key) ?? false)
    let back: Sitter | undefined
    // the same page again, or the owner on another one: the place they had
    for (const s of this.sitters.values()) if ((m.token !== '' && s.token === m.token) || (host && s.who.host)) back = s
    if (back) {
      if (back.peer) {
        const old = back.peer
        this.conns.delete(old)
        shut(old, CLOSE.replaced, 'replaced')
      }
      c.sitter = back
      back.peer = peer
      back.offset = NaN // (a reloaded page has a new clock)
      this.approach(back, m.x, m.z, now)
      back.who.yaw = m.yaw
      back.stamp = Math.max(back.stamp + 1, now)
      back.fresh = true
      return this.welcome(peer, back)
    }
    if (!host && this.visitors >= this.cap) return this.refuse(peer, 'full')
    const who: PresenceWho = { id: this.nextId++, name: m.name, f: m.f, look: m.look, host, x: m.x, z: m.z, yaw: m.yaw }
    const s: Sitter = { who, token: makeCode(this.o.rand, 24), peer, left: 0, reach: PACE.saved, reachAt: now, offset: NaN, stamp: now, moving: false, fresh: false }
    c.sitter = s
    this.sitters.set(who.id, s)
    this.welcome(peer, s)
    this.tellAll({ t: 'join', who }, s)
  }

  private welcome(peer: Peer, s: Sitter): void {
    const who = [...this.sitters.values()].filter((o) => o !== s).map((o) => o.who)
    this.say(peer, { t: 'welcome', v: PRESENCE_PROTOCOL, id: s.who.id, token: s.token, cap: this.cap, ms: this.now(), who })
  }

  private refuse(peer: Peer, why: PresenceRefusal): void {
    this.say(peer, { t: 'refused', why })
    this.drop(peer, CLOSE.refused, why)
  }

  // ---- walking about --------------------------------------------------------------------------------------------

  private walk(s: Sitter, m: PresenceAt, now: number): void {
    this.approach(s, m.x, m.z, now)
    s.who.yaw = m.yaw
    s.moving = m.m
    s.fresh = true
    // when it was there, on the room's clock: the steps then keep the pace they were walked at, however they arrive
    const d = now - m.c
    if (!(d >= s.offset)) s.offset = d
    else s.offset += (d - s.offset) * 0.002
    s.stamp = Math.max(s.stamp + 1, Math.min(now, Math.round(m.c + s.offset)))
  }

  /** To where the page says it is, or as far that way as it can have walked. */
  private approach(s: Sitter, x: number, z: number, now: number): void {
    s.reach = Math.min(PACE.saved, s.reach + ((now - s.reachAt) / 1000) * PACE.speed)
    s.reachAt = now
    const w = s.who
    const way = Math.hypot(x - w.x, z - w.z)
    const k = way > s.reach ? s.reach / way : 1
    w.x = k === 1 ? x : roundTo(w.x + (x - w.x) * k, 100)
    w.z = k === 1 ? z : roundTo(w.z + (z - w.z) * k, 100)
    s.reach -= way * k
  }

  private tick(): void {
    const now = this.now()
    for (const [p, c] of [...this.conns]) {
      if (!c.sitter && now - c.since > PRESENCE.hello * 1000) this.drop(p, CLOSE.silent, 'who?')
      else if (now - c.heard > PRESENCE.silent * 1000) this.drop(p, CLOSE.silent, 'silent')
    }
    for (const s of [...this.sitters.values()]) if (!s.peer && now - s.left > PRESENCE.grace * 1000) this.remove(s)
    const p: PresenceStep[] = []
    for (const s of this.sitters.values()) {
      if (!s.fresh) continue
      s.fresh = false
      p.push([s.who.id, s.stamp, s.who.x, s.who.z, s.who.yaw, s.moving ? 1 : 0])
    }
    if (p.length && this.sitters.size > 1) this.tellAll({ t: 'snap', ms: now, p })
    this.settle()
  }

  // ---- going ----------------------------------------------------------------------------------------------------

  /** The connection is gone; the walker stands there a little longer. */
  private away(s: Sitter): void {
    s.peer = null
    s.left = this.now()
    s.moving = false
    s.stamp = Math.max(s.stamp + 1, s.left)
    s.fresh = true
  }

  private remove(s: Sitter): void {
    this.sitters.delete(s.who.id)
    this.tellAll({ t: 'gone', id: s.who.id })
  }

  private drop(peer: Peer, code: number, why: string): void {
    shut(peer, code, why)
    this.closed(peer)
  }

  private settle(): void {
    if (this.conns.size || this.sitters.size || !this.stop) return
    this.stop()
    this.stop = null
    this.o.onDone?.()
  }

  private now(): number {
    return Math.round(this.o.clock.now() - this.born)
  }
  private say(peer: Peer, m: PresenceServerMsg): void {
    tell(peer, m)
  }
  /** One text for everybody (a page skips its own steps). */
  private tellAll(m: PresenceServerMsg, but?: Sitter): void {
    const text = JSON.stringify(m)
    for (const s of this.sitters.values()) {
      if (s === but || !s.peer) continue
      try {
        s.peer.send(text)
      } catch {
        /* just closing: its own close event follows */
      }
    }
  }
}

export interface PresenceHubOptions {
  clock: Clock
  rand: (n: number) => number
  /** bases with somebody in them, at most */
  maxRooms?: number
  capacityOf?: (base: string) => number
  owns?: (base: string, key: string) => boolean
}

/** All the bases of one server. */
export class PresenceHub {
  readonly rooms = new Map<string, PresenceRoom>()
  private readonly o: PresenceHubOptions

  constructor(o: PresenceHubOptions) {
    this.o = o
  }

  /** The room of a base, opened if need be; null when the name is none or the server is full. */
  room(raw: string): PresenceRoom | null {
    const base = readBaseId(raw)
    if (!base) return null
    const there = this.rooms.get(base)
    if (there) return there
    if (this.rooms.size >= (this.o.maxRooms ?? 200)) return null
    const { clock, rand, owns } = this.o
    const made: PresenceRoom = new PresenceRoom({
      clock, rand, capacity: this.o.capacityOf?.(base), owns: owns && ((key) => owns(base, key)),
      onDone: () => void (this.rooms.get(base) === made && this.rooms.delete(base)),
    })
    this.rooms.set(base, made)
    return made
  }

  finish(): void {
    for (const r of [...this.rooms.values()]) r.finish()
  }
}
