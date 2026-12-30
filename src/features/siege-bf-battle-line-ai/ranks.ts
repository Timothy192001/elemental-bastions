import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { clamp, roadX } from './ground.ts'
import type { Lane } from './lines.ts'

interface Column extends Followers {
  fronts: Float64Array
  order: string | null
  advance(dt: number): void
}

// Both sets of extras go through the host's instanced crowd, distance
// budgets, equipment and stride clocks. They never contribute damage or HP.
export class Ranks {
  readonly figures: Figure[] = []
  private readonly lanes: Lane[]
  private readonly match: SiegeMatch
  private readonly speed: Float32Array
  private readonly files: number
  private undo?: () => void
  private clock = 0
  still = false

  constructor(m: SiegeMatch, lanes: Lane[], tier: string) {
    this.match = m
    this.lanes = lanes
    this.files = tier === 'low' ? 6 : tier === 'medium' ? 10 : 14
    this.speed = new Float32Array(this.files * 3)
    for (let j = 0; j < 3; j++) {
      const p = lanes[j].posts[1]
      for (let k = 0; k < this.files; k++) {
        const i = this.figures.length
        const f: Figure = {
          key: 986000 + i, squad: 'line-' + j, side: 'defender', role: k % 3 ? 'shieldbearer' : 'ranged',
          tier: 1, soldier: null, alive: true, hitT: 9, deadT: 0, swing: -1, pace: 0,
          x: 0, z: 0, yaw: Math.PI, scale: 0.95 + (i * 7 % 9) * 0.006, lift: 0,
        }
        this.figures.push(f)
        this.place(i, p.z, 0)
      }
    }
  }

  // Limit the existing marching ranks to the ground their squads can
  // support. Keep the column's own layout, lane detachments and volleys.
  guide(followers: readonly Followers[]): void {
    for (const f of followers) {
      const a = f as Column
      if (!(a.fronts instanceof Float64Array) || typeof a.advance !== 'function') continue
      const before = new Float64Array(3)
      const advance = a.advance
      const owned = Object.hasOwn(a, 'advance')
      let live = true
      const move = a.advance = (dt: number) => {
        before.set(a.fronts)
        advance.call(a, dt)
        const m = this.match
        if (!live || m.stage !== 'outer' || a.order === 'rally' || a.order === 'hold') return
        for (let j = 0; j < 3; j++) {
          const l = this.lanes[j]
          const goal = l.lead ? Math.min(l.foe - 2.2, l.front + 3.5) : l.posts[l.held].z
          // The advanced guard waits for the troops to reach it.
          const z = Math.max(l.posts[0].z + 8, goal)
          const step = dt * (a.order === 'charge' ? 5.6 : 4.7)
          a.fronts[j] = before[j] + clamp(z - before[j], -step, step)
        }
      }
      this.undo = () => {
        live = false
        if (a.advance !== move) return
        if (owned) a.advance = advance
        else Reflect.deleteProperty(a, 'advance')
      }
      break
    }
  }

  private place(i: number, front: number, dt: number): void {
    const f = this.figures[i]
    const j = Math.floor(i / this.files), k = i % this.files
    const field = this.match.ground.field
    const z = Math.min(field.wall.faceZ - 1.5, front + 2.3 + (k % 3) * 0.21)
    const x = roadX(field, j, z) + (k % 2 ? -1 : 1) * (2.3 + (k >> 1) * 1.24)
    const dx = x - f.x, dz = z - f.z
    const d = Math.sqrt(dx * dx + dz * dz)
    if (dt === 0) {
      f.x = x
      f.z = z
    } else {
      const moving = d > (this.speed[i] ? 0.18 : 0.68)
      const yaw = moving ? Math.atan2(dx, dz) : Math.PI
      const turn = yaw - f.yaw
      f.yaw += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -dt * 7, dt * 7)
      if (!moving) {
        this.speed[i] = f.pace = 0
        return
      }
      this.speed[i] = Math.min(this.speed[i] + dt * 12, 4.4 + (i % 5) * 0.13, d * 4)
      const step = Math.min(1, this.speed[i] * dt / d)
      f.x += dx * step
      f.z += dz * step
    }
    // The same rock capsules the squads steer around.
    for (let n = 0; n < field.obstacles.length; n++) {
      const o = field.obstacles[n]
      if (o.kind === 'tower' || Math.abs(f.x - o.a.x) > o.radius + 4) continue
      const a = o.b.x - o.a.x, b = o.b.z - o.a.z
      const t = clamp(((f.x - o.a.x) * a + (f.z - o.a.z) * b) / (a * a + b * b || 1), 0, 1)
      const u = f.x - o.a.x - a * t, v = f.z - o.a.z - b * t
      const r = o.radius + 0.55, d2 = u * u + v * v
      if (d2 >= r * r) continue
      const push = r / Math.sqrt(d2 || 1) - 1
      f.x += u * push
      f.z += v * push
    }
    if (dt > 0) {
      const a = f.x - x + dx, b = f.z - z + dz
      f.pace = Math.sqrt(a * a + b * b) / dt
    }
  }

  step(dt: number): void {
    this.clock += dt
    for (let i = 0; i < this.figures.length; i++) {
      const l = this.lanes[Math.floor(i / this.files)]
      const f = this.figures[i]
      if (!f.alive) { f.deadT = Math.min(6, f.deadT + dt); continue }
      if (!l.guard && l.front > f.z - 4) {
        f.alive = false
        f.pace = 0
        continue
      }
      this.place(i, l.foe, dt)
      if (f.swing >= 0 && (f.swing += dt) > 0.6) f.swing = -1
      if (!this.still && f.pace < 0.6 && f.swing < 0 && l.lead && f.z - l.front < (f.role === 'ranged' ? 16 : 2.3)
        && (this.clock + i * 0.31) % 1.95 < dt) f.swing = 0
    }
  }

  dispose(): void { this.undo?.() }
}
