// Online 1v1: the page's side of the wire, without a page: no DOM elements, so the tests play whole duels with it.
//
//   const c = new DuelClient({ server: duelServer(), name, el })
//   c.quickMatch() / c.createRoom(3) / c.joinRoom(code)
//   c.input.held.x = ...; c.input.move('slab-shot'); c.input.jump()
//   each frame: const v = c.view()          // where everybody is, and what happened since the last frame
//
// A dropped connection is this file's business: it comes back by itself, with the seat's token, for as long as the
// server keeps the seat. `state` and `trouble` say what to show meanwhile.

import { CLOSE, NET, PROTOCOL, makeCode, secureBelow, type LobbyServerMsg, type NetElement, type NetRounds, type RefuseWhy, type RoomMode, type Seat, type ServerMsg } from './protocol.ts'
import { InputBuffer } from './input-buffer.ts'
import { SnapBuffer, type DuelView } from './interpolate.ts'

export type DuelState =
  | 'idle'
  /** in the quick-match queue */
  | 'queue'
  /** on the way into a room */
  | 'joining'
  /** in a room, for the other one to come */
  | 'waiting'
  | 'playing'
  /** the connection dropped; trying to get back in */
  | 'reconnecting'
  | 'over'
  /** it did not work out: `trouble` says why */
  | 'failed'

export type Trouble = RefuseWhy | 'offline' | 'replaced'

const BACK = {
  /** waits before the tries to come back (ms), the last one again and again */
  waits: [250, 700, 1500, 2500],
  /** ... for this long (s): the server's patience, and a little */
  match: NET.grace + 5,
  room: 10 * 60,
  /** a first connection is given up sooner (s) */
  first: 8,
  /** a connection on which nothing came for this long is dead (ms) */
  silent: 6000,
  ping: 1000,
} as const

/** The part of the browser's WebSocket that is used (node's own has it too). */
export interface Socket {
  readyState: number
  send(text: string): void
  close(code?: number, reason?: string): void
  onopen: (() => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: ((e: { code: number }) => void) | null
  onerror: (() => void) | null
}

export interface DuelClientOptions {
  server: string
  name: string
  el: NetElement
  socket?: (url: string) => Socket
  now?: () => number
  /** remembers the seat over a reload of the page (sessionStorage) */
  store?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
}

interface Room {
  code: string
  mode: RoomMode
  create: boolean
  rounds: NetRounds
  token: string
}

const SAVED = 'eb_duel_seat'

export class DuelClient {
  readonly input = new InputBuffer()
  state: DuelState = 'idle'
  trouble: Trouble | null = null
  seat: Seat = 0
  roster: (ServerMsg & { t: 'roster' }) | null = null
  over: (ServerMsg & { t: 'over' }) | null = null
  again: [boolean, boolean] = [false, false]
  /** the round trip (ms), the middle one of the last few; -1 = not measured yet */
  ping = -1
  /** when a quick match without a second person goes on with a bot (this client's clock, ms) */
  botAt = 0
  /** something above changed */
  onchange: (() => void) | null = null
  private readonly o: DuelClientOptions
  private readonly now: () => number
  private readonly snaps = new SnapBuffer()
  private ws: Socket | null = null
  private room: Room | null = null
  private timer: ReturnType<typeof setInterval> | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  private tries = 0
  private seated = false
  private since = 0
  private heard = 0
  private pinged = 0
  private trips: number[] = []
  /** codes this client made up that were in use already */
  private clashes = 0

  constructor(o: DuelClientOptions) {
    this.o = o
    this.now = o.now ?? (() => performance.now())
  }

  get code(): string {
    return this.room?.code ?? ''
  }
  get mode(): RoomMode {
    return this.room?.mode ?? 'friend'
  }

  // ---- getting into a duel --------------------------------------------------------------------------------------

  quickMatch(): void {
    this.reset()
    this.since = this.now()
    this.set('queue')
    this.queue()
  }

  createRoom(rounds: NetRounds = 3): string {
    this.reset()
    this.clashes = 0
    this.enter({ code: makeCode(secureBelow), mode: 'friend', create: true, rounds, token: '' })
    return this.code
  }

  joinRoom(code: string): void {
    this.reset()
    this.enter({ code, mode: 'friend', create: false, rounds: 3, token: '' })
  }

  /** Back into the duel this tab was in before it was reloaded. False when there was none (or not the `only` one). */
  resume(only?: string | null): boolean {
    let r: Room | null = null
    try {
      const v = JSON.parse(this.o.store?.getItem(SAVED) ?? 'null') as Room | null
      if (v && typeof v.code === 'string' && typeof v.token === 'string' && v.token) r = v
    } catch {
      /* nothing to go back to */
    }
    if (!r || (only && r.code !== only)) return false
    this.reset()
    this.enter(r)
    return true
  }

  rematch(): void {
    this.say({ t: 'rematch' })
  }

  /** Out, for good: in the middle of a fight that is a defeat. */
  leave(): void {
    this.say({ t: 'leave' })
    this.reset()
    this.save(null)
    this.set('idle')
  }

  /** The page is back in front, or the network is: do not wait for the next try. */
  wake(): void {
    if (this.retry === undefined) return
    clearTimeout(this.retry)
    this.retry = undefined
    this.connect()
  }

  // ---- each frame -----------------------------------------------------------------------------------------------

  view(): DuelView | null {
    return this.snaps.view(this.now())
  }

  // ---- the connection -------------------------------------------------------------------------------------------

  private enter(r: Room): void {
    this.room = r
    this.since = this.now()
    this.set('joining')
    this.connect()
  }

  private connect(): void {
    if (this.state === 'queue') this.queue()
    else if (this.room) this.join(this.room)
  }

  private queue(): void {
    const ws = this.dial('/parties/lobby/queue', (raw) => {
      const m = raw as LobbyServerMsg
      if (m.t === 'queued') {
        this.seated = true
        this.botAt = this.now() + m.wait * 1000
        this.onchange?.()
      } else if (m.t === 'matched') {
        this.hang(ws)
        this.seated = false
        this.enter({ code: m.room, mode: m.mode, create: true, rounds: 3, token: '' })
      } else if (m.t === 'refused') this.fail(m.why)
    })
    ws.onopen = () => ws.send(JSON.stringify({ t: 'queue', v: PROTOCOL, name: this.o.name, el: this.o.el }))
  }

  private join(r: Room): void {
    const ws = this.dial(`/parties/main/${r.code}`, (raw) => this.got(raw as ServerMsg))
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL, name: this.o.name, el: this.o.el, mode: r.mode, create: r.create, rounds: r.rounds, token: r.token }))
    }
  }

  private dial(path: string, got: (m: unknown) => void): Socket {
    this.hang(this.ws)
    const ws = (this.o.socket ?? ((u) => new WebSocket(u) as unknown as Socket))(this.o.server + path)
    this.ws = ws
    this.heard = this.pinged = this.now()
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.heard = this.now()
      let m: unknown
      try {
        m = JSON.parse(String(e.data))
      } catch {
        return
      }
      if (typeof m !== 'object' || m === null) return
      if ((m as { t?: unknown }).t === 'pong') this.pong((m as { c: number }).c)
      else got(m)
    }
    ws.onclose = (e) => {
      if (this.ws === ws) this.dropped(e.code)
    }
    ws.onerror = () => {} // (its close event follows)
    this.timer ??= setInterval(() => this.tick(), 1000 / NET.inputHz)
    return ws
  }

  /** Let go of a connection without hearing from it again. */
  private hang(ws: Socket | null): void {
    if (!ws) return
    ws.onopen = ws.onmessage = ws.onclose = null
    if (this.ws === ws) this.ws = null
    try {
      ws.close(1000)
    } catch {
      /* it never opened */
    }
  }

  private dropped(code: number): void {
    this.hang(this.ws)
    if (this.state === 'failed' || this.state === 'idle') return
    if (code === CLOSE.replaced) return this.fail('replaced')
    if (this.state === 'over') {
      // the room is closed, or this end of it broke: there is nothing left to play
      this.again = [false, false]
      if (this.roster) this.roster = { ...this.roster, seats: this.roster.seats.map((s) => ({ ...s, on: false })) }
      return this.onchange?.()
    }
    const now = this.now()
    if (this.seated) {
      this.seated = false
      this.since = now
      this.tries = 0
    }
    const patience = !this.room?.token ? BACK.first : this.roster?.phase === 'waiting' ? BACK.room : BACK.match
    if (now - this.since > patience * 1000) return this.fail('offline')
    if (this.room?.token) this.set('reconnecting')
    const wait = BACK.waits[Math.min(this.tries++, BACK.waits.length - 1)]
    clearTimeout(this.retry)
    this.retry = setTimeout(() => {
      this.retry = undefined
      this.connect()
    }, wait)
  }

  private got(m: ServerMsg): void {
    const r = this.room
    if (!r) return
    switch (m.t) {
      case 'welcome':
        this.seat = m.seat
        r.token = m.token
        this.seated = true
        this.tries = 0
        this.trouble = null
        this.input.resume(m.ack)
        this.snaps.clear()
        this.save(r)
        break
      case 'roster':
        this.roster = m
        if (m.phase === 'playing' && this.state === 'over') {
          this.over = null
          this.again = [false, false]
        }
        this.set(m.phase === 'waiting' ? 'waiting' : m.phase)
        break
      case 'snap':
        this.snaps.push(m, this.now())
        this.input.ack(m.ack, this.now())
        break
      case 'over':
        this.over = m
        this.save(null)
        this.set('over')
        break
      case 'rematch':
        this.again = m.want
        this.onchange?.()
        break
      case 'refused':
        // (a code of our own that somebody has already: another one)
        if (m.why === 'taken' && r.create && r.mode === 'friend' && !r.token && this.clashes++ < 3) {
          this.hang(this.ws)
          return this.enter({ ...r, code: makeCode(secureBelow) })
        }
        this.fail(m.why)
        break
      case 'pong':
    }
  }

  private tick(): void {
    const now = this.now()
    if (!this.ws) return
    if (now - this.heard > BACK.silent) return this.dropped(0)
    if (this.ws.readyState !== 1) return
    if (now - this.pinged >= BACK.ping) {
      this.pinged = now
      this.say({ t: 'ping', c: now, r: Math.max(0, this.ping) })
    }
    if (this.state === 'playing' && this.seated) {
      const f = this.input.take(now)
      if (f.length) this.say({ t: 'input', f })
    }
  }

  private pong(c: number): void {
    this.trips.push(this.now() - c)
    if (this.trips.length > 5) this.trips.shift()
    this.ping = Math.round([...this.trips].sort((a, b) => a - b)[this.trips.length >> 1])
  }

  private say(m: object): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m))
  }

  // ---- bookkeeping ----------------------------------------------------------------------------------------------

  private set(s: DuelState): void {
    this.state = s
    this.onchange?.()
  }

  private fail(why: Trouble): void {
    // (another tab has the seat now: it is that tab's to remember)
    if (why !== 'replaced') this.save(null)
    this.quiet()
    this.trouble = why
    this.set('failed')
  }

  private quiet(): void {
    this.hang(this.ws)
    clearInterval(this.timer)
    clearTimeout(this.retry)
    this.timer = this.retry = undefined
  }

  private reset(): void {
    this.quiet()
    this.room = this.roster = this.over = this.trouble = null
    this.again = [false, false]
    this.seated = false
    this.tries = this.botAt = 0
    this.ping = -1
    this.trips = []
    this.snaps.clear()
  }

  private save(r: Room | null): void {
    try {
      if (r) this.o.store?.setItem(SAVED, JSON.stringify(r))
      else this.o.store?.removeItem(SAVED)
    } catch {
      /* private browsing: a reload loses the seat */
    }
  }
}
