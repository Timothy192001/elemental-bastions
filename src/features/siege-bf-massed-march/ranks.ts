import type { SiegeField } from '../../bases/siege/field/index.ts'
import type { TrenchSegment } from '../siege-bf-trench-lines/plan.ts'
import { Survey, clamp } from './ground.ts'

export type Tactic = 'advance' | 'charge' | 'left' | 'right' | 'hold' | 'reserve' | 'pincer' | 'concentrate' | 'rally'
export type Sector = 0 | 1 | 2
export const roads = ['center', 'left', 'right'] as const
const side = [0, 1, -1]
const WALK = 1.52
const RANK = 1.38
const GAP = 1.12

export class Block {
  lane: number
  sign: number
  x: number
  z: number
  tx: number
  tz: number
  sector: number
  speed = 0
  wheel = 0
  wide = false
  turned = false
  brace = false
  settled = 0
  contact = -1
  strength = 1
  constructor(id: number, x: number, z: number) {
    this.lane = this.sector = id % 3
    this.sign = id < 3 ? 1 : -1
    this.x = this.tx = x
    this.z = this.tz = z
  }
}

// Slots run across each row from world -x to +x on both sides. The front
// files are occupied by live squad members, the rest by the crowd.
export class Ranks {
  readonly blocks: Block[] = []
  readonly files: number
  readonly depth: number
  readonly size: number
  readonly x: Float64Array
  readonly z: Float64Array
  readonly yaw: Float64Array
  readonly speed: Float64Array
  readonly travel: Float64Array
  readonly swing: Float64Array
  readonly occupied: Uint8Array
  readonly survey: Survey
  private readonly field: SiegeField
  private readonly head = new Int16Array(128 * 144)
  private readonly next: Int16Array
  private readonly cross: number
  private readonly start: number
  private readonly meet: Float64Array = new Float64Array(3)
  private readonly lo = new Float64Array(3 * 288)
  private readonly hi = new Float64Array(3 * 288)
  private gap = GAP
  private spacing = RANK
  private point = 0
  time = 0
  order: Tactic = 'advance'
  sector: Sector = 0
  shape: 'line' | 'wedge' | 'phalanx' = 'line'
  gapAt = -1

  constructor(field: SiegeField, cuts: readonly TrenchSegment[], files: number, depth: number) {
    this.field = field
    this.survey = new Survey(field, cuts)
    this.surveyRoads()
    this.files = files
    this.depth = depth
    this.size = depth * files
    const n = 6 * this.size
    this.x = new Float64Array(n)
    this.z = new Float64Array(n)
    this.yaw = new Float64Array(n)
    this.speed = new Float64Array(n)
    this.travel = new Float64Array(n)
    this.swing = new Float64Array(n).fill(-1)
    this.occupied = new Uint8Array(n)
    this.next = new Int16Array(n)
    this.cross = field.lanes.center.line[1].z
    this.start = Math.max(field.camp.maxZ + 14, this.cross - 19)
    for (let i = 0; i < 6; i++) {
      const lane = i % 3
      this.meet[lane] = field.lanes[roads[lane]].line[1].x
      const z = i < 3 ? this.start : this.cross + 19
      const b = new Block(i, this.road(lane, z), z)
      this.blocks.push(b)
      for (let j = 0; j < this.size; j++) {
        const k = i * this.size + j
        this.slot(b, j)
        this.survey.clear(0)
        this.x[k] = this.survey.x
        this.z[k] = this.survey.z
        this.yaw[k] = i < 3 ? 0 : Math.PI
      }
    }
  }

  // Half-metre cross sections. Walk outwards from the road to the first
  // obstacle on each side, then taper both approaches to the bottleneck.
  private surveyRoads(): void {
    const g = this.survey
    for (let lane = 0; lane < 3; lane++) {
      const offset = lane * 288
      for (let j = 0; j < 288; j++) {
        const z = this.field.bounds.minZ + j * 0.5
        const x = this.road(lane, z)
        for (let dir = -1; dir <= 1; dir += 2) {
          let reach = 0
          for (; reach <= 14; reach += 0.25) {
            const a = x + dir * reach
            g.x = a
            g.z = z
            g.clear(0)
            if (g.x !== a || g.z !== z) break
          }
          const at = offset + j
          if (dir < 0) this.lo[at] = x - reach + 0.25
          else this.hi[at] = x + reach - 0.25
        }
      }
      for (const dir of [1, -1]) {
        for (let i = 1; i < 288; i++) {
          const k = offset + (dir > 0 ? i : 287 - i)
          this.lo[k] = Math.max(this.lo[k], this.lo[k - dir] - 0.37)
          this.hi[k] = Math.min(this.hi[k], this.hi[k - dir] + 0.37)
        }
      }
    }
  }

  private road(lane: number, z: number): number {
    const line = this.field.lanes[roads[lane]].line
    let k = 1
    while (k < line.length - 1 && line[k].z < z) k++
    const a = line[k - 1], b = line[k]
    return a.x + (b.x - a.x) * clamp((z - a.z) / (b.z - a.z), 0, 1)
  }

  give(order: Tactic, sector: Sector = 0): void {
    this.order = order
    this.sector = sector
    this.gapAt = -1
    for (let i = 0; i < 6; i++) {
      const b = this.blocks[i]
      b.turned = false
      b.sector = b.lane
      b.wide = (b.lane === 1 && (order === 'left' || order === 'pincer')) ||
        (b.lane === 2 && (order === 'right' || order === 'pincer'))
      // One neighbouring garrison company reinforces the threatened road.
      if (order === 'concentrate' && (i < 3 || b.lane === (sector === 0 ? 1 : 0))) b.sector = sector
    }
  }

  private steer(i: number, dt: number): void {
    const b = this.blocks[i], lane = b.lane, attack = i < 3
    const order = this.order, sign = b.sign
    const reserve = order === 'reserve' && i === 0
    if (reserve && this.gapAt >= 0) b.sector = this.gapAt
    b.brace = attack && (order === 'hold' || (reserve && this.gapAt < 0))
    b.settled = b.brace ? b.settled + dt : 0
    const s = b.sector
    const enemy = this.blocks[s + (attack ? 3 : 0)]
    const shift = lane !== s
    const delta = side[lane] - side[s]
    const end = this.field.wall.faceZ - 5
    let speed = WALK
    let tx = this.meet[s], tz = this.cross + sign * 9
    if (attack && (order === 'charge' || reserve || (order === 'concentrate' && shift))) speed = 4.5
    if (b.wide) {
      // Wheel beyond the end file before cutting back. A defending wing
      // refuses its outside edge, meeting the sweep at an oblique angle.
      tx = side[lane] * (attack ? 51 : 46)
      tz = this.cross + (attack ? -1 : 2)
      speed = attack ? 4.55 : 2.35
      if (attack && (b.turned || (Math.abs(b.x) > 49 && b.z >= this.cross - 3))) {
        b.turned = true
        tx = enemy.x
        tz = enemy.z + 1
      }
    } else if (shift) {
      // The clear cross-road lies between the toes of the two ridges.
      const junction = this.cross - (attack ? 3 : 0)
      if (!b.turned && Math.abs(b.z - junction) < 1) b.turned = true
      tx = b.turned ? this.meet[s] + Math.sign(delta) * (Math.abs(delta) > 1 ? 12 : 7) : this.meet[lane]
      tz = b.turned && Math.abs(b.x - tx) < 5 ? enemy.z : junction
      if (!attack) speed = 2.65
    } else if (attack && (order === 'left' || order === 'right' || order === 'pincer')) speed = 1.15
    if (!attack && enemy.brace && !shift) {
      tx = enemy.x
      tz = enemy.z + 1.7
    }
    if (attack && (enemy.strength <= 0 || b.z > this.cross + 8)) {
      tx = this.road(s, b.z + 6)
      tz = end
    }
    if (!attack && !shift && !b.wide && enemy.sector !== lane) tz = this.cross - 3
    if (b.brace || b.contact >= 0 || b.strength <= 0) {
      tx = b.x
      tz = b.z
      speed = 0
    }
    b.tx = tx
    b.tz = tz
    const dx = tx - b.x, dz = tz - b.z
    const d = Math.sqrt(dx * dx + dz * dz)
    b.speed += clamp(Math.min(speed, d * 3) - b.speed, -dt * 12, dt * 6)
    if (d < 0.01) return
    const step = Math.min(d, b.speed * dt) / d
    b.x += dx * step
    b.z += dz * step
    const angle = clamp(Math.atan2(dx * sign, Math.max(0.1, dz * sign)), -1.32, 1.32)
    b.wheel += clamp(angle - b.wheel, -dt * 0.68, dt * 0.68)
  }

  private slot(b: Block, j: number): void {
    const file = j % this.files - (this.files - 1) * 0.5
    const row = (j / this.files) | 0
    const back = (row * (b.sign > 0 ? this.spacing : RANK) + (b.sign > 0 ? this.point * Math.abs(file) : 0)) * b.sign
    const open = b.contact >= 0 && row < 2
    const across = file * (open ? 1.64 : b.sign > 0 ? this.gap : GAP)
    const c = Math.cos(b.wheel), s = Math.sin(b.wheel)
    const middle = b.x - back * s
    const z = b.z - back * c - across * s
    this.survey.z = z
    this.survey.x = middle + across * c
    if (b.wide || b.turned || open) return
    const pos = clamp((z - this.field.bounds.minZ) * 2, 1, 286)
    const k = b.lane * 288 + Math.floor(pos), t = pos % 1
    const lo = this.lo[k] + (this.lo[k + 1] - this.lo[k]) * t
    const hi = this.hi[k] + (this.hi[k + 1] - this.hi[k]) * t
    const half = (this.files - 1) * 0.5
    const width = Math.min(c * (b.sign > 0 ? this.gap : GAP) * half, (hi - lo) * 0.5)
    this.survey.x = clamp(middle, lo + width, hi - width) + file * width / half
  }

  private contacts(): void {
    for (let i = 0; i < 3; i++) {
      const a = this.blocks[i]
      if (a.contact >= 0) {
        const d = this.blocks[a.contact]
        if (a.strength && d.strength) continue
        a.contact = d.contact = -1
      }
      if (!a.strength) continue
      // Cross-road reinforcements can meet a different opposing wing.
      let best = 8.41, pick = -1
      for (let j = 3; j < 6; j++) {
        const d = this.blocks[j]
        if (!d.strength || d.contact >= 0) continue
        const dx = d.x - a.x, dz = d.z - a.z
        const dist = dx * dx + dz * dz
        if (dist < best) {
          best = dist
          pick = j
        }
      }
      if (pick >= 0) {
        a.contact = pick
        this.blocks[pick].contact = i
      }
    }
  }

  step(dt: number): void {
    if (dt <= 0) return
    this.time += dt
    const wall = this.order === 'hold' || this.shape === 'phalanx'
    this.gap += clamp((wall ? 0.91 : GAP) - this.gap, -dt * 0.28, dt * 0.28)
    this.spacing += clamp((wall ? 1.08 : RANK) - this.spacing, -dt * 0.15, dt * 0.15)
    this.point += clamp((this.shape === 'wedge' ? 0.79 : 0) - this.point, -dt * 0.45, dt * 0.45)
    if (this.order === 'reserve' && this.gapAt < 0) {
      const l = this.blocks[1].strength, r = this.blocks[2].strength
      if (Math.min(l, r) < 0.72) this.gapAt = l < r ? 1 : 2
    }
    this.contacts()
    this.head.fill(-1)
    for (let k = 0; k < this.x.length; k++) {
      const cell = (Math.floor(this.z[k]) - this.field.bounds.minZ) * 128 + Math.floor(this.x[k]) + 64
      this.next[k] = this.head[cell]
      this.head[cell] = k
    }
    for (let i = 0; i < 6; i++) {
      this.steer(i, dt)
      const b = this.blocks[i]
      for (let j = 0; j < this.size; j++) this.march(b, i * this.size + j, j, dt)
    }
  }

  private march(b: Block, k: number, j: number, dt: number): void {
    const x = this.x[k], z = this.z[k], sign = b.sign
    if (b.settled >= 3 && b.contact < 0) {
      this.speed[k] = 0
      return
    }
    const g = this.survey
    this.slot(b, j)
    let face = b.wheel + (sign < 0 ? Math.PI : 0)
    let swing = -1
    if (b.contact >= 0 && j < this.files) {
      const other = this.blocks[b.contact]
      // Shared contact centre and tangent give each pair its own strip.
      const axis = Math.atan2((other.x - b.x) * sign, (other.z - b.z) * sign)
      const across = (j - (this.files - 1) * 0.5) * 1.64
      const beat = (this.time + j * 0.43 + (sign < 0 ? 0.86 : 0)) % 1.72
      const reach = (0.87 - 0.22 * Math.max(0, 1 - Math.abs(beat - 0.3) * 4)) * sign
      g.x = (b.x + other.x) * 0.5 + across * Math.cos(axis) - reach * Math.sin(axis)
      g.z = (b.z + other.z) * 0.5 - across * Math.sin(axis) - reach * Math.cos(axis)
      face = axis + (sign < 0 ? Math.PI : 0)
      if (beat < 0.6) swing = beat
    }
    this.swing[k] = swing
    let dx = g.x - x, dz = g.z - z
    const length = Math.sqrt(dx * dx + dz * dz)
    if (length > 0.33) {
      dx *= 0.33 / length
      dz *= 0.33 / length
    }
    const cell = (Math.floor(z) - this.field.bounds.minZ) * 128 + Math.floor(x) + 64
    for (let r = cell - 128; r <= cell + 128; r += 128) {
      for (let c = r - 1; c <= r + 1; c++) {
        for (let p = this.head[c]; p >= 0; p = this.next[p]) {
          if (p === k) continue
          const a = x - this.x[p], h = z - this.z[p], d2 = a * a + h * h
          if (d2 >= 0.74) continue
          const separation = (0.87 / Math.sqrt(d2 || 0.001) - 1) * 0.85
          dx += a * separation
          dz += h * separation
        }
      }
    }
    const d = Math.sqrt(dx * dx + dz * dz)
    const cap = Math.min(b.speed + 2.2, this.speed[k] + 9 * dt)
    const move = d > 0.001 ? Math.min(1, dt * cap / d) : 0
    g.x = x + dx * move
    g.z = z + dz * move
    g.clear(b.speed > 0 ? sign * (j % this.files < this.files / 2 ? -1 : 1) : 0)
    dx = g.x - x
    dz = g.z - z
    const dist = Math.sqrt(dx * dx + dz * dz)
    const pace = dist / dt
    this.speed[k] = pace
    this.travel[k] += dist
    this.x[k] = g.x
    this.z[k] = g.z
    if (pace > 0.45 && swing < 0) face = Math.atan2(dx, dz)
    const turn = face - this.yaw[k]
    this.yaw[k] += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -dt * 5, dt * 5)
  }
}
