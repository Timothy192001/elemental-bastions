// Sees one-player fights end, and only looks. Every frame costs a few comparisons; a duel's clock is asked four times a
// second, for it knows the round that is on and no total.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { FeatureContext } from '../types.ts'
import { wavesBeaten, type DefendBest, type DuelBest, type SiegeBest } from './rules.ts'

export interface Ends {
  duel(d: DuelBest): void
  bout(won: boolean): void
  defend(d: DefendBest): void
  siege(s: SiegeBest): void
}

/** What other features know. */
export interface Arena {
  /** fighters a side in the Arena's match */
  size(): number
  /** the base's own fight behind the Championship bout that is on; null in any other match */
  bout(): object | null
}

const DUELS: readonly string[] = ['duel', 'trial', 'trial2']
/** s between two looks at the duel's clock: a round's time stands for longer than this once it is over */
const BEAT = 0.25

interface DuelReport { active: boolean; phase?: string; round?: number; t?: number; status?: string; player?: { id: number } }
interface Snapshot { setup: { duel?: { rounds: number; dojo: string | null } } }
interface Raid { raid: { phase: string; wave: number; over: boolean }; time?: number }
interface Siege {
  o: { attacker: FactionId; defender: FactionId; player: string | null }
  result: { winner: string; stage1Time: number; stage2Time: number } | null
}

export class FightWatch {
  private readonly ends: Ends
  private readonly arena: Arena
  private phase = 'menu'
  private since = 0
  /** this duel: whose it is (each match makes the player's fighter anew), and each round's seconds */
  private fighter = -1
  private told = false
  private readonly rounds: number[] = []
  private bout: object | null = null
  private raid: Raid | null = null
  private raidPhase = ''
  private raidWave = 0
  private siege: Siege | null = null

  constructor(ends: Ends, arena: Arena) {
    this.ends = ends
    this.arena = arena
  }

  update(ctx: FeatureContext, dt: number): void {
    const { mode, phase } = ctx
    if (mode === 'city') this.watchRaid(ctx)
    // (a screen of the base may lie over the raid for a while: it is still the same one)
    else if (mode !== 'base') this.raid = null
    if (phase !== this.phase) this.turn(ctx, this.phase, phase)
    if (phase === 'menu') return
    if (phase === 'play' && (this.since += dt) >= BEAT && DUELS.includes(mode)) {
      this.since = 0
      this.clock(ctx.hook<DuelReport>('duelInfo'))
    }
    this.watchSiege(ctx)
  }

  private turn(ctx: FeatureContext, was: string, phase: string): void {
    this.phase = phase
    const begins = (phase === 'intro' || phase === 'play') && was !== 'intro'
    if (begins || phase === 'menu') {
      // a bout that was left or begun again before its end is not won
      if (this.bout) this.ends.bout(false)
      this.bout = begins ? this.arena.bout() : null
      this.fighter = -1
      this.since = 0
    }
    if (phase !== 'ending' && phase !== 'ended') return
    if (DUELS.includes(ctx.mode)) this.endDuel(ctx)
    if (phase === 'ended' && this.bout) this.endBout(ctx, this.bout)
  }

  private clock(d: DuelReport): void {
    if (!d.active || !d.player) return
    if (d.player.id !== this.fighter) {
      this.fighter = d.player.id
      this.rounds.length = 0
      this.told = false
    }
    // (before "Hajime!" the clock still shows the round before)
    if (d.phase !== 'intro') this.rounds[d.round! - 1] = d.t!
  }

  private endDuel(ctx: FeatureContext): void {
    const d = ctx.hook<DuelReport>('duelInfo')
    this.clock(d)
    const { rounds } = this
    const played = rounds.length
    if (this.told || !played || !d.active || d.status !== 'won' || played !== d.round) return
    let seconds = 0
    for (let i = 0; i < played; i++) seconds += rounds[i] ?? NaN
    // (once: 'ended' follows on 'ending')
    this.told = true
    const { duel } = ctx.hook<Snapshot>('snapshot').setup
    if (duel?.dojo || this.arena.size() !== 1) return
    this.ends.duel({ seconds: Math.round(seconds * 10) / 10, rounds: duel?.rounds ?? 1, by: toFaction(ctx.element) })
  }

  private endBout(ctx: FeatureContext, bout: object): void {
    const { fight } = ctx.hook<{ fight: { state: string; what: object } | null }>('baseInfo')
    // (Restart passes through 'ended' as well, its match not settled)
    if (fight?.what !== bout || fight.state !== 'over') return
    this.bout = null
    this.ends.bout(document.getElementById('end')?.dataset.result === 'win')
  }

  private watchRaid(ctx: FeatureContext): void {
    const now = ctx.hook<Raid | null>('cityRaid')
    if (now !== this.raid) {
      this.raid = now
      this.raidPhase = now?.raid.phase ?? ''
      this.raidWave = now?.raid.wave ?? 0
    }
    if (!now) return
    const { phase, wave } = now.raid
    // (the wave too: on a slow page a whole one may pass between two frames)
    if (phase === this.raidPhase && wave === this.raidWave) return
    this.raidPhase = phase
    this.raidWave = wave
    const waves = wavesBeaten(phase, wave)
    // (told as each wave is beaten: who then leaves the walls has beaten it all the same)
    if (waves) this.ends.defend({ waves, seconds: Math.floor(now.time ?? 0), by: ctx.hook<{ faction: FactionId }>('cityInfo').faction })
  }

  private watchSiege(ctx: FeatureContext): void {
    const m = ctx.hook<Siege | null>('siegeMatch')
    if (!m?.result || m === this.siege) return
    this.siege = m
    const { o, result } = m
    if (o.player !== 'attacker' || result.winner !== 'attacker') return
    this.ends.siege({ seconds: Math.round((result.stage1Time + result.stage2Time) * 10) / 10, foe: o.defender, by: o.attacker })
  }
}
