// What goes on in a match, for the stations: a plan's orders are given in the siege it was made for, a campaign siege is
// settled once, and every match counts for the Bounty Board. The match is watched from outside and left as it was.
// The rules come in as functions, so this file loads nothing.
import type { BountyReport } from '../../bases/city-expansion/daily-bounties-quests/bountyRules.ts'
import type { SiegeHappened } from '../../bases/city-expansion/daily-bounties-quests/bountyWatch.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { MatchOptions, MatchResult } from '../../bases/integration/stage3/types.ts'
import type { InnerUnit } from '../../bases/siege/inner/index.ts'
import type { CommandRequest, CommandResult } from '../../bases/siege/commands/index.ts'
import type { MatchSample } from '../../progression/rules.ts'

/** As much of a `SiegeMatch` as is needed here. */
export interface WatchedSiege {
  readonly o: MatchOptions
  readonly result: MatchResult | null
  readonly stage: 'outer' | 'inner'
  readonly scene: { readonly squads: readonly { id: string; x: number; z: number; soldiers: number }[] }
  readonly inner: { readonly zones: readonly { id: string; taken: boolean }[]; readonly units: readonly InnerUnit[] } | null
  readonly events: readonly SiegeHappened[]
  step(seconds: number): void
  command(r: CommandRequest): CommandResult
}

/** The plan at work: attack-siege-planning's `PlanOrders`. */
export interface Orders {
  outside(squads: WatchedSiege['scene']['squads'], issue: (r: CommandRequest) => CommandResult): void
  inside(zones: readonly { id: string; taken: boolean }[], units: readonly InnerUnit[]): void
  takeOver(squads?: readonly string[]): void
}

/** A siege that a station started. */
export interface Run {
  /** The very list its match was given: that is how it is known again, also when it is played once more. */
  attackers: MatchOptions['attackers']
  /** New for each time it is played. */
  orders(m: WatchedSiege): Orders
  /** It is over: pay it, and what to tell the player. */
  settle(r: MatchResult): string
}

export interface SiegeBounties {
  hear(e: SiegeHappened): BountyReport[]
  finish(won: boolean): BountyReport[]
}

export interface MatchBounties {
  step(dt: number, s: MatchSample): BountyReport[]
}

/** As much of the raid on the walkable city (`CityDefense`) as is needed here. */
export interface WatchedRaid {
  readonly raid: { readonly phase: string; readonly raiders: readonly { kind: string; x: number; most: number }[] }
  readonly walls: { readonly faction: FactionId }
}

export interface WatchPort {
  /** The raid that is on, and who raids a city of this faction. */
  raid?(): WatchedRaid | null
  foeOf?(city: FactionId): FactionId
  siege(): WatchedSiege | null
  siegeBounties(o: { side: NonNullable<MatchOptions['player']>; attacker: FactionId; defender: FactionId }): SiegeBounties
  /** The running counts of the match that is on. `of` is another object for each match. */
  counts(): { of: object; now: MatchSample } | null
  matchBounties(from: MatchSample): MatchBounties
  /** Progress for the board; the titles of bounties it has just met. */
  report(r: readonly BountyReport[]): string[]
  say(text: string): void
}

/** Seconds between two rounds of a plan's orders. */
const ORDERS = 0.3

/** One siege, for as long as it is on. */
class Watched {
  readonly match: WatchedSiege
  private readonly run: Run | null
  private readonly orders: Orders | null
  /** Null when the computer plays both sides. */
  private readonly bounties: SiegeBounties | null
  private readonly port: WatchPort
  private readonly own: { step: WatchedSiege['step']; command: WatchedSiege['command'] }
  /** The game empties the list after each step, but not always: each event is heard once. */
  private readonly heard = new WeakSet<object>()
  private wait = 0
  private over = false
  /** The plan is speaking, not the player. */
  private mine = false
  /** The player knows that the plan is at work, and how to take a squad out of it. */
  private said = false
  // (both made once: they are used a few times a second for as long as the siege goes on)
  private readonly got: BountyReport[] = []
  private readonly attackers: InnerUnit[] = []
  private readonly issue = (r: CommandRequest): CommandResult => this.match.command(r)

  constructor(match: WatchedSiege, run: Run | null, port: WatchPort) {
    this.match = match
    this.run = run
    this.port = port
    this.orders = run?.orders(match) ?? null
    const { player } = match.o
    this.bounties = player && port.siegeBounties({ side: player, attacker: match.o.attacker, defender: match.o.defender })
    const { step, command } = match
    this.own = { step, command }
    match.step = (dt) => {
      step.call(match, dt)
      this.after(dt)
    }
    if (!this.orders) return
    match.command = (r) => {
      const res = command.call(match, r)
      if (res.ok && !this.mine) this.orders!.takeOver(res.squads)
      return res
    }
  }

  private after(dt: number): void {
    const { match, orders, port } = this
    const { got } = this
    for (const e of match.events) {
      if (this.heard.has(e)) continue
      this.heard.add(e)
      if (this.bounties) for (const r of this.bounties.hear(e)) got.push(r)
    }
    if (got.length) {
      this.tell(got)
      got.length = 0
    }
    this.settle()
    if (!orders || this.over || (this.wait -= dt) > 0) return
    this.wait = ORDERS
    this.mine = true
    try {
      if (!this.said) {
        this.said = true
        port.say('Your plan is under way. A squad you give an order yourself is yours from then on.')
      }
      if (match.stage === 'outer') orders.outside(match.scene.squads, this.issue)
      else if (match.inner) {
        const { attackers } = this
        attackers.length = 0
        for (const u of match.inner.units) if (u.side === 'attacker') attackers.push(u)
        orders.inside(match.inner.zones, attackers)
      }
    } catch (e) {
      console.error('siege plan', e)
      port.say('The plan broke off. Your squads wait for your orders.')
      orders.takeOver()
    } finally {
      this.mine = false
    }
  }

  /** Also asked between the steps: a siege that is given up ends without one. */
  settle(): void {
    const { result } = this.match
    if (!result || this.over) return
    this.over = true
    const met = this.bounties ? this.port.report(this.bounties.finish(result.winner === this.match.o.player)) : []
    const lines = [this.run?.settle(result) ?? '', ...met.map(metText)].filter(Boolean)
    if (lines.length) this.port.say(lines.join('. '))
  }

  leave(): void {
    this.settle()
    for (const k of ['step', 'command'] as const) {
      const proto = Object.getPrototypeOf(this.match) as Partial<WatchedSiege> | null
      if (proto?.[k] === this.own[k]) delete (this.match as Partial<WatchedSiege>)[k]
      else Object.assign(this.match, { [k]: this.own[k] })
    }
  }

  private tell(r: readonly BountyReport[]): void {
    const met = this.port.report(r)
    if (met.length) this.port.say(met.map(metText).join('. '))
  }
}

const metText = (title: string): string => `Bounty done: ${title}. Collect it at the Bounty Board`

/** A champion stands among the raiders with a health nobody of the raid's own has, in the middle of the road. */
const STAND_IN = 1e5
const MIDDLE = 9
const overOf = (r: WatchedRaid): boolean => r.raid.phase === 'held' || r.raid.phase === 'lost'

export class SiegeWatch {
  private readonly port: WatchPort
  private run: Run | null = null
  private at: Watched | null = null
  private raid: { of: WatchedRaid; led: boolean; over: boolean } | null = null
  private counting: { of: object; watch: MatchBounties } | null = null

  constructor(port: WatchPort) {
    this.port = port
  }

  /** The next siege with this very army is ours. */
  expect(run: Run | null): void {
    this.run = run
  }

  get watching(): boolean {
    return !!this.at
  }

  /** Some ten times a second, seconds. */
  update(dt: number): void {
    const m = this.port.siege()
    if (this.at && this.at.match !== m) {
      this.at.leave()
      this.at = null
    }
    if (m && !this.at) this.at = new Watched(m, this.run?.attackers === m.o.attackers ? this.run : null, this.port)
    this.at?.settle()
    this.watchRaid(this.port.raid?.() ?? null)
    const c = this.port.counts()
    if (!c) this.counting = null
    else if (this.counting?.of !== c.of) this.counting = { of: c.of, watch: this.port.matchBounties(c.now) }
    else {
      const got = this.counting.watch.step(dt, c.now)
      if (got.length) for (const title of this.port.report(got)) this.port.say(metText(title))
    }
  }

  /** A raid beaten off at the War Gate is a siege held: the board asks for no more than "Defend at the War Gate, and win". */
  private watchRaid(now: WatchedRaid | null): void {
    // (one that is over already when it is first seen was not watched)
    if (now !== (this.raid?.of ?? null)) this.raid = now && { of: now, led: false, over: overOf(now) }
    const r = this.raid
    if (!r || r.over) return
    if (!r.led) for (const m of r.of.raid.raiders) if (m.kind === 'ram' && m.most >= STAND_IN && Math.abs(m.x) < MIDDLE) r.led = true
    if (!overOf(r.of)) return
    r.over = true
    if (r.of.raid.phase !== 'held') return
    const { faction } = r.of.walls
    const factions = [this.port.foeOf?.(faction) ?? faction, faction]
    const met = this.port.report([
      { metric: 'sieges-won', n: 1, factions }, { metric: 'sieges-held', n: 1, factions },
      // (nobody holds while their champion stands)
      ...(r.led ? [{ metric: 'champions-felled' as const, n: 1, factions }] : []),
    ])
    if (met.length) this.port.say(met.map(metText).join('. '))
  }

  dispose(): void {
    this.at?.leave()
    this.at = this.counting = this.run = this.raid = null
  }
}
