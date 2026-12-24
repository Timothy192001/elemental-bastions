// The server's side of a visit: who is in which base, whose base stands open, and everything players say to each other
// there (friend news, arena messages, trades). Like the other rooms it knows nothing of sockets: whoever runs it hands
// it `Peer`s and a clock. Everything is in memory.
//
// Nobody can speak as somebody else: an id is proven by its secret (identity.ts), and `from` is always written here.
// Two players of whom one blocked the other are not in the same base for each other, whatever their pages do.
import { shut, tell, type Clock, type Peer } from '../../../../server/link.ts'
import { CLOSE, makeCode } from '../../../net/protocol.ts'
import { PRESENCE } from '../../social/presence/index.ts'
import { pairMayMeet, safeName } from '../../social/safety/index.ts'
import { createTradeDesk, type TradeDesk } from '../../social/trading/index.ts'
import type { BaseSnapshot } from '../../social/visits/index.ts'
import { publicId } from './identity.ts'
import { SOCIAL, SOCIAL_PROTOCOL, parseSocial, type NoTrade, type OutReason, type Receipt, type SocialClientMsg, type SocialPlayer, type SocialServerMsg, type SocialVisitor } from './protocol.ts'

interface Member extends SocialPlayer {
  peer: Peer
  blocked: Set<string>
  /** the base they are in, and their number in its presence room */
  at: string | null
  pid: number
  open: BaseSnapshot | null
}
interface Conn {
  who: Member | null
  since: number
  heard: number
  left: number
  leftAt: number
}
interface Deal {
  id: string
  /** the two players */
  of: readonly [string, string]
  desk: TradeDesk
}

export interface SocialHubOptions {
  clock: Clock
  /** a whole number below n that nobody can guess */
  rand: (n: number) => number
  /** players at a time */
  most?: number
}

export class SocialHub {
  private readonly o: SocialHubOptions
  private readonly conns = new Map<Peer, Conn>()
  private readonly members = new Map<string, Member>()
  /** by the player who asked: whom, with what, when */
  private readonly asks = new Map<string, { to: string; looks: string[]; at: number }>()
  private readonly deals = new Map<string, Deal>()
  private readonly dealing = new Map<string, Deal>()
  private readonly owed = new Map<string, Receipt[]>()
  private readonly mail = new Map<string, Map<string, SocialServerMsg & { t: 'friend' }>>()
  private stop: (() => void) | null = null

  constructor(o: SocialHubOptions) {
    this.o = o
  }

  get players(): number {
    return this.members.size
  }

  open(peer: Peer): void {
    const now = this.o.clock.now()
    if (this.conns.size >= (this.o.most ?? 1000)) {
      this.say(peer, { t: 'refused', why: 'busy' })
      return shut(peer, CLOSE.refused, 'busy')
    }
    this.conns.set(peer, { who: null, since: now, heard: now, left: SOCIAL.burst, leftAt: now })
    this.stop ??= this.o.clock.every(1000, () => this.tick())
  }

  message(peer: Peer, raw: unknown): void {
    const c = this.conns.get(peer)
    if (!c) return
    const now = this.o.clock.now()
    c.heard = now
    c.left = Math.min(SOCIAL.burst, c.left + ((now - c.leftAt) / 1000) * SOCIAL.rate)
    c.leftAt = now
    if (--c.left < 0) return this.drop(peer, CLOSE.flood, 'flood')
    const m = parseSocial(raw)
    if (!m) {
      if (!c.who) this.refuse(peer, 'bad')
      return
    }
    if (m.t === 'ping') return this.say(peer, { t: 'pong' })
    if (m.t === 'hello') {
      if (!c.who) this.hello(peer, c, m)
    } else if (c.who) this.heard(c.who, m)
  }

  closed(peer: Peer): void {
    const c = this.conns.get(peer)
    if (!c) return
    this.conns.delete(peer)
    if (c.who) this.gone(c.who)
    if (!this.conns.size) {
      this.stop?.()
      this.stop = null
    }
  }

  /** Everybody out (the server stops). */
  finish(): void {
    for (const p of [...this.conns.keys()]) this.drop(p, CLOSE.bye, 'bye')
  }

  // ---- coming and going -----------------------------------------------------------------------------------------

  private hello(peer: Peer, c: Conn, m: SocialClientMsg & { t: 'hello' }): void {
    if (m.v !== SOCIAL_PROTOCOL) return this.refuse(peer, 'version')
    const id = publicId(m.key)
    const old = this.members.get(id)
    if (old) this.drop(old.peer, CLOSE.replaced, 'replaced')
    c.who = { id, name: safeName(m.name), f: m.f, level: m.level, peer, blocked: new Set(), at: null, pid: 0, open: null }
    this.members.set(id, c.who)
    this.say(peer, { t: 'welcome', id })
    const owed = this.owed.get(id)
    if (owed) this.say(peer, { t: 'owed', trades: owed })
    const mail = this.mail.get(id)
    this.mail.delete(id)
    for (const news of mail?.values() ?? []) this.say(peer, news)
  }

  private gone(who: Member): void {
    if (this.members.get(who.id) !== who) return
    this.leave(who)
    this.members.delete(who.id)
  }

  /** Out of the base they are in, and out of what they had begun there. */
  private leave(who: Member): void {
    const { at } = who
    if (!at) return
    this.asks.delete(who.id)
    // (whoever asked them hears that they are gone)
    for (const [from, a] of this.asks) if (a.to === who.id) this.noTrade(from, who.id, 'gone')
    this.dealing.get(who.id)?.desk.leave(who.id)
    who.at = null
    who.pid = 0
    this.tellBase(at)
  }

  private put(who: Member, why: OutReason): void {
    this.leave(who)
    this.say(who.peer, { t: 'out', why })
  }

  private inside(base: string): Member[] {
    return [...this.members.values()].filter((m) => m.at === base)
  }

  /** Everybody in a base hears who is there, each without those they may not meet. */
  private tellBase(base: string): void {
    const all = this.inside(base)
    for (const m of all) {
      const who = all.filter((x) => x !== m && mayMeet(m, x)).map((x): SocialVisitor => ({ id: x.id, name: x.name, f: x.f, level: x.level, pid: x.pid, host: x.id === base }))
      this.say(m.peer, { t: 'here', id: base, who })
    }
  }

  private enter(who: Member, base: string): void {
    if (who.at === base) return
    if (who.at) this.leave(who)
    if (base !== who.id) {
      const owner = this.members.get(base)
      if (!owner?.open || !mayMeet(who, owner)) return this.say(who.peer, { t: 'out', why: 'closed' })
      if (owner.open.underSiege) return this.say(who.peer, { t: 'out', why: 'siege' })
      if (this.inside(base).filter((m) => m.id !== base).length >= PRESENCE.visitors) return this.say(who.peer, { t: 'out', why: 'full' })
    }
    who.at = base
    this.tellBase(base)
  }

  /** In the same base, and neither blocked the other. */
  private near(who: Member, id: string): Member | null {
    const m = this.members.get(id)
    return m && who.at && m.at === who.at && mayMeet(who, m) ? m : null
  }

  // ---- what they say --------------------------------------------------------------------------------------------

  private heard(who: Member, m: SocialClientMsg): void {
    switch (m.t) {
      case 'blocks': return this.block(who, m.on, m.ids)
      case 'open': return this.openBase(who, m.base)
      case 'list': {
        const bases = [...this.members.values()]
          .filter((x) => x.open && x !== who && mayMeet(who, x))
          .slice(0, SOCIAL.list)
          .map((x) => ({ base: x.open!, n: this.inside(x.id).filter((v) => v !== x).length }))
        return this.say(who.peer, { t: 'list', bases })
      }
      case 'load': {
        const owner = this.members.get(m.id)
        return this.say(who.peer, { t: 'base', n: m.n, base: owner && (owner === who || mayMeet(who, owner)) ? owner.open : null })
      }
      case 'enter': return this.enter(who, m.id)
      case 'out': return this.leave(who)
      case 'pid':
        // (one number, one player: whoever says it first)
        if (!who.at || who.pid === m.pid || this.inside(who.at).some((x) => x !== who && x.pid === m.pid)) return
        who.pid = m.pid
        return this.tellBase(who.at)
      case 'friend': return this.friend(who, m.to, m.news)
      case 'arena': {
        if (!who.at) return
        const to = m.to === null ? this.inside(who.at).filter((x) => x !== who && mayMeet(who, x)) : [this.near(who, m.to)]
        for (const x of to) if (x) this.say(x.peer, { t: 'arena', from: who.id, msg: m.msg })
        return
      }
      case 'ask': {
        const to = this.near(who, m.to)
        if (!to) return this.noTrade(who.id, m.to, 'gone')
        if (this.dealing.has(who.id) || this.dealing.has(to.id) || this.owed.has(who.id)) return this.noTrade(who.id, to.id, 'busy')
        const was = this.asks.get(who.id)
        if (was && was.to !== to.id) this.takeBack(who.id)
        this.asks.set(who.id, { to: to.id, looks: m.looks, at: this.o.clock.now() })
        return this.say(to.peer, { t: 'ask', from: who.id })
      }
      case 'yes': return this.agree(who, m.to, m.looks)
      case 'no':
        if (this.asks.get(who.id)?.to === m.to) return this.takeBack(who.id)
        if (this.asks.get(m.to)?.to === who.id) this.noTrade(m.to, who.id, 'no')
        return
      case 'act': {
        const deal = this.dealing.get(who.id)
        if (deal?.id === m.id && deal.desk.act(m.id, who.id, m.action)) this.show(deal, who.id) // (a no: how it really stands)
        return
      }
      case 'ack': {
        const left = (this.owed.get(who.id) ?? []).filter((r) => !m.ids.includes(r.id))
        if (left.length) this.owed.set(who.id, left)
        else this.owed.delete(who.id)
        return
      }
    }
  }

  private block(who: Member, on: boolean, ids: readonly string[]): void {
    for (const id of ids) {
      if (!on) who.blocked.delete(id)
      else if (who.blocked.size < SOCIAL.mostBlocks && id !== who.id) who.blocked.add(id)
    }
    if (on) {
      for (const id of ids) {
        this.mail.get(who.id)?.delete(id)
        const deal = this.dealing.get(who.id)
        if (deal?.of.includes(id)) deal.desk.leave(who.id)
        if (this.asks.get(id)?.to === who.id) this.noTrade(id, who.id, 'gone')
        if (this.asks.get(who.id)?.to === id) this.takeBack(who.id)
        // nobody stays in the base of somebody who blocked them, or whom they blocked
        const x = this.members.get(id)
        if (x?.at === who.id) this.put(x, 'closed')
        if (who.at === id) this.put(who, 'closed')
      }
    }
    if (who.at) this.tellBase(who.at)
  }

  private openBase(who: Member, base: BaseSnapshot | null): void {
    // (it is theirs whatever it says, and carries the name they came with)
    who.open = base && { ...base, id: who.id, owner: who.name }
    if (base && !base.underSiege) return
    for (const m of this.inside(who.id)) if (m !== who) this.put(m, base ? 'siege' : 'closed')
  }

  private friend(who: Member, to: string, news: 'request' | 'accept' | 'remove'): void {
    if (to === who.id) return
    const msg = { t: 'friend', from: { id: who.id, name: who.name }, news } as const
    const x = this.members.get(to)
    // (a goodbye goes through: that is what a block looks like from the other side)
    if (x) return void ((news === 'remove' || mayMeet(who, x)) && this.say(x.peer, msg))
    let box = this.mail.get(to)
    if (!box) {
      if (this.mail.size >= SOCIAL.mailboxes) return
      this.mail.set(to, (box = new Map()))
    }
    if (box.has(who.id) || box.size < SOCIAL.mail) box.set(who.id, msg)
  }

  // ---- trades --------------------------------------------------------------------------------------------------

  private noTrade(asker: string, from: string, why: NoTrade): void {
    if (this.asks.get(asker)?.to === from) this.asks.delete(asker)
    const m = this.members.get(asker)
    if (m) this.say(m.peer, { t: 'no', from, why })
  }

  /** The asker thinks better of it: whom they asked hears that it is off. */
  private takeBack(asker: string): void {
    const a = this.asks.get(asker)
    this.asks.delete(asker)
    const to = a && this.members.get(a.to)
    if (to) this.say(to.peer, { t: 'no', from: asker, why: 'late' })
  }

  private agree(who: Member, asker: string, looks: string[]): void {
    const a = this.asks.get(asker)
    const x = a?.to === who.id ? this.near(who, asker) : null
    if (!a || !x) return this.say(who.peer, { t: 'no', from: asker, why: 'late' })
    this.asks.delete(asker)
    if ([asker, who.id].some((id) => this.dealing.has(id) || this.owed.has(id))) {
      this.noTrade(asker, who.id, 'busy')
      return this.say(who.peer, { t: 'no', from: asker, why: 'busy' })
    }
    // (whatever else either had asked for falls away with it)
    if (this.asks.has(who.id)) this.takeBack(who.id)
    // a desk for these two alone: when they are done, nothing of it is left but the receipts
    const desk = createTradeDesk({ now: () => this.o.clock.now() })
    const deal: Deal = { id: makeCode(this.o.rand, 12), of: [x.id, who.id], desk }
    const none = { gold: 0, essence: 0 }
    desk.enter(x.id, { looks: a.looks, resources: none })
    desk.enter(who.id, { looks, resources: none })
    if (desk.open(deal.id, x, who)) return
    this.deals.set(deal.id, deal)
    for (const id of deal.of) this.dealing.set(id, deal)
    desk.onChange(() => this.moved(deal))
    this.moved(deal)
  }

  private show(deal: Deal, id: string): void {
    const m = this.members.get(id)
    const view = deal.desk.link(deal.id, id).view()
    if (m && view) this.say(m.peer, { t: 'trade', view })
  }

  private moved(deal: Deal): void {
    const trade = deal.desk.ledger.trades[deal.id]
    const over = !trade || trade.end !== null
    if (over) {
      this.deals.delete(deal.id)
      for (const id of deal.of) if (this.dealing.get(id) === deal) this.dealing.delete(id)
    }
    if (trade?.end === 'done') {
      // written down for both before either is told
      trade.sides.forEach((s, i) => {
        const receipt = { id: deal.id, gave: [...s.offer.looks], got: [...trade.sides[1 - i].offer.looks] }
        this.owed.set(s.id, [...(this.owed.get(s.id) ?? []), receipt])
      })
    }
    for (const id of deal.of) {
      this.show(deal, id)
      const m = this.members.get(id)
      if (m && trade?.end === 'done') this.say(m.peer, { t: 'owed', trades: this.owed.get(id)! })
    }
  }

  // ---- time ----------------------------------------------------------------------------------------------------

  private tick(): void {
    const now = this.o.clock.now()
    for (const d of [...this.deals.values()]) d.desk.tick()
    for (const [from, a] of [...this.asks]) {
      if (now - a.at < SOCIAL.ask) continue
      this.takeBack(from)
      this.noTrade(from, a.to, 'late')
    }
    for (const [p, c] of [...this.conns]) {
      if (!c.who && now - c.since > SOCIAL.hello * 1000) this.drop(p, CLOSE.refused, 'hello')
      else if (now - c.heard > SOCIAL.silent * 1000) this.drop(p, CLOSE.silent, 'silent')
    }
  }

  private refuse(peer: Peer, why: 'version' | 'bad'): void {
    this.say(peer, { t: 'refused', why })
    this.drop(peer, CLOSE.refused, why)
  }
  private drop(peer: Peer, code: number, reason: string): void {
    this.closed(peer)
    shut(peer, code, reason)
  }
  private say(peer: Peer, m: SocialServerMsg): void {
    tell(peer, m)
  }
}

const mayMeet = (a: Member, b: Member): boolean =>
  !a.blocked.has(b.id) && !b.blocked.has(a.id) && pairMayMeet({ id: a.id, blocked: [] }, { id: b.id, blocked: [] })
