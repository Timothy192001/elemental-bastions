// The page's side of the social hub: one connection, kept up as long as it is wanted. No DOM, so the tests use it as it
// is. It holds what the hub said last (who is here, the trade on the table); stage5.ts decides what to make of it.
import type { Socket } from '../../../net/client.ts'
import { CLOSE } from '../../../net/protocol.ts'
import type { FactionId } from '../../core/index.ts'
import type { FriendNews } from '../../social/safety/index.ts'
import type { TradeAction, TradeLink, TradeView } from '../../social/trading/index.ts'
import type { BaseSnapshot, VisitSource } from '../../social/visits/index.ts'
import { publicId } from './identity.ts'
import { SOCIAL, SOCIAL_PROTOCOL, type NoTrade, type OpenBase, type OutReason, type Receipt, type SocialClientMsg, type SocialServerMsg, type SocialVisitor } from './protocol.ts'

export type SocialState = 'off' | 'joining' | 'on' | 'failed'
export type SocialTrouble = 'offline' | 'replaced' | 'version' | 'busy'

export const SOCIAL_TROUBLE: Readonly<Record<SocialTrouble, string>> = {
  offline: 'Other players cannot be reached right now.',
  replaced: 'You are visiting in another window.',
  version: 'There is a new version of the game. Reload the page to meet other players.',
  busy: 'The server is full. Try again in a moment.',
}

export interface SocialClientOptions {
  server: string
  secret: string
  /** asked at every (re)connection */
  who: () => { name: string; faction: FactionId; level: number }
  blocked: () => readonly string[]
  /** my own base while it stands open, else null */
  mine: () => BaseSnapshot | null
  socket?: (url: string) => Socket
  /** `state`, `trouble`, `bases` or `here` changed */
  onChange?: () => void
  onOut?: (why: OutReason) => void
  onFriend?: (from: { id: string; name: string }, news: FriendNews) => void
  onAsk?: (from: SocialVisitor) => void
  onNoTrade?: (from: string, why: NoTrade) => void
  /** a trade has begun */
  onTrade?: (link: TradeLink) => void
  /** trades that went through: put them down, and return the ids of those that are safely kept */
  onOwed?: (trades: readonly Receipt[]) => string[]
}

/** Waits before the tries to come back (ms), the last again and again; a first try is given up after `first` ms. */
const BACK = { waits: [300, 1000, 2500, 5000, 10_000], first: 8000, refused: 2000, tries: 5 }

export class SocialClient {
  state: SocialState = 'off'
  trouble: SocialTrouble | null = null
  /** other players' open bases, as the hub last listed them; null: not asked yet */
  bases: readonly OpenBase[] | null = null
  /** everybody else in my base of the moment */
  here: readonly SocialVisitor[] = []
  readonly id: string
  private readonly o: SocialClientOptions
  private ws: Socket | null = null
  private at: string | null = null
  /** the hub has let us into `at` */
  private inside = false
  /** we were in before, so a "closed" may only mean that the owner is on the way back as well */
  private tries = 0
  private pid = 0
  private view: TradeView | null = null
  private readonly viewed = new Set<() => void>()
  private readonly arena = new Set<(from: string, msg: unknown) => void>()
  private readonly loads = new Map<number, (base: BaseSnapshot | null) => void>()
  private loadNo = 0
  private round = 0
  private since = 0
  private wasOn = false
  private heard = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private retry: ReturnType<typeof setTimeout> | undefined
  private again: ReturnType<typeof setTimeout> | undefined

  constructor(o: SocialClientOptions) {
    this.o = o
    this.id = publicId(o.secret)
  }

  connect(): void {
    if (this.state === 'joining' || this.state === 'on') return
    this.trouble = null
    this.wasOn = false
    this.round = 0
    this.since = Date.now()
    this.timer = setInterval(() => this.beat(), SOCIAL.ping * 1000)
    this.set('joining')
    this.dial()
  }

  close(): void {
    this.quiet()
    this.at = null
    this.set('off')
  }

  list(): void {
    this.say({ t: 'list' })
  }
  /** My open base changed (or opened, or shut). */
  publish(): void {
    this.say({ t: 'open', base: this.o.mine() })
  }
  block(ids: readonly string[], on: boolean): void {
    for (let i = 0; i < ids.length; i += SOCIAL.blocks) this.say({ t: 'blocks', on, ids: ids.slice(i, i + SOCIAL.blocks) })
  }

  /** For `createVisits`: fails while there is no connection. */
  readonly source: VisitSource = {
    load: (id, signal) =>
      new Promise((done, no) => {
        if (this.state !== 'on') return no(new Error('offline'))
        const n = ++this.loadNo
        this.loads.set(n, done)
        signal.addEventListener('abort', () => this.loads.delete(n))
        this.say({ t: 'load', n, id })
      }),
  }

  enter(base: string): void {
    this.leave()
    this.at = base
    this.say({ t: 'enter', id: base })
  }
  leave(): void {
    clearTimeout(this.again)
    if (this.at) this.say({ t: 'out' })
    this.at = null
    this.inside = false
    this.tries = this.pid = 0
    this.here = []
    this.tableGone()
  }
  /** My number in the base's presence room (it is a new one after a long absence). */
  known(pid: number): void {
    if (pid === this.pid) return
    this.pid = pid
    if (this.inside) this.say({ t: 'pid', pid })
  }

  friend(to: string, news: FriendNews): void {
    this.say({ t: 'friend', to, news })
  }

  arenaSend(to: string | null, msg: unknown): void {
    this.say({ t: 'arena', to, msg })
  }
  arenaListen(got: (from: string, msg: unknown) => void): () => void {
    this.arena.add(got)
    return () => void this.arena.delete(got)
  }

  // ---- trades --------------------------------------------------------------------------------------------------

  ask(to: string, looks: readonly string[]): void {
    this.say({ t: 'ask', to, looks: looks.slice(0, SOCIAL.looks) })
  }
  agree(to: string, looks: readonly string[]): void {
    this.say({ t: 'yes', to, looks: looks.slice(0, SOCIAL.looks) })
  }
  decline(to: string): void {
    this.say({ t: 'no', to })
  }

  private trade(id: string): TradeLink {
    return {
      view: () => (this.view?.id === id ? this.view : null),
      send: (action: TradeAction) => {
        this.say({ t: 'act', id, action })
        return null
      },
      onChange: (f) => {
        this.viewed.add(f)
        return () => void this.viewed.delete(f)
      },
    }
  }

  /** The connection is gone, or we are out of the base: an open trade is off (the hub has given everything back). */
  private tableGone(): void {
    if (!this.view || this.view.end !== null) return
    this.view = { ...this.view, phase: 'cancelled', end: 'left', endedByMe: true, confirmIn: 0 }
    for (const f of [...this.viewed]) f()
  }

  // ---- the connection ------------------------------------------------------------------------------------------

  private dial(): void {
    this.hang()
    let ws: Socket
    try {
      ws = (this.o.socket ?? ((u) => new WebSocket(u) as unknown as Socket))(`${this.o.server}/parties/social/all`)
    } catch {
      return this.fail('offline')
    }
    this.ws = ws
    this.heard = Date.now()
    ws.onopen = () => {
      const { name, faction, level } = this.o.who()
      this.say({ t: 'hello', v: SOCIAL_PROTOCOL, key: this.o.secret, name, f: faction, level })
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.heard = Date.now()
      try {
        this.got(JSON.parse(String(e.data)) as SocialServerMsg)
      } catch (err) {
        console.warn('social', err)
      }
    }
    ws.onclose = (e) => {
      if (this.ws === ws) this.dropped(e.code)
    }
    ws.onerror = () => {} // (its close event follows)
  }

  private got(m: SocialServerMsg): void {
    switch (m.t) {
      case 'welcome':
        this.wasOn = true
        this.round = 0
        this.trouble = null
        this.block(this.o.blocked(), true)
        if (this.o.mine()) this.publish()
        if (this.at) this.say({ t: 'enter', id: this.at })
        this.set('on')
        return
      case 'refused':
        return this.fail(m.why === 'bad' ? 'version' : m.why)
      case 'list':
        this.bases = m.bases
        return this.o.onChange?.()
      case 'base':
        this.loads.get(m.n)?.(m.base)
        return void this.loads.delete(m.n)
      case 'here': {
        if (m.id !== this.at) return
        const first = !this.inside
        this.inside = true
        this.tries = BACK.tries
        this.here = m.who
        if (first && this.pid) this.say({ t: 'pid', pid: this.pid })
        return this.o.onChange?.()
      }
      case 'out': {
        const { at } = this
        if (!at) return
        // (after a lost connection the owner may need a moment longer than we do)
        if (!this.inside && this.tries > 0 && m.why === 'closed') {
          this.tries--
          this.again = setTimeout(() => this.at === at && this.say({ t: 'enter', id: at }), BACK.refused)
          return
        }
        this.leave()
        this.o.onChange?.()
        return this.o.onOut?.(m.why)
      }
      case 'friend': return this.o.onFriend?.(m.from, m.news)
      case 'arena':
        for (const f of [...this.arena]) f(m.from, m.msg)
        return
      case 'ask': {
        const from = this.here.find((v) => v.id === m.from)
        if (from) this.o.onAsk?.(from)
        return
      }
      case 'no': return this.o.onNoTrade?.(m.from, m.why)
      case 'trade': {
        const isNew = this.view?.id !== m.view.id
        this.view = m.view
        if (isNew && m.view.end === null) this.o.onTrade?.(this.trade(m.view.id))
        for (const f of [...this.viewed]) f()
        return
      }
      case 'owed': {
        const ids = this.o.onOwed?.(m.trades) ?? []
        if (ids.length) this.say({ t: 'ack', ids })
      }
    }
  }

  private beat(): void {
    if (!this.ws) return
    if (Date.now() - this.heard > SOCIAL.silent * 1000) return this.dropped(0)
    this.say({ t: 'ping' })
  }

  private dropped(code: number): void {
    this.hang()
    this.inside = false
    this.here = []
    this.bases = null
    this.tableGone()
    if (code === CLOSE.replaced) return this.fail('replaced')
    if (!this.wasOn && Date.now() - this.since > BACK.first) return this.fail('offline')
    this.set('joining')
    this.retry = setTimeout(() => this.dial(), BACK.waits[Math.min(this.round++, BACK.waits.length - 1)])
  }

  private hang(): void {
    const ws = this.ws
    this.ws = null
    // (nobody will answer these any more)
    for (const done of this.loads.values()) done(null)
    this.loads.clear()
    if (!ws) return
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
    clearTimeout(this.again)
    this.inside = false
    this.here = []
    this.bases = null
    this.tableGone()
  }

  private fail(why: SocialTrouble): void {
    this.quiet()
    this.trouble = why
    this.set('failed')
  }

  private set(s: SocialState): void {
    this.state = s
    this.o.onChange?.()
  }

  private say(m: SocialClientMsg): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m))
  }
}
