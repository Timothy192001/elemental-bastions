// Smart Siege Wave Director over the raid's five waves. The raid goes on marching and fighting by its own rules; the
// director decides how large each wave is and what it is made of (smaller after one that cost much, larger after an easy
// one), how long the defenders may breathe, and says what comes. The raid's page already has a wave, a clock and "Call the
// wave", so the director's own banner is not put up a second time.
import { RAIDERS } from '../../../bases/integration/city-defense/index.ts'
import { RAID, waveMen, waveRams, type RaiderKind, type RaidPhase } from '../../../bases/integration/city-defense/raid.ts'
import { WAVE_TEMPLATES, WaveDirector, threatGoal, waveOrder, type DefenceView, type WaveKind, type WavePlan } from '../../../bases/city-expansion/siege-wave-director/index.ts'
import type { DefenseArena } from '../arena-defense.ts'
import type { Adapter, Stage } from '../types.ts'

export const WAVES = {
  /** a base half grown: its order has the raid's five waves */
  level: 5,
  trophies: 1200,
  /** a wave against the raid's own size: the director's answer to the last one, within these */
  ease: { low: 0.8, high: 1.1 },
  /** the men beside the champion, against a last wave without one */
  escort: 0.55,
} as const
/** Shares of a wave that throw fire: elementalists above all. */
const THROWERS: Readonly<Partial<Record<WaveKind, number>>> = { vanguard: 0.2, elementalists: 0.45 }
/** (the module's lines, but for the two that speak of roads and engines this field has not got) */
const HINTS: Readonly<Partial<Record<WaveKind, string>>> = {
  vanguard: 'Foot soldiers up the gate road. Meet them there.',
  catapults: 'More of everything, and two rams among them.',
}
const TITLES: Readonly<Partial<Record<WaveKind, string>>> = { catapults: 'The Main Host' }

/** What the raid sends for a wave of the director's. */
export function muster(wave: number, plan: Pick<WavePlan, 'kind'>, ease: number): RaiderKind[] {
  const last = plan.kind === 'champion'
  const men = Math.max(6, Math.round(waveMen(wave) * ease * (last ? WAVES.escort : 1)))
  const every = Math.max(2, Math.round(1 / (THROWERS[plan.kind] ?? RAID.torches)))
  const list: RaiderKind[] = Array.from({ length: men }, (_, i) => (i % every === every - 1 ? 'torch' : 'blade'))
  // (behind the first ranks, as the raid has them)
  for (let i = 0; i < (last ? 1 : waveRams(wave)); i++) list.splice(Math.min(list.length, RAID.rank * (i + 1)), 0, 'ram')
  return list
}

export class WavesAdapter implements Adapter {
  readonly id = 'wave-director'
  readonly director: WaveDirector
  private readonly stage: Stage
  private readonly arena: DefenseArena
  private readonly view: DefenceView = { walls: 1, gate: 1, defenders: 1 }
  private phase: RaidPhase | null = null
  /** the wave being fought, in the director's own squads: who is up, how many went out, how many it knows to be down */
  private out: { id: string; count: number }[] = []
  private sent = 0
  private told = 0
  private size = 1

  constructor(stage: Stage, arena: DefenseArena) {
    this.stage = stage
    this.arena = arena
    this.director = new WaveDirector({ seed: arena.seed, attacker: RAIDERS[arena.faction], level: WAVES.level, trophies: WAVES.trophies })
  }

  /** The director counts the raid's waves only if both have as many. */
  static fits(): boolean {
    return waveOrder(WAVES.level).length === RAID.waves
  }

  update(dt: number): void {
    const { raid } = this.arena.defense
    this.look()
    if (raid.phase !== this.phase) {
      const was = this.phase
      this.phase = raid.phase
      if (raid.phase === 'wave') this.begin()
      else if (raid.phase === 'rest' || raid.phase === 'held') this.beaten()
      else if (raid.phase === 'lost') this.director.lose()
      else if (was === null) this.announce()
    }
    const d = this.director
    if (raid.phase === 'wave' && d.phase === 'assault') {
      this.take(d.step(dt, this.view))
      // it hears of its squads as the raid's own men go down
      const share = 1 - raid.remaining / Math.max(1, this.size)
      this.down(share)
    } else if (raid.phase === 'muster' || raid.phase === 'rest') {
      // (one clock: the raid's. "Call the wave" sets it to nothing)
      if (d.phase === 'breather' && d.breakLeft > dt) this.take(d.step(dt, this.view))
    }
  }

  private look(): void {
    const { defense, gate } = this.arena
    const { garrison } = defense.walls
    this.view.gate = Math.max(0, gate.hp / gate.maxHp)
    this.view.walls = defense.city.report().walls
    this.view.defenders = garrison.living.length / Math.max(1, garrison.soldiers.length)
  }

  /** The raid's wave has begun: whoever has not marched out yet is the director's to choose. */
  private begin(): void {
    const { raid } = this.arena.defense
    const d = this.director
    this.out = []
    this.sent = this.told = 0
    for (let i = 0; i < 8 && d.phase === 'breather'; i++) {
      d.callNow()
      this.take(d.step(0.05, this.view))
    }
    const { owed } = this.arena
    if (owed && d.plan.number === raid.wave) {
      const want = muster(raid.wave, d.plan, this.ease())
      for (const r of raid.raiders) {
        if (r.hp <= 0 || this.arena.unseen.has(r)) continue
        const i = want.indexOf(r.kind)
        if (i >= 0) want.splice(i, 1)
      }
      owed.splice(0, owed.length, ...want)
    }
    this.size = raid.remaining
  }

  /** This wave's threat against the one planned for it. */
  private ease(): number {
    const d = this.director
    const goal = threatGoal({ attacker: d.o.attacker, level: d.o.level, trophies: d.o.trophies }, d.plan.number - 1)
    return Math.min(WAVES.ease.high, Math.max(WAVES.ease.low, d.plan.threat / goal))
  }

  /** The raid's wave is down: so is the director's, and it settles the next one and the time until then. */
  private beaten(): void {
    const { raid } = this.arena.defense
    const d = this.director
    for (let i = 0; i < 400 && d.phase === 'assault'; i++) {
      this.down(1)
      this.take(d.step(0.5, this.view))
    }
    if (raid.phase !== 'rest' || d.phase !== 'breather') return
    raid.left = d.breakLeft
    this.announce()
  }

  private announce(): void {
    const { plan } = this.director
    this.stage.say(`Next: ${TITLES[plan.kind] ?? plan.title}. ${HINTS[plan.kind] ?? WAVE_TEMPLATES[plan.kind].hint}`)
  }

  private take(events: ReturnType<WaveDirector['step']>): void {
    for (const e of events) {
      if (e.type !== 'spawn') continue
      this.out.push({ id: e.order.id, count: e.order.count })
      this.sent += e.order.count
    }
  }

  /** Tells it of this share of its men, in the order they went out. */
  private down(share: number): void {
    let left = Math.floor(this.sent * share) - this.told
    for (const o of this.out) {
      const k = Math.min(o.count, left)
      if (k <= 0) continue
      this.director.fell(o.id, k)
      o.count -= k
      left -= k
      this.told += k
    }
  }

  dispose(): void {
    this.director.lose()
    this.out = []
  }
}
