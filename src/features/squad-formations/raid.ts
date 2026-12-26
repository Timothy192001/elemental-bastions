// The raid on the base ("Defend") in formation (pure): the garrison's spears take their faction's when an order is given,
// and the raiders on the road answer it. Posts are moved before anybody walks to them; raiders keep their road, health and
// blows. Everything written is on this one raid.
import type { OrderPlan, Post } from '../../bases/city-expansion/wall-defense/index.ts'
import { clamp, type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { assignSlots } from '../../bases/siege/squads/index.ts'
import { SEEN, answerTo, ofOrder, placesOf, type Place, type Tactic } from './formations.ts'

type Raider = CityDefense['raid']['raiders'][number]
export type Raided = { raid: Pick<CityDefense['raid'], 'raiders' | 'over'>; walls: Pick<CityDefense['walls'], 'faction' | 'posts' | 'garrison' | 'space' | 'cannons'> }

/** Whose raiders come to whose gate: `RAIDERS` of city-defense, which would bring the whole raid along (the test compares). */
export const RAIDERS: Readonly<Record<FactionId, FactionId>> = { stone: 'flame', flame: 'tide', tide: 'gale', gale: 'stone' }

export const ROAD = {
  /** The spears stand closer than a siege's squads do. */
  tight: 0.85,
  /** Ranks that come out of the haze this shortly after each other are one squad (s), of this many at most. */
  together: 0.7,
  most: 12,
  /** Nearer the gate than this (z) everybody runs for themselves. */
  breaks: 63,
  /** m/s by formation, and m/s to a side while they change it. */
  pace: { wall: 2.4, wedge: 2.9, skirmish: 2.7 } as Readonly<Record<Tactic, number>>,
  speed: { blade: 3, torch: 2.7 },
  aside: 1.7,
  /** Who is ahead by more than `slack` m holds back, by at most this share; the slowest counts within `reach` m. */
  slack: 0.3,
  hold: 0.75,
  reach: 8,
  /** The raid is told so again and again (s): a longer slow is a defender's doing and is left alone. */
  touch: 0.15,
  /** Their middle, at most this far from the road's (m). */
  middle: 4,
} as const

/** Somebody of a squad, for the pennants. */
export interface Lead { x: number; y: number; z: number; yaw: number; faction: FactionId; tactic: Tactic | null }

export interface Troop {
  men: Raider[]
  places: Place[]
  tactic: Tactic | null
  middle: number
  /** a ram is among them: its escort stays with it */
  ram: boolean
  born: number
}

export class RaidFormations {
  readonly troops: Troop[] = []
  /** what the garrison was last told */
  call: Tactic | null = null
  /** the men who lead the spears now */
  readonly leaders: number[] = []
  private formed: Tactic = 'wall'
  private readonly raid: Raided
  private readonly foes: FactionId
  private answer: Tactic | null = null
  private wait = 0
  private t = 0
  private newest = 0
  private live = true
  private readonly undo: () => void

  constructor(raid: Raided) {
    this.raid = raid
    this.foes = RAIDERS[raid.walls.faction]
    const { garrison, posts } = raid.walls
    const { carryOut } = garrison
    // every order's posts come through here, whoever made them, before a single way is worked out
    const mine: typeof carryOut = (plan) => {
      if (this.live) this.ordered(plan)
      carryOut.call(garrison, plan)
    }
    garrison.carryOut = mine
    this.undo = () => {
      // (somebody laid theirs over this since: then it stays, and passes on)
      if (garrison.carryOut === mine) garrison.carryOut = carryOut
    }
    for (const r of raid.raid.raiders) this.newest = Math.max(this.newest, r.id)
    // (the order it begins with counts: the drawer shows it as given, and does not give it twice)
    if (posts) this.hear(posts)
    if (posts && posts.order !== 'forward-sally') {
      this.drawUp(posts)
      for (const s of garrison.soldiers) if (s.post && !s.post.up && s.role === 'guard') {
        s.path = null
        s.arrived = false
      }
    }
  }

  private ordered(plan: OrderPlan): void {
    this.drawUp(plan)
    this.hear(plan)
  }

  private hear(plan: OrderPlan): void {
    const call = ofOrder(plan.order)
    if (call === this.call) return
    this.call = call
    this.wait = SEEN
  }

  /** The spears on the ground, a group for each way they face, from where the front of their old order was. */
  private drawUp(plan: OrderPlan): void {
    const { garrison, space, faction } = this.raid.walls
    this.formed = ofOrder(plan.order)
    this.leaders.length = 0
    const groups = new Map<string, Post[]>()
    for (const p of plan.posts) {
      if (p.up || p.stance === 'shoot' || p.stance === 'gunner') continue
      const key = p.yaw.toFixed(2)
      groups.set(key, [...(groups.get(key) ?? []), p])
    }
    // (the first spear left carries the standard of `garrison-squad-banner`)
    const bearer = garrison.soldiers.find((s) => s.role === 'guard' && s.hp > 0)?.id
    for (const g of groups.values()) {
      const [sin, cos] = [Math.sin(g[0].yaw), Math.cos(g[0].yaw)]
      const front = Math.max(...g.map((p) => p.x * sin + p.z * cos))
      const middle = g.reduce((n, p) => n + p.x * cos - p.z * sin, 0) / g.length
      const places = placesOf(faction, this.formed, g.length, ROAD.tight)
      const first = Math.min(...places.map((p) => p.back))
      const spots = places.map((p) => {
        const a = middle + p.right
        const b = front - (p.back - first)
        return space.clearGround(a * cos + b * sin, -a * sin + b * cos, 0.4)
      })
      const to = assignSlots(g, spots)
      g.forEach((p, i) => {
        p.x = spots[to[i]].x
        p.z = spots[to[i]].z
      })
      const byPlace = g.map((p, i) => ({ id: p.soldier, at: to[i] })).sort((a, b) => a.at - b.at)
      this.leaders.push((byPlace.find((m) => m.id !== bearer) ?? byPlace[0]).id)
    }
  }

  /** Once a frame, after the raid and whoever paces its waves. `dt`: seconds the raid itself has moved on. */
  update(dt: number): void {
    if (!(dt > 0) || this.raid.raid.over) return
    this.t += dt
    if (this.call && this.wait > 0 && (this.wait -= dt) <= 0) this.answer = answerTo(this.call)
    this.muster()
    for (let i = this.troops.length - 1; i >= 0; i--) {
      const q = this.troops[i]
      for (let k = q.men.length - 1; k >= 0; k--) if (q.men[k].hp <= 0) this.lose(q, k)
      if (!q.men.length) {
        this.troops.splice(i, 1)
        continue
      }
      // (until they have seen the base they march as their wave does)
      if (!this.answer || q.ram) continue
      if (q.tactic !== this.answer) this.form(q, this.answer)
      this.march(q, dt)
    }
  }

  private lose(q: Troop, k: number): void {
    q.men.splice(k, 1)
    q.places.splice(k, 1)
  }

  private muster(): void {
    const { raiders } = this.raid.raid
    let fresh = 0
    for (const r of raiders) if (r.id > this.newest && r.most < 1e5) fresh++
    if (!fresh) return
    const last = this.troops[this.troops.length - 1]
    let q = last && this.t - last.born < ROAD.together && last.men.length + fresh <= ROAD.most ? last : null
    if (!q) this.troops.push((q = { men: [], places: [], tactic: null, middle: 0, ram: false, born: this.t }))
    const before = this.newest
    for (const r of raiders) {
      // (a champion's stand-in walks by its own rules)
      if (r.id <= before || r.most >= 1e5) continue
      this.newest = Math.max(this.newest, r.id)
      if (r.kind === 'ram') q.ram = true
      else q.men.push(r)
    }
    q.tactic = null
  }

  /** A place each, blades in front, everybody the least way. */
  private form(q: Troop, tactic: Tactic): void {
    q.tactic = tactic
    q.men.sort((a, b) => Number(a.kind === 'torch') - Number(b.kind === 'torch') || a.id - b.id)
    q.middle = clamp(q.men.reduce((n, r) => n + r.x, 0) / q.men.length, -ROAD.middle, ROAD.middle)
    const front = Math.min(...q.men.map((r) => r.z))
    const places = placesOf(this.foes, tactic, q.men.length).sort((a, b) => a.back - b.back)
    const blades = q.men.filter((r) => r.kind !== 'torch').length
    q.places = new Array<Place>(q.men.length)
    for (const [from, to] of [[0, blades], [blades, q.men.length]]) {
      const some = places.slice(from, to)
      const take = assignSlots(q.men.slice(from, to), some.map((p) => ({ x: q.middle - p.right, z: front + p.back })))
      take.forEach((s, i) => (q.places[from + i] = some[s]))
    }
    // (from there straight on: the raid's own rules draw blades in towards the gate)
    q.men.forEach((r, i) => (r.lane = (q.middle - q.places[i].right) / (r.kind === 'blade' ? 0.68 : 1)))
  }

  private march(q: Troop, dt: number): void {
    let front = Infinity
    for (let i = 0; i < q.men.length; i++) front = Math.min(front, q.men[i].z - q.places[i].back)
    let slowest = front
    for (let i = 0; i < q.men.length; i++) {
      const r = q.men[i]
      const at = r.z - q.places[i].back
      if (at - front < ROAD.reach && r.stun <= 0 && r.slow <= ROAD.touch) slowest = Math.max(slowest, at)
    }
    const pace = ROAD.pace[q.tactic!]
    for (let i = 0; i < q.men.length; i++) {
      const r = q.men[i]
      if (r.z < ROAD.breaks || r.stun > 0 || r.y > 0 || r.slow > ROAD.touch) continue
      const off = q.middle - q.places[i].right - r.x
      // (gone off to a ladder or after somebody: no longer one of them)
      if (Math.abs(r.vx) > 1.2 && r.vx * off < 0) {
        this.lose(q, i--)
        continue
      }
      r.x += clamp(off, -ROAD.aside * dt, ROAD.aside * dt)
      const ahead = slowest - (r.z - q.places[i].back) - ROAD.slack
      r.slow = ROAD.touch
      r.drag = Math.max(0, 1 - pace / ROAD.speed[r.kind === 'torch' ? 'torch' : 'blade'], clamp(ahead / 2, 0, ROAD.hold))
    }
  }

  /** Who carries a pennant now, one after the other: the spears' leaders and the first of each troop of raiders. */
  lead(each: (l: Lead) => void): void {
    const { garrison, faction } = this.raid.walls
    const l = this.at
    l.faction = faction
    l.tactic = this.formed
    for (const s of garrison.soldiers) if (s.hp > 0 && this.leaders.includes(s.id)) each(put(l, s))
    l.faction = this.foes
    for (const q of this.troops) {
      let first: Raider | null = null
      for (const r of q.men) if (r.hp > 0 && (!first || r.id < first.id)) first = r
      l.tactic = q.tactic
      if (first) each(put(l, first))
    }
  }
  private readonly at: Lead = { x: 0, y: 0, z: 0, yaw: 0, faction: 'stone', tactic: null }

  dispose(): void {
    this.live = false
    this.undo()
    this.troops.length = 0
  }
}

function put(l: Lead, s: { x: number; y: number; z: number; yaw: number }): Lead {
  l.x = s.x
  l.y = s.y
  l.z = s.z
  l.yaw = s.yaw
  return l
}
