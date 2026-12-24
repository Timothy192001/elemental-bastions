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
  inside(zones: { id: string; taken: boolean }[], units: readonly InnerUnit[]): void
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

export interface WatchPort {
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
    const got: BountyReport[] = []
    for (const e of match.events) {
      if (this.heard.has(e)) continue
      this.heard.add(e)
      got.push(...(this.bounties?.hear(e) ?? []))
    }
    if (got.length) this.tell(got)
    this.settle()
    if (!orders || this.over || (this.wait -= dt) > 0) return
    this.wait = ORDERS
    this.mine = true
    try {
      if (match.stage === 'outer') orders.outside(match.scene.squads, (r) => match.command(r))
      else if (match.inner) orders.inside([...match.inner.zones], match.inner.units.filter((u) => u.side === 'attacker'))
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

export class SiegeWatch {
  private readonly port: WatchPort
  private run: Run | null = null
  private at: Watched | null = null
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
    const c = this.port.counts()
    if (!c) this.counting = null
    else if (this.counting?.of !== c.of) this.counting = { of: c.of, watch: this.port.matchBounties(c.now) }
    else {
      const got = this.counting.watch.step(dt, c.now)
      if (got.length) for (const title of this.port.report(got)) this.port.say(metText(title))
    }
  }

  dispose(): void {
    this.at?.leave()
    this.at = this.counting = this.run = null
  }
}
