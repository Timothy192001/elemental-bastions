// Online sieges: the page's side of the wire, without a page (no DOM), after the duel's `DuelClient`.
//
//   const c = new SiegeClient<CommandRequest, State, Event, Result>({ store: sessionStorage })
//   c.join('wss://.../parties/siege/CODE', who)
//   c.order({ command: 'scatter' })
//   each frame: const v = c.view()
//
// A dropped connection comes back by itself for as long as the server keeps the seat.

import type { Socket } from '../../net/client.ts'
import { InputBuffer } from '../../net/input-buffer.ts'
import { CLOSE, NET } from '../../net/protocol.ts'
import { OrderBuffer, type PendingOrder } from './orders.ts'
import { SiegeBuffer, type SiegeView } from './siege-buffer.ts'
import { SIEGE_PROTOCOL, type SeatState, type SiegeClientMsg, type SiegeRefusal, type SiegeServerMsg } from './wire.ts'

export const RECONNECT = {
  /** waits before the tries to come back (ms), the last one again and again */
  waits: [0, 500, 1000, 2000],
  /** the server's patience, and a little: its clock says when it is too late (s) */
  give: NET.grace + 4,
  /** a first connection is given up sooner (s) */
  first: 8,
  /** a try that has not come through after this long is dropped for a new one (ms) */
  dial: 4000,
  /** a connection on which nothing came for this long is dead (ms) */
  silent: 4000,
  ping: 1000,
} as const

export type SiegeLink =
  | 'idle'
  | 'joining'
  | 'playing'
  /** the connection dropped; `left` counts down */
  | 'reconnecting'
  | 'over'
  /** out of it: `trouble` says why */
  | 'lost'

/** 'ai': away too long, the computer plays on. 'offline': no way through. 'replaced': open in another tab. */
export type SiegeTrouble = SiegeRefusal | 'offline' | 'replaced'

export interface SiegeClientOptions {
  socket?: (url: string) => Socket
  now?: () => number
  /** remembers the seat over a reload of the page (sessionStorage) */
  store?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
  /** false: no timer of its own; call `tick` about `NET.inputHz` times a second */
  auto?: boolean
}

const SAVED = 'eb_siege_seat'

export class SiegeClient<C = unknown, S = unknown, E = unknown, R = unknown> {
  link: SiegeLink = 'idle'
  trouble: SiegeTrouble | null = null
  seat = -1
  /** every side: here, away, or the computer's */
  seats: readonly SeatState[] = []
  result: R | null = null
  /** the last round trip (ms); -1 = not measured yet */
  ping = -1
  readonly orders = new OrderBuffer<C>()
  /** the hero's stick and buttons, as in the online duel; sent only while `hero` is on */
  readonly input = new InputBuffer()
  hero = false
  /** something above changed (not `ping`) */
  onchange: (() => void) | null = null
  private readonly o: SiegeClientOptions
  private readonly now: () => number
  private readonly snaps = new SiegeBuffer<S, E>()
  private ws: Socket | null = null
  private room: { url: string; token: string } | null = null
  private who: unknown
  private timer: ReturnType<typeof setInterval> | undefined
  private seated = false
  private since = 0
  private tries = 0
  /** when to try again (page clock); NaN = no try is due */
  private retry = NaN
  private heard = 0
  private pinged = 0

  constructor(o: SiegeClientOptions = {}) {
    this.o = o
    this.now = o.now ?? (() => performance.now())
  }

  /** Into a siege. `who`: what its server needs to know of the player. */
  join(url: string, who?: unknown): void {
    this.enter({ url, token: '' }, who)
  }

  /** Back into the siege this tab was in before it was reloaded. False when there was none. */
  resume(): boolean {
    let r: { url: string; token: string } | null = null
    try {
      const v = JSON.parse(this.o.store?.getItem(SAVED) ?? 'null') as { url: string; token: string } | null
      if (v && typeof v.url === 'string' && typeof v.token === 'string' && v.token) r = v
    } catch {
      /* nothing to go back to */
    }
    if (r) this.enter(r, undefined)
    return !!r
  }

  /** Null: not now, or too many unanswered. While reconnecting it waits, and goes out if that is soon. */
  order(c: C): PendingOrder<C> | null {
    if (this.link !== 'playing' && this.link !== 'reconnecting') return null
    const o = this.orders.give(c, this.now())
    if (o && this.seated) this.say({ t: 'cmd', s: o.s, c: o.c })
    return o
  }

  /** Out, for good: the computer takes this side at once. */
  leave(): void {
    this.say({ t: 'leave' })
    this.quiet()
    this.save(null)
    this.orders.drop()
    this.set('idle')
  }

  /** The page is back in front, or the network is: do not wait for the next try. */
  wake(): void {
    if (Number.isNaN(this.retry)) return
    this.retry = this.now()
    this.tick()
  }

  view(): SiegeView<S, E> | null {
    return this.snaps.view(this.now())
  }

  /** Seconds left to come back, while reconnecting. */
  get left(): number {
    return this.link === 'reconnecting' ? Math.max(0, Math.ceil(NET.grace - (this.now() - this.since) / 1000)) : 0
  }

  tick(): void {
    const now = this.now()
    if (now >= this.retry) return this.dial()
    const ws = this.ws
    if (!ws) return
    if (now - this.heard > (this.seated ? RECONNECT.silent : RECONNECT.dial)) return this.dropped(0)
    if (!this.seated || ws.readyState !== 1) return
    if (now - this.pinged >= RECONNECT.ping) {
      this.pinged = now
      this.say({ t: 'ping', c: now })
    }
    if (this.hero && this.link === 'playing') this.say({ t: 'input', f: this.input.take(now) })
  }

  // ---- the connection -------------------------------------------------------------------------------------------

  private enter(room: { url: string; token: string }, who: unknown): void {
    this.quiet()
    this.room = room
    this.who = who
    this.trouble = this.result = null
    this.seat = this.ping = -1
    this.seats = []
    this.tries = 0
    this.orders.clear()
    this.input.resume(0)
    this.snaps.clear()
    this.since = this.now()
    if (this.o.auto !== false) this.timer = setInterval(() => this.tick(), 1000 / NET.inputHz)
    this.set('joining')
    this.dial()
  }

  private dial(): void {
    const room = this.room
    if (!room) return
    this.hang()
    this.retry = NaN
    this.heard = this.now()
    let ws: Socket
    try {
      ws = (this.o.socket ?? ((u) => new WebSocket(u) as unknown as Socket))(room.url)
    } catch {
      return this.dropped(0)
    }
    this.ws = ws
    ws.onopen = () => this.say({ t: 'hello', v: SIEGE_PROTOCOL, token: room.token, who: this.who })
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.heard = this.now()
      let m: SiegeServerMsg<S, E, R> | null
      try {
        m = JSON.parse(String(e.data)) as typeof m
      } catch {
        return
      }
      if (typeof m === 'object' && m) this.got(m, room)
    }
    ws.onclose = (e) => {
      if (this.ws === ws) this.dropped(e.code)
    }
    ws.onerror = () => {} // (its close event follows)
  }

  private got(m: SiegeServerMsg<S, E, R>, room: { url: string; token: string }): void {
    const now = this.now()
    switch (m.t) {
      case 'welcome':
        this.seat = m.seat
        room.token = m.token
        this.seated = true
        this.tries = 0
        this.pinged = now
        this.save(room)
        this.input.resume(m.ack)
        this.snaps.rejoin()
        for (const o of this.orders.resume(m.cmd, now)) this.say({ t: 'cmd', s: o.s, c: o.c })
        this.set('playing')
        break
      case 'snap':
        this.snaps.push(m, now)
        this.input.ack(m.ack, now)
        break
      case 'cmd':
        this.orders.answer(m.s, m.ok, m.why ?? '', now)
        break
      case 'seats':
        this.seats = m.seats
        this.onchange?.()
        break
      case 'over':
        this.result = m.result
        this.quiet()
        this.save(null)
        this.orders.drop()
        this.set('over')
        break
      case 'refused':
        this.fail(m.why)
        break
      case 'pong':
        this.ping = Math.round(now - m.c)
    }
  }

  private dropped(code: number): void {
    this.hang()
    if (code === CLOSE.replaced) return this.fail('replaced')
    const now = this.now()
    if (this.seated) {
      // (from the last word heard: the server may have missed us since then)
      this.seated = false
      this.since = this.heard
      this.tries = 0
    }
    // At least one try, however long it was: a phone that slept finds out from the server.
    const patience = this.room?.token ? RECONNECT.give : RECONNECT.first
    if (this.tries > 0 && now - this.since > patience * 1000) return this.fail('offline')
    this.retry = now + RECONNECT.waits[Math.min(this.tries++, RECONNECT.waits.length - 1)]
    if (this.link === 'playing') this.set('reconnecting')
  }

  /** Let go of the connection without hearing from it again. */
  private hang(): void {
    const ws = this.ws
    this.ws = null
    if (!ws) return
    ws.onopen = ws.onmessage = ws.onclose = null
    try {
      ws.close(1000)
    } catch {
      /* it never opened */
    }
  }

  private say(m: SiegeClientMsg<C>): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m))
  }

  private set(l: SiegeLink): void {
    this.link = l
    this.onchange?.()
  }

  private fail(why: SiegeTrouble): void {
    this.quiet()
    // (another tab has the seat now: it is that tab's to remember)
    if (why !== 'replaced') this.save(null)
    this.orders.drop()
    this.trouble = why
    this.set('lost')
  }

  private quiet(): void {
    this.hang()
    clearInterval(this.timer)
    this.timer = undefined
    this.retry = NaN
    this.seated = false
  }

  private save(r: { url: string; token: string } | null): void {
    try {
      if (r) this.o.store?.setItem(SAVED, JSON.stringify(r))
      else this.o.store?.removeItem(SAVED)
    } catch {
      /* private browsing: a reload loses the seat */
    }
  }
}
