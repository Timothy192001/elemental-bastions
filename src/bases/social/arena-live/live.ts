// Live arena duels between the visitors of one hangout: challenge, accept, fight, watch, rematch. Pure: the channel
// between the pages, the clock and the duel itself are handed in.
//
// Every page keeps its own picture of every match from what is said on the channel; the challenger begins the games. A
// match is one to three duels side by side, each an ordinary online duel (src/net, server/) in a room of its own.
import { NET, makeCode, secureBelow, type NetRounds, type Seat } from '../../../net/protocol.ts'
import { SnapBuffer } from '../../../net/interpolate.ts'
import type { FactionId } from '../../core/index.ts'
import { SnapRelay, type StartDuel } from './duel-link.ts'
import { parseLive, perSide, readTeams, type LaneResult, type LiveMsg, type LiveSize, type Teams, type Winner } from './messages.ts'
import { newLedger, payLive, teamWinner, type LiveLedger, type LiveReward } from './rewards.ts'

export interface LivePlayer {
  id: string
  name: string
  faction: FactionId
  /** hero level, 1-50 */
  level?: number
}

/** How the pages in one hangout reach each other. Messages from one page to another arrive in order. */
export interface LiveChannel {
  readonly me: LivePlayer
  /** Everybody else who is here now. */
  others(): readonly LivePlayer[]
  /** To one of them, or to all (null). `msg` is plain JSON. */
  send(to: string | null, msg: LiveMsg): void
  /** `from` must be the sender's real id. Returns how to stop listening. */
  listen(got: (from: string, msg: unknown) => void): () => void
}

export const LIVE = {
  /** a challenge stands this long (ms) */
  ask: 45_000,
  /** after a "no" the same player's challenges are turned away for this long (ms) */
  peace: 15_000,
  /** a fighter who is not in the duel by then has not come (ms) */
  arrive: 30_000,
  /** one fighter's word is enough after this long without the other's (ms) */
  word: 5_000,
  /** no duel takes longer: 5 rounds and 2 more after draws, and the time players may be away (ms) */
  longest: (7 * 110 + 2 * NET.grace + 30) * 1000,
  /** others' finished matches stay on the list (ms) */
  shown: 30_000,
  watchers: 12,
} as const

export interface LiveMatch {
  id: string
  host: string
  size: LiveSize
  rounds: NetRounds
  teams: Teams
  /** everybody in it, as they were when it was asked */
  who: ReadonlyMap<string, LivePlayer>
  phase: 'asking' | 'playing' | 'over'
  /** which game: 1, and one more for every rematch */
  n: number
  yes: Set<string>
  /** want a rematch */
  again: Set<string>
  /** somebody is out: no rematch */
  broken: boolean
  lanes: (LaneResult | null)[]
  /** set when the game is over */
  winner: Winner | null
  since: number
  said: Map<string, { r: LaneResult | null; at: number }>[]
}

export interface LiveOptions {
  channel: LiveChannel
  startDuel: StartDuel
  /** Skill Points and the like: once for every game that was fought to its end. */
  onReward?: (r: LiveReward) => void
  /** Kept by the caller over a reload; without it the day's count starts anew with the page. */
  ledger?: { read(): LiveLedger; write(l: LiveLedger): void }
  /** False: the player is busy with something else, and challenges are turned away. */
  free?: () => boolean
  now?: () => number
  /** The local day, for the ledger. */
  day?: () => string
  newId?: () => string
}

export interface Watching {
  id: string
  lane: number
  picture: SnapBuffer
  full: number
}

const localDay = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export class ArenaLive {
  readonly matches = new Map<string, LiveMatch>()
  /** the match this player is in, or has asked for */
  mine: LiveMatch | null = null
  watching: Watching | null = null
  /** a line for the player about what just fell through */
  notice = ''
  reward: LiveReward | null = null
  /** something above changed */
  onchange: (() => void) | null = null
  private readonly o: LiveOptions
  private readonly now: () => number
  private readonly stopListening: () => void
  private ledger = newLedger()
  private duel: { close(): void } | null = null
  /** counts duels: what an old one still says is not about the new one */
  private bout = 0
  private inFight = false
  private hasFought = false
  private early: { id: string; n: number; code: string } | null = null
  private relay = new SnapRelay()
  private readonly watchers = new Set<string>()
  private readonly peace = new Map<string, number>()

  constructor(o: LiveOptions) {
    this.o = o
    this.now = o.now ?? (() => performance.now())
    this.stopListening = o.channel.listen((from, raw) => {
      const m = parseLive(raw)
      if (m && from !== this.me.id) this.heard(from, m)
    })
    o.channel.send(null, { t: 'hi' })
  }

  get me(): LivePlayer {
    return this.o.channel.me
  }
  /** in the ring now (not only on the way there) */
  get fighting(): boolean {
    return this.inFight
  }
  /** This player's own duel of the game that is on is over. */
  get wordGiven(): boolean {
    return !!this.mine && this.myWord(this.mine)
  }
  /** Challenges this player has not answered yet. */
  get asked(): LiveMatch[] {
    return [...this.matches.values()].filter((m) => m.phase === 'asking' && m !== this.mine && this.sideOf(m) !== null)
  }

  sideOf(m: LiveMatch, id = this.me.id): Seat | null {
    return m.teams[0].includes(id) ? 0 : m.teams[1].includes(id) ? 1 : null
  }
  laneOf(m: LiveMatch, id = this.me.id): number {
    return Math.max(m.teams[0].indexOf(id), m.teams[1].indexOf(id))
  }
  canRematch(m: LiveMatch): boolean {
    return m === this.mine && m.phase === 'over' && !m.broken
  }

  // ---- what the player does -------------------------------------------------------------------------------------

  /** `allies` and `foes`: visitors' ids. False when it cannot be asked like that. */
  challenge(size: LiveSize, rounds: NetRounds, allies: readonly string[], foes: readonly string[]): boolean {
    const teams = readTeams([[this.me.id, ...allies], [...foes]], size)
    const who = teams && this.known(teams)
    if (!teams || !who || this.mine) return false
    const m = this.add((this.o.newId ?? (() => makeCode(secureBelow, 12)))(), this.me.id, size, rounds, teams, who)
    m.yes.add(this.me.id)
    this.mine = m
    this.watchers.clear()
    this.fresh()
    this.tell(null, { t: 'ask', id: m.id, size, rounds, teams })
    this.changed()
    return true
  }

  accept(id: string): boolean {
    const m = this.matches.get(id)
    if (!m || this.mine || !this.asked.includes(m)) return false
    this.unwatch()
    this.mine = m
    this.watchers.clear()
    this.fresh()
    m.yes.add(this.me.id)
    this.tell(null, { t: 'yes', id })
    // (one fight at a time: whoever else asked gets their answer)
    for (const other of this.asked) this.refuse(other, true)
    this.changed()
    return true
  }

  decline(id: string): void {
    const m = this.asked.find((a) => a.id === id)
    if (!m) return
    this.peace.set(m.host, this.now() + LIVE.peace)
    this.refuse(m, false)
    this.changed()
  }

  /** Out of the match: takes the challenge back, gives the fight up, or goes after the end. */
  leave(): void {
    const m = this.mine
    if (!m) return
    // (first out, then the word on it: walking away is not paid)
    this.mine = null
    if (m.phase === 'playing' && !this.myWord(m)) this.report(m, { w: (1 - this.sideOf(m)!) as Seat, wins: [0, 0] })
    this.endDuel()
    this.tell(null, { t: 'off', id: m.id })
    m.broken = true
    if (m.phase === 'asking') this.matches.delete(m.id)
    this.changed()
  }

  rematch(): void {
    const m = this.mine
    if (!m || !this.canRematch(m) || m.again.has(this.me.id)) return
    m.again.add(this.me.id)
    this.tell(null, { t: 'again', id: m.id, n: m.n })
    this.begin(m)
    this.changed()
  }

  /** Watch one duel of a match that is on. Not while fighting oneself. */
  watch(id: string, lane: number): boolean {
    const m = this.matches.get(id)
    if (!m || m.phase !== 'playing' || !(lane in m.lanes) || m.lanes[lane]) return false
    if (this.mine?.phase === 'playing' && !this.myWord(this.mine)) return false
    this.unwatch()
    this.watching = { id, lane, picture: new SnapBuffer(), full: 1 }
    this.tell(m.teams[0][lane], { t: 'look', id, lane, on: true })
    this.changed()
    return true
  }

  unwatch(): void {
    const w = this.watching
    if (!w) return
    this.watching = null
    const m = this.matches.get(w.id)
    if (m) this.tell(m.teams[0][w.lane], { t: 'look', id: w.id, lane: w.lane, on: false })
    this.changed()
  }

  /** Call it twice a second or so: challenges run out, and nobody waits for ever for someone who is gone. */
  tick(): void {
    const now = this.now()
    const here = new Set(this.o.channel.others().map((p) => p.id)).add(this.me.id)
    for (const id of this.watchers) if (!here.has(id)) this.watchers.delete(id)
    for (const m of [...this.matches.values()]) {
      const age = now - m.since
      const gone = [...m.who.values()].find((p) => !here.has(p.id))
      if (m.phase === 'asking') {
        if (gone) this.drop(m, `${gone.name} has left.`)
        else if (age > LIVE.ask) this.drop(m, 'The challenge ran out.')
        continue
      }
      if (gone && !m.broken) {
        m.broken = true
        this.changed()
      }
      if (m.phase === 'over') {
        if (m !== this.mine && age > LIVE.shown) this.drop(m, '')
        continue
      }
      if (m === this.mine && !this.inFight && !this.myWord(m) && age > LIVE.arrive) {
        // (the other one is not in the ring: theirs is the duel lost, and nobody is paid for it)
        const side = this.sideOf(m)!
        this.report(m, { w: side, wins: [0, 0] })
        this.endDuel()
      }
      m.lanes.forEach((r, i) => {
        if (r) return
        const both = [m.teams[0][i], m.teams[1][i]]
        if (age > LIVE.longest || both.every((id) => !here.has(id))) this.settle(m, i, { w: 2, wins: [0, 0] })
        else this.weigh(m, i)
      })
    }
  }

  destroy(): void {
    this.unwatch()
    this.leave()
    for (const m of this.asked) this.refuse(m, true)
    this.stopListening()
    this.onchange = null
    this.matches.clear()
  }

  // ---- what the others say --------------------------------------------------------------------------------------

  private heard(from: string, msg: LiveMsg): void {
    if (msg.t === 'hi') {
      const m = [...this.matches.values()].find((x) => x.host === this.me.id && x.phase === 'playing')
      if (m) this.tell(from, { t: 'live', id: m.id, size: m.size, rounds: m.rounds, teams: m.teams, n: m.n, lanes: m.lanes })
      return
    }
    const m = this.matches.get(msg.id)
    if (msg.t === 'ask' || msg.t === 'live') {
      if (!m) this.news(from, msg)
      return
    }
    if (!m) return
    const inside = m.who.has(from)
    switch (msg.t) {
      case 'yes':
        if (!inside || m.phase !== 'asking') return
        m.yes.add(from)
        this.begin(m)
        break
      case 'no':
        if (!inside || m.phase !== 'asking') return
        if (m === this.mine && m.host === this.me.id) this.tell(null, { t: 'off', id: m.id })
        return this.drop(m, `${m.who.get(from)!.name} ${msg.busy ? 'is busy.' : 'declined.'}`)
      case 'off':
        if (!inside) return
        if (m.phase === 'asking') return this.drop(m, `${m.who.get(from)!.name} called it off.`)
        m.broken = true
        break
      case 'go':
        if (from !== m.host || m.phase === 'playing' || msg.n !== m.n + 1) return
        // (nobody is sent into a fight they did not agree to)
        if (this.mine === m ? !(m.phase === 'asking' ? m.yes : m.again).has(this.me.id) : this.sideOf(m) !== null) return
        this.play(m)
        break
      case 'open':
        if (m !== this.mine || from !== m.teams[0][this.laneOf(m)] || this.sideOf(m) !== 1) return
        this.early = { id: m.id, n: msg.n, code: msg.code }
        return this.join(m)
      case 'done':
        if (msg.n !== m.n || m.phase !== 'playing' || (from !== m.teams[0][msg.lane] && from !== m.teams[1][msg.lane])) return
        this.note(m, msg.lane, from, msg.r)
        break
      case 'again':
        if (!inside || msg.n !== m.n) return
        m.again.add(from)
        this.begin(m)
        break
      case 'look':
        if (m !== this.mine || !msg.on) this.watchers.delete(from)
        else if (this.sideOf(m) === 0 && this.laneOf(m) === msg.lane && this.watchers.size < LIVE.watchers) this.watchers.add(from)
        return
      case 'snap': {
        const w = this.watching
        if (!w || w.id !== m.id || w.lane !== msg.lane || msg.n !== m.n || from !== m.teams[0][msg.lane]) return
        w.full = msg.full
        w.picture.push(msg.s, this.now())
        return
      }
    }
    this.changed()
  }

  /** A match this page did not know of. */
  private news(from: string, msg: LiveMsg & { t: 'ask' | 'live' }): void {
    const who = this.known(msg.teams)
    const mine = msg.teams.some((t) => t.includes(this.me.id))
    if (from !== msg.teams[0][0]) return
    const theirs = [...this.matches.values()].filter((m) => m.host === from && m.phase !== 'over' && !m.broken)
    if (theirs.some((m) => m.phase === 'playing')) return
    // (one challenge at a time: a new one takes the place of what is left of the last)
    for (const m of theirs) this.drop(m, '')
    if (msg.t === 'live') {
      // (a page that was loaded again is not in its old fight any more)
      if (!who || mine) return
      const m = this.add(msg.id, from, msg.size, msg.rounds, msg.teams, who)
      m.phase = 'playing'
      m.n = msg.n
      m.lanes = [...msg.lanes]
      return this.changed()
    }
    if (mine && (!who || this.mine || this.o.free?.() === false || (this.peace.get(from) ?? 0) > this.now())) return this.tell(null, { t: 'no', id: msg.id, busy: true })
    if (!who) return
    this.add(msg.id, from, msg.size, msg.rounds, msg.teams, who)
    this.changed()
  }

  // ---- a match, start to end ------------------------------------------------------------------------------------

  private known(teams: Teams): Map<string, LivePlayer> | null {
    const here = new Map(this.o.channel.others().map((p) => [p.id, p]))
    here.set(this.me.id, this.me)
    const who = new Map<string, LivePlayer>()
    for (const id of teams.flat()) {
      const p = here.get(id)
      if (!p) return null
      who.set(id, { ...p })
    }
    return who
  }

  private add(id: string, host: string, size: LiveSize, rounds: NetRounds, teams: Teams, who: Map<string, LivePlayer>): LiveMatch {
    const m: LiveMatch = {
      id, host, size, rounds, teams, who, phase: 'asking', n: 0, yes: new Set([host]), again: new Set(), broken: false, lanes: Array(perSide(size)).fill(null), winner: null,
      since: this.now(), said: Array.from({ length: perSide(size) }, () => new Map()),
    }
    this.matches.set(id, m)
    return m
  }

  /** The challenger's page: everybody is ready, so it goes. */
  private begin(m: LiveMatch): void {
    if (m.host !== this.me.id || m !== this.mine || m.phase === 'playing' || m.broken) return
    const ready = m.phase === 'asking' ? m.yes : m.again
    if (ready.size < m.who.size) return
    this.tell(null, { t: 'go', id: m.id, n: m.n + 1 })
    this.play(m)
  }

  private play(m: LiveMatch): void {
    m.phase = 'playing'
    m.n++
    m.since = this.now()
    m.again.clear()
    m.lanes.fill(null)
    for (const s of m.said) s.clear()
    m.winner = null
    if (m === this.mine) this.unwatch()
    const w = this.watching
    if (w?.id === m.id) {
      w.picture.clear()
      this.tell(m.teams[0][w.lane], { t: 'look', id: m.id, lane: w.lane, on: true })
    }
    if (m !== this.mine) return
    this.fresh()
    this.hasFought = this.inFight = false
    this.relay = new SnapRelay()
    if (this.sideOf(m) === 0) this.fight(m, '')
    else this.join(m)
  }

  private join(m: LiveMatch): void {
    const e = this.early
    if (this.duel || !e || e.id !== m.id || e.n !== m.n || m.phase !== 'playing' || this.myWord(m)) return
    this.early = null
    this.fight(m, e.code)
  }

  private fight(m: LiveMatch, code: string): void {
    const side = this.sideOf(m)!
    const lane = this.laneOf(m)
    const foe = m.who.get(m.teams[1 - side][lane])!
    const bout = ++this.bout
    const on = (): boolean => bout === this.bout && this.mine === m
    this.duel = this.o.startDuel({
      me: m.who.get(this.me.id)!, foe, side, code, rounds: m.rounds,
      onOpen: (c) => on() && this.tell(foe.id, { t: 'open', id: m.id, n: m.n, code: c }),
      onFight: () => {
        if (!on()) return
        this.inFight = this.hasFought = true
        this.changed()
      },
      onView: (v) => {
        if (!on() || side !== 0) return
        const s = this.relay.take(v, this.now(), this.watchers.size > 0)
        if (s) for (const id of this.watchers) this.tell(id, { t: 'snap', id: m.id, n: m.n, lane, full: this.relay.full, s })
      },
      onEnd: (r, quit) => {
        if (!on()) return
        if (quit) this.hasFought = false
        this.duel = null
        this.inFight = false
        this.report(m, r)
        this.changed()
      },
    })
  }

  private endDuel(): void {
    const d = this.duel
    this.bout++
    this.duel = null
    this.inFight = false
    d?.close()
  }

  private myWord(m: LiveMatch): boolean {
    return m.said[this.laneOf(m)]?.has(this.me.id) ?? false
  }

  private report(m: LiveMatch, r: LaneResult | null): void {
    if (this.myWord(m)) return
    const lane = this.laneOf(m)
    this.tell(null, { t: 'done', id: m.id, n: m.n, lane, r })
    this.note(m, lane, this.me.id, r)
  }

  private note(m: LiveMatch, lane: number, by: string, r: LaneResult | null): void {
    const said = m.said[lane]
    if (m.lanes[lane] || said.has(by)) return
    said.set(by, { r, at: this.now() })
    this.weigh(m, lane)
  }

  /** Is it clear how this duel ended? */
  private weigh(m: LiveMatch, lane: number): void {
    const said = m.said[lane]
    // (what the duel server told this page needs nobody's word beside it)
    const own = said.get(this.me.id)?.r
    if (own) return this.settle(m, lane, own)
    const words = [...said.values()]
    const told = words.flatMap((s) => (s.r ? [s.r] : []))
    if (words.length === 2) {
      const agreed = told.length === 1 || (told.length === 2 && told[0].w === told[1].w)
      this.settle(m, lane, agreed ? told[0] : { w: 2, wins: [0, 0] })
    } else if (words.length && this.now() - words[0].at > LIVE.word) this.settle(m, lane, told[0] ?? { w: 2, wins: [0, 0] })
  }

  private settle(m: LiveMatch, lane: number, r: LaneResult): void {
    m.lanes[lane] = r
    if (m.lanes.every((l) => l !== null)) this.over(m, m.lanes)
    this.changed()
  }

  private over(m: LiveMatch, lanes: readonly LaneResult[]): void {
    m.phase = 'over'
    m.since = this.now()
    m.winner = teamWinner(lanes)
    if (m !== this.mine) return
    this.endDuel()
    if (!this.hasFought) return
    const side = this.sideOf(m)!
    const outcome = m.winner === 2 ? 'draw' : m.winner === side ? 'win' : 'loss'
    const paid = payLive(this.o.ledger?.read() ?? this.ledger, (this.o.day ?? localDay)(), {
      matchId: `${m.id}-${m.n}`, size: m.size, outcome, foes: m.teams[1 - side].map((id) => m.who.get(id)!),
    })
    this.ledger = paid.ledger
    this.o.ledger?.write(paid.ledger)
    this.reward = paid.reward
    this.o.onReward?.(paid.reward)
  }

  // ---- bookkeeping ----------------------------------------------------------------------------------------------

  private refuse(m: LiveMatch, busy: boolean): void {
    this.tell(null, { t: 'no', id: m.id, busy })
    this.matches.delete(m.id)
  }

  private drop(m: LiveMatch, why: string): void {
    this.matches.delete(m.id)
    if (this.watching?.id === m.id) this.watching = null
    if (this.mine === m) {
      this.mine = null
      this.notice = why
    }
    this.changed()
  }

  private fresh(): void {
    this.notice = ''
    this.reward = null
  }

  private tell(to: string | null, m: LiveMsg): void {
    this.o.channel.send(to, m)
  }

  private changed(): void {
    this.onchange?.()
  }
}
