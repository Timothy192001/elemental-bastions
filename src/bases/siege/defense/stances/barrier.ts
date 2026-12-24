// The forward barrier: an arc of the faction's element round the outside of the gate, raised by the defending hero. Its
// ends meet the wall, so while it stands no attacker reaches the gate; they break a section or strike the wall
// elsewhere. Defenders walk and shoot through it. Pure.
import { clamp, toElement, type FactionId } from '../../../core/index.ts'
import { affinity, affinityDamage } from '../../../../game/affinity.ts'
import { BARRIER, BARRIERS, type BarrierType } from './config.ts'
import { place, type GateSpec, type Spot } from './site.ts'

export interface BarrierSection {
  /** Its two ends, and the unit vector away from the gate. */
  readonly ax: number
  readonly az: number
  readonly bx: number
  readonly bz: number
  readonly nx: number
  readonly nz: number
  readonly maxHp: number
  hp: number
  /** How far out of the ground, 0-1. */
  rise: number
}

/** Where a shot was stopped. */
export interface ShotStop {
  section: number
  x: number
  y: number
  z: number
}

export type BarrierPhase = 'down' | 'raising' | 'up' | 'lowering'

export class ForwardBarrier {
  readonly faction: FactionId
  readonly type: Readonly<BarrierType>
  readonly sections: readonly BarrierSection[]
  /** The arc's middle: where the hero stands to raise it. */
  readonly middle: Spot
  phase: BarrierPhase = 'down'
  private level = 0

  constructor(faction: FactionId, gate: GateSpec, power = 1) {
    this.faction = faction
    this.type = BARRIERS[faction]
    const { half, depth, sections: n } = BARRIER
    const maxHp = this.type.hp * power
    const at = (i: number): Spot => {
      const a = (Math.PI * i) / n
      return place(gate, half * Math.cos(a), depth * Math.sin(a), { x: 0, z: 0 })
    }
    this.middle = place(gate, 0, depth, { x: 0, z: 0 })
    this.sections = Array.from({ length: n }, (_, i) => {
      const a = at(i)
      const b = at(i + 1)
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      let nx = (b.z - a.z) / len
      let nz = (a.x - b.x) / len
      if ((a.x - gate.x) * nx + (a.z - gate.z) * nz < 0) {
        nx = -nx
        nz = -nz
      }
      return { ax: a.x, az: a.z, bx: b.x, bz: b.z, nx, nz, maxHp, hp: 0, rise: 0 }
    })
  }

  /** A new one, whole. Does nothing while one stands. */
  raise(): boolean {
    if (this.phase !== 'down') return false
    this.phase = 'raising'
    for (const s of this.sections) s.hp = s.maxHp
    return true
  }

  lower(): void {
    if (this.phase !== 'down') this.phase = 'lowering'
  }

  /** `channel`: how hard it is being raised, 1 = by the hero, 0 = by nobody. */
  step(dt: number, channel: number): void {
    if (this.phase === 'down') return
    if (this.phase === 'raising') {
      this.level = Math.min(1, this.level + (dt / BARRIER.raise) * channel)
      if (this.level >= 1) this.phase = 'up'
    } else if (this.phase === 'lowering') {
      this.level = Math.max(0, this.level - dt / BARRIER.lower)
      if (this.level <= 0) this.phase = 'down'
    }
    // the middle comes up first and the ends last
    const mid = (this.sections.length - 1) / 2
    for (let i = 0; i < this.sections.length; i++) {
      this.sections[i].rise = clamp(this.level * 1.5 - (Math.abs(i - mid) / mid) * 0.5, 0, 1)
    }
  }

  isSolid(i: number): boolean {
    const s = this.sections[i]
    return s !== undefined && s.hp > 0 && s.rise >= BARRIER.solidAt
  }

  /** Every section stands: there is no way to the gate. */
  get closed(): boolean {
    return this.sections.every((_, i) => this.isSolid(i))
  }

  /** All of it was broken. */
  get broken(): boolean {
    return this.phase !== 'down' && this.sections.every((s) => s.hp <= 0)
  }

  /**
   * Keeps an attacker's body on its own side: changes `body` after it moved from (fromX, fromZ), sliding it along.
   * Returns the section it pressed against (see `type.touch`), or -1. Never call it for a defender.
   */
  block(body: Spot, radius: number, fromX: number, fromZ: number): number {
    if (this.phase === 'down') return -1
    const pad = this.type.thickness / 2 + radius
    let hit = -1
    for (let pass = 0; pass < 4; pass++) {
      let moved = false
      for (let i = 0; i < this.sections.length; i++) {
        if (!this.isSolid(i)) continue
        const s = this.sections[i]
        const side = (fromX - s.ax) * s.nx + (fromZ - s.az) * s.nz >= 0 ? 1 : -1
        const d = (body.x - s.ax) * s.nx + (body.z - s.az) * s.nz
        if (this.crossing(s, fromX, fromZ, body.x, body.z) >= 0) {
          body.x += s.nx * (side * pad - d)
          body.z += s.nz * (side * pad - d)
        } else {
          const ex = s.bx - s.ax
          const ez = s.bz - s.az
          const k = clamp(((body.x - s.ax) * ex + (body.z - s.az) * ez) / (ex * ex + ez * ez), 0, 1)
          const dx = body.x - s.ax - ex * k
          const dz = body.z - s.az - ez * k
          const far = Math.hypot(dx, dz)
          if (far >= pad - 1e-6) continue
          if (far < 1e-6 || (k > 0 && k < 1)) {
            body.x += s.nx * (side * pad - d)
            body.z += s.nz * (side * pad - d)
          } else {
            body.x += (dx / far) * (pad - far)
            body.z += (dz / far) * (pad - far)
          }
        }
        hit = i
        moved = true
      }
      if (!moved) break
    }
    if (hit >= 0 && this.crossed(fromX, fromZ, body.x, body.z)) {
      body.x = fromX
      body.z = fromZ
    }
    return hit
  }

  /** Whether an attackers' shot from a to b (y = height over the ground) ends at the barrier; `out` says where. */
  stopsShot(ax: number, ay: number, az: number, bx: number, by: number, bz: number, out: ShotStop): boolean {
    let first = 2
    for (let i = 0; i < this.sections.length; i++) {
      if (!this.isSolid(i)) continue
      const t = this.crossing(this.sections[i], ax, az, bx, bz)
      if (t < 0 || t >= first) continue
      const y = ay + (by - ay) * t
      if (y > this.type.height * this.sections[i].rise) continue
      first = t
      out.section = i
      out.x = ax + (bx - ax) * t
      out.y = y
      out.z = az + (bz - az) * t
    }
    return first <= 1
  }

  /** The nearest standing section within `reach`, for an attacker to strike; -1 if none. */
  sectionAt(x: number, z: number, reach: number): number {
    let best = -1
    let near = reach
    this.sections.forEach((s, i) => {
      if (!this.isSolid(i)) return
      const ex = s.bx - s.ax
      const ez = s.bz - s.az
      const k = clamp(((x - s.ax) * ex + (z - s.az) * ez) / (ex * ex + ez * ez), 0, 1)
      const d = Math.hypot(x - s.ax - ex * k, z - s.az - ez * k)
      if (d <= near) {
        near = d
        best = i
      }
    })
    return best
  }

  /** A blow or a stopped shot on one section; `element` null = plain weapons. Returns what it took. */
  hurt(i: number, damage: number, element: FactionId | null = null): number {
    const s = this.sections[i]
    if (!s || s.hp <= 0 || !(damage > 0)) return 0
    const k = element ? affinityDamage(affinity(toElement(element), toElement(this.faction))) : 1
    const dealt = Math.min(s.hp, damage * k)
    s.hp -= dealt
    return dealt
  }

  private crossed(ax: number, az: number, bx: number, bz: number): boolean {
    for (let i = 0; i < this.sections.length; i++) {
      if (this.isSolid(i) && this.crossing(this.sections[i], ax, az, bx, bz) >= 0) return true
    }
    return false
  }

  /** How far along a-b (0-1) it crosses the section's line, or -1. */
  private crossing(s: BarrierSection, ax: number, az: number, bx: number, bz: number): number {
    const d0 = (ax - s.ax) * s.nx + (az - s.az) * s.nz
    const d1 = (bx - s.ax) * s.nx + (bz - s.az) * s.nz
    if (d0 >= 0 === d1 >= 0) return -1
    const t = d0 / (d0 - d1)
    const ex = s.bx - s.ax
    const ez = s.bz - s.az
    const k = ((ax + (bx - ax) * t - s.ax) * ex + (az + (bz - az) * t - s.az) * ez) / (ex * ex + ez * ez)
    return k >= -1e-6 && k <= 1 + 1e-6 ? t : -1
  }
}
