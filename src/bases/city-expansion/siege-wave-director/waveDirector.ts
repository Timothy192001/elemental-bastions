// Runs a base's defence wave by wave: when squads come, when the defenders may breathe, and when it is over. Pure.
//
// It only knows what it is told: the host puts up every squad of a 'spawn' event, says who `fell`, and gives the state
// of the walls each tick. Being kind or hard is a matter of pace and numbers; nobody ever hits harder for it.
import { clamp, makeRng, type FactionId, type Rng } from '../../core/index.ts'
import type { BattleEvent } from '../../../game/voice-lines.ts'
import type { LaneId } from '../../siege/field/index.ts'
import type { TroopRole, TroopTier } from '../../army/roster/index.ts'
import { WAVES, WAVE_UNITS, buildWave, championName, waveOrder, type UnitDef, type WavePlan, type WaveUnit } from './waveTemplates.ts'

/** Every number of the pace. Seconds. */
export const PACE = {
  /** Before the first wave. */
  prepare: 15,
  /** Between two waves with the walls whole; up to `mend` more the worse they are; `champion` more before the last. */
  breather: 20,
  mend: 20,
  champion: 5,
  /** Between two squads; up to `press` times as long while the defenders are hard pressed. */
  gap: 7,
  press: 1.8,
  /** With nobody left on the field the next squad comes this soon: no dead air. */
  empty: 1.5,
  /** Most attackers on the field at once; the rest of a wave waits. */
  cap: { phone: 24, desktop: 32 },
  /** Everybody out and only this many left: after `straggle` the breather begins anyway. They stay in the fight. */
  stragglers: 2,
  straggle: 18,
  /** The same whoever is left, this long after the last squad came. Never for the champion. */
  overdue: 75,
  /** The last seconds of a countdown, told one by one. */
  count: 3,
  /** How the last wave went changes the next one's size between these. */
  ease: { low: 0.85, high: 1.1 },
} as const

export type DirectorPhase = 'breather' | 'assault' | 'won' | 'lost'

export interface DirectorOptions {
  seed: number
  attacker: FactionId
  /** The defended base's level, 1-10: the mean of walls and turrets, as in the Stage 3 siege. */
  level: number
  /** The attacker's trophies. */
  trophies: number
  phone?: boolean
}

/** The defenders, as shares 0-1. Keep one and change it in place. */
export interface DefenceView {
  /** Health of the walls and of the gate. */
  walls: number
  gate: number
  /** Soldiers still standing, of those the battle began with. */
  defenders: number
}

export interface SpawnOrder {
  /** For `fell`; unique in the battle. */
  id: string
  wave: number
  unit: WaveUnit
  /** The army's role; null for an engine or the champion. */
  role: TroopRole | null
  tier: TroopTier
  count: number
  lane: LaneId
  shape: UnitDef['shape']
}

export interface WaveReport {
  wave: number
  /** Seconds it took, and of the walls' health what it cost (0-1). */
  time: number
  wallLost: number
  defendersLost: number
  /** Called before its time by the player. */
  early: boolean
}

export type WaveDirectorEvent =
  /** A break begins; `next` is what comes after it, exactly. */
  | { type: 'breather'; next: WavePlan; seconds: number }
  /** The last seconds before a wave: 3, 2, 1. */
  | { type: 'count'; left: number }
  | { type: 'wave'; plan: WavePlan; early: boolean }
  | { type: 'spawn'; order: SpawnOrder }
  | { type: 'champion'; name: string }
  /** The champion is hurt and calls for help; the squad follows as a 'spawn'. */
  | { type: 'champion-calls'; name: string; call: number }
  | { type: 'wave-cleared'; report: WaveReport }
  /** The champion fell: whoever is left runs. */
  | { type: 'rout'; name: string }
  | { type: 'over'; won: boolean; waves: number; of: number }

/** The game's own battle sound for an event (`audio.event(..)`); null for the silent ones. */
export function waveCue(e: WaveDirectorEvent): BattleEvent | null {
  switch (e.type) {
    case 'breather': return 'bell'
    case 'wave': return e.plan.champion ? 'drums' : 'horn'
    case 'champion-calls': return 'horn'
    case 'rout': return 'cheer'
    case 'over': return e.won ? null : 'groan'
    default: return null
  }
}

export class WaveDirector {
  readonly o: DirectorOptions
  /** Waves in this battle. */
  readonly of: number
  readonly champion: { readonly name: string; readonly full: string }
  phase: DirectorPhase = 'breather'
  /** The wave being fought, or the one the break leads to. */
  plan: WavePlan
  /** Seconds left of the break, and how long it is in all. */
  breakLeft: number
  breakLength: number
  /** Waves held so far. */
  held = 0
  /** The champion's health, 0-1, as last told; 1 until then. */
  championShare = 1
  readonly reports: WaveReport[] = []

  private readonly rng: Rng
  private readonly alive = new Map<string, SpawnOrder>()
  private queue: Omit<SpawnOrder, 'id' | 'wave'>[] = []
  private readonly events: WaveDirectorEvent[] = []
  private wait = 0
  /** Seconds since the wave began, since its last squad came, and with only stragglers left. */
  private time = 0
  private sinceLast = 0
  private strayT = 0
  private counted = Infinity
  private calls = 0
  private ids = 0
  private early = false
  private championId: string | null = null
  private championDown = false
  private start: DefenceView = { walls: 1, gate: 1, defenders: 1 }
  private now: DefenceView = { walls: 1, gate: 1, defenders: 1 }

  constructor(o: DirectorOptions) {
    this.o = { ...o, level: clamp(Math.round(o.level) || 1, 1, 10) }
    this.rng = makeRng(o.seed)
    this.of = waveOrder(this.o.level).length
    this.champion = championName(o.attacker)
    this.plan = buildWave(this.o, 0, this.rng)
    this.breakLeft = this.breakLength = PACE.prepare
    this.events.push({ type: 'breather', next: this.plan, seconds: this.breakLeft })
  }

  /** Attackers on the field, leftovers of earlier waves too. */
  get onField(): number {
    let n = 0
    for (const s of this.alive.values()) n += s.count
    return n
  }

  /** Attackers the defenders still have to deal with: on the field and still to come. */
  get remaining(): number {
    return this.onField + this.queue.reduce((n, q) => n + q.count, 0)
  }

  /** Does the break give way to a press now? */
  get canCall(): boolean {
    return this.phase === 'breather' && this.breakLeft > 0 && !this.early
  }

  /** The player is ready: the wave comes on the next step. */
  callNow(): boolean {
    if (!this.canCall) return false
    this.early = true
    return true
  }

  /** `count` of a squad fell (or ran off the field). An engine or the champion counts as one. */
  fell(id: string, count = 1): void {
    const s = this.alive.get(id)
    if (!s || !(count > 0)) return
    s.count -= Math.min(s.count, Math.floor(count))
    if (s.count > 0) return
    this.alive.delete(id)
    if (id === this.championId) {
      this.championDown = true
      this.championShare = 0
    }
  }

  /** The champion's health, 0-1; its fall is told with `fell`. */
  championHealth(share: number): void {
    if (this.championId && !this.championDown && Number.isFinite(share)) this.championShare = clamp(share, 0, 1)
  }

  /** The defence is lost: the match decides that (the Citadel taken, the core broken). */
  lose(): void {
    if (this.over) return
    this.finish(false)
  }

  get over(): boolean {
    return this.phase === 'won' || this.phase === 'lost'
  }

  /** A tick. The events are the caller's to keep. Not called: the battle stands still (a pause). */
  step(dt: number, view: DefenceView): WaveDirectorEvent[] {
    if (!this.over && dt > 0) {
      const share = (n: number): number => (Number.isFinite(n) ? clamp(n, 0, 1) : 0)
      this.now = { walls: share(view.walls), gate: share(view.gate), defenders: share(view.defenders) }
      if (this.phase === 'breather') this.stepBreak(dt)
      else this.stepAssault(dt)
    }
    return this.events.splice(0)
  }

  private stepBreak(dt: number): void {
    this.breakLeft = this.early ? 0 : Math.max(0, this.breakLeft - dt)
    if (this.breakLeft > 0) {
      const left = Math.ceil(this.breakLeft)
      if (left <= PACE.count && left < this.counted) this.events.push({ type: 'count', left })
      this.counted = left
      return
    }
    this.phase = 'assault'
    this.time = this.sinceLast = this.strayT = this.wait = 0
    this.start = { ...this.now }
    this.queue = this.plan.squads.map((s) => this.orderOf(s.unit, s.count, s.tier, s.lane))
    this.events.push({ type: 'wave', plan: this.plan, early: this.early })
  }

  private stepAssault(dt: number): void {
    this.time += dt
    if (this.championDown) {
      this.events.push({ type: 'rout', name: this.champion.name })
      this.report()
      this.finish(true)
      return
    }
    this.callHelp()

    this.wait -= dt
    if (this.queue.length) {
      const field = this.onField
      if (field === 0) this.wait = Math.min(this.wait, PACE.empty)
      const cap = this.o.phone ? PACE.cap.phone : PACE.cap.desktop
      // (the champion always finds room: a full field must not keep the last fight waiting)
      if (this.wait <= 0 && (field === 0 || field + this.queue[0].count <= cap || this.queue[0].unit === 'champion')) {
        this.spawn(this.queue.shift()!)
        this.wait = PACE.gap * (1 + (PACE.press - 1) * this.pressed())
      }
      this.sinceLast = 0
      return
    }
    this.sinceLast += dt
    if (this.plan.champion) return // only the champion's fall ends the last wave
    const left = this.onField
    this.strayT = left <= PACE.stragglers ? this.strayT + dt : 0
    if (left === 0 || this.strayT >= PACE.straggle || this.sinceLast >= PACE.overdue) this.rest()
  }

  /** How hard pressed the defenders are, 0-1: nothing until half of something is gone. */
  private pressed(): number {
    return clamp((0.5 - Math.min(this.now.walls, this.now.gate, this.now.defenders)) / 0.4, 0, 1)
  }

  private callHelp(): void {
    if (!this.championId || this.calls >= WAVES.calls.at.length || this.championShare > WAVES.calls.at[this.calls]) return
    this.calls++
    this.events.push({ type: 'champion-calls', name: this.champion.name, call: this.calls })
    this.queue.unshift(this.orderOf('vanguard', WAVES.calls.size, this.plan.groups[0].tier, this.plan.lanes[Math.floor(this.rng() * this.plan.lanes.length)]))
    this.wait = Math.min(this.wait, PACE.empty)
  }

  private orderOf(unit: WaveUnit, count: number, tier: TroopTier, lane: LaneId): Omit<SpawnOrder, 'id' | 'wave'> {
    return { unit, role: WAVE_UNITS[unit].role, tier, count, lane, shape: WAVE_UNITS[unit].shape }
  }

  private spawn(q: Omit<SpawnOrder, 'id' | 'wave'>): void {
    const order: SpawnOrder = { ...q, id: `w${this.plan.number}-${++this.ids}`, wave: this.plan.number }
    // (its own copy: `fell` counts down in it)
    this.alive.set(order.id, { ...order })
    if (order.unit === 'champion') {
      this.championId = order.id
      this.events.push({ type: 'champion', name: this.champion.full })
    }
    this.events.push({ type: 'spawn', order })
  }

  private report(): WaveReport {
    const r: WaveReport = {
      wave: this.plan.number, time: this.time, early: this.early,
      wallLost: Math.max(0, this.start.walls - this.now.walls, this.start.gate - this.now.gate),
      defendersLost: Math.max(0, this.start.defenders - this.now.defenders),
    }
    this.held = r.wave
    this.reports.push(r)
    this.events.push({ type: 'wave-cleared', report: r })
    return r
  }

  private rest(): void {
    const r = this.report()
    // a wave that cost much makes the next one smaller, an easy one makes it larger
    const strain = clamp(r.wallLost * 1.5 + r.defendersLost + (this.now.gate === 0 ? 0.3 : 0), 0, 1)
    const E = PACE.ease
    this.plan = buildWave(this.o, this.plan.number, this.rng, E.high + (E.low - E.high) * strain, this.plan.threat)
    this.phase = 'breather'
    this.early = false
    this.counted = Infinity
    this.breakLength = this.breakLeft =
      PACE.breather + PACE.mend * (1 - Math.min(this.now.walls, this.now.gate)) + (this.plan.champion ? PACE.champion : 0)
    this.events.push({ type: 'breather', next: this.plan, seconds: this.breakLeft })
  }

  private finish(won: boolean): void {
    this.phase = won ? 'won' : 'lost'
    this.queue = []
    this.events.push({ type: 'over', won, waves: this.held, of: this.of })
  }
}
