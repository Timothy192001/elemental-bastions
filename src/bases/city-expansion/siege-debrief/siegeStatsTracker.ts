// Keeps score of a base siege while it runs. Pure: it reads the match and its events and changes neither.
//
// The siege says that a soldier fell, not by whom, so the tracker works it out:
// - the hero: the caller knows (`strike`), and those falls are the first of the next batch of events;
// - the cannons: a squad that lost health to a shot, and then a soldier, in the same batch;
// - everybody else: soldiers' blows, traps, champions, and a Flame cannon's afterburn, of which the match says nothing.
//   They are counted together as `others`.
import { troopTotal } from '../../army/roster/index.ts'
import type { SiegeMatch } from '../../integration/stage3/match.ts'
import type { MatchResult, SiegeSide } from '../../integration/stage3/types.ts'
import type { CommandId } from '../../siege/commands/index.ts'

/** What the tracker reads of a siege. */
export type SiegeSeen = Pick<SiegeMatch, 'events' | 'stage' | 'stage1Time' | 'stage2Time' | 'lanes' | 'scene' | 'sectionShare' | 'turrets' | 'inner' | 'result'>

/** The player's orders, one for each squad that got one. An order that was changed on the way counts as neither. */
export interface OrderScore {
  /** The squad got where it was sent, or finished the job. */
  done: number
  /** The squad fell on the way, or found no way through. */
  failed: number
}

export interface SiegeStats {
  side: SiegeSide
  won: boolean
  reason: MatchResult['reason']
  /** Seconds of fighting. */
  seconds: number
  /** What is left of the attacked base's outer wall, 0-1, and of each section from the attackers' left. */
  wall: number
  sections: readonly { id: string; share: number }[]
  /** The base's cannons: attackers they felled, how many were destroyed, of how many. */
  cannons: { kills: number; destroyed: number; total: number }
  /** Enemy soldiers the player's hero felled, with element moves and with fists and feet. */
  hero: { ability: number; blows: number }
  /** Enemy soldiers felled by anybody or anything else on the player's side. */
  others: number
  orders: OrderScore
  /** The player's own soldiers (levies are nobody's loss). */
  soldiers: { lost: number; deployed: number }
}

interface Heard {
  type: string
  squad?: string
  unit?: string
  side?: SiegeSide
  count?: number
  target?: string
  hpLost?: number
  command?: CommandId
}

export class SiegeStatsTracker {
  readonly side: SiegeSide
  private readonly kills: Record<SiegeSide, number> = { attacker: 0, defender: 0 }
  private cannon = 0
  private readonly hero = { ability: 0, blows: 0 }
  /** Falls the hero caused that are still to be heard of. */
  private pending = 0
  /** Orders on their way, by squad. `deploy`: a defender's. */
  private readonly open = new Map<string, CommandId | 'deploy'>()
  private readonly score: OrderScore = { done: 0, failed: 0 }

  constructor(side: SiegeSide) {
    this.side = side
  }

  /** The player's hero struck and this many soldiers fell. Call it before the next `update`. */
  strike(felled: number, ability: boolean): void {
    if (!(felled > 0)) return
    this.hero[ability ? 'ability' : 'blows'] += felled
    this.pending += felled
  }

  /** An attacker's order was accepted: `squads` as `SiegeMatch.command` gave them back. */
  ordered(command: CommandId, squads: readonly string[], stage: SiegeSeen['stage']): void {
    // (inside the walls nothing tells whether an order was carried out)
    if (stage !== 'outer') return
    for (const id of squads) this.open.set(id, command)
  }

  /** A defender's squad was sent to a road. */
  deployed(squad: string): void {
    this.open.set(squad, 'deploy')
  }

  /** After every `match.step`, before `match.events` is emptied. */
  update(m: SiegeSeen): void {
    // squads and units a shot took health from in this batch
    const shot = new Set<string>()
    for (const { from, e } of m.events) {
      const x = e as unknown as Heard
      if (from === 'turrets' && x.type === 'hit' && x.squad && (x.hpLost ?? 0) > 0) shot.add(x.squad)
      else if (from === 'inner' && x.type === 'turret-fired' && x.target) shot.add(x.target)
      else if (x.type === 'soldiers-fell' && from === 'siege') {
        // (the match numbers its attackers a1, a2 ... and its defenders d1, d2 ...)
        const id = x.squad ?? ''
        this.fell(id[0] === 'd' ? 'defender' : 'attacker', 1, shot.has(id))
      } else if (x.type === 'soldiers-fell' && from === 'inner') this.fell(x.side ?? 'attacker', x.count ?? 0, shot.has(x.unit ?? ''))
      else if (from === 'commands') this.answer(x)
    }
    this.pending = 0
    if (this.side === 'defender') for (const s of m.lanes.squads) {
      if (!this.open.has(s.id)) continue
      if (s.phase === 'holding') this.settle(s.id, 'done')
      else if (s.phase === 'fallen') this.settle(s.id, 'failed')
      else if (s.phase === 'returning' || s.phase === 'reserve') this.open.delete(s.id) // called back
    }
  }

  private fell(side: SiegeSide, n: number, byCannon: boolean): void {
    this.kills[side] += n
    if (side !== this.side) {
      const mine = Math.min(this.pending, n)
      this.pending -= mine
      n -= mine
    }
    if (side === 'attacker' && byCannon) this.cannon += n
  }

  private answer(e: Heard): void {
    const told = e.squad && this.open.get(e.squad)
    if (!told || !e.squad || told === 'deploy') return
    if (e.type === 'lost') this.settle(e.squad, 'failed')
    else if (e.command !== told) return
    else if (e.type === 'arrived' || e.type === 'done') this.settle(e.squad, 'done')
    else if (e.type === 'stopped') this.settle(e.squad, 'failed')
  }

  private settle(squad: string, how: keyof OrderScore): void {
    this.open.delete(squad)
    this.score[how]++
  }

  /** The score, once the siege is over; null before. */
  finish(m: SiegeSeen): SiegeStats | null {
    const r = m.result
    if (!r) return null
    const sections = m.scene.sections.map((s) => ({ id: s.id, share: Math.min(1, Math.max(0, m.sectionShare(s.id))) }))
    const foe = this.side === 'attacker' ? 'defender' : 'attacker'
    const { ability, blows } = this.hero
    return {
      side: this.side, won: r.winner === this.side, reason: r.reason, seconds: r.stage1Time + r.stage2Time,
      wall: sections.reduce((n, s) => n + s.share, 0) / Math.max(1, sections.length), sections,
      cannons: { kills: this.cannon, destroyed: r.turretsDestroyed, total: m.turrets.turrets.length + (m.inner?.turrets.length ?? 0) },
      hero: { ability, blows },
      others: Math.max(0, this.kills[foe] - ability - blows - (this.side === 'defender' ? this.cannon : 0)),
      orders: { ...this.score },
      soldiers: { lost: troopTotal(r.fallen[this.side]), deployed: r.deployed[this.side] },
    }
  }
}
