// The crew on one raid: its rules on that raid's walls and clock, its people, sparks and rings in that raid's scene. Made
// with the raid, so that its few shaders are ready long before the first order; `dispose` takes everything away again.
import { FACTION_COLORS } from '../../bases/core/index.ts'
import { CrewFigures } from '../../bases/city-expansion/wall-damage-repair/crewFigures.ts'
import type { CityDefense, CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { CrewMarks, MARKS, type RingView } from './marks.ts'
import { CREW, RampartCrew, type CrewWorld, type Section } from './rules.ts'

/** Where the hammer meets the merlon, and where the ring hangs, over the walk (m). */
const HIT = 1.22
const RING = 2.75
/** A tab that was away: no more than this of it is made up for (s). */
const LONGEST = 60

export interface CrewView {
  /** sections worth the run; how bad the worst is, 0-1 of its health gone */
  hurt: number
  worst: number
  /** seconds until the order can be given again */
  wait: number
  busy: boolean
  progress: number
}

export class RepairDetail {
  readonly raid: CityDefense
  readonly crew: RampartCrew
  private readonly world: CrewWorld
  private readonly figures: CrewFigures
  private readonly marks: CrewMarks
  private readonly rings: RingView[] = Array.from({ length: MARKS.rings }, () => ({ x: 0, share: 0, over: 0 }))
  private readonly up: { x: number }[] = []
  private readonly floor: number
  private readonly face: number
  private readonly sound: CityDefenseOptions['onSound']
  private readonly height = (): number => this.floor
  private clock: number

  constructor(raid: CityDefense) {
    this.raid = raid
    const { space, faction } = raid.walls
    const o = (raid as unknown as { o?: Partial<CityDefenseOptions> }).o
    this.sound = o?.onSound
    this.floor = space.plan.height
    this.face = space.plan.layout.walls.outer.maxZ
    this.crew = new RampartCrew(space.plan)
    const { damage, walls } = raid.city
    const sections = walls.parts.filter((p) => p.id.startsWith('front-') || p.kind === 'gate').map((p): Section => ({
      id: p.id, gate: p.kind === 'gate', minX: p.box.minX, maxX: p.box.maxX, maxHp: p.maxHp, get hp() { return p.hp },
    }))
    this.world = { sections, workLeft: (id) => damage.workLeft(id), mend: (id, health) => void damage.mend(id, health), onWall: this.up }
    this.figures = new CrewFigures(faction, this.crew.workers.length, !!o?.shadows)
    this.figures.group.name = 'rampart-crew'
    this.marks = new CrewMarks(FACTION_COLORS[faction].accent, o?.quality ?? 'low', o?.seed ?? 1)
    this.figures.group.add(this.marks.group)
    raid.group.add(this.figures.group)
    this.clock = this.time
    this.draw(0)
  }

  /** (a cannon counts the seconds since it fired, and only while the raid moves) */
  private get time(): number {
    return this.raid.walls.cannons.list[0]?.since ?? 0
  }

  /** Null: they run. Otherwise the seconds still to wait, or 0: nothing to mend. */
  order(): number | null {
    return this.raid.raid.over ? 0 : this.crew.order(this.world)
  }

  /** Once a frame, however much of the raid's time has gone by. */
  update(): void {
    const now = this.time
    const dt = Math.min(LONGEST, now >= this.clock ? now - this.clock : now)
    this.clock = now
    if (dt <= 0) return
    if (this.raid.raid.over) this.crew.recall()
    this.up.length = 0
    for (const r of this.raid.raid.raiders) if (r.hp > 0 && r.y > this.floor - 0.6 && r.z < this.face) this.up.push(r)
    this.crew.update(dt, this.world)
    for (const s of this.crew.strokes) {
      this.marks.burst(s.x, this.floor + HIT, s.z)
      this.sound?.({ by: 'element', cue: 'thump', size: 0.35 }, s)
    }
    this.draw(dt)
  }

  private draw(dt: number): void {
    let n = 0
    const ring = (x: number, share: number, over: number): void => {
      if (n >= this.rings.length) return
      const r = this.rings[n++]
      r.x = x
      r.share = share
      r.over = over
    }
    for (const { job, state } of this.crew.pairs) if (job && state === 'working') ring(job.x, job.given / job.need, 0)
    for (const j of this.crew.finished) ring(j.x, 1, Math.max(0, j.over / CREW.done))
    this.figures.update(this.crew.workers, this.height)
    this.marks.update(dt, this.floor, this.floor + RING, this.face - 0.3, this.rings, n)
  }

  view(): CrewView {
    const hurt = this.crew.hurt(this.world)
    return {
      hurt: hurt.length, worst: hurt.reduce((w, s) => Math.max(w, 1 - s.hp / s.maxHp), 0),
      wait: this.crew.wait, busy: this.crew.busy, progress: this.crew.progress,
    }
  }

  /** For scripts. */
  info(): CrewView & { at: { x: number; z: number; task: string; speed: number }[]; sparks: number; rings: number } {
    return { ...this.view(), ...this.marks.counts, at: this.crew.workers.map(({ x, z, task, speed }) => ({ x, z, task, speed })) }
  }

  dispose(): void {
    this.marks.dispose()
    this.figures.dispose()
  }
}
