// Three columns follow the actual roads. Stage 3 feeds these same figures to the
// walk-up, distance budgets, contact shadows and instanced character renderer.
import { makeRng } from '../../bases/core/index.ts'
import type { Figure, Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { PROBLEM_TEXT, type CommandRequest } from '../../bases/siege/commands/index.ts'
import type { Quality } from '../../game/settings.ts'

export type Shape = 'line' | 'wedge' | 'phalanx'
export type Order = 'charge' | 'hold' | 'left' | 'right' | 'gate' | 'rally'
const roles = ['shieldbearer', 'vanguard', 'breacher', 'ranged'] as const
const roads = ['center', 'left', 'right'] as const
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x))
const KEY = 970000
const MAX = 192
const FLIGHT = 2.35
const DRAW = 0.42
const RELOAD = 9

export class Army implements Followers {
  readonly match: SiegeMatch
  readonly figures: Figure[] = []
  readonly size: number
  readonly files: number
  shape: Shape = 'line'
  order: Order | null = null
  // Feature updates precede the physics tick. Draw fittings after the bodies move.
  afterStep: (() => void) | null = null
  time = 0
  still = false
  brace = 0
  volley = 0
  reload = 0
  target = -1
  tx = 0
  tz = 0
  ty = 0
  private inner = false
  private last: CommandRequest | null = null
  private readonly fronts = new Float64Array(3)
  private readonly position = new Float64Array(3)
  private readonly corridor = new Float32Array(3 * 280 * 2)
  private seconds = 0
  private readonly jitter = new Float32Array(MAX)
  private readonly speed = new Float32Array(MAX)
  private readonly goalX = new Float32Array(MAX)
  private readonly goalZ = new Float32Array(MAX)
  private readonly launchX = new Float32Array(MAX)
  private readonly launchZ = new Float32Array(MAX)
  private readonly men: Figure[] = []
  private readonly rocks: Float64Array
  private readonly near = new Uint8Array(128 * 144)
  private readonly head = new Int16Array(128 * 224)
  private readonly link = new Int16Array(MAX)
  private readonly face: number
  private readonly start: number
  private readonly strength: number
  private turn = 0
  private active: number
  private wanted: number

  constructor(match: SiegeMatch, quality: Quality) {
    this.match = match
    const field = match.ground.field
    this.face = field.wall.faceZ
    this.start = field.camp.maxZ + 26.5
    this.strength = match.own('attacker').total
    this.files = quality === 'low' ? 8 : quality === 'high' ? 16 : 12
    this.size = this.active = this.wanted = this.files * 12
    this.fronts.fill(this.start)
    const random = makeRng(match.o.seed + KEY)
    this.rocks = Float64Array.from(field.obstacles.filter(o => o.kind !== 'tower').flatMap(o =>
      [o.a.x, o.a.z, o.b.x - o.a.x, o.b.z - o.a.z, o.radius + 0.47]))
    for (let k = 0; k < this.rocks.length; k += 5) {
      const a = this.rocks[k] + 64
      const b = this.rocks[k + 1] - this.face + 136
      const r = this.rocks[k + 4] + 1
      const end = b + this.rocks[k + 3]
      for (let z = Math.floor(Math.min(b, end) - r); z <= Math.max(b, end) + r; z++) {
        const x = a + this.rocks[k + 2]
        this.near.fill(1, z * 128 + Math.max(0, Math.floor(Math.min(a, x) - r)), z * 128 + Math.min(128, Math.ceil(Math.max(a, x) + r)))
      }
    }
    // Half-metre cross sections allow a whole rank to narrow and shift
    // around cover instead of sending the outside files straight into a rock.
    for (let lane = 0; lane < 3; lane++) {
      for (let j = 0; j < 280; j++) {
        const z = this.face - 136 + j / 2
        this.position[1] = z
        this.centerOnRoad(lane)
        const center = this.position[0]
        let lo = center - 5.6
        let hi = center + 5.6
        for (const o of field.obstacles) {
          if (o.kind !== 'rock') continue
          const dz = o.a.z - z
          const r = o.radius + 1
          if (Math.abs(dz) >= r) continue
          const reach = Math.sqrt(r * r - dz * dz)
          if (o.a.x < center) lo = Math.max(lo, o.a.x + reach)
          else hi = Math.min(hi, o.a.x - reach)
        }
        const at = (lane * 280 + j) * 2
        this.corridor[at] = lo
        this.corridor[at + 1] = hi
      }
    }
    // Interleave the companies so that casualties thin every rank evenly.
    for (let i = 0; i < this.size; i++) {
      const role = roles[i % 4]
      const f: Figure = {
        key: KEY + i, squad: roads[(i >> 2) % 3] + '-' + role, side: 'attacker', role, tier: 2,
        alive: true, soldier: null, x: 0.1, z: 0.1, yaw: 0.1, lift: 0, scale: 0.97 + 0.06 * random(),
        pace: 0.1, swing: -1.1, hitT: 10, deadT: 0.1,
      }
      this.jitter[i] = random() - 0.5
      this.men.push(f)
      this.figures.push(f)
      this.place(i)
      f.x = this.goalX[i]
      f.z = this.goalZ[i]
      f.yaw = f.pace = f.deadT = 0
      this.position[0] = f.x
      this.position[1] = this.position[2] = f.z
      this.clear()
      f.x = this.position[0]
      f.z = this.position[1]
    }
  }

  // A locked rank screens nearby squads against fire from ahead. Apply only
  // on this match, composing with morale and the war horn's damage handlers.
  screen(): () => void {
    const army = this.match.army
    const previous = army.hit
    let live = true
    const hit: typeof previous = (id, blow) => {
      const s = live && this.brace === 1 && this.match.stage === 'outer' ? army.soldier(id) : null
      if (s && blow.fromZ > s.z && army.squadOf(s)?.side === 'attack') {
        for (let i = 0; i < this.active; i += 4) {
          const shield = this.men[i]
          const ahead = shield.z - s.z
          if (ahead < 0 || ahead > 15 || shield.z > blow.fromZ || Math.abs(shield.x - s.x) > 2.3 || Math.abs(shield.yaw) > 0.65) continue
          const damage = blow.damage
          const knock = blow.knock
          try {
            blow.damage *= this.order === 'hold' ? 0.75 : 0.88
            blow.knock *= 0.6
            return previous.call(army, id, blow)
          } finally {
            blow.damage = damage
            blow.knock = knock
          }
        }
      }
      return previous.call(army, id, blow)
    }
    army.hit = hit
    return () => {
      live = false
      if (army.hit === hit) army.hit = previous
    }
  }

  // Keep keyboard orders and the squad wheel in sync without replacing command().
  private request(): CommandRequest | null {
    return (this.match as unknown as { last: CommandRequest | null }).last
  }

  private sync(): void {
    const r = this.request()
    if (r === this.last || !r) return
    this.last = r
    switch (r.command) {
      case 'flank-left': this.order = 'left'; break
      case 'flank-right': this.order = 'right'; break
      case 'follow-hero': this.order = 'rally'; break
      case 'regroup': this.order = 'hold'; break
      case 'attack-wall': this.order = r.target ? 'gate' : 'charge'; break
      default: this.order = 'charge'
    }
  }

  give(order: Order): string | null {
    const m = this.match
    if (m.stage !== 'outer' || m.result) return 'The roads are closed.'
    let r: CommandRequest
    switch (order) {
      case 'hold': r = { command: 'regroup' }; break
      case 'rally': r = { command: 'follow-hero' }; break
      case 'left': r = { command: 'flank-left' }; break
      case 'right': r = { command: 'flank-right' }; break
      case 'gate': {
        const lanes = m.ground.field.lanes
        const goal = m.sectionShare(lanes.center.goal) > 0 ? lanes.center.goal :
          m.sectionShare(lanes.left.goal) > 0 ? lanes.left.goal : lanes.right.goal
        r = { command: 'attack-wall', target: goal }
        break
      }
      case 'charge': r = { command: m.scene.squads.length > 1 ? 'scatter' : 'attack-wall' }
    }
    // Hold at the nearest road point. Restricting regroup to the camp
    // muster points here would turn a late shield wall into a retreat.
    const ground = m.commander.ground
    const rally = ground.rally
    let result
    try {
      if (order === 'hold') ground.rally = undefined
      result = m.command(r)
    } finally {
      ground.rally = rally
    }
    if (!result.ok && r.command === 'scatter' && (result.reason === 'no-target' || result.reason === 'needs-two')) {
      result = m.command({ command: 'attack-wall' })
    }
    if (!result.ok) return result.wait > 0 ? 'Ready in ' + Math.ceil(result.wait) + 's' : PROBLEM_TEXT[result.reason]
    this.sync()
    return null
  }

  // One damage packet per salvo regardless of graphics tier. Acquire on input,
  // since the target list belongs to the match and is reused by other callers.
  fire(): string | null {
    const m = this.match
    if (m.stage !== 'outer' || m.result || this.active < 4) return 'No archers ready.'
    if (this.reload > 0) return 'Volley ready in ' + Math.ceil(this.reload) + 's'
    const flank = this.order === 'left' ? 1 : this.order === 'right' ? 2 : 0
    const lead = this.men[flank * 4 + 3 < this.active ? flank * 4 + 3 : 3]
    let best = Infinity
    this.target = -1
    for (const t of m.heroTargets('attacker')) {
      const dx = t.x - lead.x
      const dz = t.z - lead.z
      const cost = dx * dx + dz * dz + (t.thing ? 600 : 0)
      if (cost >= best) continue
      this.target = t.id
      this.tx = t.x
      this.tz = t.z
      this.ty = t.tall * 0.72
      best = cost
    }
    if (this.target < 0) return 'No target in sight.'
    this.reload = RELOAD
    this.volley = FLIGHT + DRAW
    for (let i = 3; i < this.active; i += 4) {
      const f = this.men[i]
      this.launchX[i] = f.x
      this.launchZ[i] = f.z
      f.swing = 0
    }
    return null
  }

  flight(i: number): number {
    return (FLIGHT - this.volley - (i % 7) * 0.037) / (FLIGHT - 0.23)
  }

  fromX(i: number): number { return this.launchX[i] }
  fromZ(i: number): number { return this.launchZ[i] }

  // Project the scratch position onto the lane. Passing and returning fractional
  // coordinates boxes numbers per soldier when Node 22 doesn't inline this call.
  private centerOnRoad(lane: number): void {
    const z = this.position[1]
    const line = this.match.ground.field.lanes[roads[lane]].line
    let k = 1
    while (k < line.length - 1 && line[k].z < z) k++
    const a = line[k - 1]
    const b = line[k]
    this.position[0] = a.x + (b.x - a.x) * clamp((z - a.z) / (b.z - a.z), 0, 1)
  }

  private advance(dt: number): void {
    const order = this.order
    const hero = this.match.hero
    for (let lane = 0; lane < 3; lane++) {
      const chosen = lane === (order === 'left' ? 1 : order === 'right' ? 2 : 0)
      let goal = this.fronts[lane]
      let pace = 4.7
      if (order === 'rally') goal = hero?.up ? hero.z + 3 : goal
      else if (order && order !== 'hold') {
        goal = this.face - (chosen || order === 'charge' ? 2.2 : 12)
        pace = order === 'charge' ? 5.6 : chosen ? 6 : 3.7
      }
      if (this.shape === 'phalanx') pace *= 0.78
      if (this.inner) goal = this.face - 3
      this.fronts[lane] += clamp(clamp(goal, this.start - 18, this.face - 2) - this.fronts[lane], -pace * dt, pace * dt)
    }
  }

  private place(i: number): void {
    const lane = (i >> 2) % 3
    const role = i % 4
    const n = (i / 12) | 0
    const tight = this.shape === 'phalanx'
    const wedge = this.shape === 'wedge'
    const hold = this.order === 'hold'
    const across = tight ? 4 : 8
    const file = (n % across >> 1) + 0.5
    const side = n % 2 ? -1 : 1
    const row = (n / across) | 0
    const depth = Math.ceil(this.files / across)
    const gap = tight ? 1.08 : hold ? 1.22 : 1.63
    const chosen = this.order === 'left' ? 1 : this.order === 'right' ? 2 : 0
    // Hammer teams move up the outside on the selected road.
    const sally = role === 2 && chosen === lane && (this.order === 'left' || this.order === 'right' || this.order === 'gate')
    const back = sally ? 1.4 * (n >> 1) : (role * depth + row) * gap + role * (tight ? 0.12 : 0.7)
    let z = this.fronts[lane] - back - (wedge ? (file - 0.5) * 1.48 : 0) + this.jitter[i] * (tight || hold ? 0.04 : 0.35)
    const width = tight || hold ? 0.99 : wedge ? 1.16 : 1.43
    const j = (lane * 280 + clamp(Math.round((z - this.face + 136) * 2), 0, 279)) * 2
    const lo = this.corridor[j]
    const hi = this.corridor[j + 1]
    const extent = Math.min((hi - lo) * 0.5, (across - 1) * width * 0.5)
    this.position[1] = z
    this.centerOnRoad(lane)
    const center = this.position[0]
    const middle = clamp(center, lo + extent, hi - extent)
    let x = middle + side * (sally ? 5.45 : file * extent * 2 / (across - 1))
    const hero = this.match.hero
    if (hero?.up && this.order === 'rally') {
      // Gather on open ground at camp. Farther up, keep the ridges between roads.
      const gather = clamp((this.start - z) / 12, 0, 1)
      x += (hero.x + (lane === 0 ? 0 : lane === 1 ? 12 : -12) - center) * gather
    }
    const opening = this.match.opening
    if (this.inner && opening && lane === (opening.x > 15 ? 1 : opening.x < -15 ? 2 : 0) && n < 6) {
      const f = this.men[i]
      const span = Math.max(0.4, opening.width * 0.5 - 0.65)
      x = opening.x + clamp(side * file, -span, span)
      z = Math.abs(f.x - opening.x) > span && f.z < this.face ? this.face - 3 - back : this.face + 7
      if (f.z > this.face + 5) {
        x = clamp(opening.x + side * file * width, -38, 38)
        z = this.face + 16 - role * 2 - row * 1.2
      }
    }
    this.goalX[i] = x
    this.goalZ[i] = z
  }

  private clear(): void {
    const before = this.position[2]
    const bounds = this.match.ground.field.bounds
    let x = clamp(this.position[0], bounds.minX + 0.5, bounds.maxX - 0.5)
    let z = Math.max(bounds.minZ + 0.5, this.position[1])
    const rocks = this.rocks
    if (this.near[Math.floor(z - this.face + 136) * 128 + Math.floor(x + 64)]) {
      for (let k = 0; k < rocks.length; k += 5) {
        const ax = rocks[k + 2]
        const az = rocks[k + 3]
        const t = clamp(((x - rocks[k]) * ax + (z - rocks[k + 1]) * az) / (ax * ax + az * az || 1), 0, 1)
        const dx = x - rocks[k] - ax * t
        const dz = z - rocks[k + 1] - az * t
        const r = rocks[k + 4]
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        const d = Math.sqrt(d2)
        x += d ? dx * (r / d - 1) : r
        z += d ? dz * (r / d - 1) : 0
      }
    }
    const opening = this.match.opening
    if (z > this.face - 0.5 && z < this.face + 5) {
      if (!this.inner || !opening) z = this.face - 0.5
      else if (before > this.face) {
        const half = Math.max(0.4, opening.width / 2 - 0.45)
        x = clamp(x, opening.x - half, opening.x + half)
      } else if (Math.abs(x - opening.x) > opening.width / 2 - 0.45) z = this.face - 0.5
    }
    this.position[0] = x
    this.position[1] = z
  }

  private move(i: number): void {
    const dt = this.seconds
    const f = this.men[i]
    const x = f.x
    const z = f.z
    let dx = this.goalX[i] - x
    let dz = this.goalZ[i] - z
    const h = this.match.hero
    if (h?.up) {
      const a = this.goalX[i] - h.x
      const b = this.goalZ[i] - h.z
      if (b > -2 && b < 2 && Math.abs(a) < 2) dx += a >= 0 ? 2 - a : -2 - a
    }
    // Local neighbours only. Once in place there is no correction or root drift.
    const cell = Math.floor(z - this.face + 136) * 128 + Math.floor(x + 64)
    for (let r = cell - 128; r <= cell + 128; r += 128) {
      for (let c = r - 1; c <= r + 1; c++) {
        for (let j = this.head[c]; j >= 0; j = this.link[j]) {
          if (i === j) continue
          const a = x - this.men[j].x
          const b = z - this.men[j].z
          const d2 = a * a + b * b
          if (d2 > 0.81) continue
          const k = (0.91 - Math.sqrt(d2)) * 6
          dx += a * k
          dz += b * k
        }
      }
    }
    if (f.swing >= 0 && (f.swing += dt) >= 0.6) f.swing = -1
    const drawing = f.role === 'ranged' && this.volley > FLIGHT - 0.25
    const d = Math.sqrt(dx * dx + dz * dz)
    const moving = !drawing && d > (this.speed[i] ? 0.09 : 0.34)
    const yaw = drawing ? Math.atan2(this.tx - x, this.tz - z) : moving ? Math.atan2(dx, dz) : 0
    const delta = yaw - f.yaw
    f.yaw += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -dt * 8, dt * 8)
    if (!moving) {
      this.speed[i] = f.pace = 0
      if (!drawing && f.role !== 'ranged' && z > this.face - 4 && z < this.face && this.order !== 'hold' &&
        f.swing < 0 && (this.time + i * 0.37) % 1.5 < dt) f.swing = 0
      return
    }
    const top = this.order === 'charge' ? 6.4 : 6.9
    this.speed[i] = Math.min(top + this.jitter[i] * 0.4, this.speed[i] + dt * 18, d * 5 + 0.8)
    const step = Math.min(1, dt * this.speed[i] / d)
    this.position[0] = x + dx * step
    this.position[1] = z + dz * step
    this.position[2] = z
    this.clear()
    f.x = this.position[0]
    f.z = this.position[1]
    const mx = f.x - x
    const mz = f.z - z
    f.pace = Math.sqrt(mx * mx + mz * mz) / dt
  }

  step(dt: number): void {
    const m = this.match
    if (dt <= 0 || m.stage === 'closed' || m.result) return
    this.inner = m.stage === 'inner'
    this.sync()
    this.seconds = dt
    this.time += dt
    this.reload = Math.max(0, this.reload - dt)
    if (this.volley > 0) {
      this.volley = this.inner ? 0 : Math.max(0, this.volley - dt)
      if (!this.volley && !this.inner) {
        const lead = this.men[3]
        m.strikeAt('attacker', this.target, 42 * this.active / this.size, 1.4, lead.x, lead.z)
      }
    }
    const bracing = this.order === 'hold' || this.shape === 'phalanx'
    this.brace = clamp(this.brace + (bracing ? 1 : -1) * dt * 4, 0, 1)
    this.advance(dt)
    const turn = this.turn++ % 4
    if (!turn && !this.inner && m.scene.stage === 'outer') {
      let alive = 0
      for (let k = 0; k < m.scene.squads.length; k++) alive += m.scene.squads[k].soldiers
      for (let k = 0; k < m.waiting.length; k++) alive += m.waiting[k].men.length
      this.wanted = Math.round(this.size * clamp(alive / this.strength, 0, 1))
    }
    if (this.active > this.wanted) this.men[--this.active].alive = false
    for (let i = this.figures.length - 1; i >= this.active; i--) {
      if ((this.men[i].deadT += dt) > 5) this.figures.pop()
    }
    this.head.fill(-1)
    for (let i = 0; i < this.active; i++) {
      const f = this.men[i]
      const c = Math.floor(f.z - this.face + 136) * 128 + Math.floor(f.x + 64)
      this.link[i] = this.head[c]
      this.head[c] = i
      this.place(i)
    }
    for (let i = 0; i < this.active; i++) this.move(i)
    this.afterStep?.()
  }

  info() {
    return { id: 'astra-siege-grand-army-tactics', strength: this.active, order: this.order, formation: this.shape, volley: this.volley }
  }
}
