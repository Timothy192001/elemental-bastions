// The army behind an attack: up to 60 soldiers who march with the squads of a base siege, keep their wide order, square up
// to a sally, fall as the army falls and storm in after the breach. They are seen, not reckoned with: they strike nobody
// and nobody strikes them, so a siege is as hard as it was. Pure; the siege draws them (stage3/followers.ts).
//
// Everything is made in the constructor. A tick moves everybody, but only every sixth decides (`TICK.turns`).
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { clamp, makeRng, type Rng } from '../../bases/core/index.ts'
import { ARMY, acrossOf, armySize, fileOf, frontOf, groupOf, rankOf } from './formation.ts'

/** The wall's outer face, as stage3/ground.ts has it (that file stays out of the feature: its door is index.ts). */
export const FACE = -(LAYOUT.halfDepth + LAYOUT.wallThickness)

export const TICK = {
  /** Ticks until everybody has decided once; further than `far` m from the hero it takes twice as many. */
  turns: 6,
  far: 40,
  /** m/s, m/s2; share of the way still to go covered a second; a turn (share a second) */
  run: 5.8,
  push: 9,
  close: 1.7,
  turn: 8,
  /** Stands still this near its place, and walks again only from this far off (m). */
  there: 0.3,
  leave: 0.9,
  /** Room kept to others (m). */
  room: 1.25,
  /** Bodies closer than this are pushed apart at once, this much of the way a second. */
  touch: 0.95,
  apart: 9,
  radius: 0.45,
  /** Seconds between two who come up or fall; seconds a body lies. */
  change: 0.22,
  body: 5,
  /** Squares up to foes this near, and strikes this often (s). */
  foe: 5,
  every: 1.15,
  /** As many go in through the breach; the rest hold the field. */
  storm: 20,
} as const

const OUT = 0, UP = 1, DEAD = 2
const KEY = 900_000

const COLS = 128
const ROWS = 160
/** From z to its row. */
const BACK = ROWS - 8 - FACE
/** Where somebody of the army may touch something solid. */
function solidMap(m: SiegeMatch): Uint8Array {
  const map = new Uint8Array(COLS * ROWS)
  const at = { x: 0, z: 0 }
  const { bounds, obstacles } = m.ground.field
  const r = TICK.radius + 1
  for (let k = 0; k < map.length; k++) {
    at.x = (k % COLS) - COLS / 2 + 0.5
    at.z = Math.floor(k / COLS) - BACK + 0.5
    const edge = at.x < bounds.minX + r || at.x > bounds.maxX - r || at.z < bounds.minZ + r || at.z > FACE - r
    map[k] = edge || obstacles.some((o) => at.x > Math.min(o.a.x, o.b.x) - o.radius - r && at.x < Math.max(o.a.x, o.b.x) + o.radius + r && at.z > Math.min(o.a.z, o.b.z) - o.radius - r && at.z < Math.max(o.a.z, o.b.z) + o.radius + r) ? 1 : 0
  }
  return map
}

export class LargeArmy implements Followers {
  readonly figures: Figure[] = []
  /** How many are meant to march now. */
  want = 0
  wave = 0
  private readonly m: SiegeMatch
  private readonly rng: Rng
  private readonly men: readonly Figure[]
  private readonly state = new Uint8Array(ARMY.most)
  private readonly rest = new Uint8Array(ARMY.most)
  /** Where each is and what it does. Numbers live here and are written to its figure once a tick: figures that many hands
   *  change field by field cost a new number object for every change once a siege or two has been played. */
  private readonly px = new Float64Array(ARMY.most)
  private readonly pz = new Float64Array(ARMY.most)
  private readonly yaw = new Float64Array(ARMY.most)
  private readonly pace = new Float64Array(ARMY.most)
  private readonly swing = new Float64Array(ARMY.most)
  private readonly hit = new Float64Array(ARMY.most)
  private readonly dead = new Float64Array(ARMY.most)
  /** where each goes, how it gives way to others, how fast it is, its small own ways */
  private readonly gx = new Float32Array(ARMY.most)
  private readonly gz = new Float32Array(ARMY.most)
  private readonly gyaw = new Float32Array(ARMY.most)
  private readonly wayX = new Float32Array(ARMY.most)
  private readonly wayZ = new Float32Array(ARMY.most)
  private readonly v = new Float32Array(ARMY.most)
  private readonly cool = new Float32Array(ARMY.most)
  private readonly foe = new Uint8Array(ARMY.most)
  private readonly own = new Float32Array(ARMY.most * 3)
  private readonly fronts = new Float32Array(ARMY.posts.length)
  private readonly across = new Float32Array(ARMY.posts.length)
  /** where the squads set out */
  private readonly camp: number
  /** the field in square metres: 1 where something solid is near */
  private readonly solid: Uint8Array
  /** each rock or ridge as start, way to its end, and room to keep; the field's edges: min and max of x, min of z */
  private readonly rocks: Float64Array
  private readonly edge: Float64Array
  private readonly at = { x: 0.5, z: 0.5 }
  private readonly start: number
  private front: number
  private goal: number
  private n = 0
  /** the fight is within the walls */
  private inside = false
  private change = 0

  constructor(m: SiegeMatch) {
    this.m = m
    this.rng = makeRng(m.o.seed * 3 + 5)
    this.start = m.waiting.length
    this.solid = solidMap(m)
    const { bounds: q, obstacles } = m.ground.field
    this.rocks = Float64Array.from(obstacles.filter((o) => o.kind !== 'tower').flatMap((o) => [o.a.x, o.a.z, o.b.x - o.a.x, o.b.z - o.a.z, o.radius + TICK.radius]))
    this.edge = Float64Array.of(q.minX + TICK.radius, q.maxX - TICK.radius, q.minZ + TICK.radius)
    this.front = this.goal = this.camp = this.squadsAt(m.ground.field.camp.maxZ + 5)
    const men: Figure[] = []
    for (let i = 0; i < ARMY.most; i++) {
      for (let k = 0; k < 3; k++) this.own[i * 3 + k] = this.rng() * 2 - 1
      men.push({
        key: KEY + i, side: 'attacker', squad: `army-${groupOf(i)}`, role: i % ARMY.group === 1 ? 'shieldbearer' : i % ARMY.group < 3 ? 'vanguard' : 'ranged', tier: 1,
        x: 0.5, z: 0.5, lift: 0, yaw: 0.5, scale: 0.99 + 0.03 * this.own[i * 3 + 2], pace: 0.5, swing: -0.5, hitT: 9.5, alive: true, deadT: 0.5, soldier: null,
      })
    }
    this.men = men
    this.count()
    this.plan()
    for (let i = 0; i < this.want; i++) this.enter(i, false)
  }

  get alive(): number {
    let n = 0
    for (let i = 0; i < ARMY.most; i++) if (this.state[i] === UP) n++
    return n
  }

  step(dt: number): void {
    if (!(dt > 0)) return
    const { m, state } = this
    this.inside = m.stage === 'inner'
    const turn = this.n++ % TICK.turns
    if (turn === 0) this.plan()
    this.front += clamp(this.goal - this.front, -TICK.run * dt, TICK.run * dt)
    if (m.phase !== 'intro_cutscene' && !m.result) this.muster(dt)
    const h = m.hero
    // (those far from the hero sit out every other round)
    const skip = this.n % (TICK.turns * 2) >= TICK.turns
    for (let i = turn; i < ARMY.most; i += TICK.turns) {
      if (state[i] !== UP) continue
      if (skip && h && Math.abs(this.px[i] - h.x) + Math.abs(this.pz[i] - h.z) > TICK.far) continue
      this.decide(i)
    }
    this.move(dt)
    this.untangle(dt)
    for (let i = 0; i < ARMY.most; i++) if (state[i] !== OUT) this.show(i)
  }

  private show(i: number): void {
    const f = this.men[i]
    f.x = this.px[i]
    f.z = this.pz[i]
    f.yaw = this.yaw[i]
    f.pace = this.pace[i]
    f.swing = this.swing[i]
    f.hitT = this.hit[i]
    f.deadT = this.dead[i]
  }

  info(): Record<string, unknown> {
    let minX = 0
    let maxX = 0
    for (const f of this.figures) {
      minX = Math.min(minX, f.x)
      maxX = Math.max(maxX, f.x)
    }
    return { id: 'large-attack-armies', alive: this.alive, want: this.want, wave: this.wave, drawn: this.figures.length, width: +(maxX - minX).toFixed(1), front: +this.front.toFixed(1) }
  }

  // ---- the army as a whole ----

  private squadsAt(other: number): number {
    let z = 0
    let n = 0
    for (const b of this.m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) {
      z += b.proxy.z
      n++
    }
    return n ? z / n : other
  }

  /** How many march: grown by army, base and reserves, thinned by what the real army has lost. */
  private count(): void {
    const { m } = this
    const { left, total } = m.own('attacker')
    this.wave = this.start - m.waiting.length
    const all = armySize(total, (m.o.wallLevel + m.o.turretLevel) / 2, this.wave)
    this.want = Math.round(all * (total ? left / total : 1))
  }

  private plan(): void {
    const { m } = this
    if (m.stage !== 'inner') this.goal = this.squadsAt(this.goal)
    const gone = this.front - this.camp
    for (let g = 0; g < this.fronts.length; g++) {
      this.across[g] = acrossOf(g, gone)
      // (a sally on the road: they halt before it, and do not walk through)
      let stop = Infinity
      if (m.stage !== 'inner') for (const b of m.bands.values()) {
        const p = b.proxy
        if (b.q.side === 'defend' && b.q.members.length && !b.onWall && p.z < FACE && Math.abs(p.x - this.across[g]) < 9 && p.z > this.front - 4) stop = Math.min(stop, p.z - 3.4)
      }
      this.fronts[g] = frontOf(g, gone, this.front, FACE, stop)
    }
  }

  private muster(dt: number): void {
    if ((this.change -= dt) > 0) return
    this.change = TICK.change
    this.count()
    const n = this.alive
    if (n < this.want) {
      for (let i = 0; i < ARMY.most; i++) if (this.state[i] === OUT) return this.enter(i, true)
    } else if (n > this.want) {
      // somebody near the front
      let who = -1
      for (let k = 0; k < 3 || who < 0; k++) {
        const i = Math.floor(this.rng() * ARMY.most)
        if (this.state[i] === UP && (who < 0 || this.pz[i] > this.pz[who])) who = i
      }
      this.state[who] = DEAD
      this.men[who].alive = false
      this.dead[who] = this.pace[who] = this.hit[who] = 0
      this.swing[who] = -1
    }
  }

  /** `late`: comes up from the back of the field; else stands in its place at once. */
  private enter(i: number, late: boolean): void {
    this.state[i] = UP
    this.rest[i] = this.foe[i] = 0
    this.wayX[i] = this.wayZ[i] = this.v[i] = 0
    this.cool[i] = this.rng()
    this.place(i)
    this.px[i] = this.gx[i]
    this.pz[i] = late ? this.m.ground.field.bounds.minZ + 1.5 : this.gz[i]
    this.yaw[i] = this.pace[i] = this.dead[i] = 0
    this.swing[i] = -1
    this.hit[i] = 9
    this.settle(i)
    this.show(i)
    this.men[i].alive = true
    this.figures.push(this.men[i])
  }

  private leave(i: number): void {
    this.state[i] = OUT
    const last = this.figures.pop()!
    const at = this.figures.indexOf(this.men[i])
    if (at >= 0) this.figures[at] = last
  }

  // ---- one soldier ----

  /** Its place in the order of battle. */
  private place(i: number): void {
    const g = groupOf(i)
    this.gx[i] = this.across[g] + fileOf(i) + this.own[i * 3] * ARMY.loose
    this.gz[i] = this.fronts[g] - rankOf(i) + this.own[i * 3 + 1] * ARMY.loose
    this.gyaw[i] = this.own[i * 3 + 2] * 0.12
  }

  /** In through the breach and on behind one of the squads inside. False: nobody to follow. */
  private storm(i: number): boolean {
    const { m } = this
    const { inner, opening } = m
    const x = this.px[i]
    const z = this.pz[i]
    if (!inner || !opening) return false
    const half = Math.max(0.4, opening.width / 2 - 0.8)
    const lane = opening.x + clamp(((i % 4) - 1.5) * 1.3, -half, half)
    if (z < FACE + 6) {
      const lined = Math.abs(x - opening.x) <= half
      this.gx[i] = lane
      this.gz[i] = lined || z > FACE - 1 ? FACE + 7.5 : FACE - 3 - (i % 3)
      return true
    }
    let n = 0
    for (const u of inner.units) if (u.side === 'attacker' && u.soldiers > 0) n++
    if (!n) return false
    const g = groupOf(i)
    let k = g % n
    for (const u of inner.units) {
      if (u.side !== 'attacker' || u.soldiers <= 0 || k-- > 0) continue
      // (the rules inside have the base turned half round: ground.ts)
      const yaw = u.yaw + Math.PI
      const s = Math.sin(yaw)
      const c = Math.cos(yaw)
      const back = 7 + Math.floor(g / n) * 6 + rankOf(i)
      const right = fileOf(i) * 0.8
      this.gx[i] = clamp(-u.x - s * back + c * right, -LAYOUT.halfWidth + 1.5, LAYOUT.halfWidth - 1.5)
      this.gz[i] = clamp(-u.z - c * back - s * right, FACE + 6.5, LAYOUT.halfDepth - 1.5)
      this.gyaw[i] = yaw
      return true
    }
    return false
  }

  private decide(i: number): void {
    const { m } = this
    const x = this.px[i]
    const z = this.pz[i]
    const inside = m.stage === 'inner' && i < TICK.storm
    if (!inside || !this.storm(i)) {
      if (z < FACE) this.place(i)
      else {
        this.gx[i] = x
        this.gz[i] = z
      }
    }
    // room for others: for whoever fights, for the hero, for each other
    this.wayX[i] *= 0.93
    this.wayZ[i] *= 0.93
    this.foe[i] = 0
    let best: number = TICK.foe
    if (m.stage !== 'inner') for (const b of m.bands.values()) {
      if (Math.abs(b.proxy.x - x) > 14 || Math.abs(b.proxy.z - z) > 14) continue
      const enemy = b.q.side === 'defend'
      if (enemy && b.onWall) continue
      for (const s of b.q.members) {
        this.yieldTo(i, s.x, s.z, TICK.room)
        if (!enemy || s.z >= FACE) continue
        const d = Math.hypot(s.x - x, s.z - z)
        if (d >= best) continue
        best = d
        this.foe[i] = 1
        this.gyaw[i] = Math.atan2(s.x - x, s.z - z)
      }
    }
    if (m.hero?.up) this.yieldTo(i, m.hero.x, m.hero.z, TICK.room * 1.3)
    for (let j = 0; j < ARMY.most; j++) if (j !== i && this.state[j] === UP) this.yieldTo(i, this.px[j], this.pz[j], TICK.room)
  }

  private yieldTo(i: number, x: number, z: number, room: number): void {
    const dx = this.px[i] - x
    const dz = this.pz[i] - z
    const d2 = dx * dx + dz * dz
    if (d2 >= room * room || d2 < 1e-6) return
    const d = Math.sqrt(d2)
    this.wayX[i] = clamp(this.wayX[i] + (dx / d) * (room - d), -1.6, 1.6)
    this.wayZ[i] = clamp(this.wayZ[i] + (dz / d) * (room - d), -1.6, 1.6)
  }

  private move(dt: number): void {
    const { state, px, pz, pace, swing, v, rest } = this
    for (let i = 0; i < ARMY.most; i++) {
      if (state[i] === OUT) continue
      this.hit[i] += dt
      if (state[i] === DEAD) {
        if ((this.dead[i] += dt) > TICK.body) this.leave(i)
        continue
      }
      const dx = this.gx[i] + this.wayX[i] - px[i]
      const dz = this.gz[i] + this.wayZ[i] - pz[i]
      const d = Math.sqrt(dx * dx + dz * dz)
      rest[i] = d < (rest[i] ? TICK.leave : TICK.there) ? 1 : 0
      const own = this.own[i * 3 + 2]
      const go = rest[i] ? 0 : Math.min(TICK.run + own * 0.3, d * (TICK.close + own * 0.3) + 0.4)
      v[i] += Math.max(-TICK.push * dt, Math.min(TICK.push * dt, go - v[i]))
      const step = v[i] > 0.02 && d > 1e-3 ? Math.min(d, v[i] * dt) / d : 0
      const x = px[i]
      const z = pz[i]
      px[i] = x + dx * step
      pz[i] = z + dz * step
      if (step > 0) this.settle(i)
      const mx = px[i] - x
      const mz = pz[i] - z
      const covered = Math.sqrt(mx * mx + mz * mz) / dt
      // (who pushes against a rock or a house stands, and does not run on the spot)
      pace[i] += (Math.min(covered, TICK.run + 1) - pace[i]) * Math.min(1, 10 * dt)
      const want = pace[i] > 0.7 && d > 0.5 && !this.foe[i] ? Math.atan2(dx, dz) : this.gyaw[i]
      const off = want - this.yaw[i]
      this.yaw[i] += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, TICK.turn * dt)
      if (swing[i] >= 0 && (swing[i] += dt) > 0.6) swing[i] = -1
      if ((this.cool[i] -= dt) <= 0 && this.foe[i] && pace[i] < 1.5) {
        this.cool[i] = TICK.every * (1 + 0.15 * own)
        swing[i] = 0
      }
    }
  }

  /** Nobody stands in another, also where they cross each other's way. */
  private untangle(dt: number): void {
    const { state, px, pz } = this
    const k = Math.min(0.5, TICK.apart * dt)
    for (let i = 1; i < ARMY.most; i++) {
      if (state[i] !== UP) continue
      for (let j = 0; j < i; j++) {
        if (state[j] !== UP) continue
        const dx = px[i] - px[j]
        const dz = pz[i] - pz[j]
        const d2 = dx * dx + dz * dz
        if (d2 >= TICK.touch * TICK.touch) continue
        const d = Math.sqrt(d2)
        const by = (TICK.touch - d) * k
        // (two on the very same spot part sideways)
        const x = d > 1e-3 ? (dx / d) * by : by
        const z = d > 1e-3 ? (dz / d) * by : 0
        px[i] += x
        pz[i] += z
        px[j] -= x
        pz[j] -= z
        this.settle(i)
        this.settle(j)
      }
    }
  }

  /** Out of the field's rocks and ridges and off its edges: what the match's `collide` does out here, without its garbage. */
  private clear(i: number): void {
    const { rocks, edge } = this
    let x = Math.max(edge[0], Math.min(edge[1], this.px[i]))
    let z = Math.max(edge[2], this.pz[i])
    for (let k = 0; k < rocks.length; k += 5) {
      const ex = rocks[k + 2]
      const ez = rocks[k + 3]
      const need = rocks[k + 4]
      const u = Math.max(0, Math.min(1, ((x - rocks[k]) * ex + (z - rocks[k + 1]) * ez) / (ex * ex + ez * ez || 1)))
      const dx = x - rocks[k] - ex * u
      const dz = z - rocks[k + 1] - ez * u
      const d2 = dx * dx + dz * dz
      if (d2 >= need * need || d2 < 1e-9) continue
      const d = Math.sqrt(d2)
      x += (dx / d) * (need - d)
      z += (dz / d) * (need - d)
    }
    this.px[i] = x
    this.pz[i] = Math.min(FACE - TICK.radius, z)
  }

  /** Out of rocks, ridges and houses; through the wall only by the breach. */
  private settle(i: number): void {
    const { inside } = this
    // (most of the field is open: nobody need ask every rock each tick. Off the map there is no 0 either)
    if (!inside) {
      const row = (this.pz[i] + BACK) | 0
      const col = (this.px[i] + COLS / 2) | 0
      if (this.solid[row * COLS + col] !== 0) this.clear(i)
      return
    }
    const { m, at } = this
    at.x = this.px[i]
    at.z = this.pz[i]
    const o = m.opening
    if (o && at.z > FACE - TICK.radius && at.z < FACE + 5) {
      const half = Math.max(0.4, o.width / 2 - 0.5)
      at.x = clamp(at.x, o.x - half, o.x + half)
    }
    m.collide(at, TICK.radius, true)
    this.px[i] = at.x
    this.pz[i] = at.z
  }
}
