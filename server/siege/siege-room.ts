// Online sieges: one room. An attacker's seat, a defender's seat and the simulation between them. Orders go in, both
// sides get snapshots, and the room alone says how it ended. It knows nothing of sockets, just as `../duel-room.ts`.
//
// A seat belongs to a token, not to a connection. While somebody is away the siege stands still, up to `NET.grace`
// seconds per player in all; after that the other one wins.

import { CLOSE, NET } from '../../src/net/protocol.ts'
import { Talk, shut, tell, type Clock, type Peer } from '../link.ts'
import { SIEGE_PROTOCOL, SIEGE_ROLES, otherRole, parseSiege, type SiegeCommand, type SiegeEvent, type SiegeHello, type SiegeOver, type SiegePlayer, type SiegeRefuse, type SiegeRole, type SiegeServerMsg, type SiegeWhy } from './protocol.ts'
import type { MakeSiegeSim, SiegeSim } from './sim.ts'
import { standInSim } from './stand-in-sim.ts'
import { trophyChange } from './trophies.ts'

export const SIEGE_ROOM = {
  tickHz: 20,
  snapHz: 10,
  /** a connection says who it is within this long, and is dead when nothing came for this long (s) */
  hello: 6,
  silent: 10,
  /** both have this long to arrive, then whoever is there is sent to the computer */
  arrive: 8,
  /** after somebody came back the siege goes on after this breath (s) */
  breath: 1.5,
  /** however the simulation keeps time: an attack this long has failed (s) */
  longest: 15 * 60,
  /** the finished room stays this long, for a page that comes back to see how it ended */
  over: 60,
  /** never more than this much at once (s): after a stall the siege goes on, it does not jump */
  catchUp: 0.25,
} as const

interface Seat {
  role: SiegeRole
  who: SiegePlayer
  loadout: unknown
  token: string
  peer: Peer | null
  /** seconds away, all absences together */
  away: number
  /** the last order heard */
  ack: number
}

interface Conn {
  peer: Peer
  seat: Seat | null
  talk: Talk
  heard: number
  since: number
}

export interface SiegeRoomOptions {
  clock: Clock
  /** a whole number below n (n up to 256) */
  rand: (n: number) => number
  makeSim?: MakeSiegeSim
  /** how fast the siege's time runs (tests) */
  pace?: number
  onDone?: () => void
  /** the result, once, for whoever keeps the books */
  onResult?: (over: SiegeOver, sides: Record<SiegeRole, SiegePlayer>) => void
  /** the simulation threw; the siege is void */
  onError?: (e: unknown) => void
}

export class SiegeRoom {
  readonly code: string
  phase: 'waiting' | 'playing' | 'over' = 'waiting'
  private readonly o: SiegeRoomOptions
  private readonly conns = new Map<Peer, Conn>()
  private readonly seats = new Map<SiegeRole, Seat>()
  private sim: SiegeSim | null = null
  private over: SiegeOver | null = null
  private events: SiegeEvent[] = []
  /** seconds in this phase, of siege played, not yet stepped, since the last snapshot, of breath left */
  private phaseT = 0
  private played = 0
  private owed = 0
  private sinceSnap = 0
  private breath = 0
  private last = 0
  private stop: (() => void) | null = null
  private done = false

  constructor(code: string, o: SiegeRoomOptions) {
    this.code = code
    this.o = o
  }

  // ---- connections ----------------------------------------------------------------------------------------------

  open(peer: Peer): void {
    if (this.done) return shut(peer, CLOSE.bye, 'room closed')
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
    const m = parseSiege(raw)
    if (!m) return
    if (m.t === 'ping') return this.say(peer, { t: 'pong', c: m.c })
    if (m.t === 'hello') {
      if (!c.seat) this.hello(c, m)
      return
    }
    if (!c.seat) return
    if (m.t === 'leave') return this.leave(c, c.seat)
    if (m.s <= c.seat.ack) return // (heard before a reconnect)
    c.seat.ack = m.s
    const why = this.order(c.seat.role, m.c)
    this.say(peer, { t: 'ack', s: m.s, why })
  }

  closed(peer: Peer): void {
    const c = this.conns.get(peer)
    if (!c) return
    this.conns.delete(peer)
    if (c.seat?.peer === peer) {
      c.seat.peer = null
      this.roster()
    }
    if (!this.seats.size && !this.conns.size) this.finish()
  }

  private drop(c: Conn, code: number, reason: string): void {
    shut(c.peer, code, reason)
    this.closed(c.peer)
  }

  private refuse(c: Conn, why: SiegeRefuse): void {
    this.say(c.peer, { t: 'refused', why })
    this.drop(c, CLOSE.refused, why)
  }

  // ---- who sits where -------------------------------------------------------------------------------------------

  private hello(c: Conn, m: SiegeHello): void {
    if (m.v !== SIEGE_PROTOCOL) return this.refuse(c, 'version')
    if (m.token) {
      const s = [...this.seats.values()].find((e) => e.token === m.token)
      return s ? this.back(c, s) : this.refuse(c, 'gone')
    }
    if (this.phase !== 'waiting' || this.seats.has(m.role)) return this.refuse(c, 'full')
    if (!this.seats.size) this.phaseT = 0
    const token = Array.from({ length: 24 }, () => this.o.rand(36).toString(36)).join('')
    const s: Seat = { role: m.role, who: { name: m.name, faction: m.faction, trophies: m.trophies }, loadout: m.loadout, token, peer: c.peer, away: 0, ack: 0 }
    this.seats.set(m.role, s)
    c.seat = s
    this.welcome(s, false)
    this.arrived()
  }

  /** The seat's owner is on another connection now. */
  private back(c: Conn, s: Seat): void {
    const old = s.peer
    s.peer = c.peer
    c.seat = s
    if (old) {
      this.conns.delete(old)
      shut(old, CLOSE.replaced, 'replaced')
    }
    // (the breath is off their own patience: coming back again and again cannot hold the siege up for ever)
    if (this.phase === 'playing' && s.away < NET.grace) {
      this.breath = SIEGE_ROOM.breath
      s.away += SIEGE_ROOM.breath
    }
    this.welcome(s, true)
    this.arrived()
    if (this.over) this.say(c.peer, this.over)
  }

  private welcome(s: Seat, resumed: boolean): void {
    if (s.peer) this.say(s.peer, { t: 'welcome', v: SIEGE_PROTOCOL, role: s.role, token: s.token, room: this.code, resumed, ack: s.ack })
  }

  private arrived(): void {
    if (this.phase === 'waiting' && SIEGE_ROLES.every((r) => this.seats.get(r)?.peer)) this.begin()
    else this.roster()
  }

  private roster(): void {
    this.all({ t: 'roster', phase: this.phase, seats: [...this.seats.values()].map((s) => ({ role: s.role, ...s.who, on: !!s.peer })) })
  }

  /** Somebody goes for good. */
  private leave(c: Conn, s: Seat): void {
    c.seat = null
    s.peer = null
    s.token = '' // (nobody comes back to it)
    this.drop(c, CLOSE.bye, 'bye')
    if (this.phase === 'waiting') return this.abandon()
    if (this.phase === 'playing') this.end(otherRole(s.role), 'left')
    if ([...this.seats.values()].every((e) => !e.token)) this.finish()
    else this.roster()
  }

  /** There will be no siege here: whoever came plays against the computer. */
  private abandon(): void {
    for (const s of this.seats.values()) if (s.peer) this.say(s.peer, { t: 'ai', role: s.role, why: 'no-show' })
    this.finish()
  }

  // ---- the siege ------------------------------------------------------------------------------------------------

  private begin(): void {
    const side = (r: SiegeRole): SiegePlayer & { loadout: unknown } => {
      const s = this.seats.get(r)!
      return { ...s.who, loadout: s.loadout }
    }
    this.phase = 'playing'
    this.phaseT = 0
    this.roster()
    this.guard(() => {
      const seed = this.o.rand(256) * 65536 + this.o.rand(256) * 256 + this.o.rand(256)
      this.sim = (this.o.makeSim ?? standInSim)({ seed, sides: { attack: side('attack'), defend: side('defend') } })
      this.snap()
    })
  }

  /** Null when the order is taken, else why not. */
  private order(by: SiegeRole, c: SiegeCommand): string | null {
    if (this.phase !== 'playing' || !this.sim || this.holding()) return 'not-now'
    let why: string | null = 'not-now'
    this.guard(() => {
      why = this.sim!.command(by, c)
      if (why === null) this.events.push({ k: 'command', by, c })
    })
    return why
  }

  /** A broken simulation ends the siege for nobody; it does not take the server down. */
  private guard(f: () => void): void {
    try {
      f()
    } catch (e) {
      this.sim = null
      this.o.onError?.(e)
      this.end(null, 'void')
    }
  }

  private end(winner: SiegeRole | null, why: SiegeWhy, detail: unknown = null): void {
    if (this.phase !== 'playing') return
    this.phase = 'over'
    this.phaseT = 0
    const sides = { attack: this.seats.get('attack')!.who, defend: this.seats.get('defend')!.who }
    const worth = winner ? trophyChange(sides[winner].trophies, sides[otherRole(winner)].trophies) : null
    const result = (r: SiegeRole): { change: number; total: number } => {
      const change = !worth ? 0 : r === winner ? worth.win : -worth.lose || 0
      return { change, total: sides[r].trophies + change }
    }
    this.over = { t: 'over', winner, why, trophies: { attack: result('attack'), defend: result('defend') }, detail }
    if (this.sim) {
      try {
        this.snap()
      } catch (e) {
        this.o.onError?.(e)
      }
    }
    this.all(this.over)
    this.o.onResult?.(this.over, sides)
  }

  // ---- time -----------------------------------------------------------------------------------------------------

  private run(): void {
    if (this.stop) return
    this.last = this.o.clock.now()
    this.stop = this.o.clock.every(1000 / SIEGE_ROOM.tickHz, () => {
      const now = this.o.clock.now()
      const real = Math.max(0, (now - this.last) / 1000)
      this.last = now
      this.watch(now)
      this.advance(Math.min(SIEGE_ROOM.catchUp, real) * (this.o.pace ?? 1), real)
    })
  }

  private watch(now: number): void {
    for (const c of [...this.conns.values()]) {
      if (!c.seat && now - c.since > SIEGE_ROOM.hello * 1000) this.drop(c, CLOSE.silent, 'no hello')
      else if (now - c.heard > SIEGE_ROOM.silent * 1000) this.drop(c, CLOSE.silent, 'silent')
    }
  }

  private holding(): boolean {
    return this.breath > 0 || [...this.seats.values()].some((s) => !s.peer)
  }

  /** `dt` seconds of siege; `real`: how long that was for the people in it. */
  private advance(dt: number, real: number): void {
    if (this.done) return
    this.phaseT += real
    if (this.phase === 'waiting') {
      if (this.seats.size && this.phaseT >= SIEGE_ROOM.arrive) this.abandon()
      return
    }
    if (this.phase === 'over') {
      if (this.phaseT >= SIEGE_ROOM.over) this.finish()
      return
    }
    const gone = [...this.seats.values()].filter((s) => !s.peer)
    for (const s of gone) s.away += real
    const out = gone.find((s) => s.away >= NET.grace)
    // (both gone: nobody is left to win it)
    if (out) return this.end(gone.length > 1 ? null : otherRole(out.role), gone.length > 1 ? 'void' : 'forfeit')
    if (!gone.length) {
      if (this.breath > 0) this.breath -= real
      else this.guard(() => this.play(dt))
    }
    this.sinceSnap += real
    if (this.phase === 'playing' && this.sinceSnap >= 1 / SIEGE_ROOM.snapHz - 1e-6) this.guard(() => this.snap())
  }

  private play(dt: number): void {
    const sim = this.sim!
    const step = 1 / SIEGE_ROOM.tickHz
    this.owed += dt
    while (this.owed >= step - 1e-9) {
      this.owed -= step
      this.played += step
      for (const e of sim.step(step)) this.events.push({ k: 'sim', e })
      const o = sim.outcome()
      if (o) return this.end(o.winner, 'siege', o.detail ?? null)
      if (this.played >= SIEGE_ROOM.longest) return this.end('defend', 'time')
    }
  }

  private snap(): void {
    this.sinceSnap = 0
    const ev = this.events
    this.events = []
    const away = [...this.seats.values()].find((s) => !s.peer)
    const hold = this.phase !== 'playing' ? null
      : away ? { who: away.role, left: Math.max(0, Math.ceil(NET.grace - away.away)) }
        : this.breath > 0 ? { who: null, left: Math.ceil(this.breath) } : null
    for (const s of this.seats.values()) if (s.peer) this.say(s.peer, { t: 'snap', at: Math.round(this.played * 1000) / 1000, state: this.sim!.snapshot(s.role), ev, hold })
  }

  private all(m: SiegeServerMsg): void {
    for (const s of this.seats.values()) if (s.peer) this.say(s.peer, m)
  }

  private say(peer: Peer, m: SiegeServerMsg): void {
    tell(peer, m)
  }

  /** The room closes. */
  finish(): void {
    if (this.done) return
    this.done = true
    this.stop?.()
    this.stop = null
    const left = [...this.conns.keys()]
    this.conns.clear()
    this.seats.clear()
    for (const p of left) shut(p, CLOSE.bye, 'room closed')
    this.o.onDone?.()
  }
}
