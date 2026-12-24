// The garrison itself (pure): squads, their duties, and every soldier walking to where the duty wants them.
// Deterministic: the same options and the same steps give the same march.
import { easeYaw, wrapAngle } from '../../../game/smooth.ts'
import { pushOut } from '../../walker/index.ts'
import { assignSlots, formation, placeSlot, type FormationId, type Slot } from './formations.ts'
import { makeRail, NAV, Navigator, railAt, type ArmyGround, type Rail, type RailPoint, type Spot } from './ground.ts'
import type { ArmyOrderType, DrillPhase } from './orders.ts'
import { strideAt } from './soldier/gait.ts'
import type { Rank } from './soldier/look.ts'

export const MARCH = {
  /** m/s: in step, hurrying to a far post, up a stair; the escort may run this much faster than its hero */
  walk: 1.45, jog: 2.9, stair: 1.15, inside: 2.4, escort: 1.35, escortMost: 6.2,
  /** further off than this they hurry (m) */
  far: 9,
  accel: 7, turn: 7,
  /** closer than this two soldiers push apart (m) */
  apart: 0.62,
  /** in place: this near the slot, looking this near the right way */
  near: 0.04, square: 0.06,
  /** metres between two on a stair or beat */
  file: 1.35,
  step: 1 / 30, frameMost: 0.1,
} as const

/** What arms and shield are doing. */
export type Stance = 'ease' | 'attention' | 'carry' | 'guard' | 'charge' | 'lock' | 'brace' | 'watch' | 'point' | 'salute'

interface Goal extends Spot {
  /** up a wall or tower: which way, how far along it */
  rail: Rail | null
  s: number
  /** the goal's own speed (m/s) */
  vx: number
  vz: number
}

export interface Soldier {
  readonly id: number
  readonly squad: number
  readonly rank: Rank
  x: number
  y: number
  z: number
  yaw: number
  vx: number
  vz: number
  speed: number
  turnRate: number
  /** the ground's rise the way they face */
  slope: number
  /** where they are in their stride, in whole strides (two steps) */
  phase: number
  stance: Stance
  /** 0..1 through a spear thrust */
  thrust: number
  /** on their slot and squared off */
  placed: boolean
  /** inside a tower */
  hidden: boolean
  rail: Rail | null
  s: number
  readonly goal: Goal
  path: { x: number; z: number }[]
  pathTo: { x: number; z: number } | null
  wantsPath: boolean
  stuck: number
  bestLeft: number
  /** to the side of a stair or beat (m) */
  lane: number
  /** the shared stride of a body marching together, or NaN */
  beat: number
  maxSpeed: number
}

export interface Duty {
  /** null: at their posts, no order */
  readonly order: ArmyOrderType | null
  readonly squads: number[]
  t: number
  arrived: boolean
  /** where its banner stands */
  mark: Spot
  /** the body, for orders that keep one */
  body: Spot
  slots: Slot[]
  of: number[]
  /** the body's own stride */
  phase: number
  drill: { phase: DrillPhase; forming: boolean; t: number; left: number; dir: 1 | -1 }
  /** `file`: who came up the stair, in that order */
  beats: { rail: Rail; squad: number; walked: number; file: Soldier[] }[]
}

export type ArmyEvent =
  | { kind: 'arrived'; order: ArmyOrderType; squads: readonly number[] }
  | { kind: 'drill'; phase: DrillPhase }

export interface HeroSpot {
  x: number
  z: number
  yaw: number
}

export interface Body {
  x: number
  z: number
  radius: number
}

export interface SimOptions {
  ground: ArmyGround
  squads: number
  squadSize: number
}

const DRILL: Readonly<Record<DrillPhase, { form: FormationId; goes: number; speed: number; holds: number; next: DrillPhase; stance: Stance }>> = {
  march: { form: 'march', goes: 5.2, speed: 0.95, holds: 1.2, next: 'wedge', stance: 'guard' },
  wedge: { form: 'wedge', goes: 2.4, speed: 1.5, holds: 1.6, next: 'phalanx', stance: 'charge' },
  phalanx: { form: 'phalanx', goes: 1.6, speed: 0.5, holds: 5.2, next: 'march', stance: 'lock' },
}
/** No two stand closer than this (m). */
const ELBOW = 0.42
/** Seconds between two thrusts of the held phalanx. */
const THRUST = 1.3

export class ArmySim {
  readonly ground: ArmyGround
  readonly nav: Navigator
  readonly soldiers: Soldier[] = []
  readonly captain: Soldier
  readonly squads: number
  /** each squad's duty */
  readonly duties: Duty[] = []
  readonly events: ArmyEvent[] = []
  /** the captain is spoken to: stands and looks at the hero */
  attending = false
  time = 0
  private hero: HeroSpot | null = null
  private heroStill = 0
  private crumbs: { x: number; z: number }[] = []
  private escortCall = false
  private point = 0
  private pointAt: { x: number; z: number } | null = null
  private owed = 0
  private turnOf = 0
  private readonly posts: Rail[][]
  private readonly spot: RailPoint = { x: 0, y: 0, z: 0, yaw: 0, slope: 0 }

  constructor(o: SimOptions) {
    this.ground = o.ground
    this.nav = new Navigator(o.ground)
    this.squads = Math.max(1, Math.floor(o.squads))
    const size = Math.max(1, Math.floor(o.squadSize))
    // The ways up each tower: in at the door, up inside, out to one of four places at the parapet.
    this.posts = o.ground.towers.map((t) => t.radius <= 0 ? [] : Array.from({ length: 4 }, (_, k) => {
      const out = t.door.yaw + Math.PI + [0.6, -0.6, 1.75, -1.75][k], p = t.platform
      const inX = p.x + (t.door.x - p.x) * 0.45, inZ = p.z + (t.door.z - p.z) * 0.45
      return makeRail(t.id, [
        { x: t.door.x, y: 0, z: t.door.z }, { x: inX, y: 0, z: inZ }, { x: p.x, y: p.y, z: p.z },
        { x: p.x + Math.sin(out) * t.radius, y: p.y, z: p.z + Math.cos(out) * t.radius },
      ], 2, [1, 2])
    }))
    const add = (squad: number, rank: Rank, at: Spot): Soldier => {
      const free = this.nav.spot(at.x, at.z)
      const s: Soldier = {
        id: this.soldiers.length, squad, rank, x: free.x, y: 0, z: free.z, yaw: at.yaw, vx: 0, vz: 0, speed: 0, turnRate: 0, slope: 0, phase: (this.soldiers.length * 0.37) % 1,
        stance: 'ease', thrust: 0, placed: true, hidden: false, rail: null, s: 0,
        goal: { x: free.x, z: free.z, yaw: at.yaw, rail: null, s: 0, vx: 0, vz: 0 },
        path: [], pathTo: null, wantsPath: false, stuck: 0, bestLeft: Infinity, beat: NaN, lane: 0, maxSpeed: MARCH.walk,
      }
      this.soldiers.push(s)
      return s
    }
    this.captain = add(-1, 'captain', o.ground.captain)
    for (let q = 0; q < this.squads; q++) {
      const at = this.postOf(q), slots = formation('parade', size)
      for (let i = 0; i < size; i++) add(q, i === 0 ? 'leader' : 'soldier', { ...placeSlot(at, slots[i]), yaw: at.yaw })
    }
    for (let q = 0; q < this.squads; q++) this.duties.push(this.duty(null, [q]))
  }

  squad(q: number): Soldier[] {
    return this.soldiers.filter((s) => s.squad === q)
  }

  orderOf(q: number): ArmyOrderType | null {
    return this.duties[q].order
  }

  /** Gives squads a duty. Squads already at the same order close up with them into one body. */
  give(order: ArmyOrderType | null, squads: readonly number[]): Duty {
    const all = [...new Set([...squads, ...(order === null ? [] : this.duties.flatMap((d, q) => (d.order === order ? [q] : [])))])].sort((a, b) => a - b)
    const duty = this.duty(order, all)
    for (const q of all) this.duties[q] = duty
    if (order === null) for (const q of all) this.duties[q] = all.length > 1 ? this.duty(null, [q]) : duty
    if (order) {
      this.point = 1.7
      this.pointAt = { x: duty.mark.x, z: duty.mark.z }
    }
    return this.duties[all[0]]
  }

  update(dt: number, hero: HeroSpot | null = null, avoid: readonly Body[] = []): void {
    if (!(dt > 0)) return
    // A slow frame is taken in short steps, so nobody jumps.
    this.owed = Math.min(MARCH.frameMost, this.owed + dt)
    while (this.owed > 1e-9) {
      const step = Math.min(this.owed, MARCH.step)
      this.tick(step, hero, avoid)
      this.owed -= step
    }
  }

  // --- duties

  private postOf(q: number): Spot {
    const { posts } = this.ground, at = posts[q % posts.length], again = Math.floor(q / posts.length)
    return { ...at, z: at.z + again * 3 * Math.cos(at.yaw) }
  }

  private duty(order: ArmyOrderType | null, squads: number[]): Duty {
    const g = this.ground, men = this.soldiers.filter((s) => squads.includes(s.squad))
    const place = order === null ? this.postOf(squads[0]) : order === 'HOLD_COURTYARD' ? g.courtyard : order === 'MARCH_TO_WAR_GATE' ? g.gate : g.drill
    const d: Duty = {
      order, squads, t: 0, arrived: order === null, mark: { ...place }, body: { ...place }, slots: [], of: [], phase: 0,
      drill: { phase: 'march', forming: true, t: 0, left: 0, dir: 1 }, beats: [],
    }
    if (order === 'DRILL_FORMATION') {
      const { half, yaw } = g.drill
      d.body = { x: g.drill.x - Math.sin(yaw) * half, z: g.drill.z - Math.cos(yaw) * half, yaw }
      d.drill.left = DRILL.march.goes
      d.mark = { x: g.drill.x - Math.cos(yaw) * 5.4, z: g.drill.z + Math.sin(yaw) * 5.4, yaw }
      this.form(d, men, 'march')
    } else if (order === null || order === 'HOLD_COURTYARD') this.form(d, men, 'parade')
    else if (order === 'MARCH_TO_WAR_GATE') this.form(d, men, 'column')
    else if (order === 'PATROL_WALLS') {
      d.beats = squads.map((squad, i) => ({ rail: g.beats[i % g.beats.length], squad, walked: Math.floor(i / g.beats.length) * 11, file: [] }))
      const p = g.beats[0].points[0]
      d.mark = { x: p.x, z: p.z, yaw: 0 }
    } else if (order === 'GARRISON_TOWERS') d.mark = { ...g.towers[0].door }
    else if (order === 'RALLY_TO_HERO') {
      this.escortCall = true
      if (this.hero) d.mark = { ...this.hero }
      d.of = men.map((_, i) => i)
    }
    if (order && order !== 'RALLY_TO_HERO') {
      // The banner stands beside the body, not in it.
      if (order === 'HOLD_COURTYARD' || order === 'MARCH_TO_WAR_GATE') {
        const wide = Math.max(...d.slots.map((s) => Math.abs(s.x))) + 1.3
        Object.assign(d.mark, placeSlot(d.body, { x: wide, z: Math.max(...d.slots.map((s) => s.z)) }))
      }
      const free = this.nav.spot(d.mark.x, d.mark.z)
      d.mark.x = free.x
      d.mark.z = free.z
    }
    for (const m of men) {
      m.placed = false
      m.path = []
      m.pathTo = null
      m.stuck = 0
      m.bestLeft = Infinity
      m.thrust = 0
      m.beat = NaN
      m.goal.vx = m.goal.vz = 0
    }
    return d
  }

  private form(d: Duty, men: readonly Soldier[], id: FormationId): void {
    d.slots = formation(id, men.length)
    // Seen from the body itself, so a march in another direction does not shuffle the files.
    d.of = assignSlots(men, d.slots.map((s) => placeSlot(d.body, s)))
  }

  private ground2(m: Soldier, x: number, z: number, yaw: number, vx = 0, vz = 0): void {
    const g = m.goal
    if (Math.abs(g.x - x) + Math.abs(g.z - z) > 0.001 || g.rail) m.placed = false
    g.x = x
    g.z = z
    g.yaw = yaw
    g.vx = vx
    g.vz = vz
    g.rail = null
  }

  private climb(m: Soldier, rail: Rail, s: number, yaw: number): void {
    const g = m.goal
    if (g.rail !== rail) m.placed = false
    g.rail = rail
    g.s = Math.max(0, Math.min(rail.length, s))
    g.x = rail.points[0].x
    g.z = rail.points[0].z
    g.yaw = yaw
    g.vx = g.vz = 0
  }

  private run(d: Duty, dt: number): void {
    d.t += dt
    const men = this.soldiers.filter((s) => d.squads.includes(s.squad))
    if (!men.length) return
    if (d.order === 'RALLY_TO_HERO') this.escort(d, men)
    else if (d.order === 'PATROL_WALLS') this.patrol(d, dt)
    else if (d.order === 'GARRISON_TOWERS') this.towers(d, men)
    else if (d.order === 'DRILL_FORMATION') this.drill(d, men, dt)
    else {
      const ready = men.every((m) => m.placed)
      men.forEach((m, i) => {
        const p = placeSlot(d.body, d.slots[d.of[i]]), q = this.nav.spot(p.x, p.z)
        this.ground2(m, q.x, q.z, d.body.yaw)
        m.stance = !m.placed ? 'carry' : d.order === null ? 'ease' : d.order === 'HOLD_COURTYARD' || !ready ? 'attention' : 'guard'
        m.maxSpeed = MARCH.walk
      })
      if (ready) this.arrive(d)
    }
  }

  private arrive(d: Duty): void {
    if (d.arrived || !d.order) return
    d.arrived = true
    this.events.push({ kind: 'arrived', order: d.order, squads: d.squads })
  }

  private patrol(d: Duty, dt: number): void {
    let up = 0
    for (const b of d.beats) {
      const men = this.squad(b.squad), span = b.rail.length - b.rail.beat, round = span * 2
      for (const m of men) if (m.rail === b.rail && !b.file.includes(m)) b.file.push(m)
      const place = (w: number): number => {
        const u = ((w % round) + round) % round
        return u < span ? u : round - u
      }
      // Whoever is up first leads and sets the pace.
      const lead = b.file[0]
      if (lead && Math.abs(lead.s - b.rail.beat - place(b.walked)) < 0.7) b.walked += MARCH.walk * 0.86 * dt
      for (const m of men) {
        const at = b.file.indexOf(m), i = at < 0 ? b.file.length : at, w = b.walked - i * 1.5
        this.climb(m, b.rail, b.rail.beat + (w < 0 ? w : place(w)), NaN)
        // Still on their way up: close behind the one ahead.
        if (w < 0) m.goal.s = Math.max(0.6, b.rail.beat + w)
        m.stance = 'carry'
        m.maxSpeed = MARCH.walk
      }
      if (lead && lead.s >= b.rail.beat - 0.5) up++
    }
    if (up === d.beats.length) this.arrive(d)
  }

  private towers(d: Duty, men: readonly Soldier[]): void {
    const { towers } = this.ground
    let there = 0
    const used = new Array<number>(towers.length).fill(0), doors = new Array<number>(towers.length).fill(0)
    for (const q of d.squads) {
      const t = d.squads.indexOf(q) % towers.length, tower = towers[t]
      for (const m of men) {
        if (m.squad !== q) continue
        // The leader and one more keep the door; the rest go up, as many as there is room for.
        const i = m.id - men.find((k) => k.squad === q)!.id
        const rail = i > 1 && used[t] < this.posts[t].length ? this.posts[t][used[t]++] : null
        if (rail) {
          const a = rail.points[2], b = rail.points[3]
          this.climb(m, rail, rail.length, Math.atan2(b.x - a.x, b.z - a.z))
        } else {
          const k = doors[t]++, side = k % 2 ? -1 : 1
          const p = placeSlot(tower.door, { x: side * (1.15 + Math.floor(k / 2) * 0.9), z: 0.25 }), f = this.nav.spot(p.x, p.z)
          this.ground2(m, f.x, f.z, tower.door.yaw)
        }
        m.maxSpeed = MARCH.walk
        m.stance = m.placed ? (rail ? 'watch' : 'attention') : 'carry'
        if (m.placed) there++
      }
    }
    if (there === men.length) this.arrive(d)
  }

  private drill(d: Duty, men: readonly Soldier[], dt: number): void {
    const k = d.drill, now = DRILL[k.phase], sin = Math.sin(d.body.yaw), cos = Math.cos(d.body.yaw)
    k.t += dt
    const inPlace = men.filter((m) => m.placed).length
    let v = 0
    if (k.forming) {
      if (inPlace === men.length || (d.arrived && k.t > 7)) {
        this.arrive(d)
        k.forming = false
        k.t = 0
        k.left = now.goes
        d.phase = 0
        for (const m of men) m.beat = 0
        this.events.push({ kind: 'drill', phase: k.phase })
      }
    } else if (k.t > 0.9 && k.left > 0) {
      // Off together after the call, and slowly to a halt.
      v = Math.min(now.speed, (k.t - 0.9) * 1.6 + 0.05, Math.sqrt(2 * 1.2 * k.left) + 0.03)
      const go = Math.min(k.left, v * dt)
      k.left -= go
      d.phase += go / strideAt(v)
      d.body.x += sin * go
      d.body.z += cos * go
      if (k.left <= 1e-6) {
        k.left = 0
        k.t = 1
      }
    } else if (k.left <= 0 && k.t > 1 + now.holds) {
      k.phase = now.next
      k.forming = true
      k.t = 0
      // From the far end back again.
      if (k.phase === 'march') d.body.yaw = wrapAngle(d.body.yaw + Math.PI)
      this.form(d, men, DRILL[k.phase].form)
      for (const m of men) m.beat = NaN
    }
    const held = k.phase === 'phalanx' && !k.forming && k.left <= 0 && k.t > 1.4 && k.t < now.holds + 0.6
    men.forEach((m, i) => {
      const slot = d.slots[d.of[i]], p = placeSlot(d.body, slot)
      this.ground2(m, p.x, p.z, d.body.yaw, sin * v, cos * v)
      if (!Number.isNaN(m.beat)) m.beat = d.phase
      m.maxSpeed = k.forming && !d.arrived ? MARCH.walk : 2.1
      m.stance = k.forming && !m.placed && !d.arrived ? 'carry' : k.phase === 'phalanx' && slot.rank > 0 ? 'brace' : DRILL[k.phase].stance
      m.thrust = held && slot.rank === 0 ? ((k.t - 1.4) % THRUST) / THRUST : 0
    })
  }

  private escort(d: Duty, men: readonly Soldier[]): void {
    const h = this.hero
    if (!h) {
      for (const m of men) {
        this.ground2(m, m.x, m.z, m.yaw)
        m.stance = 'attention'
      }
      return
    }
    const still = this.heroStill > 1.4
    let near = 0
    men.forEach((m, i) => {
      const row = Math.floor(i / 2), side = i % 2 ? -1 : 1
      let x: number, z: number, yaw: number
      if (still) {
        // The hero stands: loose half rings behind, looking outward.
        const at = row % 4, a = h.yaw + Math.PI + side * (0.32 + at * 0.62), r = 2.35 + (at % 2) * 0.35 + Math.floor(row / 4) * 1.1
        x = h.x + Math.sin(a) * r
        z = h.z + Math.cos(a) * r
        yaw = row === 0 ? h.yaw : a - side * 0.5
      } else {
        // On the hero's own trail, two by two: wherever the hero got through, so do they.
        const [p, way] = this.trail(1.75 + row * 1.2)
        x = p.x + Math.cos(way) * side * 0.52
        z = p.z - Math.sin(way) * side * 0.52
        yaw = way
      }
      // The hero turned back, and the trail folds over itself: nobody is sent where another goes.
      for (let k = 0; k < i; k++) {
        const o = men[k].goal, dx = x - o.x, dz = z - o.z, q = Math.hypot(dx, dz)
        if (q >= 0.6) continue
        x = o.x + (q > 0.01 ? dx / q : side) * 0.62
        z = o.z + (q > 0.01 ? dz / q : 0) * 0.62
      }
      const f = this.nav.spot(x, z), g = m.goal, was = !g.rail && d.t > 0.2
      const vx = was ? (f.x - g.x) / this.dt : 0, vz = was ? (f.z - g.z) / this.dt : 0, jump = Math.hypot(vx, vz) > 9
      const moved = Math.hypot(f.x - g.x, f.z - g.z)
      // (small changes of a standing ring do not set them shuffling)
      if (!still || moved > 0.25 || g.rail || d.t < 0.2) this.ground2(m, f.x, f.z, yaw, jump ? 0 : g.vx + (vx - g.vx) * 0.2, jump ? 0 : g.vz + (vz - g.vz) * 0.2)
      else g.vx = g.vz = 0
      m.maxSpeed = Math.min(MARCH.escortMost, Math.max(MARCH.jog, this.heroSpeed * MARCH.escort))
      m.stance = still && m.placed ? 'attention' : 'carry'
      if (Math.hypot(m.x - h.x, m.z - h.z) < 5.5 + men.length * 0.3) near++
    })
    if (near === men.length) this.arrive(d)
  }

  /** A place `back` metres behind the hero on the way they came, and the way on from there. */
  private trail(back: number): [{ x: number; z: number }, number] {
    const c = this.crumbs
    let left = back
    for (let i = c.length - 1; i > 0; i--) {
      const a = c[i], b = c[i - 1], len = Math.hypot(a.x - b.x, a.z - b.z)
      if (len >= left && len > 0) {
        const k = left / len
        return [{ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }, Math.atan2(a.x - b.x, a.z - b.z)]
      }
      left -= len
    }
    const e = c[0], h = this.hero!
    return [{ x: e.x - Math.sin(h.yaw) * left, z: e.z - Math.cos(h.yaw) * left }, h.yaw]
  }

  private heroSpeed = 0
  private dt: number = MARCH.step

  private watchHero(hero: HeroSpot | null, dt: number): void {
    if (!hero) {
      this.hero = null
      this.crumbs.length = 0
      return
    }
    const was = this.hero, step = was ? Math.hypot(hero.x - was.x, hero.z - was.z) : 0
    if (!was || step > 4) this.crumbs = [{ x: hero.x, z: hero.z }]
    else {
      this.heroSpeed += (step / dt - this.heroSpeed) * Math.min(1, dt * 6)
      this.heroStill = this.heroSpeed < 0.25 ? this.heroStill + dt : 0
    }
    const c = this.crumbs
    // The last crumb is always the hero; a new one is left behind every so often.
    if (c.length < 2) c.push({ x: hero.x, z: hero.z })
    const last = c[c.length - 1], prev = c[c.length - 2]
    last.x = hero.x
    last.z = hero.z
    if (Math.hypot(last.x - prev.x, last.z - prev.z) > 0.35) c.push({ x: hero.x, z: hero.z })
    if (c.length > 60) c.shift()
    this.hero = { x: hero.x, z: hero.z, yaw: hero.yaw }
  }

  private leadCaptain(dt: number): void {
    const c = this.captain, h = this.hero
    this.point = Math.max(0, this.point - dt)
    c.maxSpeed = MARCH.walk
    if (this.attending && h) {
      this.ground2(c, c.x, c.z, Math.atan2(h.x - c.x, h.z - c.z))
      c.stance = this.point > 0 ? 'point' : c.stance === 'salute' && this.time < this.saluteTill ? 'salute' : 'ease'
      return
    }
    if (this.point > 0 && this.pointAt) {
      // Shows them where, first.
      this.ground2(c, c.x, c.z, Math.atan2(this.pointAt.x - c.x, this.pointAt.z - c.z))
      c.stance = 'point'
      return
    }
    // With the body on parade, at drill or at the gate; otherwise at the captain's own post.
    const d = this.duties.find((q) => q.order === 'MARCH_TO_WAR_GATE') ?? this.duties.find((q) => q.order === 'HOLD_COURTYARD') ?? this.duties.find((q) => q.order === 'DRILL_FORMATION')
    let at: Spot = this.ground.captain
    if (d?.order === 'DRILL_FORMATION') {
      const { x, z, yaw } = this.ground.drill, p = placeSlot({ x, z, yaw }, { x: x > 0 ? 4.4 : -4.4, z: 1.2 })
      // (on the side of the yard that the street comes in by)
      p.x = x - Math.sign(x) * 4.6
      at = { ...p, yaw: Math.atan2(d.body.x - p.x, d.body.z - p.z) }
    } else if (d) {
      const wide = Math.max(...d.slots.map((s) => Math.abs(s.x))), front = Math.max(...d.slots.map((s) => s.z))
      at = { ...placeSlot(d.body, { x: -wide - 1.2, z: front + 0.5 }), yaw: d.body.yaw + (d.arrived ? 0 : 0.9) }
    }
    const f = this.nav.spot(at.x, at.z)
    this.ground2(c, f.x, f.z, at.yaw)
    c.stance = c.placed ? (d ? 'attention' : 'ease') : 'carry'
  }

  private saluteTill = 0

  salute(): void {
    this.captain.stance = 'salute'
    this.saluteTill = this.time + 1.5
  }

  // --- one step

  private tick(dt: number, hero: HeroSpot | null, avoid: readonly Body[]): void {
    this.time += dt
    this.dt = dt
    this.watchHero(hero, dt)
    if (this.escortCall && this.hero) {
      this.escortCall = false
      const d = this.duties.find((q) => q.order === 'RALLY_TO_HERO')
      if (d) d.mark = { ...this.hero }
    }
    for (const d of new Set(this.duties)) this.run(d, dt)
    this.leadCaptain(dt)
    this.plan()
    for (const m of this.soldiers) this.move(m, dt, avoid)
    this.elbows()
  }

  private orderOfMan(m: Soldier): ArmyOrderType | null {
    return m.rank === 'captain' ? null : this.duties[m.squad].order
  }

  /** Whoever still stands in somebody gives way; those in place do not. */
  private elbows(): void {
    const all = this.soldiers
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]
      if ((a.rail && b.rail) || (a.placed && b.placed && this.orderOfMan(a) !== 'RALLY_TO_HERO') || Math.abs(a.y - b.y) > 0.8) continue
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
      if (d >= ELBOW) continue
      const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0, push = ELBOW - d
      const ka = a.rail || (a.placed && !b.placed) ? 0 : b.rail || (b.placed && !a.placed) ? 1 : 0.5
      for (const [m, k] of [[a, -ka], [b, 1 - ka]] as const) {
        if (k === 0) continue
        // Straight away from the other, or past them along whatever wall is in the way.
        for (const turn of [0, 0.8, -0.8, 1.6, -1.6]) {
          const c = Math.cos(turn) * push * k, q = Math.sin(turn) * push * k, x = m.x + ux * c - uz * q, z = m.z + uz * c + ux * q
          if (!this.nav.free(x, z)) continue
          m.x = x
          m.z = z
          break
        }
      }
    }
  }

  /** At most one long way is worked out a step, whoever has waited longest. */
  private plan(): void {
    const n = this.soldiers.length
    for (let k = 0; k < n; k++) {
      const m = this.soldiers[(this.turnOf + k) % n]
      if (!m.wantsPath) continue
      m.wantsPath = false
      m.path = this.nav.path(m.x, m.z, m.goal.x, m.goal.z)
      m.pathTo = { x: m.goal.x, z: m.goal.z }
      this.turnOf = (this.turnOf + k + 1) % n
      return
    }
  }

  private move(m: Soldier, dt: number, avoid: readonly Body[]): void {
    if (m.rail) this.moveOnRail(m, dt)
    else this.moveOnGround(m, dt, avoid)
  }

  private moveOnRail(m: Soldier, dt: number): void {
    const r = m.rail!, g = m.goal, up = g.rail === r
    const to = up ? g.s : 0, gap = to - m.s, dir = Math.sign(gap)
    railAt(r, m.s, this.spot)
    const inside = r.hidden !== null && m.s > r.hidden[0] && m.s < r.hidden[1]
    let top = inside ? MARCH.inside : Math.abs(this.spot.slope) > 0.1 ? MARCH.stair : Math.min(MARCH.walk, m.maxSpeed)
    // Off a tower's platform one at a time.
    if (r.hidden && dir < 0 && m.s > r.beat + 0.9 && this.soldiers.some((o) => o !== m && o.rail?.id === r.id && o.s > r.beat - 0.8 && (o.s < m.s - 0.01 || (Math.abs(o.s - m.s) <= 0.01 && o.id < m.id)))) top = 0
    top = Math.min(top, Math.abs(gap) * 2.4 + (Math.abs(gap) > 0.02 ? 0.05 : 0))
    // Keep the file: nobody walks into the one ahead who goes the same way or stands there.
    for (const o of this.soldiers) {
      if (o === m || o.rail?.id !== r.id) continue
      const d = (o.s - m.s) * dir
      if (d <= 0 && !(d === 0 && o.id < m.id)) continue
      const same = o.goal.rail?.id === r.id ? Math.sign(o.goal.s - o.s) === dir || Math.abs(o.goal.s - o.s) < 0.05 : dir < 0
      if (same && d < MARCH.file && (m.s < r.beat + 0.01 || (!up && r.hidden === null))) top = Math.min(top, Math.max(0, (d - MARCH.file * 0.6) * 2.5))
    }
    const v = Math.abs(m.speed) + Math.max(-MARCH.accel * dt, Math.min(MARCH.accel * dt, top - m.speed))
    const go = Math.min(Math.abs(gap), v * dt)
    m.s += dir * go
    m.speed = go / dt
    m.phase += go / strideAt(m.speed)
    if (!up && m.s <= 1e-3) {
      // Down again, and off across the yard.
      m.rail = null
      m.y = 0
      m.hidden = false
      m.slope = 0
      m.s = 0
      m.path = []
      m.pathTo = null
      return
    }
    railAt(r, m.s, this.spot)
    const p = this.spot, still = Math.abs(gap) < 0.05
    const face = still && Number.isFinite(g.yaw) && up ? g.yaw : dir >= 0 ? p.yaw : p.yaw + Math.PI
    if (m.speed > 0.05 || Number.isFinite(g.yaw)) this.turn(m, face, dt)
    // Keep to the right, so those going the other way get by.
    const side = r.beat > 0 && r.hidden === null ? (dir >= 0 ? -1 : 1) * 0.36 : 0
    // (never across into somebody who walks there)
    if (!this.soldiers.some((o) => o !== m && o.rail?.id === r.id && Math.abs(o.s - m.s) < 0.6 && Math.abs(o.lane - side) < Math.abs(m.lane - side) - 0.05)) m.lane += (side - m.lane) * Math.min(1, dt * 6)
    const nx = p.x + Math.cos(p.yaw) * m.lane, nz = p.z - Math.sin(p.yaw) * m.lane
    const pull = Math.min(1, dt * 10), was = { x: m.x, z: m.z }
    m.x = inside ? nx : m.x + (nx - m.x) * pull
    m.z = inside ? nz : m.z + (nz - m.z) * pull
    m.vx = (m.x - was.x) / dt
    m.vz = (m.z - was.z) / dt
    m.y = p.y
    m.slope = p.slope * dir
    m.hidden = r.hidden !== null && m.s > r.hidden[0] && m.s < r.hidden[1]
    m.placed = up && still && Math.abs(wrapAngle(face - m.yaw)) < 0.1
  }

  private moveOnGround(m: Soldier, dt: number, avoid: readonly Body[]): void {
    const g = m.goal, left = Math.hypot(g.x - m.x, g.z - m.z)
    if (g.rail && left < 0.55) {
      // One after another: wait at the foot until the last one is on their way.
      if (this.soldiers.some((o) => o.rail?.id === g.rail!.id && o.s < MARCH.file * 0.62)) {
        m.vx = m.vz = m.speed = 0
        return
      }
      m.lane = 0
      m.rail = g.rail
      m.s = 0
      m.path = []
      return
    }
    const goalSpeed = Math.hypot(g.vx, g.vz)
    if (m.placed && goalSpeed < 0.01) {
      m.vx = m.vz = m.speed = 0
      m.x = g.x
      m.z = g.z
      if (Math.abs(wrapAngle(g.yaw - m.yaw)) > MARCH.square) m.placed = false
      this.turn(m, g.yaw, dt)
      return
    }
    // The way there: straight if nothing is in it, else by waypoints.
    let tx = g.x, tz = g.z, more = 0
    if (left > 0.9) {
      const drift = m.pathTo ? Math.hypot(m.pathTo.x - g.x, m.pathTo.z - g.z) : Infinity
      if (drift > Math.max(0.9, left * 0.12) && !m.wantsPath) {
        if (left < 5 && this.nav.straight(m.x, m.z, g.x, g.z) < Infinity) {
          m.path = []
          m.pathTo = { x: g.x, z: g.z }
        } else m.wantsPath = true
      }
      while (m.path.length > 1 && Math.hypot(m.path[0].x - m.x, m.path[0].z - m.z) < 0.7) m.path.shift()
      if (m.path.length > 1) {
        tx = m.path[0].x
        tz = m.path[0].z
        for (let i = 1; i < m.path.length; i++) more += Math.hypot(m.path[i].x - m.path[i - 1].x, m.path[i].z - m.path[i - 1].z)
      }
    }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz), way = d + more
    const waiting = left > 5 && !m.pathTo
    const top = way > MARCH.far ? Math.max(m.maxSpeed, MARCH.jog) : m.maxSpeed
    const want = waiting ? 0 : Math.min(top, goalSpeed + Math.min(way * 2.6, Math.sqrt(2 * 2.2 * way)))
    let wx = 0, wz = 0
    if (d > 1e-4) {
      wx = (dx / d) * want
      wz = (dz / d) * want
    }
    if (goalSpeed > 0.01 && way < 0.6) {
      wx = g.vx + dx * 3
      wz = g.vz + dz * 3
    }
    // Room for one another: round those in the way, never through them.
    if (left > 0.25) {
      const give = m.stuck > 3 ? 0.35 : 1
      const shy = (ox: number, oz: number, room: number, firm: number): void => {
        const ax = m.x - ox, az = m.z - oz, q = Math.hypot(ax, az)
        if (q > room || q < 1e-5) return
        const k = ((room - q) / room) * firm * give
        wx += (ax / q) * k
        wz += (az / q) * k
        // Step to one side of somebody right ahead (always the same side: past each other).
        if (want > 0.2 && q > 1e-5) {
          const ahead = -(ax * dx + az * dz) / (q * d || 1)
          if (ahead > 0.4) {
            wx += (-dz / (d || 1)) * -k * 0.9
            wz += (dx / (d || 1)) * -k * 0.9
          }
        }
      }
      const room = Math.min(MARCH.apart * 1.35, 0.3 + left * 0.6)
      for (const o of this.soldiers) if (o !== m && !o.rail) shy(o.x, o.z, room, o.placed ? 1.8 : 2.4)
      if (this.hero) shy(this.hero.x, this.hero.z, 1.05, 3.4)
      for (const b of avoid) shy(b.x, b.z, b.radius + 0.55, 3)
    }
    const speedCap = Math.max(top, goalSpeed) * 1.1, wl = Math.hypot(wx, wz)
    if (wl > speedCap) {
      wx *= speedCap / wl
      wz *= speedCap / wl
    }
    const a = (top > 3 ? 12 : MARCH.accel) * dt, ex = wx - m.vx, ez = wz - m.vz, e = Math.hypot(ex, ez)
    m.vx += e > a ? (ex / e) * a : ex
    m.vz += e > a ? (ez / e) * a : ez
    let nx = m.x + m.vx * dt, nz = m.z + m.vz * dt
    const free = pushOut(this.ground.shapes, nx, nz, NAV.radius)
    nx = Math.max(this.ground.minX + NAV.radius, Math.min(this.ground.maxX - NAV.radius, free.x))
    nz = Math.max(this.ground.minZ + NAV.radius, Math.min(this.ground.maxZ - NAV.radius, free.z))
    const went = Math.hypot(nx - m.x, nz - m.z)
    m.vx = (nx - m.x) / dt
    m.vz = (nz - m.z) / dt
    m.x = nx
    m.z = nz
    m.speed = went / dt
    const strides = went / strideAt(m.speed)
    m.phase += strides
    // In step with the rest: a little longer or shorter in the stride until the feet agree.
    if (!Number.isNaN(m.beat) && m.speed > 0.2) {
      const off = m.beat - m.phase
      m.phase += Math.max(-0.25, Math.min(0.25, (off - Math.round(off)) * 3)) * strides
    }
    // Nobody stands at a corner for ever: look for another way.
    if (way < m.bestLeft - 0.15) {
      m.bestLeft = way
      m.stuck = 0
    } else if (left > 0.5 && goalSpeed < 0.3) {
      m.stuck += dt
      if (m.stuck > 2 && m.stuck - dt <= 2) {
        m.pathTo = null
        m.bestLeft = Infinity
      }
      if (m.stuck > 6) m.stuck = m.bestLeft = 0
      if (m.bestLeft === 0) m.bestLeft = Infinity
    }
    // The body turns the way it goes; near its slot, and in a moving body, it stays square.
    const last = left < 0.55 || goalSpeed > 0.05 && left < 1.2
    this.turn(m, last || m.speed < 0.25 ? (waiting ? Math.atan2(dx, dz) : last ? g.yaw : m.speed > 0.1 ? Math.atan2(m.vx, m.vz) : m.yaw) : Math.atan2(m.vx, m.vz), dt)
    m.placed = left < MARCH.near + goalSpeed * 0.1 && !g.rail && Math.abs(wrapAngle(g.yaw - m.yaw)) < MARCH.square
  }

  private turn(m: Soldier, yaw: number, dt: number): void {
    const was = m.yaw
    if (Math.abs(wrapAngle(yaw - m.yaw)) < 0.004) m.yaw = yaw
    else m.yaw = easeYaw(m.yaw, yaw, dt, MARCH.turn)
    m.turnRate = wrapAngle(m.yaw - was) / dt
  }
}
