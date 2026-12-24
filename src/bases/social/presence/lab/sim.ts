// A base full of people without a network: walkers that run about on the real rules, each with a `PresenceClient` of
// its own, over connections with latency and jitter to a real `PresenceHub`. For the test and the lab page.
import type { Clock, Peer } from '../../../../../server/link.ts'
import type { Socket } from '../../../../net/client.ts'
import { FACTION_IDS, makeRng, type Rng } from '../../../core/index.ts'
import { WALKER, makeWalkerState, noInput, stepWalker, type WalkerState } from '../../../walker/index.ts'
import { PresenceClient, type PresenceClientOptions } from '../client.ts'
import { PresenceHub, type PresenceHubOptions } from '../room.ts'

interface Job { at: number; n: number; fn: () => void }

/** Time that goes on when it is told to. */
export class SimClock implements Clock {
  t = 5000
  private n = 0
  private jobs: Job[] = []
  now(): number {
    return this.t
  }
  after(ms: number, fn: () => void): void {
    this.jobs.push({ at: this.t + ms, n: this.n++, fn })
  }
  every(ms: number, fn: () => void): () => void {
    let on = true
    const again = (): void => this.after(ms, () => {
      if (!on) return
      fn()
      if (on) again()
    })
    again()
    return () => void (on = false)
  }
  run(ms: number): void {
    const end = this.t + ms
    for (;;) {
      let next: Job | null = null
      for (const j of this.jobs) if (j.at <= end && (!next || j.at < next.at || (j.at === next.at && j.n < next.n))) next = j
      if (!next) break
      this.jobs.splice(this.jobs.indexOf(next), 1)
      this.t = Math.max(this.t, next.at)
      next.fn()
    }
    this.t = end
  }
}

export interface Line {
  /** one way (ms), and how much more it may take each time */
  latency: number
  jitter: number
}

/** A socket straight into the hub; what is sent arrives late, but in order. */
export class SimSocket implements Socket {
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: ((e: { code: number }) => void) | null = null
  onerror: (() => void) | null = null
  /** characters the page has been sent */
  received = 0
  private readonly net: SimNet
  private readonly room: ReturnType<PresenceHub['room']>
  private readonly peer: Peer
  private up = 0
  private down = 0

  constructor(net: SimNet, url: string) {
    this.net = net
    this.room = net.hub.room(url.split('/').pop() ?? '')
    this.peer = {
      send: (text) => this.later('down', () => {
        this.received += text.length
        this.onmessage?.({ data: text })
      }),
      close: (code) => this.later('down', () => this.end(code)),
    }
    this.later('up', () => {
      if (this.readyState !== 0) return
      if (!this.room || net.down) return this.end(1006)
      this.readyState = 1
      this.room.open(this.peer)
      this.onopen?.()
    })
  }
  private later(way: 'up' | 'down', fn: () => void): void {
    const { clock, line, rng } = this.net
    const at = Math.max(this[way], clock.now() + line.latency + line.jitter * rng() ** 3)
    this[way] = at
    clock.after(at - clock.now(), fn)
  }
  send(text: string): void {
    this.later('up', () => this.room?.message(this.peer, text))
  }
  close(): void {
    if (this.readyState === 3) return
    this.readyState = 3
    this.later('up', () => this.room?.closed(this.peer))
  }
  /** The line is cut: both ends hear of it. */
  end(code: number): void {
    if (this.readyState === 3) return
    this.readyState = 3
    this.room?.closed(this.peer)
    this.onclose?.({ code })
  }
}

export class SimNet {
  readonly clock = new SimClock()
  readonly sockets: SimSocket[] = []
  readonly rng: Rng
  readonly hub: PresenceHub
  line: Line
  /** no new connection gets through */
  down = false
  constructor(seed: number, line: Line, hub: Partial<PresenceHubOptions> = {}) {
    this.rng = makeRng(seed)
    this.line = line
    this.hub = new PresenceHub({ clock: this.clock, rand: (n) => Math.floor(this.rng() * n), ...hub })
  }
  /** `skew`: how far this page's clock is off (ms). */
  client(o: Partial<PresenceClientOptions> = {}, skew = 0): PresenceClient {
    return new PresenceClient({
      server: 'sim:', base: 'HOME', name: 'Guest', faction: 'stone', now: () => this.clock.now() + skew,
      socket: (url) => {
        const s = new SimSocket(this, url)
        this.sockets.push(s)
        return s
      },
      ...o,
    })
  }
}

const NAMES = ['Homura', 'Mizuki', 'Iwao', 'Hayate', 'Ren', 'Aoi', 'Kaede', 'Sora', 'Tomoe']

/** Somebody who strolls, runs, stops to look and turns round, for ever. */
export class Wanderer {
  readonly walker: WalkerState
  readonly client: PresenceClient
  private readonly input = noInput()
  private readonly rng: Rng
  private left = 0
  private yaw = 0
  private readonly round: number

  constructor(net: SimNet, i: number, o: Partial<PresenceClientOptions> = {}, round = 9) {
    this.rng = makeRng(100 + i)
    this.round = round
    const a = i * 2.4
    this.walker = makeWalkerState(Math.sin(a) * round * 0.6, Math.cos(a) * round * 0.6, a)
    this.client = net.client({ name: NAMES[i % NAMES.length], faction: FACTION_IDS[i % 4], ...o }, i * 1234.5)
    this.client.enter(this.walker)
  }
  update(dt: number): void {
    const w = this.walker
    this.left -= dt
    if (this.left <= 0) {
      this.left = 0.8 + this.rng() * 2.5
      const stop = this.rng() < 0.3
      this.input.moveY = stop ? 0 : 0.35 + this.rng() * 0.65
      this.input.sprint = !stop && this.rng() < 0.25
      this.yaw += (this.rng() - 0.5) * 3
    }
    if (Math.hypot(w.x, w.z) > this.round) this.yaw = Math.atan2(-w.x, -w.z)
    stepWalker(w, this.input, this.yaw, [], dt)
    this.client.update(dt, w)
  }
}
export const TOP_SPEED = WALKER.speed * WALKER.sprint
