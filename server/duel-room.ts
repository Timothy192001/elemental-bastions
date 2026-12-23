// Online 1v1: one duel room. Two seats, the match between them (`duel-match.ts`), and what happens when a connection
// drops. It knows nothing of sockets: whoever runs it (`node.ts`, `party.ts`, a test) hands it `Peer`s and a clock.
//
// A seat belongs to a token, not to a connection. A page that comes back with its token gets its seat back: the fight
// stands still while somebody is away, up to `NET.grace` seconds per player and match, and is lost after that.

import { CLOSE, NET, PROTOCOL, parseClient, type ClientMsg, type HelloMsg, type NetElement, type NetEvent, type OverWhy, type RefuseWhy, type RoomMode, type Seat, type SeatInfo, type ServerMsg } from '../src/net/protocol.ts'
import type { Difficulty } from '../src/game/bot-skill.ts'
import { DT, DuelMatch } from './duel-match.ts'
import { Talk, shut, tell, type Clock, type Peer } from './link.ts'

export const ROOM = {
  /** a connection says who it is within this long (s) */
  hello: 6,
  /** ... and is taken for dead when nothing at all came for this long (its page pings every second) */
  silent: 10,
  /** an invited friend may take this long; the one who waits may close the page meanwhile (to send the link) */
  waiting: 15 * 60,
  /** the other half of a quick match has this long to arrive, then a bot takes the place */
  arrive: 8,
  /** after somebody came back the fight goes on after this breath (s) */
  breath: 1.5,
  /** the finished room stays for a rematch */
  over: 90,
  /** never more than this much at once (s): after a stall the fight goes on, it does not jump */
  catchUp: 0.25,
  botSkill: 'samurai' as Difficulty,
}

const BOT_NAMES: Record<NetElement, string> = { earth: 'Iwao', fire: 'Homura', water: 'Mizuki', air: 'Hayate' }

interface Sitter {
  name: string
  el: NetElement
  bot: boolean
  token: string
  peer: Peer | null
  /** seconds away in this match, all absences together; since this one began */
  away: number
  absent: number
  ping: number
  again: boolean
}

interface Conn {
  peer: Peer
  seat: Seat | null
  talk: Talk
  heard: number
  since: number
}

export interface RoomOptions {
  clock: Clock
  /** a whole number below n */
  rand: (n: number) => number
  /** how fast the room's time runs (tests) */
  pace?: number
  /** the room is empty and done with */
  onDone?: () => void
}

export class DuelRoom {
  readonly code: string
  phase: 'waiting' | 'playing' | 'over' = 'waiting'
  match: DuelMatch | null = null
  private readonly o: RoomOptions
  private readonly conns = new Map<Peer, Conn>()
  private seats: Sitter[] = []
  private mode: RoomMode = 'friend'
  private rounds: HelloMsg['rounds'] = 3
  /** the room's own clock (s), seconds in this phase, time not yet stepped, time since the last snapshot */
  private time = 0
  private phaseT = 0
  private owed = 0
  private sinceSnap = 0
  private breath = 0
  private stop: (() => void) | null = null
  private last = 0
  private done = false

  constructor(code: string, o: RoomOptions) {
    this.code = code
    this.o = o
  }

  get empty(): boolean {
    return this.conns.size === 0 && this.seats.every((s) => s.bot)
  }

  // ---- connections ----------------------------------------------------------------------------------------------

  open(peer: Peer): void {
    const now = this.o.clock.now()
    this.conns.set(peer, { peer, seat: null, talk: new Talk(now), heard: now, since: now })
    this.run()
  }

  message(peer: Peer, raw: unknown): void {
    const c = this.conns.get(peer)
    if (!c) return
    const now = this.o.clock.now()
    c.heard = now
    if (!c.talk.take(now)) return this.drop(c, CLOSE.flood, 'too many messages')
    const m = parseClient(raw)
    if (!m) return
    if (m.t === 'ping') {
      if (c.seat !== null) this.seats[c.seat].ping = m.r
      return tell(peer, { t: 'pong', c: m.c } satisfies ServerMsg)
    }
    if (m.t === 'hello') {
      if (c.seat === null) this.hello(c, m)
      return
    }
    if (c.seat !== null) this.heard(c, c.seat, m)
  }

  closed(peer: Peer): void {
    const c = this.conns.get(peer)
    if (!c) return
    this.conns.delete(peer)
    if (c.seat !== null && this.seats[c.seat]?.peer === peer) this.lost(c.seat)
    if (this.empty) this.finish()
  }

  private drop(c: Conn, code: number, reason: string): void {
    shut(c.peer, code, reason)
    this.closed(c.peer)
  }

  private refuse(c: Conn, why: RefuseWhy): void {
    tell(c.peer, { t: 'refused', why } satisfies ServerMsg)
    this.drop(c, CLOSE.refused, why)
  }

  // ---- who sits where -------------------------------------------------------------------------------------------

  private hello(c: Conn, m: HelloMsg): void {
    if (m.v !== PROTOCOL) return this.refuse(c, 'version')
    if (m.token) {
      const i = this.seats.findIndex((s) => !s.bot && s.token === m.token)
      if (i >= 0) return this.back(c, i as Seat)
      // (a friend's room that went to sleep opens again under the same code; a quick match that is gone is gone)
      if (m.mode !== 'friend') return this.refuse(c, 'gone')
    }
    if (this.seats.length === 0) {
      if (m.mode === 'friend' && !m.create) return this.refuse(c, 'no-room')
      this.mode = m.mode
      this.rounds = m.rounds
      this.phaseT = 0
      this.sit(c, m)
      if (m.mode === 'bot') this.addBot()
    } else if (this.phase !== 'waiting' || this.seats.length > 1) {
      return this.refuse(c, m.create ? 'taken' : 'full')
    } else {
      if (m.mode !== this.mode) return this.refuse(c, 'full')
      if (m.create && m.mode === 'friend') return this.refuse(c, 'taken')
      this.sit(c, m)
    }
    if (this.seats.length === 2) this.begin()
    else this.roster()
  }

  private sit(c: Conn, m: HelloMsg): void {
    c.seat = this.seats.length as Seat
    const token = Array.from({ length: 24 }, () => this.o.rand(36).toString(36)).join('')
    this.seats.push({ name: m.name, el: m.el, bot: false, token, peer: c.peer, away: 0, absent: 0, ping: 0, again: false })
    this.welcome(c.seat, false)
  }

  private addBot(): void {
    const all: readonly NetElement[] = ['earth', 'fire', 'water', 'air']
    const others = all.filter((e) => e !== this.seats[0].el)
    const el = others[this.o.rand(others.length)]
    this.seats.push({ name: `${BOT_NAMES[el]} (AI)`, el, bot: true, token: '', peer: null, away: 0, absent: 0, ping: 0, again: true })
  }

  private welcome(seat: Seat, resumed: boolean): void {
    const s = this.seats[seat]
    if (s.peer) tell(s.peer, { t: 'welcome', v: PROTOCOL, seat, token: s.token, room: this.code, mode: this.mode, resumed, ack: this.match?.ack(seat) ?? 0 } satisfies ServerMsg)
  }

  /** The seat's owner is on another connection now. */
  private back(c: Conn, seat: Seat): void {
    const s = this.seats[seat]
    const old = s.peer
    s.peer = c.peer
    c.seat = seat
    if (old) {
      const o = this.conns.get(old)
      if (o) o.seat = null
      shut(old, CLOSE.replaced, 'replaced')
      this.conns.delete(old)
      this.match?.letGo(seat)
    }
    s.absent = 0
    if (this.phase === 'playing') this.breath = ROOM.breath
    this.welcome(seat, true)
    this.roster()
    if (this.phase === 'waiting' && this.seats.length === 2) this.begin()
    if (this.over) tell(c.peer, this.over)
  }

  /** The connection of a seat is gone; the seat stays. */
  private lost(seat: Seat): void {
    const s = this.seats[seat]
    s.peer = null
    s.absent = 0
    this.match?.letGo(seat)
    if (this.phase === 'over') s.again = false
    this.roster()
  }

  private info(): SeatInfo[] {
    return this.seats.map((s) => ({ name: s.name, el: s.el, bot: s.bot, on: s.bot || !!s.peer }))
  }

  private roster(): void {
    this.all({ t: 'roster', phase: this.phase, rounds: this.rounds, seats: this.info() })
  }

  private all(m: ServerMsg): void {
    for (const s of this.seats) if (s.peer) tell(s.peer, m)
  }

  // ---- the match ------------------------------------------------------------------------------------------------

  private over: (ServerMsg & { t: 'over' }) | null = null

  private begin(): void {
    // (an invited friend is here, but the one who invited them is off sending the link: it begins when they are back)
    if (!this.seats.every((s) => s.bot || s.peer)) return this.roster()
    const [a, b] = this.seats
    const side = (s: Sitter): { el: NetElement; bot?: Difficulty } => (s.bot ? { el: s.el, bot: ROOM.botSkill } : { el: s.el })
    const old = this.match
    this.match = new DuelMatch({ sides: [side(a), side(b)], rounds: this.rounds, seed: this.o.rand(256) * 65536 + this.o.rand(256) * 256 + this.o.rand(256) })
    // (the pages go on counting their input frames where they are)
    if (old) for (const i of [0, 1] as const) this.match.startAt(i, old.ack(i))
    this.over = null
    this.phase = 'playing'
    this.phaseT = this.breath = this.owed = this.sinceSnap = 0
    for (const s of this.seats) {
      s.away = s.absent = 0
      s.again = s.bot
    }
    this.roster()
    this.snap()
  }

  private heard(c: Conn, seat: Seat, m: ClientMsg): void {
    if (m.t === 'input') this.match?.input(seat, m.f)
    else if (m.t === 'leave') this.leave(c, seat)
    else if (m.t === 'rematch' && this.phase === 'over') {
      this.seats[seat].again = true
      this.all({ t: 'rematch', want: [this.seats[0].again, this.seats[1].again] })
      if (this.seats.every((s) => s.again && (s.bot || s.peer))) this.begin()
    }
  }

  /** Somebody goes for good. */
  private leave(c: Conn, seat: Seat): void {
    if (this.phase === 'playing') this.end((1 - seat) as Seat, 'left')
    if (this.phase === 'waiting') {
      this.unseat(seat)
    } else {
      this.seats[seat].peer = null
      this.seats[seat].token = '' // (nobody comes back to it)
      this.seats[seat].again = false
    }
    c.seat = null
    this.roster()
    this.drop(c, CLOSE.bye, 'bye')
    if (this.phase === 'over' && this.seats.every((s) => s.bot || !s.peer)) this.finish()
  }

  private end(w: Seat | 2, why: OverWhy): void {
    if (!this.match || this.phase !== 'playing') return
    this.match.end(w)
    this.snap()
    this.phase = 'over'
    this.phaseT = 0
    this.over = { t: 'over', w, why, wins: [...this.match.duel.wins], stats: this.match.stats }
    for (const s of this.over.stats) s.damage = Math.round(s.damage * 10) / 10
    this.all(this.over)
  }

  // ---- time -----------------------------------------------------------------------------------------------------

  private run(): void {
    if (this.stop || this.done) return
    this.last = this.o.clock.now()
    this.stop = this.o.clock.every(1000 / NET.tickHz, () => {
      const now = this.o.clock.now()
      const dt = Math.max(0, (now - this.last) / 1000)
      this.last = now
      this.watch(now)
      this.advance(Math.min(ROOM.catchUp, dt) * (this.o.pace ?? 1), dt)
    })
  }

  /** Connections that never said who they are, or say nothing any more. */
  private watch(now: number): void {
    for (const c of [...this.conns.values()]) {
      if (c.seat === null && now - c.since > ROOM.hello * 1000) this.drop(c, CLOSE.silent, 'no hello')
      else if (now - c.heard > ROOM.silent * 1000) this.drop(c, CLOSE.silent, 'silent')
    }
  }

  /** `dt` seconds of the room's life; `real`: how long that was for the people in it (waiting is on their clock). */
  advance(dt: number, real = dt): void {
    if (this.done) return
    this.time += dt
    this.phaseT += real
    if (this.phase === 'waiting') {
      if (this.mode === 'quick') this.waitQuick(real)
      else if (this.phaseT >= ROOM.waiting) this.finish()
      return
    }
    if (this.phase === 'over') {
      if (this.phaseT >= ROOM.over || this.seats.every((s) => s.bot || !s.peer)) this.finish()
      return
    }
    const gone = this.seats.filter((s) => !s.bot && !s.peer)
    for (const s of gone) {
      s.away += real
      s.absent += real
    }
    const out = this.seats.findIndex((s) => s.away >= NET.grace && !s.bot && !s.peer)
    if (out >= 0) {
      const other = this.seats[1 - out]
      // (both gone: nobody is left to win it)
      this.end(other.bot || other.peer ? ((1 - out) as Seat) : 2, 'forfeit')
      return
    }
    if (!gone.length) {
      if (this.breath > 0) {
        this.breath -= real
        // (what was hammered while nothing moved does not all go off at once now)
        if (this.breath <= 0) for (const i of [0, 1] as const) this.match!.letGo(i)
      } else {
        this.owed += dt
        while (this.owed >= DT - 1e-9 && this.match!.winner === null) {
          this.owed -= DT
          this.match!.step()
        }
      }
    }
    this.sinceSnap += real
    if (this.sinceSnap >= 1 / NET.snapHz - 1e-6) {
      this.sinceSnap = Math.max(0, Math.min(this.sinceSnap - 1 / NET.snapHz, 1 / NET.snapHz / 2))
      if (this.match!.winner === null) this.snap()
    }
    if (this.match!.winner !== null) this.end(this.match!.winner, 'rounds')
  }

  /** A quick match with an empty place: nobody waits long, whoever it is that does not come. */
  private waitQuick(dt: number): void {
    for (let i = this.seats.length - 1; i >= 0; i--) {
      const s = this.seats[i]
      if (s.peer) continue
      s.absent += dt
      if (s.absent >= ROOM.arrive) this.unseat(i as Seat)
    }
    if (!this.seats.length) {
      if (!this.conns.size) this.finish()
    } else if (this.seats.length === 1 && this.seats[0].peer && this.phaseT >= ROOM.arrive) {
      this.addBot()
      this.begin()
    }
  }

  /** A place is free again (before the match); whoever is left moves up. */
  private unseat(seat: Seat): void {
    this.seats.splice(seat, 1)
    for (const o of this.conns.values()) if (o.seat !== null && o.seat > seat) o.seat = (o.seat - 1) as Seat
    if (this.seats.length) this.welcome(0, true)
  }

  private snap(): void {
    const m = this.match!
    const ev: NetEvent[] = m.events.splice(0)
    const away = this.seats.findIndex((s) => !s.bot && !s.peer)
    const hold = away >= 0 ? { who: away as Seat, left: Math.max(0, Math.ceil(NET.grace - this.seats[away].away)) } : this.breath > 0 ? { who: -1 as const, left: Math.ceil(this.breath) } : null
    const ping: [number, number] = [this.seats[0].ping, this.seats[1].ping]
    this.seats.forEach((s, i) => {
      if (s.peer) tell(s.peer, m.snapshot(i as Seat, this.time * 1000, ev, ping, hold))
    })
  }

  /** The room closes. */
  finish(): void {
    if (this.done) return
    this.done = true
    this.stop?.()
    this.stop = null
    for (const c of [...this.conns.values()]) shut(c.peer, CLOSE.bye, 'room closed')
    this.conns.clear()
    this.seats = []
    this.o.onDone?.()
  }
}
