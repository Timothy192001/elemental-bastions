// The page's side: into a base, and a list of who else is there and where, right for this frame. No DOM elements, so
// the tests walk about with it. A dropped connection comes back by itself, to the same place.
//
//   const p = new PresenceClient({ server: duelServer(), base, name, faction })
//   p.enter(walker.state)
//   each frame: p.update(dt, walker.state)   // then read p.visitors
import type { Socket } from '../../../net/client.ts'
import { CLOSE } from '../../../net/protocol.ts'
import type { FactionId } from '../../core/index.ts'
import type { HeroCustomization } from '../../hero/index.ts'
import { PRESENCE, PRESENCE_PROTOCOL, roundTo, type PresenceClientMsg, type PresenceRefusal, type PresenceServerMsg, type PresenceWho } from './protocol.ts'
import { Track, type Shown } from './track.ts'

export type PresenceState = 'idle' | 'joining' | 'in' | 'reconnecting' | 'failed'
export type PresenceTrouble = PresenceRefusal | 'offline' | 'replaced'

/** What to tell the player. */
export const PRESENCE_TROUBLE: Readonly<Record<PresenceTrouble, string>> = {
  full: 'This base is full. Try again in a moment.',
  busy: 'The server is busy. Try again in a moment.',
  version: 'There is a new version of the game. Reload the page to visit.',
  bad: 'This base could not be opened.',
  offline: 'No connection. You are on your own for now.',
  replaced: 'You are visiting this base in another window.',
}

/** Another player in this base. One object for as long as they stay; the numbers are this frame's. */
export interface Visitor extends Shown {
  readonly id: number
  readonly name: string
  readonly faction: FactionId
  readonly look: Readonly<HeroCustomization>
  readonly host: boolean
}
/** Where the player is (`WalkerState` fits). */
export interface Whereabouts {
  readonly x: number
  readonly z: number
  readonly yaw: number
  readonly speed: number
}

export interface PresenceClientOptions {
  /** e.g. `duelServer()`: 'wss://...' without a slash at the end */
  server: string
  /** 1-32 letters and digits */
  base: string
  name: string
  faction: FactionId
  look?: HeroCustomization
  /** the owner's key to their own base */
  key?: string
  socket?: (url: string) => Socket
  now?: () => number
  onJoin?: (v: Visitor) => void
  onLeave?: (v: Visitor) => void
  /** `state`, `trouble` or `capacity` changed */
  onChange?: () => void
}

/** Waits before the tries to come back (ms), the last one again and again; given up after this long (s). */
const BACK = { waits: [300, 800, 1500, 3000, 5000], first: 10, again: 120, silent: 8000 }

export class PresenceClient {
  state: PresenceState = 'idle'
  trouble: PresenceTrouble | null = null
  /** visitors this base lets in at a time */
  capacity = 0
  /** everybody else here, in the order they came */
  readonly visitors: Visitor[] = []
  private readonly tracks = new Map<number, { visitor: Visitor; track: Track }>()
  private readonly o: PresenceClientOptions
  private readonly now: () => number
  private ws: Socket | null = null
  private id = 0
  private token = ''
  /** page clock minus room clock, by the quickest messages */
  private offset = NaN
  private timer: ReturnType<typeof setInterval> | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  private tries = 0
  private since = 0
  private heard = 0
  private pinged = 0
  private sentAt = -Infinity
  private readonly sent = { x: 0, z: 0, yaw: 0, going: false }
  private readonly me = { x: 0, z: 0, yaw: 0 }

  constructor(o: PresenceClientOptions) {
    this.o = o
    this.now = o.now ?? (() => performance.now())
  }

  enter(at: Whereabouts): void {
    this.leave()
    this.note(at)
    this.since = this.now()
    this.timer = setInterval(() => this.beat(), 1000)
    this.set('joining', null)
    this.dial()
  }

  /** Out of the base. */
  leave(): void {
    this.say({ t: 'leave' })
    this.quiet()
    this.token = ''
    this.empty()
    if (this.state !== 'idle') this.set('idle', null)
  }

  /** The page is back in front, or the network is: do not wait for the next try. */
  wake(): void {
    if (this.retry === undefined) return
    clearTimeout(this.retry)
    this.retry = undefined
    this.dial()
  }

  /** Once a frame: tells the others where the player is, and moves everybody in `visitors`. */
  update(dt: number, me: Whereabouts): void {
    this.note(me)
    const now = this.now()
    if (this.state === 'in' && now - this.sentAt >= 1000 / PRESENCE.sendHz - 2) this.report(me, now)
    if (Number.isNaN(this.offset)) return
    const at = now - this.offset
    for (let i = 0; i < this.visitors.length; i++) {
      const v = this.visitors[i]
      this.tracks.get(v.id)!.track.show(at, dt, v)
    }
  }

  private note(p: Whereabouts): void {
    this.me.x = p.x
    this.me.z = p.z
    this.me.yaw = p.yaw
  }

  private report(p: Whereabouts, now: number): void {
    const s = this.sent
    const going = p.speed > 0.05
    // (standing still is said once; turning on the spot is said too)
    if (!going && !s.going && Math.hypot(p.x - s.x, p.z - s.z) < 0.02 && Math.abs(p.yaw - s.yaw) < 0.02) return
    this.sentAt = now
    s.x = p.x
    s.z = p.z
    s.yaw = p.yaw
    s.going = going
    this.say({ t: 'at', c: Math.round(now), x: roundTo(p.x, 100), z: roundTo(p.z, 100), yaw: roundTo(p.yaw, 1000), m: going })
  }

  // ---- the connection -------------------------------------------------------------------------------------------

  private dial(): void {
    this.hang()
    const o = this.o
    const url = `${o.server}/parties/base/${o.base}`
    let ws: Socket
    try {
      ws = (o.socket ?? ((u) => new WebSocket(u) as unknown as Socket))(url)
    } catch {
      return this.fail('offline')
    }
    this.ws = ws
    this.heard = this.pinged = this.now()
    ws.onopen = () => {
      const { x, z, yaw } = this.me
      this.say({ t: 'hello', v: PRESENCE_PROTOCOL, name: o.name, f: o.faction, look: o.look ?? { skin: 'own', hair: 'own', accent: 'own' }, token: this.token, key: o.key ?? '', x, z, yaw })
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.heard = this.now()
      let m: unknown
      try {
        m = JSON.parse(String(e.data))
      } catch {
        return
      }
      if (typeof m === 'object' && m !== null) this.got(m as PresenceServerMsg)
    }
    ws.onclose = (e) => {
      if (this.ws === ws) this.dropped(e.code)
    }
    ws.onerror = () => {} // (its close event follows)
  }

  private got(m: PresenceServerMsg): void {
    switch (m.t) {
      case 'welcome':
        this.id = m.id
        this.token = m.token
        this.capacity = m.cap
        this.tries = 0
        this.offset = this.now() - m.ms
        this.sentAt = -Infinity
        this.sent.x = NaN // (say where we are, whatever the room thinks)
        for (const v of [...this.visitors]) if (!m.who.some((w) => w.id === v.id)) this.gone(v.id)
        for (const w of m.who) this.meet(w, m.ms)
        this.set('in', null)
        break
      case 'join':
        this.meet(m.who, this.now() - this.offset)
        break
      case 'gone':
        this.gone(m.id)
        break
      case 'snap': {
        const now = this.now()
        const d = now - m.ms
        if (!(d >= this.offset)) this.offset = d
        else this.offset += (d - this.offset) * 0.01
        for (const [id, at, x, z, yaw, going] of m.p) if (id !== this.id) this.tracks.get(id)?.track.push(at, x, z, yaw, going === 1, now - this.offset)
        break
      }
      case 'refused':
        this.fail(m.why)
        break
      case 'pong':
    }
  }

  private meet(w: PresenceWho, ms: number): void {
    let t = this.tracks.get(w.id)
    const isNew = !t
    if (!t) {
      const visitor: Visitor = { id: w.id, name: w.name, faction: w.f, look: w.look, host: w.host, x: w.x, z: w.z, yaw: w.yaw, speed: 0, turnRate: 0 }
      t = { visitor, track: new Track() }
      this.tracks.set(w.id, t)
      this.visitors.push(visitor)
    }
    // (one who was here before the line dropped walks on to where they are now; a new one is put down, a moment ago, so
    // that a step already on its way still counts)
    if (isNew) t.track.reset(ms - 1000, w.x, w.z, w.yaw, t.visitor)
    else t.track.push(ms, w.x, w.z, w.yaw, false, ms)
    if (isNew) this.o.onJoin?.(t.visitor)
  }

  private gone(id: number): void {
    const t = this.tracks.get(id)
    if (!t) return
    this.tracks.delete(id)
    this.visitors.splice(this.visitors.indexOf(t.visitor), 1)
    this.o.onLeave?.(t.visitor)
  }

  private empty(): void {
    while (this.visitors.length) this.gone(this.visitors[this.visitors.length - 1].id)
  }

  private beat(): void {
    const now = this.now()
    if (!this.ws) return
    if (now - this.heard > BACK.silent) return this.dropped(0)
    if (now - this.pinged < PRESENCE.ping * 1000 - 50) return
    this.pinged = now
    this.say({ t: 'ping', c: now })
  }

  private dropped(code: number): void {
    this.hang()
    if (code === CLOSE.replaced) return this.fail('replaced')
    const now = this.now()
    if (this.state === 'in') {
      this.since = now
      this.set('reconnecting', null)
    }
    if (now - this.since > (this.token ? BACK.again : BACK.first) * 1000) return this.fail('offline')
    const wait = BACK.waits[Math.min(this.tries++, BACK.waits.length - 1)]
    clearTimeout(this.retry)
    this.retry = setTimeout(() => {
      this.retry = undefined
      this.dial()
    }, wait)
  }

  /** Let go of the connection without hearing from it again. */
  private hang(): void {
    const ws = this.ws
    if (!ws) return
    this.ws = null
    ws.onopen = ws.onmessage = ws.onclose = null
    try {
      ws.close(1000)
    } catch {
      /* it never opened */
    }
  }

  private quiet(): void {
    this.hang()
    clearInterval(this.timer)
    clearTimeout(this.retry)
    this.timer = this.retry = undefined
    this.tries = 0
  }

  private fail(why: PresenceTrouble): void {
    this.quiet()
    this.token = ''
    this.empty()
    this.set('failed', why)
  }

  private set(s: PresenceState, trouble: PresenceTrouble | null): void {
    this.state = s
    this.trouble = trouble
    this.o.onChange?.()
  }

  private say(m: PresenceClientMsg): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m))
  }
}
