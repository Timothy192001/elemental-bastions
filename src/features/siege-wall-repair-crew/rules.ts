// The rampart crew (pure: no page, no Three): two pairs of engineers who stand ready at the head of the front stairs, run
// along the wall walk to its worst sections when they are ordered to, mend them with hammers and run back.
// Wall health and what mending may reach are the walls' own (`WallDamage`): nothing of that is kept here.
import { CREW as YARD, type Worker } from '../../bases/city-expansion/wall-damage-repair/index.ts'
import type { RampartPlan } from '../../bases/city-expansion/wall-defense/index.ts'

export const CREW = {
  /** seconds until the order can be given again */
  cooldown: 30,
  /** one order: sections a pair sees to at most, and seconds after which it begins no new one */
  sections: 2,
  shift: 20,
  /** share of a section's full health one order gives back at most, and seconds that takes two pairs of hands */
  wall: { gives: 0.35, takes: 7 },
  gate: { gives: 0.1, takes: 8 },
  /** less than this share to mend is not worth the run */
  least: 0.03,
  run: 5.2,
  accel: 16,
  /** they run on the yard's side of the walk, behind the archers: this far from its rail (m) */
  lane: 0.45,
  /** and work this far from the merlon they mend */
  reach: 0.6,
  /** a raider up on the wall this near stops the work (m) */
  danger: 6,
  /** seconds a finished ring stays */
  done: 0.9,
  step: 0.05,
} as const

interface Spot { x: number; z: number }

/** One stretch of the front wall, as the crew needs it. */
export interface Section {
  readonly id: string
  readonly gate: boolean
  readonly minX: number
  readonly maxX: number
  readonly maxHp: number
  hp: number
}

export interface CrewWorld {
  /** the front wall's sections; read anew each time */
  readonly sections: readonly Section[]
  /** health that can still be mended on one */
  workLeft: (id: string) => number
  mend: (id: string, health: number) => void
  /** raiders who have come over the wall */
  readonly onWall: readonly { x: number }[]
}

export interface Job {
  readonly id: string
  /** health to give, and given */
  readonly need: number
  given: number
  /** where the ring hangs (x) */
  readonly x: number
  /** seconds since it was finished, or -1 */
  over: number
}

export type PairState = 'ready' | 'going' | 'working' | 'returning'

export interface Pair {
  readonly id: number
  readonly home: readonly Spot[]
  readonly hands: readonly Worker[]
  state: PairState
  job: Job | null
  /** sections begun since the order */
  begun: number
}

/** A hammer has come down: where on the stone. */
export interface Stroke { x: number; z: number; worker: number }

const TRADES = ['mason', 'bearer', 'mason', 'bearer'] as const

export class RampartCrew {
  readonly pairs: readonly Pair[]
  readonly workers: readonly Worker[]
  /** jobs just finished, whose rings still show */
  readonly finished: Job[] = []
  readonly strokes: Stroke[] = []
  /** seconds until the next order, and how long the last one has been going on */
  wait = 0
  private shift = 0
  /** sections taken in hand since the order: each once */
  private readonly taken = new Set<string>()
  private readonly face: number
  private readonly lane: number
  private readonly merlons: readonly number[]

  constructor(plan: RampartPlan) {
    const front = plan.merlons.filter((m) => m.side === 'front')
    // (the bastions' own merlons stand further out)
    this.face = Math.min(...front.map((m) => m.minZ))
    this.merlons = front.filter((m) => m.minZ < this.face + 0.1).map((m) => (m.minX + m.maxX) / 2)
    const deck = plan.floors.find((f) => f.id === 'deck-front')!
    this.lane = deck.minZ + 0.3 + CREW.lane
    const stairs = plan.stairs.filter((s) => s.side === 'front').sort((a, b) => a.top.x - b.top.x)
    this.pairs = stairs.map((s, id): Pair => {
      // the far end of the landing, out of the way of whoever comes up
      const x = s.top.x + Math.sign(s.top.x) * 0.75
      const home = [{ x, z: s.top.z + 0.65 }, { x, z: s.top.z - 0.55 }]
      const hands = home.map((h, i): Worker => ({
        id: id * 2 + i, crew: id, trade: TRADES[id * 2 + i] ?? 'mason', x: h.x, z: h.z, yaw: 0, task: 'moving', speed: 0, walked: 0, t: i * 0.7, way: [], wait: 0,
      }))
      return { id, home, hands, state: 'ready', job: null, begun: 0 }
    })
    this.workers = this.pairs.flatMap((p) => p.hands)
  }

  get busy(): boolean {
    return this.pairs.some((p) => p.job)
  }

  /** 0-1 of the sections in hand. */
  get progress(): number {
    let need = 0
    let given = 0
    for (const { job } of this.pairs) if (job) {
      need += job.need
      given += job.given
    }
    return need ? given / need : 0
  }

  private worth(s: Section, w: CrewWorld): boolean {
    return s.hp > 0 && w.workLeft(s.id) >= s.maxHp * CREW.least
  }

  /** Sections worth the run now. */
  hurt(w: CrewWorld): Section[] {
    return w.sections.filter((s) => this.worth(s, w))
  }

  /** Null: they are off. Otherwise why not: the seconds still to wait, or nothing to mend (0). */
  order(w: CrewWorld): number | null {
    if (this.wait > 0) return this.wait
    if (!this.hurt(w).length) return 0
    this.wait = CREW.cooldown
    this.shift = 0
    this.taken.clear()
    for (const p of this.pairs) if (p.job) this.taken.add(p.job.id)
    for (const p of this.pairs) p.begun = 0
    this.share(w)
    return null
  }

  /** Tools down and back, whatever is in hand (the raid is over). */
  recall(): void {
    for (const p of this.pairs) if (p.job) {
      p.job = null
      this.home(p)
    }
  }

  update(dt: number, w: CrewWorld): void {
    this.strokes.length = 0
    for (let left = dt; left > 1e-6; left -= CREW.step) this.step(Math.min(CREW.step, left), w)
  }

  private step(dt: number, w: CrewWorld): void {
    this.wait = Math.max(0, this.wait - dt)
    this.shift += dt
    for (let i = this.finished.length - 1; i >= 0; i--) if ((this.finished[i].over += dt) > CREW.done) this.finished.splice(i, 1)
    for (const p of this.pairs) {
      const { job } = p
      if (job && (w.workLeft(job.id) <= 0 || job.given >= job.need - 1e-6 || !w.sections.some((s) => s.id === job.id && s.hp > 0))) {
        if (job.given > 0) {
          job.over = 0
          this.finished.push(job)
        }
        p.job = null
        this.next(p, w)
      }
      let there = 0
      for (const m of p.hands) {
        m.t += dt
        if (m.way.length) this.run(m, dt)
        else {
          m.speed = 0
          if (p.job) {
            there++
            this.work(m, p.job, dt, w)
          } else this.turn(m, 0, dt)
        }
      }
      if (p.job && there) p.state = 'working'
      if (!p.job && p.hands.every((m) => !m.way.length)) p.state = 'ready'
    }
  }

  /** The worst sections to the pairs that are free, so that they run as little as can be. */
  private share(w: CrewWorld): void {
    const free = this.pairs.filter((p) => !p.job)
    const todo: Section[] = []
    for (let i = 0; i < free.length; i++) {
      const s = this.worst(w, 0, 0, todo)
      if (s) todo.push(s)
    }
    const far = (p: Pair, s: Section): number => Math.abs((s.minX + s.maxX) / 2 - p.hands[0].x)
    while (todo.length) {
      let [p, s] = [free[0], todo[0]]
      // (two and two: whichever way round is shorter in all; one: the nearer pair)
      if (todo.length > 1 && free.length > 1) {
        if (far(free[0], todo[1]) + far(free[1], todo[0]) < far(free[0], todo[0]) + far(free[1], todo[1])) s = todo[1]
      } else for (const o of free) if (far(o, s) < far(p, s)) p = o
      free.splice(free.indexOf(p), 1)
      todo.splice(todo.indexOf(s), 1)
      this.begin(p, s, w)
    }
  }

  /** `near`: what a metre away from `x` counts for. */
  private worst(w: CrewWorld, x: number, near: number, not: readonly Section[] = []): Section | null {
    let best: Section | null = null
    let top = -Infinity
    for (const s of w.sections) {
      if (!this.worth(s, w) || this.taken.has(s.id) || not.includes(s)) continue
      // a gate that falls loses the city
      const v = 1 - s.hp / s.maxHp + (s.gate ? 0.25 : 0) - Math.abs((s.minX + s.maxX) / 2 - x) * near
      if (v > top) {
        top = v
        best = s
      }
    }
    return best
  }

  /** On to another section, or home. */
  private next(p: Pair, w: CrewWorld): void {
    const s = p.begun < CREW.sections && this.shift < CREW.shift ? this.worst(w, p.hands[0].x, 0.004) : null
    if (s) this.begin(p, s, w)
    else this.home(p)
  }

  private begin(p: Pair, s: Section, w: CrewWorld): void {
    const at = this.places(s, p.hands[0].x)
    const { gives } = s.gate ? CREW.gate : CREW.wall
    p.begun++
    this.taken.add(s.id)
    p.state = 'going'
    p.job = { id: s.id, need: Math.min(s.maxHp * gives, w.workLeft(s.id)), given: 0, x: (at[0] + at[1]) / 2, over: -1 }
    p.hands.forEach((m, i) => this.send(m, { x: at[i], z: this.face - CREW.reach }))
  }

  /** Two merlons side by side near a section's middle: between them is an archer's place, not theirs. The nearer is the last one's. */
  private places(s: Section, from: number): [number, number] {
    const mid = (s.minX + s.maxX) / 2
    const [a, b] = this.merlons.filter((x) => x > s.minX && x < s.maxX).sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid))
    // (so that they do not run through each other)
    return Math.abs(a - from) > Math.abs(b - from) ? [a, b] : [b, a]
  }

  private home(p: Pair): void {
    if (p.state === 'ready') return
    p.state = 'returning'
    p.hands.forEach((m, i) => this.send(m, p.home[i]))
  }

  private send(m: Worker, to: Spot): void {
    const landing = m.z < this.lane - 0.1
    const down = to.z < this.lane - 0.1
    // one behind the other, not side by side
    m.way = [{ x: landing ? m.x - Math.sign(m.x) * 0.5 : m.x, z: this.lane }, { x: down ? to.x - Math.sign(to.x) * 0.5 : to.x, z: this.lane }, to]
    m.task = 'moving'
    m.t = 0
  }

  private run(m: Worker, dt: number): void {
    let rest = 0
    let { x, z } = m
    for (const g of m.way) {
      rest += Math.hypot(g.x - x, g.z - z)
      ;({ x, z } = g)
    }
    // off the mark, and coming to a stand
    m.speed = Math.min(CREW.run, m.speed + CREW.accel * dt, Math.max(0.8, Math.sqrt(2 * CREW.accel * rest)))
    let left = m.speed * dt
    while (left > 1e-9 && m.way.length) {
      const g = m.way[0]
      const dx = g.x - m.x
      const dz = g.z - m.z
      const d = Math.hypot(dx, dz)
      if (d <= left) {
        m.x = g.x
        m.z = g.z
        m.way.shift()
      } else {
        m.x += (dx / d) * left
        m.z += (dz / d) * left
        this.turn(m, Math.atan2(dx, dz), dt)
      }
      m.walked += Math.min(d, left)
      left -= d
    }
  }

  private work(m: Worker, job: Job, dt: number, w: CrewWorld): void {
    if (w.onWall.some((r) => Math.abs(r.x - m.x) < CREW.danger)) {
      m.task = 'moving'
      return
    }
    if (m.task !== 'mending') {
      m.task = 'mending'
      // (not in time with each other)
      m.t = (m.id * 0.37) % 0.5
    }
    this.turn(m, 0, dt)
    const s = w.sections.find((o) => o.id === job.id)
    if (!s) return
    const { gives, takes } = s.gate ? CREW.gate : CREW.wall
    const give = Math.min((s.maxHp * gives * dt) / (takes * 2), job.need - job.given, w.workLeft(job.id))
    if (give > 0) {
      w.mend(job.id, give)
      job.given += give
    }
    const blows = (t: number): number => Math.floor(t / YARD.blow + 1 - YARD.lands)
    if (blows(m.t) > blows(m.t - dt)) this.strokes.push({ x: m.x, z: this.face, worker: m.id })
  }

  private turn(m: Worker, yaw: number, dt: number): void {
    const d = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw))
    m.yaw += d * (1 - Math.exp(-dt * 12))
  }
}
