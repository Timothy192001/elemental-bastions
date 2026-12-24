// The repair crews: masons, carpenters and bucket carriers who come out between waves, mend the walls and put fires out,
// and run for cover when the next wave comes. Pure; they walk on `CrewGround` and work on `WallDamage` / `FireSpread`.
import { clamp } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'
import type { BreachOpening, WallEvent, WallPart } from '../../siege/walls/index.ts'
import type { CrewGround } from './crewGround.ts'
import type { FireSpread } from './fireSpread.ts'
import type { WallDamage } from './wallDamageStates.ts'

export const CREW = {
  /** Metres a second out to a job, to a fire, and to cover. */
  walk: 2.6,
  hurry: 4.2,
  flee: 5,
  /** Share of a part's full health one pair of hands mends a second. */
  mends: 0.017,
  /** A hammer blow, and a bucket: seconds each, and the share of it at which it lands. */
  blow: 0.9,
  bucket: 1.7,
  lands: 0.55,
  /** How far from a wall's inner face and from a burning house they stand, and how far apart (m). */
  offWall: 1.2,
  offFire: 2.4,
  apart: 1.7,
  /** Seconds between two of a crew leaving the door. */
  file: 0.7,
  /** Crews on one job at most. */
  onGap: 2,
  onBlaze: 2,
} as const

export type CrewTrade = 'mason' | 'carpenter' | 'bearer'
const TRADES: readonly CrewTrade[] = ['mason', 'carpenter', 'bearer']

export type CrewTask = 'indoors' | 'moving' | 'mending' | 'dousing' | 'waiting'
export type CrewState = 'indoors' | 'going' | 'working' | 'returning'
export type CrewJob = { kind: 'wall' | 'fire'; id: string }

export interface Worker {
  readonly id: number
  readonly crew: number
  readonly trade: CrewTrade
  x: number
  z: number
  /** 0 looks along +z, as everywhere in the game. */
  yaw: number
  task: CrewTask
  /** Ground speed now, metres walked so far, and seconds at the present task: what a walk and a stroke are drawn from. */
  speed: number
  walked: number
  t: number
  way: Point[]
  /** Seconds before they set off. */
  wait: number
}

export interface Crew {
  readonly id: number
  readonly home: Point
  /** Goes out to fires even while a wave is on. */
  readonly fireWatch: boolean
  state: CrewState
  job: CrewJob | null
  readonly workers: readonly Worker[]
}

export type CrewEvent =
  | { type: 'crew'; what: 'out' | 'working' | 'done'; crew: number; job: CrewJob }
  | { type: 'crew'; what: 'home'; crew: number }
  /** One stroke landed: a hammer on the wall, or a bucket on the fire. For sounds and splashes. */
  | { type: 'stroke'; what: 'hammer' | 'water'; worker: number; x: number; z: number; id: string }

export interface CrewWorld {
  ground: CrewGround
  damage: WallDamage
  fire: FireSpread
  /** Between waves everybody works; during one only the fire watch, and only while no gap stands open. */
  between: boolean
  /** What the player wants done first. */
  first: string | null
  clear?: (o: BreachOpening) => boolean
  /** The walls' own events from mending are added here. */
  wallEvents: WallEvent[]
}

export interface CrewOptions {
  homes: readonly Point[]
  /** 3 crews of 3 by default. */
  crews?: number
  hands?: number
  /** How many crews also go out to fires during a wave (1). */
  fireWatch?: number
  /** How fast they mend against the usual (1): more for short breaks between waves. */
  pace?: number
}

const same = (a: CrewJob | null, b: CrewJob): boolean => a?.kind === b.kind && a.id === b.id

export class RepairCrews {
  readonly crews: readonly Crew[]
  readonly workers: readonly Worker[]
  /** Share of a part's full health a pair of hands mends a second. */
  readonly mends: number
  private events: CrewEvent[] = []
  /** Jobs nobody could find a way to, and the seconds until they look again. */
  private readonly barred = new Map<string, number>()

  constructor(o: CrewOptions) {
    if (!o.homes.length) throw new Error('crews: nowhere to live')
    const count = clamp(Math.floor(o.crews ?? 3), 0, 8), hands = clamp(Math.floor(o.hands ?? 3), 1, 4)
    this.mends = CREW.mends * Math.max(0, o.pace ?? 1)
    this.crews = Array.from({ length: count }, (_, id) => {
      const home = o.homes[id % o.homes.length]
      const workers = Array.from({ length: hands }, (_, i): Worker => ({
        id: id * hands + i, crew: id, trade: TRADES[i % TRADES.length],
        x: home.x, z: home.z, yaw: 0, task: 'indoors', speed: 0, walked: 0, t: 0, way: [], wait: 0,
      }))
      return { id, home, fireWatch: id < (o.fireWatch ?? 1), state: 'indoors', job: null, workers }
    })
    this.workers = this.crews.flatMap((c) => c.workers)
  }

  /** Nobody has anything left to do and everybody is in. */
  get idle(): boolean {
    return this.crews.every((c) => c.state === 'indoors')
  }

  update(dt: number, w: CrewWorld): CrewEvent[] {
    if (dt > 0) {
      for (const [id, t] of this.barred) if (t > dt) this.barred.set(id, t - dt); else this.barred.delete(id)
      for (const c of this.crews) this.step(c, dt, w)
    }
    const out = this.events
    this.events = []
    return out
  }

  /** The best thing for a crew to do now, or null. */
  jobFor(c: Crew, w: CrewWorld): CrewJob | null {
    const watch = c.fireWatch && !w.damage.walls.openings.length
    if (!w.between && !watch) return null
    const at = c.workers[0]
    let best: CrewJob | null = null, top = 0
    const offer = (job: CrewJob, worth: number, x: number, z: number, most: number): void => {
      if (this.barred.has(job.id) || this.crews.filter((o) => o !== c && same(o.job, job)).length >= most) return
      const v = worth + (w.first === job.id ? 20 : 0) - Math.hypot(x - at.x, z - at.z) * 0.02
      if (v > top) {
        top = v
        best = job
      }
    }
    for (const s of w.fire.states)
      if (s.fire > 0) offer({ kind: 'fire', id: s.building.id }, 6 + s.fire * 3, s.building.x, s.building.z, s.phase === 'blazing' ? CREW.onBlaze : 1)
    if (w.between)
      for (const r of w.damage.records) {
        const p = r.part, share = w.damage.workLeft(p.id) / p.maxHp
        // (a scratch is not worth the walk, unless they are at it already)
        if (share < 0.02 && !same(c.job, { kind: 'wall', id: p.id })) continue
        const down = p.hp <= 0
        offer({ kind: 'wall', id: p.id }, 2 + share * 4 + (down ? 3 : 0) + (p.kind === 'gate' ? 1 : 0), (p.box.minX + p.box.maxX) / 2, (p.box.minZ + p.box.maxZ) / 2, down ? CREW.onGap : 1)
      }
    return best
  }

  private unfinished(c: Crew, w: CrewWorld): boolean {
    const j = c.job
    if (!j) return false
    if (j.kind === 'fire') return (w.between || (c.fireWatch && !w.damage.walls.openings.length)) && (w.fire.state(j.id)?.fire ?? 0) > 0
    return w.between && w.damage.workLeft(j.id) > 1e-6
  }

  private step(c: Crew, dt: number, w: CrewWorld): void {
    if (c.job && !this.unfinished(c, w)) {
      const over = c.job.kind === 'fire' ? !((w.fire.state(c.job.id)?.fire ?? 0) > 0) : w.damage.workLeft(c.job.id) <= 1e-6
      if (over && c.state === 'working') this.events.push({ type: 'crew', what: 'done', crew: c.id, job: c.job })
      c.job = null
    }
    if (!c.job) {
      const job = this.jobFor(c, w)
      if (job) this.send(c, job, w)
      else if (c.state === 'going' || c.state === 'working') this.recall(c, w)
    }
    const speed = c.state === 'returning' ? (w.between ? CREW.walk : CREW.flee) : c.job?.kind === 'fire' ? CREW.hurry : CREW.walk
    let arrived = 0
    for (const m of c.workers) {
      m.t += dt
      if (m.task === 'moving' || m.task === 'waiting') this.walk(m, dt, speed)
      if (m.way.length || m.wait > 0 || m.task === 'indoors') continue
      if (c.state === 'returning') {
        this.set(m, 'indoors')
        continue
      }
      arrived++
      if (c.job) this.work(m, c.job, dt, w)
    }
    if (c.state === 'going' && arrived > 0 && c.job) {
      c.state = 'working'
      this.events.push({ type: 'crew', what: 'working', crew: c.id, job: c.job })
    } else if (c.state === 'returning' && c.workers.every((m) => m.task === 'indoors')) {
      c.state = 'indoors'
      this.events.push({ type: 'crew', what: 'home', crew: c.id })
    }
  }

  private send(c: Crew, job: CrewJob, w: CrewWorld): void {
    const fellows = this.crews.filter((o) => o !== c && same(o.job, job)).length
    const spots = job.kind === 'wall' ? wallSpots(w.damage.record(job.id)!.part, c.workers.length, fellows) : fireSpots(w.fire.state(job.id)!.building, c.workers[0], c.workers.length, fellows)
    const ways = c.workers.map((m, i) => w.ground.route(m, spots[i]))
    // (a yard with no way there: they stay where they are rather than walk through a house)
    if (ways.some((r) => !r)) {
      this.barred.set(job.id, 5)
      if (c.state === 'going' || c.state === 'working') this.recall(c, w)
      return
    }
    c.job = job
    c.state = 'going'
    c.workers.forEach((m, i) => {
      m.wait = m.task === 'indoors' ? i * CREW.file : 0
      m.way = ways[i]!
      this.set(m, m.wait > 0 ? 'waiting' : 'moving')
    })
    this.events.push({ type: 'crew', what: 'out', crew: c.id, job })
  }

  private recall(c: Crew, w: CrewWorld): void {
    c.state = 'returning'
    for (const m of c.workers) {
      // (whoever is still behind the door stays there)
      if (m.task === 'indoors' || m.wait > 0) {
        m.wait = 0
        m.way = []
        this.set(m, 'indoors')
        continue
      }
      m.way = w.ground.route(m, c.home) ?? []
      this.set(m, 'moving')
    }
  }

  private walk(m: Worker, dt: number, speed: number): void {
    if (m.wait > 0) {
      m.wait = Math.max(0, m.wait - dt)
      if (m.wait > 0) return
      this.set(m, 'moving')
    }
    let left = speed * dt
    m.speed = m.way.length ? speed : 0
    while (left > 0 && m.way.length) {
      const g = m.way[0], dx = g.x - m.x, dz = g.z - m.z, d = Math.hypot(dx, dz)
      if (d > 1e-6) turn(m, Math.atan2(dx, dz), dt)
      const s = Math.min(d, left)
      if (d > 1e-6) {
        m.x += (dx / d) * s
        m.z += (dz / d) * s
      }
      m.walked += s
      left -= s
      if (s >= d - 1e-6) m.way.shift()
      if (d <= 1e-6) continue
    }
  }

  private work(m: Worker, job: CrewJob, dt: number, w: CrewWorld): void {
    const wall = job.kind === 'wall'
    const task: CrewTask = wall ? 'mending' : 'dousing'
    if (m.task !== task) {
      m.speed = 0
      this.set(m, task)
      // (not all in time with each other)
      m.t = (m.id * 0.37) % 0.6
    }
    const beat = wall ? CREW.blow : CREW.bucket
    const strokes = (t: number): number => Math.floor(t / beat + 1 - CREW.lands)
    const landed = strokes(m.t) > strokes(m.t - dt)
    if (wall) {
      const p = w.damage.record(job.id)!.part
      turn(m, Math.atan2(p.outX, p.outZ), dt)
      w.wallEvents.push(...w.damage.mend(job.id, this.mends * p.maxHp * dt, w.clear))
    } else {
      const b = w.fire.state(job.id)!.building
      turn(m, Math.atan2(b.x - m.x, b.z - m.z), dt)
      if (landed) w.fire.douse(job.id)
    }
    if (landed) this.events.push({ type: 'stroke', what: wall ? 'hammer' : 'water', worker: m.id, x: m.x, z: m.z, id: job.id })
  }

  private set(m: Worker, task: CrewTask): void {
    m.task = task
    m.t = 0
    if (task !== 'moving') m.speed = 0
  }
}

function turn(m: Worker, yaw: number, dt: number): void {
  const d = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw))
  m.yaw += d * (1 - Math.exp(-dt * 10))
}

/** Places in a row before a part's inner face; a second crew takes those outside the first. */
function wallSpots(p: WallPart, hands: number, fellows: number): Point[] {
  const { minX, maxX, minZ, maxZ } = p.box
  const thick = p.outZ ? maxZ - minZ : maxX - minX, long = p.outZ ? maxX - minX : maxZ - minZ
  const off = -(thick / 2 + CREW.offWall)
  return Array.from({ length: hands }, (_, i) => {
    const n = i + fellows * hands
    const u = clamp((n % 2 ? 1 : -1) * Math.ceil(n / 2) * CREW.apart, -long / 2 + 0.4, long / 2 - 0.4)
    return { x: (minX + maxX) / 2 + u * p.outZ + off * p.outX, z: (minZ + maxZ) / 2 - u * p.outX + off * p.outZ }
  })
}

/** Places round a burning building, on the side they come from; a second crew takes the other side. */
function fireSpots(b: { x: number; z: number; halfX: number; halfZ: number }, from: Point, hands: number, fellows: number): Point[] {
  const a0 = Math.atan2(from.x - b.x, from.z - b.z) + fellows * Math.PI
  const r = Math.max(b.halfX, b.halfZ) + CREW.offFire
  return Array.from({ length: hands }, (_, i) => {
    const a = a0 + ((i - (hands - 1) / 2) * CREW.apart) / r
    const s = Math.sin(a), k = Math.cos(a)
    // out to the building's own edge, then the stand-off
    const edge = Math.min(b.halfX / Math.max(1e-6, Math.abs(s)), b.halfZ / Math.max(1e-6, Math.abs(k)))
    return { x: b.x + s * (edge + CREW.offFire), z: b.z + k * (edge + CREW.offFire) }
  })
}
