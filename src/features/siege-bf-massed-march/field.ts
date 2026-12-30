import type { Followers, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { isFit, type Soldier } from '../../bases/siege/squads/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { TrenchSegment } from '../siege-bf-trench-lines/plan.ts'
import { Ranks, roads, type Sector, type Tactic } from './ranks.ts'

const FRONT = { shape: 'line' } as const
type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
interface Line {
  band: Band
  block: number
  first: number
  free: boolean
  men: Soldier[]
  post?: { x: number; z: number }
  route: [{ x: number; z: number }]
}

// Formation ownership ends before the combat pass. Released soldiers are
// ordinary match soldiers throughout, including their id, hp and reaction.
export class Field implements Followers {
  readonly figures = []
  readonly match: SiegeMatch
  readonly ranks: Ranks
  readonly lines: Line[] = []
  private readonly bands: Band[] = []
  private last: CommandRequest | null = null
  private army?: Army
  private plans?: BattlePlans
  private restore?: () => void
  private readonly counts = new Int16Array(6)
  private readonly alive = new Int16Array(6)
  private readonly slots = new Int16Array(192)

  constructor(m: SiegeMatch, cuts: readonly TrenchSegment[], tier: string) {
    this.match = m
    this.ranks = new Ranks(m.ground.field, cuts, tier === 'low' ? 10 : tier === 'medium' ? 12 : 14,
      tier === 'low' ? 9 : tier === 'medium' ? 11 : 12)
  }

  bind(others: Followers[]): void {
    const m = this.match, r = this.ranks
    const attack = Array.from(m.bands.values()).filter(b => b.q.side === 'attack').sort((a, b) => b.proxy.x - a.proxy.x)
    const order = attack.length >= 3 ? [1, 0, 2, 0] : [0, 1]
    for (let i = 0; i < attack.length; i++) this.enlist(attack[i], order[i] ?? 0)
    for (const b of m.bands.values()) {
      this.bands.push(b)
      if (!b.id.startsWith('field-')) continue
      const id = +b.id.slice(6)
      if (id >= 1 && id <= 3) this.enlist(b, id + 2)
    }
    for (const other of others) {
      // Keep the field guard's existing leash centred on its moving post.
      if ('units' in other && Array.isArray(other.units)) {
        for (const unit of other.units) {
          const line = this.lines.find(l => l.band === unit.band)
          if (line && unit.at) line.post = unit.at
        }
      }
      if ('give' in other && 'plan' in other) this.plans = other as BattlePlans
      if (other instanceof Army) this.army = other
    }
    // The existing grand army keeps its shield screen, volley, casualties
    // and attached equipment. Give each of its figures a unique file.
    const army = this.army
    const move = army?.['move']
    if (army && move) {
      for (let i = 0; i < army.size; i++) {
        const lane = (i >> 2) % 3
        const n = (i / 12) | 0
        const slot = (2 * r.files) + (i % 4) * army.files + n
        const k = this.slots[i] = lane * r.size + slot
        r.occupied[k] = 1
        this.place(i)
      }
      army['move'] = i => {
        if (m.stage !== 'outer' || r.order === 'rally') return move.call(army, i)
        const f = army.figures[i]
        if (f.swing >= 0 && (f.swing += army['seconds']) >= 0.6) f.swing = -1
        this.place(i)
      }
    }
    const walk = m['walk']
    const lead = m['walk'] = dt => {
      walk.call(m, dt)
      if (m.stage === 'outer') this.advance(dt)
    }
    this.restore = () => {
      if (m['walk'] === lead) m['walk'] = walk
      if (army && move) army['move'] = move
    }
  }

  private place(i: number): void {
    const k = this.slots[i], f = this.army!.figures[i], r = this.ranks
    f.x = r.x[k]
    f.z = r.z[k]
    f.yaw = r.yaw[k]
    f.pace = r.speed[k]
  }

  private enlist(band: Band, block: number): void {
    const men = band.q.members.slice()
    const r = this.ranks
    const first = block * r.size + (this.counts[block] ? r.files : 0) + ((r.files - men.length) >> 1)
    this.counts[block] += men.length
    this.lines.push({ band, block, first, men, free: false, route: [{ x: 0, z: 0 }] })
    let x = 0, z = 0
    for (let i = 0; i < men.length; i++) {
      const s = men[i], k = first + i
      r.occupied[k] = 1
      s.x = s.tx = r.x[k]
      s.z = s.tz = r.z[k]
      x += s.x
      z += s.z
    }
    band.proxy.x = x / men.length
    band.proxy.z = z / men.length
  }

  private read(): CommandRequest | null { return this.match['last'] }

  private sync(): void {
    const request = this.read(), r = this.ranks
    if (this.army) r.shape = this.army.shape
    if (this.plans?.plan === 'pincer') {
      this.last = request
      if (r.order !== 'pincer') r.give('pincer')
      return
    }
    if (!request || request === this.last) return
    this.last = request
    if (request.squads) {
      for (let i = 0; i < this.lines.length; i++) {
        const line = this.lines[i]
        if (request.squads.includes(line.band.id)) line.free = true
      }
      return
    }
    switch (request.command) {
      case 'regroup': r.give('hold'); break
      case 'flank-left': r.give('left'); break
      case 'flank-right': r.give('right'); break
      case 'follow-hero': r.give('rally'); break
      case 'attack-wall': {
        const lanes = this.match.ground.field.lanes
        if (request.target) r.give('concentrate', request.target === lanes.left.goal ? 1 : request.target === lanes.right.goal ? 2 : 0)
        else r.give('charge')
        break
      }
      default: r.give('charge')
    }
  }

  give(order: Tactic, sector: Sector = 0): string | null {
    const m = this.match
    if (m.stage !== 'outer' || m.result) return 'The field is closed.'
    if (order === 'pincer' && this.plans) {
      const why = this.plans.give('pincer')
      if (why) return why
    } else {
      const result = m.command(order === 'concentrate' ?
        { command: 'attack-wall', target: m.ground.field.lanes[roads[sector]].goal } :
        { command: m.scene.squads.length > 1 ? 'scatter' : 'attack-wall' })
      if (!result.ok) return result.wait ? 'Ready in ' + Math.ceil(result.wait) + 's' : 'No squads ready.'
    }
    this.last = this.read()
    this.ranks.give(order, sector)
    return null
  }

  private engaged(b: Band): boolean {
    const x = b.proxy.x, z = b.proxy.z
    for (let i = 0; i < this.bands.length; i++) {
      const other = this.bands[i]
      if (other.q.side === b.q.side || other.onWall || !other.q.members.length) continue
      const dx = other.proxy.x - x, dz = other.proxy.z - z
      if (dx * dx + dz * dz < 12.96) return true
    }
    const h = this.match.hero
    if (b.q.side === 'attack' || !h?.up) return false
    const dx = h.x - x, dz = h.z - z
    return dx * dx + dz * dz < 12.96
  }

  private advance(dt: number): void {
    this.sync()
    const r = this.ranks
    this.alive.fill(0)
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i]
      const count = l.band.q.members.length
      // A routed guard no longer pins a whole wing back at its old post.
      if (l.block >= 3 && l.free && l.post) {
        const dx = l.band.proxy.x - l.post.x, dz = l.band.proxy.z - l.post.z
        if (dx * dx + dz * dz > 18 * 18) continue
      }
      this.alive[l.block] += count
    }
    for (let i = 0; i < 6; i++) {
      if (this.counts[i]) r.blocks[i].strength = this.alive[i] / this.counts[i]
    }
    r.step(dt)
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i]
      if (l.free) continue
      const b = l.band
      const block = r.blocks[l.block]
      if (l.post) {
        l.post.x = block.x
        l.post.z = block.z
      }
      if (b.q.broken || b.march.up || b.channel || block.contact >= 0 ||
        (l.block < 3 && (r.order === 'rally' || b.proxy.z > this.match.ground.field.wall.faceZ - 16)) ||
        this.engaged(b)) {
        // Without a manual order the old destination is still the camp.
        // Hand the local squad controller the contact point, once.
        if (l.block < 3 && !this.match.commander.orders.has(b.id) && !b.q.broken) {
          const enemy = r.blocks[block.sector + 3]
          l.route[0].x = enemy.x
          l.route[0].z = enemy.z
          this.match.army.march(b.q, l.route, FRONT)
        }
        l.free = true
        continue
      }
      for (let j = 0; j < l.men.length; j++) {
        const s = l.men[j], k = l.first + j
        if (!isFit(s) || s.hitT < 0.45) continue
        const dx = r.x[k] - s.x, dz = r.z[k] - s.z
        const d = Math.sqrt(dx * dx + dz * dz)
        // Let knocked soldiers walk back into their files.
        if (d > dt * 10) {
          const stride = Math.min(d, dt * 5)
          s.x += stride * dx / d
          s.z += stride * dz / d
          s.pace = stride / dt
          s.yaw = Math.atan2(dx, dz)
        } else {
          s.x = r.x[k]
          s.z = r.z[k]
          s.yaw = r.yaw[k]
          s.pace = r.speed[k]
        }
        s.vx = Math.sin(s.yaw) * s.pace
        s.vz = Math.cos(s.yaw) * s.pace
      }
    }
  }

  // The match can split a long frame into several walks. No second step here.
  step(): void {}
  dispose(): void { this.restore?.() }
  info() {
    return { id: 'siege-bf-massed-march', order: this.ranks.order, strength: 6 * this.ranks.size,
      blocks: this.ranks.blocks, released: this.lines.filter(l => l.free).map(l => l.band.id) }
  }
}
