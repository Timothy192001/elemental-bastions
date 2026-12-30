import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { PART_OF } from '../../bases/integration/stage3/ground.ts'
import { siegeMultiplier, SIEGE_STATUS } from '../../bases/siege/walls/index.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import type { Soldier } from '../../bases/siege/squads/index.ts'

export type Order = 'hold' | 'charge' | 'left' | 'right' | 'gate' | 'rally'
export interface Ranks extends Followers { order: Order | null }
export interface Bay { kind: string; side: string; ax: number; az: number; bx: number; bz: number }
interface Orders {
  last: CommandRequest | null
  strikeWall(section: string, damage: number): number
}

const lanes = ['center', 'center', 'left', 'right'] as const
const clamp = (n: number, r: number) => Math.max(-r, Math.min(n, r))
const sq = (x: number, z: number) => x * x + z * z
export const WIND = 0.32
export const BURST = 0.4

export interface Fighter extends Figure {
  lane: typeof lanes[number]
  offset: number
  front: number
  cool: number
  link: number
  focus: number
  ward: number
  saved: Soldier | null
  guard: number
  target: Soldier | null
  wall: number
  bay: number
  flight: number
  age: number
  ox: number
  oz: number
  tx: number
  tz: number
  height: number
}

function orderOf(r: CommandRequest | null): Order | null {
  if (!r) return null
  switch (r.command) {
    case 'regroup': return 'hold'
    case 'flank-left': return 'left'
    case 'flank-right': return 'right'
    case 'follow-hero': return 'rally'
    case 'attack-wall': return r.target ? 'gate' : 'charge'
    default: return 'charge'
  }
}

// The four places in the column are independent of the graphics tier. Bodies
// enter the native crowd directly at draw time, outside the weapon fitters.
export class Company implements Followers {
  readonly figures = []
  readonly team: Fighter[]
  readonly match: SiegeMatch
  ranks: Ranks | null = null
  order: Order | null = null
  time = 0
  hits = 0
  wards = 0
  rallies = 0
  suppressed = 0
  wallDamage = 0
  private readonly budget: Float64Array
  private readonly orders: Orders
  private bays: readonly Bay[] = []
  private spent = new Uint8Array(0)
  private readonly start: number
  private readonly face: number
  private active = true
  private readonly restore: () => void

  constructor(m: SiegeMatch) {
    this.match = m
    this.orders = m as unknown as Orders
    this.start = m.ground.field.camp.maxZ + 26.5
    this.face = m.ground.field.wall.faceZ
    this.budget = Float64Array.from(m.walls.parts, p => p.maxHp * 0.08)
    this.team = lanes.map((lane, i) => {
      const offset = i < 2 ? (i ? -1.8 : 1.8) : (i === 2 ? 2.4 : -2.4)
      const z = this.start - (i < 2 ? 15.8 + i * 1.2 : 8)
      return {
        key: 985100 + i, squad: lane, lane, offset, front: this.start,
        role: 'ranged', tier: 2, alive: true, soldier: null, side: 'attacker',
        x: i < 2 ? offset : this.road(lane, z) + offset, z, yaw: 0, scale: 1,
        lift: 0, pace: 0, swing: -1, hitT: 9, deadT: 0,
        cool: 0.6 + i * 0.48, link: 0, focus: -1, ward: 0, saved: null, guard: 0,
        target: null, wall: -1, bay: -1, age: -1, flight: 0, ox: 0, oz: 0, tx: 0, tz: 0, height: 0,
      }
    })
    const a = m.army
    const previous = a.hit
    const hit: typeof previous = (id, blow) => {
      const s = this.active && m.stage === 'outer' && !m.result ? a.soldier(id) : null
      if (s?.alive && blow.damage > 0 && a.squadOf(s)?.side === 'attack') {
        for (let i = 0; i < this.team.length; i++) {
          const f = this.team[i]
          if (f.guard > 0 || sq(f.x - s.x, f.z - s.z) > 81) continue
          f.guard = 3.5
          f.ward = 0.65
          f.saved = s
          this.wards++
          const damage = blow.damage, knock = blow.knock
          try {
            blow.damage *= f.link > 0 || this.order === 'hold' ? 0.72 : 0.84
            blow.knock *= 0.72
            return previous.call(a, id, blow)
          } finally {
            blow.damage = damage
            blow.knock = knock
          }
        }
      }
      return previous.call(a, id, blow)
    }
    a.hit = hit
    this.restore = () => { if (a.hit === hit) a.hit = previous }
  }

  dispose(): void {
    this.active = false
    this.restore()
  }

  trenches(bays: readonly Bay[]): void {
    this.bays = bays
    this.spent = new Uint8Array(bays.length)
  }

  // Only a confirmed player hit counts. A multi-hit attack cannot repeatedly
  // reset the reload. The second fighter can still cover a different threat.
  beside(id: number): void {
    const h = this.match.hero
    if (!h?.up || this.match.stage !== 'outer') return
    for (let i = 0; i < this.team.length; i++) {
      const f = this.team[i]
      if (sq(f.x - h.x, f.z - h.z) > 100) continue
      if (f.link <= 0) {
        this.rallies++
        f.cool = Math.max(0, f.cool - 1.1)
      }
      f.link = 3
      f.focus = id
    }
  }

  private road(lane: Fighter['lane'], z: number): number {
    const path = this.match.ground.field.lanes[lane].line
    let j = 1
    while (j + 1 < path.length && path[j].z < z) j++
    const a = path[j - 1], b = path[j]
    return a.x + (b.x - a.x) * Math.max(0, Math.min(1, (z - a.z) / (b.z - a.z || 1)))
  }

  private move(f: Fighter, dt: number): void {
    const order = this.order
    const h = this.match.hero
    const ranks = this.ranks?.figures
    const lane = f.lane
    const lead = ranks?.[lane === 'left' ? 4 : lane === 'right' ? 8 : 0]
    const selected = lane === (order === 'gate' ? 'center' : order)
    const rally = order === 'rally' && h?.up
    const hold = !order || order === 'hold'
    const cast = f.age >= 0 && f.age < 0.58
    let dx = 0, dz = 0
    if (!hold) {
      // Follow the leading shield of the actual company, including changes
      // of formation. If absent, use the same three roads and order speeds.
      const pace = order === 'charge' ? 5.6 : selected ? 6 : 3.7
      if (lead?.alive) f.front = lead.z
      else f.front = Math.min(this.face - (selected || order === 'charge' ? 2 : 12), f.front + pace * dt)
      const z = rally ? h.z + (lane === 'center' ? 2 : 0) : f.front - (selected ? 4 : 7.1)
      const x = rally ? h.x + (lane === 'center' ? 0 : f.offset * 1.7) : this.road(lane, z)
      dx = x + f.offset - f.x
      dz = Math.min(this.face - 3, z) - f.z
      if (h?.up && Math.abs(h.z - f.z) < 1.4 && Math.abs(h.x - f.x) < 1.4) dx += f.x >= h.x ? 1.6 : -1.6
      if (ranks) for (let j = 0; j < ranks.length; j++) {
        const r = ranks[j]
        const a = f.x - r.x, b = f.z - r.z
        if (!r.alive || a * a + b * b > 0.85) continue
        const w = 4 * (0.95 - Math.sqrt(a * a + b * b))
        dx += w * a
        dz += w * b
      }
    }
    const d = Math.sqrt(dx * dx + dz * dz)
    const moving = !cast && d > (f.pace > 0 ? 0.12 : 0.48)
    const yaw = cast ? Math.atan2(f.tx - f.x, f.tz - f.z) : moving ? Math.atan2(dx, dz) : 0
    const delta = yaw - f.yaw
    f.yaw += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), dt * 10)
    if (!moving) {
      f.pace = 0
      return
    }
    const step = Math.min(1, Math.min(6.9, f.pace + dt * 20, d * 4 + 1) * dt / d)
    const x = f.x, z = f.z
    f.x += step * dx
    f.z += step * dz
    // As in SiegeMatch.collide, with a squared distance rejection before
    // normalizing. Only outer-field capsules can be reached by this group.
    const field = this.match.ground.field
    for (let j = 0; j < field.obstacles.length; j++) {
      const o = field.obstacles[j]
      if (o.kind === 'tower') continue
      const ex = o.b.x - o.a.x, ez = o.b.z - o.a.z
      const u = Math.max(0, Math.min(1, ((f.x - o.a.x) * ex + (f.z - o.a.z) * ez) / (ex * ex + ez * ez || 1)))
      const a = f.x - o.a.x - ex * u, b = f.z - o.a.z - ez * u
      const r = o.radius + .42
      if (a * a + b * b >= r * r) continue
      const length = Math.sqrt(a * a + b * b)
      f.x += length ? a * (r / length - 1) : r
      f.z += length ? b * (r / length - 1) : 0
    }
    f.x = Math.max(field.bounds.minX + .42, Math.min(field.bounds.maxX - .42, f.x))
    f.z = Math.max(field.bounds.minZ + .42, Math.min(this.face - .42, f.z))
    f.pace = Math.sqrt(sq(f.x - x, f.z - z)) / dt
  }

  private aim(f: Fighter): void {
    const m = this.match
    const hold = !this.order || this.order === 'hold'
    const range = hold ? 14 : 24
    let best = range * range
    f.target = null
    f.wall = f.bay = -1
    const squads = m.army.squads
    for (let j = 0; j < squads.length; j++) {
      const q = squads[j]
      if (q.side !== 'defend') continue
      for (let k = 0; k < q.members.length; k++) {
        const s = q.members[k]
        if (!s.alive || s.z >= this.face) continue
        const d = sq(s.x - f.x, s.z - f.z)
        if (d > range * range) continue
        const score = d - (f.link > 0 && s.id === f.focus ? 600 : 0)
        if (score >= best) continue
        best = score
        f.target = s
        f.tx = s.x
        f.tz = s.z
        f.height = 1
      }
    }
    // A manned bay is scenery. Suppress it once, staggering real guards
    // along the firing step and refreshing the lane's protective ward.
    for (let i = 0; i < this.bays.length; i++) {
      const b = this.bays[i]
      if (b.side !== 'defender' || b.kind !== 'bay' || this.spent[i]) continue
      const x = (b.ax + b.bx) / 2, z = (b.az + b.bz) / 2
      const d = sq(x - f.x, z - f.z)
      if (d > range * range || d * 0.68 >= best || z < f.z - 3) continue
      best = d * 0.68
      f.target = null
      f.bay = i
      f.tx = x
      f.tz = z
      f.height = 0.9
    }
    const section = this.order === 'gate' && f.lane === 'center' ? this.orders.last?.target : null
    const id = PART_OF[section || m.ground.field.lanes[f.lane].goal]
    if (!hold && (best > 100 || section && best > 16)) for (let i = 0; i < m.walls.parts.length; i++) {
      const p = m.walls.parts[i]
      if (p.id !== id || p.hp <= p.maxHp * 0.15 || this.budget[i] <= 0) continue
      const x = (p.box.minX + p.box.maxX) / 2
      if (sq(x - f.x, this.face - f.z) > range * range) continue
      f.wall = i
      f.target = null
      f.bay = -1
      f.tx = x
      f.tz = this.face
      f.height = p.kind === 'gate' ? 2.6 : 3.5
      break
    }
    if (!f.target && f.wall < 0 && f.bay < 0) {
      f.cool = 0.23
      return
    }
    if (f.bay >= 0) this.spent[f.bay] = 1
    f.age = 0
    f.ox = f.x
    f.oz = f.z
    f.flight = 0.23 + Math.sqrt(sq(f.tx - f.x, f.tz - f.z)) / 32
    f.cool = f.link > 0 ? 3.6 : 4.8
  }

  private impact(f: Fighter): void {
    const m = this.match
    const el = m.o.attacker
    if (f.target) {
      const s = f.target
      if (!s.alive || sq(s.x - f.tx, s.z - f.tz) > 6.25) return
      if (m.strikeAt('attacker', s.id, (el === 'flame' ? 7 : 6) + (f.link > 0 ? 2 : 0),
        el === 'gale' ? 2.5 : 0.9, f.ox, f.oz, el === 'tide' ? 0.26 : 0.1)) this.hits++
    } else if (f.wall >= 0) {
      const p = m.walls.parts[f.wall]
      if (p.hp <= p.maxHp * 0.15 || this.budget[f.wall] <= 0) return
      // A chip never starts a percentage burn or opens a breach on its own.
      const cap = Math.min(p.maxHp * SIEGE_STATUS.minHit * 0.8, this.budget[f.wall])
      const factor = siegeMultiplier(m.walls, p, el) * (p.kind === 'gate' ? m.stances.gateTaken : 1)
      if (factor <= 0) return
      const dealt = this.orders.strikeWall(p.id, Math.min(el === 'stone' ? 14 : 10, cap / factor))
      this.budget[f.wall] -= dealt
      this.wallDamage += dealt
    } else if (f.bay >= 0) {
      this.suppressed++
      f.guard = 0
      const units = m.army.squads
      for (let j = 0; j < units.length; j++) {
        const q = units[j]
        if (q.side !== 'defend') continue
        for (let k = 0; k < q.members.length; k++) {
          const s = q.members[k]
          if (sq(s.x - f.tx, s.z - f.tz) < 25) s.stunT = Math.max(0.6, s.stunT)
        }
      }
    }
  }

  step(dt: number): void {
    const m = this.match
    if (!this.active || dt <= 0 || m.stage !== 'outer' || m.result) return
    this.time += dt
    this.order = this.ranks?.order ?? orderOf(this.orders.last)
    for (let i = 0; i < this.team.length; i++) {
      const f = this.team[i]
      f.guard -= dt
      f.link -= dt
      f.ward -= dt
      f.cool -= dt
      if (f.age >= 0) {
        const end = WIND + f.flight
        const before = f.age
        f.age += dt
        if (f.target?.alive && f.age < WIND) {
          f.tx = f.target.x
          f.tz = f.target.z
        }
        if (before < end && f.age >= end) this.impact(f)
        if (f.age > end + BURST) f.age = -1
      } else if (f.cool <= 0 && (this.order || f.link > 0)) this.aim(f)
      f.swing = f.age >= 0 && f.age < 0.58 ? f.age : -1
      this.move(f, dt)
    }
  }

  info() {
    return { id: 'siege-bf-allied-elemental-fighters', order: this.order, hits: this.hits, wards: this.wards,
      rallies: this.rallies, suppressed: this.suppressed, wallDamage: this.wallDamage,
      team: this.team.map(f => ({ x: f.x, z: f.z, scale: f.scale, lane: f.lane, pace: f.pace, age: f.age, flight: f.flight, tx: f.tx, tz: f.tz })) }
  }
}
