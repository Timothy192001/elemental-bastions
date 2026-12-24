// The plan's siege engines at work in the siege (pure: no DOM, no Three). The match itself has no rules for them, so they
// go through its own doors: `strikeAt` for blows, so that breaches, sounds and pictures come of them as of any other blow,
// and the squads' own health and shields for what the tower mends. Numbers in `ENGINES`; run by `EngineTrain.step` once
// after each of the match's steps, in the match's own seconds.
import {
  planningSite, toWorldZ, wayTo, PLAN,
  type Deployment, type LaneId, type Point, type SiegeBrief, type TargetId,
} from '../../bases/city-expansion/attack-siege-planning/index.ts'
import type { HeroTarget } from '../../bases/integration/stage3/types.ts'
import type { SiegeSide } from '../../bases/siege/core/index.ts'

export type EngineRole = 'ram' | 'catapult' | 'tower'
/** What it is there for, as the HUD and the summary put it. */
export const ROLE_TEXT: Readonly<Record<EngineRole, { name: string; job: string }>> = {
  ram: { name: 'Ram', job: 'Gate' },
  catapult: { name: 'Catapult', job: 'Wave' },
  tower: { name: 'Tower', job: 'Ward' },
}

export const ENGINES = {
  /** Metres a second when pushed, and how far ahead of its road's first squad an engine goes: only a ram has a roof. */
  pace: 3.4,
  lead: { ram: 30, catapult: 1, tower: 1 },
  /** Squads of another road, or of the reserve, take over an engine whose own crew has fallen when they are this near. */
  borrow: 16,
  /** `every`: seconds between two blows; `siege`: what they take from the wall a second. A squad's element opens a gate
   *  within some ten seconds of getting there, so a ram has to be there first and hit hard to be worth a place. */
  ram: { every: 2.6, siege: 170 },
  catapult: {
    every: 6,
    siege: PLAN.engines.catapult.siege,
    /** Seconds a shot flies. */
    flight: 1.3,
    /** Where it comes down, it hits this many defenders at most, this near. */
    splash: 7,
    most: 4,
    damage: 36,
  },
  tower: {
    /** It stops this far from the wall and shelters every squad this near. */
    standOff: 12,
    radius: 18,
    /** A soldier's health a second, and the share of its strength a squad's shield gets back a second. */
    mend: 8,
    shield: 0.05,
    /** Once the wall is open it rolls in behind the squads, reaches this far there, and throws its element at the nearest
     *  defender, one at a time. */
    behind: 6,
    inside: 22,
    mendInside: 0.4,
    bolt: { every: 3, damage: 25 },
  },
} as const

/** The hero's blows on walls count this much more in the match (`MATCH.siege`); the test holds it against a real one. */
const HERO_ON_WALL = 2.2
/** A stretch of the wall among the match's targets (`heroTargets`): turrets are other heights, the gate is one of these. */
const WALL_TALL = 7

interface Man { x: number; z: number; hp: number; readonly maxHp: number }
export interface CrewBand {
  readonly id: string
  readonly q: { readonly side: string; readonly members: readonly Man[] }
  readonly proxy: { readonly x: number; readonly z: number }
  pool: number
  readonly poolMax: number
}

/** As much of a `SiegeMatch` as the engines touch. */
export interface EngineSiege {
  readonly stage: 'outer' | 'inner' | 'closed'
  readonly bands: ReadonlyMap<string, CrewBand>
  readonly scene: { readonly sections: readonly { id: string; x: number; z: number; up: boolean }[] }
  readonly events: { from: string; e: object }[]
  readonly o: SiegeBrief
  /** Once the wall is open: the squads as units, in the base's own frame, which is the world turned half round. */
  readonly inner: { readonly units: readonly { side: string; x: number; z: number; hp: number; soldiers: number; readonly each: number }[] } | null
  heroTargets(side: SiegeSide): readonly HeroTarget[]
  strikeAt(side: SiegeSide, id: number, damage: number, knock: number, x: number, z: number): boolean
  sectionShare(id: string): number
  own(side: SiegeSide): { left: number; total: number }
}

export type EngineState = 'waiting' | 'rolling' | 'working' | 'inside' | 'no-crew' | 'done'

export interface Engine extends Point {
  readonly id: string
  readonly role: EngineRole
  readonly name: string
  readonly lane: LaneId
  readonly target: TargetId
  readonly bands: readonly string[]
  /** The road it is pushed along, in the world, and how far it has come, metres. */
  readonly way: readonly Point[]
  readonly length: number
  gone: number
  state: EngineState
  /** Seconds to the next blow; a shot in the air. */
  wait: number
  flying: number
  /** Taken from the wall (its own health points), defenders felled, health and shield given back. */
  wall: number
  felled: number
  mended: number
}

const far = (a: Point, x: number, z: number): number => Math.hypot(a.x - x, a.z - z)
const lengthOf = (way: readonly Point[]): number => way.reduce((n, p, i) => n + (i ? far(way[i - 1], p.x, p.z) : 0), 0)

/** The road up to the place nearest to `end`'s z, then on to `end` itself. */
function roadTo(road: readonly Point[], start: Point, end: Point): Point[] {
  return [start, ...road.filter((p) => p.z > start.z + 1 && p.z < end.z - 1), end]
}

/** Puts `e` where `gone` metres of its way lead. */
function place(e: Engine): void {
  let left = e.gone
  for (let i = 1; i < e.way.length; i++) {
    const a = e.way[i - 1]
    const b = e.way[i]
    const d = far(a, b.x, b.z)
    if (left <= d || i === e.way.length - 1) {
      const k = d > 0 ? Math.min(1, left / d) : 1
      e.x = a.x + (b.x - a.x) * k
      e.z = a.z + (b.z - a.z) * k
      return
    }
    left -= d
  }
}

/** The engines of a confirmed plan. `towers`: the catapults that were built as elemental towers. `faceZ`: the wall's outer
 *  face in the match's world. */
export function buildEngines(brief: SiegeBrief, d: Pick<Deployment, 'engines' | 'lanes'>, faceZ: number, towers: ReadonlySet<string> = new Set()): Engine[] {
  const site = planningSite(brief)
  const world = (p: Point): Point => ({ x: p.x, z: toWorldZ(site, p.z, faceZ) })
  const count = new Map<EngineRole, number>()
  const list = d.engines.map((e) => ({ e, role: e.kind === 'catapult' && towers.has(e.id) ? 'tower' as const : e.kind }))
  return list.map(({ e, role }) => {
    const road = wayTo(site, e.lane, e.target)
    const end = role === 'tower' ? { x: site.targets[e.target].x, z: site.targets[e.target].z - ENGINES.tower.standOff } : e.post
    const way = roadTo(road, e.start, end).map(world)
    const n = (count.get(role) ?? 0) + 1
    count.set(role, n)
    const { name } = ROLE_TEXT[role]
    return {
      id: e.id, role, lane: e.lane, target: e.target, bands: d.lanes.find((l) => l.lane === e.lane)?.bands ?? [],
      name: list.filter((q) => q.role === role).length > 1 ? `${name} ${n}` : name,
      way, length: lengthOf(way), gone: 0, x: way[0].x, z: way[0].z,
      state: 'waiting', wait: 0, flying: -1, wall: 0, felled: 0, mended: 0,
    }
  })
}

export class EngineTrain {
  readonly engines: readonly Engine[]
  private readonly m: EngineSiege
  private readonly effect: Readonly<Record<TargetId, number>>
  private readonly hp: Readonly<Record<TargetId, number>>

  constructor(m: EngineSiege, engines: readonly Engine[]) {
    this.m = m
    this.engines = engines
    const { targets } = planningSite(m.o)
    const of = (what: 'effect' | 'hp'): Record<TargetId, number> => ({ 'weak-left': targets['weak-left'][what], gate: targets.gate[what], 'weak-right': targets['weak-right'][what] })
    this.effect = of('effect')
    this.hp = of('hp')
  }

  /** After a step of the match, `dt` of its seconds. */
  step(dt: number): void {
    const { stage } = this.m
    if (dt <= 0 || stage === 'closed') return
    for (const e of this.engines) {
      if (stage === 'inner') this.inside(e, dt)
      else if (this.m.stage === 'outer') this.outside(e, dt) // (the engine before it may just have opened the wall)
    }
  }

  private outside(e: Engine, dt: number): void {
    const crew = this.crewOf(e)
    if (!crew) {
      e.state = 'no-crew'
      e.flying = -1
      return
    }
    if (e.gone < e.length) {
      // pushed along behind its squads, not out in front of them
      const go = crew.z + ENGINES.lead[e.role] >= e.z || far(e, crew.x, crew.z) < 6
      e.state = go ? 'rolling' : 'waiting'
      if (go) {
        e.gone = Math.min(e.length, e.gone + ENGINES.pace * dt)
        place(e)
      }
      if (e.role !== 'tower') return
    } else e.state = 'working'
    if (e.role === 'tower') this.shelter(e, dt)
    else if (!this.m.scene.sections.find((s) => s.id === e.target)?.up) e.state = 'done'
    else if (e.role === 'ram') this.batter(e, dt)
    else this.throwAt(e, dt, () => this.landOutside(e))
  }

  /** The wall is open: rams have done their part, catapults throw over it ahead of the squads, towers go in with them. */
  private inside(e: Engine, dt: number): void {
    if (e.role === 'tower') return this.shelterInside(e, dt)
    if (e.role !== 'catapult' || e.gone < e.length) {
      e.state = 'done'
      return
    }
    e.state = 'working'
    this.throwAt(e, dt, () => {
      const at = this.foremost(e)
      if (at) this.splash(e, at.x, at.z)
    })
  }

  /** Where the squad stands that pushes and works it: the foremost of its road, else whoever is near. */
  private crewOf(e: Engine): Point | null {
    let own: Point | null = null
    let near: Point | null = null
    for (const b of this.m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length) continue
      if (e.bands.includes(b.id)) {
        if (!own || b.proxy.z > own.z) own = b.proxy
      } else if (!near && far(e, b.proxy.x, b.proxy.z) < ENGINES.borrow) near = b.proxy
    }
    return own ?? near
  }

  private batter(e: Engine, dt: number): void {
    if ((e.wait -= dt) > 0) return
    e.wait += ENGINES.ram.every
    this.hitWall(e, ENGINES.ram.siege * ENGINES.ram.every)
  }

  private throwAt(e: Engine, dt: number, land: () => void): void {
    const C = ENGINES.catapult
    if (e.flying >= 0 && (e.flying -= dt) < 0) {
      e.flying = -1
      land()
    }
    if ((e.wait -= dt) > 0) return
    e.wait += C.every
    e.flying = C.flight
    const at = this.m.stage === 'inner' ? this.foremost(e) : this.m.scene.sections.find((s) => s.id === e.target)
    if (at) this.show(e, 3, at)
  }

  /** The match's own word for something thrown: it is drawn, and heard. */
  private show(from: Point, y: number, to: Point): void {
    this.m.events.push({ from: 'siege', e: { type: 'thrown', x: from.x, y, z: from.z, tx: to.x, ty: 2, tz: to.z, faction: this.m.o.attacker } })
  }

  private landOutside(e: Engine): void {
    const at = this.m.scene.sections.find((s) => s.id === e.target)
    if (!at?.up) return
    this.splash(e, at.x, at.z)
    this.hitWall(e, ENGINES.catapult.siege * ENGINES.catapult.every)
  }

  /** `damage` as the planning map counts it: what the wall really loses. */
  private hitWall(e: Engine, damage: number): void {
    const at = this.m.scene.sections.find((s) => s.id === e.target)
    if (!at) return
    let part: HeroTarget | null = null
    for (const t of this.m.heroTargets('attacker')) {
      if (t.thing && t.tall === WALL_TALL && (!part || Math.abs(t.x - at.x) < Math.abs(part.x - at.x))) part = t
    }
    if (!part) return
    const was = this.m.sectionShare(e.target)
    this.m.strikeAt('attacker', part.id, damage / HERO_ON_WALL / Math.max(0.1, this.effect[e.target]), 0, e.x, e.z)
    e.wall += Math.max(0, was - this.m.sectionShare(e.target)) * this.hp[e.target]
  }

  /** The defender nearest to the engine: the front of whatever comes at the squads. */
  private foremost(e: Point): HeroTarget | null {
    let best: HeroTarget | null = null
    for (const t of this.m.heroTargets('attacker')) if (!t.thing && (!best || far(e, t.x, t.z) < far(e, best.x, best.z))) best = t
    return best
  }

  private splash(e: Engine, x: number, z: number): void {
    const C = ENGINES.catapult
    // (the list is the match's own, and used again by the next call)
    this.strike(e, this.m.heroTargets('attacker').filter((t) => !t.thing && Math.hypot(t.x - x, t.z - z) < C.splash).slice(0, C.most).map((t) => t.id), C.damage, 8, x, z - 1)
  }

  private strike(e: Engine, ids: readonly number[], damage: number, knock: number, x: number, z: number): void {
    const was = this.m.own('defender').left
    for (const id of ids) this.m.strikeAt('attacker', id, damage, knock, x, z)
    e.felled += Math.max(0, was - this.m.own('defender').left)
  }

  private shelter(e: Engine, dt: number): void {
    const T = ENGINES.tower
    for (const b of this.m.bands.values()) {
      if (b.q.side !== 'attack' || !b.q.members.length || far(e, b.proxy.x, b.proxy.z) > T.radius) continue
      const pool = Math.min(b.poolMax, b.pool + b.poolMax * T.shield * dt)
      if (pool > b.pool) {
        e.mended += pool - b.pool
        b.pool = pool
      }
      for (const s of b.q.members) {
        const more = Math.min(s.maxHp - s.hp, T.mend * dt)
        if (more <= 0 || s.hp <= 0) continue
        s.hp += more
        e.mended += more
      }
    }
  }

  private shelterInside(e: Engine, dt: number): void {
    const T = ENGINES.tower
    const units = (this.m.inner?.units ?? []).filter((u) => u.side === 'attacker' && u.soldiers > 0)
    if (e.state !== 'inside') {
      const { x, z } = this.m.scene.sections.find((s) => this.m.sectionShare(s.id) <= 0) ?? e
      Object.assign(e, { state: 'inside', x, z })
    }
    if (!units.length) return
    // behind the squads, wherever most of them are
    const x = units.reduce((t, u) => t - u.x, 0) / units.length
    const z = units.reduce((t, u) => t - u.z, 0) / units.length
    const go = Math.min(far(e, x, z) - T.behind, ENGINES.pace * dt)
    if (go > 0) {
      const d = far(e, x, z)
      e.x += ((x - e.x) / d) * go
      e.z += ((z - e.z) / d) * go
    }
    for (const u of units) {
      if (far(e, -u.x, -u.z) > T.inside) continue
    // (whoever has fallen stays down: only the standing are mended)
      const more = Math.min(u.soldiers * u.each - u.hp, u.soldiers * T.mendInside * dt)
      if (more <= 0) continue
      u.hp += more
      e.mended += more
    }
    if ((e.wait -= dt) > 0) return
    e.wait += T.bolt.every
    const foe = this.foremost(e)
    if (!foe || far(e, foe.x, foe.z) > T.inside) return
    this.show(e, 6, foe)
    this.strike(e, [foe.id], T.bolt.damage, 0, e.x, e.z)
  }
}

const n = (v: number): string => Math.round(v).toLocaleString('en-US')

const foes = (v: number): string => `${v} ${v === 1 ? 'foe' : 'foes'}`

/** What an engine is doing, in two or three words. `share`: what is left of the part it breaks, 0-1. */
export function engineLine(e: Engine, share: number): string {
  if (e.state === 'no-crew') return 'No crew'
  if (!e.gone) return 'In camp'
  if (e.state === 'done') return 'Job done'
  if (e.role === 'tower') return e.felled ? `+${n(e.mended)} health \u00b7 ${foes(e.felled)}` : e.mended >= 1 ? `+${n(e.mended)} health` : 'Shelters squads'
  if (e.gone < e.length) return `${Math.min(99, Math.round((e.gone / e.length) * 100))}% there`
  if (share <= 0) return e.felled ? `${foes(e.felled)} felled` : 'Over the wall'
  const where = e.target === 'gate' ? 'Gate' : 'Wall'
  const hit = e.wall >= 1 ? `${where} \u2212${n(e.wall)}` : `At the ${where.toLowerCase()}`
  return e.felled ? `${hit} \u00b7 ${foes(e.felled)}` : hit
}

/** What the engines came to, one line for each kind that did anything. */
export function engineReport(engines: readonly Engine[]): { label: string; value: string }[] {
  const sum = (role: EngineRole, what: 'wall' | 'felled' | 'mended'): number => engines.reduce((t, e) => t + (e.role === role ? e[what] : 0), 0)
  const out: { label: string; value: string }[] = []
  const ram = sum('ram', 'wall')
  if (ram >= 1) out.push({ label: 'Ram', value: `${n(ram)} gate damage` })
  const thrown = sum('catapult', 'wall')
  const felled = sum('catapult', 'felled')
  if (thrown >= 1 || felled) out.push({ label: 'Catapults', value: [thrown >= 1 ? `${n(thrown)} wall damage` : '', felled ? `${foes(felled)} felled` : ''].filter(Boolean).join(', ') })
  const mended = sum('tower', 'mended')
  const burnt = sum('tower', 'felled')
  if (mended >= 1 || burnt) out.push({ label: 'Towers', value: [mended >= 1 ? `${n(mended)} health and shield` : '', burnt ? `${foes(burnt)} felled` : ''].filter(Boolean).join(', ') })
  return out
}
