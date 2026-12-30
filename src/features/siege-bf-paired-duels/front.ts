// A pair owns a patch of ground for as long as both soldiers hold it.
// Only steering changes. The squad simulation still integrates every step,
// including knockback, collisions, casualties and the walk cycle.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { Soldier } from '../../bases/siege/squads/index.ts'

export type Band = SiegeMatch['bands'] extends Map<string, infer B> ? B : never
type Body = Band['bodies'] extends Map<number, infer K> ? K : never

// SiegeSquads numbers soldiers from 1, monotonically across relief waves.
// Zero is the end of a chain. Over-capacity units retain native steering.
const CAP = 2048
const CELL = 4
const WIDTH = 64
const cell = (x: number, z: number) => (Math.floor(x / CELL) & 63) + (Math.floor(z / CELL) & 63) * WIDTH
const bound = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v))
const CONTACT = 5
const SUPPORT = 8
const ROOM = 3.25

export class Front {
  readonly partner = new Uint16Array(CAP)
  readonly extra = new Uint16Array(CAP)
  readonly men = new Array<Soldier>(CAP)
  readonly bands = new Array<Band>(CAP)
  readonly kits = new Array<Body>(CAP)
  private readonly side = new Int8Array(CAP)
  private readonly previous = new Uint16Array(CAP)
  private readonly ids = new Uint16Array(CAP)
  private readonly head = new Uint16Array(WIDTH * WIDTH)
  private readonly link = new Uint16Array(CAP)
  private readonly centres = new Uint16Array(WIDTH * WIDTH)
  private readonly next = new Uint16Array(CAP)
  private readonly cx = new Float64Array(CAP)
  private readonly cz = new Float64Array(CAP)
  private readonly angle = new Float64Array(CAP)
  private readonly turn = new Float64Array(CAP)
  private readonly tx = new Float64Array(CAP)
  private readonly tz = new Float64Array(CAP)
  private readonly face = new Float64Array(CAP)
  private readonly focus = new Uint16Array(CAP)
  private readonly moving = new Uint8Array(CAP)
  private readonly wall: number
  private readonly match: SiegeMatch
  private count = 0
  pairs = 0
  doubles = 0
  still = false

  constructor(m: SiegeMatch) {
    this.match = m
    this.wall = m.ground.field.wall.faceZ
  }

  // Reuse the callback. Bands can be added after muster and on any tick.
  private readonly collect = (b: Band): void => {
    const q = b.q
    if (q.broken || b.onWall || !q.members.length || b.march.up || q.speed < 0.1) return
    const attack = q.side === 'attack'
    if (attack) {
      const order = this.match.commander.orders.get(b.id)
      if (order?.command === 'regroup' || order?.task === 'follow' || order?.task === 'gather') return
    } else {
      const order = this.match.stances.orders.get(b.id)
      if (order?.task === 'withdraw' || order?.task === 'muster') return
    }
    for (let k = 0; k < q.members.length; k++) {
      const s = q.members[k], i = s.id
      if (i >= CAP || !s.alive || s.downT >= 0 || s.z >= this.wall) continue
      this.ids[this.count++] = i
      this.men[i] = s
      this.kits[i] = b.bodies.get(i)!
      this.bands[i] = b
      this.side[i] = attack ? 1 : -1
      this.face[i] = s.yaw
      const c = cell(s.x, s.z)
      this.link[i] = this.head[c]
      this.head[c] = i
    }
  }

  // First look for free opponents. A second comes in only once the nearby
  // singles have all had a chance, and only on an unoccupied shoulder.
  private nearest(i: number, reach: number, occupied: boolean): number {
    const s = this.men[i], side = this.side[i]
    let best = reach * reach, found = 0
    const low = Math.floor((s.x - reach) / CELL), high = Math.floor((s.x + reach) / CELL)
    const end = Math.floor((s.z + reach) / CELL)
    for (let z = Math.floor((s.z - reach) / CELL); z <= end; z++) {
      const row = (z & 63) * WIDTH
      for (let x = low; x <= high; x++) {
        for (let j = this.head[row + (x & 63)]; j; j = this.link[j]) {
          if (this.side[j] === side) continue
          const p = this.partner[j]
          if (occupied ? !p : !!p) continue
          const t = this.men[j], dx = t.x - s.x, dz = t.z - s.z
          const d = dx * dx + dz * dz
          if (d >= best || (this.kits[j].role === 'ranged' && d > 9)) continue
          found = j
          best = d
        }
      }
    }
    return found
  }

  private claim(i: number, j: number): void {
    const a = this.side[i] > 0 ? i : j, d = a === i ? j : i
    const s = this.men[a], t = this.men[d]
    this.partner[a] = d
    this.partner[d] = a
    this.cx[a] = (s.x + t.x) * 0.5
    this.cz[a] = (s.z + t.z) * 0.5
    this.angle[a] = Math.atan2(t.x - s.x, t.z - s.z)
    this.turn[a] = 0
    this.pairs++
  }

  plan(): void {
    this.head.fill(0)
    this.side.fill(0)
    this.focus.fill(0)
    this.extra.fill(0)
    for (let k = 0; k < this.count; k++) this.previous[k] = this.ids[k]
    const previous = this.count
    this.count = this.pairs = this.doubles = 0
    this.match.bands.forEach(this.collect)
    for (let k = 0; k < previous; k++) {
      const i = this.previous[k]
      if (!this.side[i]) this.partner[i] = 0
    }
    // Never keep a claim on a casualty, a routed squad or a new order.
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k], j = this.partner[i]
      if (!j) continue
      if (this.side[j] && this.partner[j] === i) {
        const dx = this.men[i].x - this.men[j].x, dz = this.men[i].z - this.men[j].z
        if (dx * dx + dz * dz < 81) {
          if (this.side[i] > 0) this.pairs++
          continue
        }
      }
      this.partner[i] = 0
    }
    // Shortest reaches go first so a rear rank cannot take the front
    // rank's opponents. Leave unengaged roads in formation.
    for (let pass = 0; pass < 3; pass++) {
      for (let k = 0; k < this.count; k++) {
        const i = this.ids[k]
        if (this.partner[i] || this.kits[i].role === 'ranged') continue
        if (pass === 2 && (!this.pairs || !this.nearest(i, SUPPORT, true))) continue
        const j = this.nearest(i, pass === 0 ? 2.6 : pass === 1 ? CONTACT : SUPPORT, false)
        if (j) this.claim(i, j)
      }
    }
    if (!this.pairs) return
    this.centres.fill(0)
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k], j = this.partner[i]
      if (j) {
        this.focus[i] = j
        if (this.side[i] < 0) continue
        const c = cell(this.cx[i], this.cz[i])
        this.next[i] = this.centres[c]
        this.centres[c] = i
      } else {
        const near = this.nearest(i, SUPPORT, true)
        if (!near) continue
        this.focus[i] = near
        const s = this.men[i], t = this.men[near]
        const dx = s.x - t.x, dz = s.z - t.z
        if (!this.extra[near] && !this.extra[this.partner[near]] && this.doubles * 4 < this.pairs && dx * dx + dz * dz < 16 && this.kits[i].role !== 'ranged') {
          this.extra[near] = i
          this.doubles++
        }
      }
    }
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k]
      if (this.side[i] > 0 && this.partner[i]) this.space(i)
    }
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k], j = this.focus[i]
      if (!j) continue
      if (!this.partner[i]) this.support(i, j)
      this.clearance(i, j)
    }
  }

  // Relax nearby midpoints, favouring width over depth. A slight pull
  // towards the actual fighters lets a duel move away from blocked ground.
  private space(i: number): void {
    const j = this.partner[i], s = this.men[i], t = this.men[j]
    const x = this.cx[i], z = this.cz[i]
    let ax = 0, az = 0
    const col = Math.floor(x / CELL), row = Math.floor(z / CELL)
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = col - 1; c <= col + 1; c++) {
        for (let p = this.centres[(r & 63) * WIDTH + (c & 63)]; p; p = this.next[p]) {
          if (p === i) continue
          const dx = x - this.cx[p], dz = z - this.cz[p]
          const d2 = dx * dx + dz * dz
          if (d2 >= ROOM * ROOM) continue
          const d = Math.sqrt(d2)
          const f = (ROOM - d) * 0.43
          ax += d > 0.01 ? dx * f / d : i > p ? f : -f
          az += d > 0.01 ? dz * f / d : 0
        }
      }
    }
    const mx = (s.x + t.x) * 0.5, mz = (s.z + t.z) * 0.5
    const px = this.cx[i] = mx + bound((x - mx) * 0.96 + bound(ax, 0.32), 2.5)
    const pz = this.cz[i] = Math.min(this.wall - 1.4, mz + bound((z - mz) * 0.96 + bound(az, 0.24), 1.8))
    // A short step around the opponent between strikes, then both plant.
    const beat = Math.floor(this.match.t * 0.72 + i * 0.73)
    if (this.still) this.turn[i] = 0
    else if (this.kits[i].swing < 0 && this.kits[j].swing < 0) this.turn[i] = Math.sin(beat * 1.8 + i) * 0.46
    const angle = this.angle[i] + this.turn[i]
    const dx = Math.sin(angle) * 0.73, dz = Math.cos(angle) * 0.73
    this.tx[i] = px - dx
    this.tz[i] = pz - dz
    this.tx[j] = px + dx
    this.tz[j] = pz + dz
  }

  private support(i: number, j: number): void {
    const s = this.men[i], t = this.men[j]
    if (this.extra[j] === i) {
      const p = this.men[this.partner[j]]
      const dx = p.x - t.x, dz = p.z - t.z
      const k = (dx * (s.z - t.z) > dz * (s.x - t.x) ? 1.52 : -1.52) / Math.max(0.8, Math.sqrt(dx * dx + dz * dz))
      this.tx[i] = t.x - dz * k
      this.tz[i] = t.z + dx * k
    } else {
      // Keep an open second rank. Do not funnel everyone into the same
      // occupied spot while waiting for a gap.
      const sign = this.side[i]
      const gap = this.kits[i].role === 'ranged' ? 5.5 : 3.7
      this.tx[i] = s.x + bound(t.x - s.x, 0.5) * 0.15
      this.tz[i] = t.z - sign * (gap + (i % 3) * 0.37)
    }
  }

  private clearance(i: number, j: number): void {
    const s = this.men[i], x = s.x, z = s.z
    const col = Math.floor(x / CELL), row = Math.floor(z / CELL)
    let ax = 0, az = 0
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = col - 1; c <= col + 1; c++) {
        for (let p = this.head[(r & 63) * WIDTH + (c & 63)]; p; p = this.link[p]) {
          if (p === i || p === j || this.extra[i] === p) continue
          const dx = x - this.men[p].x, dz = z - this.men[p].z
          const d2 = dx * dx + dz * dz
          if (d2 >= 4 || d2 < 0.00001) continue
          const d = Math.sqrt(d2)
          const f = (2 - d) / d
          ax += dx * f
          az += dz * f
        }
      }
    }
    const gain = this.partner[i] ? 0.68 : 1.5
    this.tx[i] += ax * gain
    this.tz[i] += az * gain
  }

  steer(s: Soldier, dt: number, out: { x: number; z: number }): boolean {
    const i = s.id
    if (!this.focus[i] || this.men[i] !== s) return false
    const dx = this.tx[i] - s.x, dz = this.tz[i] - s.z
    const d = Math.sqrt(dx * dx + dz * dz)
    const swing = this.kits[i].swing
    const walk = d > (this.moving[i] ? 0.065 : 0.23) && !(swing >= 0 && swing < 0.36 && d < 0.9)
    this.moving[i] = walk ? 1 : 0
    const v = walk ? Math.min(s.speed, Math.max(1.15, d * 4)) / d : 0
    const k = 1 / Math.max(dt, 0.065)
    out.x = bound((dx * v - s.vx) * k, 20)
    out.z = bound((dz * v - s.vz) * k, 20)
    if (!walk && s.vx * s.vx + s.vz * s.vz < 0.36) {
      s.vx = s.vz = out.x = out.z = 0
    }
    return true
  }

  faceFoes(dt: number): void {
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k], j = this.focus[i]
      if (!j) continue
      const s = this.men[i], t = this.men[j]
      if (s.stunT > 0 || s.downT >= 0) continue
      const dx = t.x - s.x, dz = t.z - s.z
      if (s.pace > 1.6 && dx * dx + dz * dz > 5) continue
      const off = Math.atan2(dx, dz) - this.face[i]
      s.yaw = this.face[i] + bound(Math.atan2(Math.sin(off), Math.cos(off)), dt * 10)
    }
  }

  // The match passes the striker's exact position to wound(). Search the
  // pre-step cells including a margin for a crossing during the step.
  striker(x: number, z: number): number {
    const col = Math.floor(x / CELL), row = Math.floor(z / CELL)
    for (let r = row - 1; r <= row + 1; r++) {
      for (let c = col - 1; c <= col + 1; c++) {
        for (let i = this.head[(r & 63) * WIDTH + (c & 63)]; i; i = this.link[i]) {
          const s = this.men[i]
          if (s.x === x && s.z === z) return i
        }
      }
    }
    return 0
  }

  // Visible supporting ranks stop short of the fighting on their road.
  // Ignore posts behind them so an advancing flank never reverses course.
  screen(x: number, z: number, half: number): number {
    let stop = Infinity
    for (let k = 0; k < this.count; k++) {
      const i = this.ids[k]
      if (this.side[i] > 0) continue
      const t = this.men[i]
      if (t.alive && t.z > z - 1 && Math.abs(t.x - x) < half) stop = Math.min(stop, t.z)
    }
    return stop
  }

  target(i: number): number {
    return this.partner[i] || (this.extra[this.focus[i]] === i ? this.focus[i] : 0)
  }
}
