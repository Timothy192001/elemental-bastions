// Drives one raid's waves (pure: no page, no Three, no chance but its seed). The raid keeps its own queue, count and end; this
// orders the queue, holds its clock between two squads, puts each rank in its place as it comes out of the haze and keeps
// it together on the road. Everything written is on this one raid, and nothing is laid over its methods.
import { clamp, makeRng } from '../../bases/core/index.ts'
import { RAID, waveRams, type Raid, type Raider, type RaiderKind, type RaidPhase } from '../../bases/integration/city-defense/raid.ts'
import { FORMATIONS, compose, count, formationOf, laneOf, ranksBefore, slots, squadRanks, type FormationId } from './formations.ts'
import { Tension, goal, restFor, stretch, type CityState } from './tension.ts'

export const PACE = {
  /** Seconds into a wave before its queue is touched: whoever else settles who comes has done so by then. */
  settle: 0.8,
  /** Between two ranks of one squad. */
  rank: 0.2,
  /** Seconds the raid's own clock is kept ahead of this one. */
  spare: 1,
  /** This few left on the field and this long since the last squad: the next one comes, unless the city is in trouble. */
  few: 2,
  quiet: 2.5,
  /** Nobody waits longer than this for a squad, whatever the tension. */
  longest: 16,
  /** So many of them on the field: no further squad is sent into the crush before `longest` is up. */
  crush: 11,
  /** Heavy hitters come one after another. A ram stays behind while a champion or another ram is on the road or at the gate,
      but no longer than this since the wave began or the last one left. */
  engine: 26,
  /** ... nor before this: a champion of another feature's joins its wave a few seconds in. */
  first: 4,
  /** A champion's stand-in comes down the middle of the road; a trebuchet's, off to its side, is no reason to wait. */
  middle: 9,
  /** The horns are heard this long before a wave. */
  warn: 6,
  /** Somebody ahead by more than `slack` metres holds back; the slowest counts only within `reach` of the front. */
  slack: 0.4,
  reach: 6,
  hold: 0.75,
  /** Out of the line by this much sideways, or this long on the road (s): out of the formation. */
  stray: 2.6,
  most: 45,
  /** What the raid is told again and again (s of `slow`): a longer one is a defender's doing and is left alone. */
  touch: 0.15,
  near: 62,
} as const

/** What is kept inside the raid and read here by name. A raid that no longer has it marches as it always did. */
interface Inside { owed?: RaiderKind[]; until?: number }

/** Who stands behind the next squad in the raid's queue: a ram that must wait, behind everybody. */
const QUEUE = ['ram', 'blade', 'torch'] as const
const QUEUE_HELD = ['blade', 'torch', 'ram'] as const

export type PaceEvent =
  /** `rams`: how many come with the wave, or whether one goes with this squad */
  | { type: 'warning' | 'wave' | 'squad'; formation: FormationId; wave: number; rams?: number }
  /** a wave is beaten: so many seconds to breathe, and whether they are more than the raid had meant to give */
  | { type: 'rest'; wave: number; seconds: number; longer: boolean }
  | { type: 'over'; held: boolean }

interface Man { r: Raider; x: number; back: number }
interface Squad { id: FormationId; men: Man[]; t: number }

/** The champion's stand-in (another feature's) has a health nobody has: it walks by its own rules. */
const own = (r: Raider): boolean => r.most < 1e5
const heavy = (r: Raider): boolean => r.kind === 'ram' && (own(r) || Math.abs(r.x) < PACE.middle)

export class WavePacer {
  formation: FormationId = 'skirmishers'
  readonly tension = new Tension()
  /** squads sent out in this wave */
  squads = 0
  private readonly raid: Raid
  private readonly rnd: () => number
  private readonly seen = new WeakSet<Raider>()
  private readonly marching: Squad[] = []
  private squad: Squad | null = null
  private phase: RaidPhase
  private wave: number
  private clock = 0
  /** ranks of the squad now setting out that are still to come, of how many; and its ram's place */
  private rows = 0
  private ranks = 1
  private ram: number | null = null
  private side = 1
  /** seconds since the last squad was complete */
  private waited = 0
  /** seconds since the wave began or its last ram set out */
  private held = 0
  /** on the field now: the raid's own, everybody's stand-ins with them, and whether a champion or a ram is among them */
  private living = 0
  private all = 0
  private engine = false
  private warned = false
  private size = 1
  private before = 2
  // (made once and used again each frame: a raid on a phone leaves nothing to clear away between two events)
  private readonly events: PaceEvent[] = []
  private readonly fresh: Raider[] = []

  constructor(raid: Raid, seed = 1) {
    this.raid = raid
    this.rnd = makeRng(seed * 389 + 41)
    this.phase = raid.phase
    this.wave = raid.wave
    // (come upon in the middle of a wave: who is out already goes on as they are)
    for (const r of raid.raiders) this.seen.add(r)
  }

  private get inside(): Required<Inside> | null {
    const i = this.raid as unknown as Inside
    return Array.isArray(i.owed) && typeof i.until === 'number' ? (i as Required<Inside>) : null
  }

  /** What the next wave will march as. Its rams are the raid's own numbers: nobody has settled that wave yet. */
  get coming(): FormationId {
    return formationOf(this.raid.wave + 1, RAID.waves, waveRams(this.raid.wave + 1))
  }

  /** Raiders near the gate now. */
  near(): number {
    let n = 0
    for (const r of this.raid.raiders) if (r.hp > 0 && r.z < PACE.near) n++
    return n
  }

  /** Once a frame, after the raid and whoever settles its waves. `dt`: seconds the raid itself has moved on. What it gives
      back is the same list each time: read it before the next call. */
  update(dt: number, city: CityState): readonly PaceEvent[] {
    const out = this.events
    out.length = 0
    if (!(dt > 0)) return out
    const { raid } = this
    this.tension.step(dt, city)
    if (raid.phase !== this.phase || raid.wave !== this.wave) this.turn(city, out)
    if (raid.phase === 'wave') this.assault(dt, out)
    else if ((raid.phase === 'muster' || raid.phase === 'rest') && !this.warned && raid.left > 1 && raid.left <= PACE.warn) {
      this.warned = true
      out.push({ type: 'warning', formation: this.coming, wave: raid.wave + 1, rams: waveRams(raid.wave + 1) })
    }
    return out
  }

  private turn(city: CityState, out: PaceEvent[]): void {
    const { raid } = this
    this.phase = raid.phase
    this.wave = raid.wave
    this.marching.length = 0
    this.squad = null
    if (raid.phase === 'wave') {
      const { owed } = this.inside ?? {}
      let rams = owed ? count(owed).ram : 0
      for (const r of raid.raiders) if (r.kind === 'ram' && r.hp > 0 && own(r)) rams++
      this.formation = formationOf(raid.wave, RAID.waves, rams)
      this.clock = this.waited = this.held = this.squads = 0
      this.size = Math.max(1, raid.remaining)
      this.before = city.gate + city.men
      // the raid has let its first rank go already: that is a squad of its own, ahead of the rest
      this.begin(1)
      out.push({ type: 'wave', formation: this.formation, wave: raid.wave, rams })
    } else if (raid.phase === 'rest') {
      this.warned = false
      const planned = raid.left
      // (called at once: then there is no rest to be longer)
      if (planned > 1) raid.left = restFor(planned, city, this.before - city.gate - city.men)
      out.push({ type: 'rest', wave: raid.wave, seconds: raid.left, longer: raid.left > planned + 1 })
    } else if (raid.over) out.push({ type: 'over', held: raid.phase === 'held' })
  }

  /** The next `ranks` ranks are one squad. */
  private begin(ranks: number): void {
    this.rows = this.ranks = ranks
    this.ram = null
    this.squad = { id: this.formation, men: [], t: 0 }
    this.marching.push(this.squad)
    this.squads++
  }

  private assault(dt: number, out: PaceEvent[]): void {
    this.clock += dt
    this.held += dt
    const { fresh } = this
    fresh.length = this.living = this.all = 0
    this.engine = false
    for (const r of this.raid.raiders) {
      const mine = own(r)
      if (mine && !this.seen.has(r)) fresh.push(r)
      if (r.hp <= 0) continue
      this.all++
      if (mine) this.living++
      if (heavy(r)) this.engine = true
    }
    // (several at once after a long step: a rank is a rank)
    for (let i = 0; i < fresh.length; i += RAID.rank) {
      if (this.rows <= 0) this.begin(1)
      this.place(fresh.slice(i, i + RAID.rank))
    }
    this.queue(dt, out)
    this.march(dt)
  }

  private place(men: readonly Raider[]): void {
    const rank = this.ranks - this.rows
    const kinds = men.map((r) => r.kind)
    if (kinds.includes('ram')) this.held = 0
    if (this.ram === null && kinds.includes('ram')) this.ram = 2 * (this.side = -this.side)
    const at = slots(this.formation, kinds, rank, this.ram, this.rnd)
    men.forEach((r, i) => {
      this.seen.add(r)
      // (already struck, or further on than it could be: a long step. It walks on from there)
      if (r.z < RAID.from - 4) return
      const { x, back } = at[i]
      r.x = x
      r.z = RAID.from + back
      r.lane = laneOf(r.kind, x)
      this.squad!.men.push({ r, x, back })
    })
    this.rows--
    this.waited = 0
  }

  /** May a ram go now: the road is clear of its like, or this one has waited long enough. */
  private get engines(): boolean {
    return this.engine ? this.held >= PACE.engine : this.clock >= PACE.first
  }

  /** Puts the next squad at the head of the raid's queue and says how many ranks it has. 0: only rams and their escort are
      left, and it is not their time yet. */
  private sort(): number {
    const { owed } = this.inside ?? {}
    if (!owed?.length) return 0
    const left = count(owed)
    const { ram } = left
    const men = left.blade + left.torch
    const go = ram === 0 || this.engines
    const ranks = go ? squadRanks(this.formation, owed.length) : ranksBefore(this.formation, men, ram)
    if (!ranks) return 0
    if (!go) left.ram = 0
    const first = compose(this.formation, left, ranks)
    if (!go) left.ram = ram
    const rest: RaiderKind[] = []
    for (const k of go ? QUEUE : QUEUE_HELD) for (let n = left[k]; n > 0; n--) rest.push(k)
    owed.splice(0, owed.length, ...first, ...rest)
    return ranks
  }

  private queue(dt: number, out: PaceEvent[]): void {
    const { inside } = this
    if (!inside?.owed.length) return
    if (this.rows > 0) {
      inside.until = Math.min(inside.until, PACE.rank)
      return
    }
    this.waited += dt
    const settled = this.clock >= PACE.settle
    const aim = goal(this.raid.wave, RAID.waves, 1 - (this.all + inside.owed.length) / this.size)
    const tense = this.tension.value
    let wait = Math.min(PACE.longest, FORMATIONS[this.formation].beat * stretch(tense, aim))
    if (this.living >= PACE.crush) wait = PACE.longest
    else if (this.living <= PACE.few && tense < 0.6) wait = Math.min(wait, PACE.quiet)
    if (!settled || this.waited < wait) {
      // (a little more than that: this gives the word, not the raid's clock, which still goes on if this ever stops)
      inside.until = Math.max(0, wait - this.waited) + PACE.spare
      return
    }
    const ranks = this.sort()
    if (!ranks) {
      inside.until = PACE.spare
      return
    }
    this.begin(ranks)
    inside.until = 0
    out.push({ type: 'squad', formation: this.formation, wave: this.raid.wave, rams: inside.owed[0] === 'ram' ? 1 : 0 })
  }

  /** Keeps the lines: whoever is ahead of the slowest, or faster than the formation, is held back a little. */
  private march(dt: number): void {
    for (let i = this.marching.length - 1; i >= 0; i--) {
      const s = this.marching[i]
      const f = FORMATIONS[s.id]
      s.t += dt
      let kept = 0
      let ram = false
      for (const m of s.men) {
        if (!this.keeps(m, f.breaks)) continue
        s.men[kept++] = m
        if (m.r.kind === 'ram') ram = true
      }
      s.men.length = kept
      if (s !== this.squad && (!s.men.length || s.t > PACE.most)) {
        this.marching.splice(i, 1)
        continue
      }
      if (!f.close || s.t > PACE.most) continue
      let front = Infinity
      for (const m of s.men) front = Math.min(front, m.r.z - m.back)
      let slowest = front
      for (const m of s.men) {
        const at = m.r.z - m.back
        // (one who is frozen or on the ground does not stop the rest)
        if (at - front < PACE.reach && m.r.stun <= 0 && m.r.slow <= PACE.touch) slowest = Math.max(slowest, at)
      }
      // (a push without a ram left has no reason to crawl)
      const pace = s.id === 'siege-push' && !ram ? FORMATIONS['shield-wall'].pace : ram ? RAID.speed.ram : f.pace
      for (const { r, back } of s.men) {
        if (r.slow > PACE.touch) continue
        const ahead = slowest - (r.z - back) - PACE.slack
        const drag = Math.max(0, 1 - pace / RAID.speed[r.kind], clamp(ahead / 2, 0, PACE.hold))
        if (drag <= 0) continue
        r.slow = PACE.touch
        r.drag = drag
      }
    }
  }

  private keeps({ r, x }: Man, breaks: number): boolean {
    // (thrown aside, or gone off to a ladder: no longer one of them)
    return r.hp > 0 && r.z > breaks && r.y < 0.5 && Math.abs(r.x - x) < PACE.stray
  }
}
