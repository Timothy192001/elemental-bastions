// The marching file: the townsfolk's own system with guards alone in it and our march in place of its mind, so they are
// dressed, lit and drawn like everybody else in the yard, and whoever makes those look finer makes these finer too.
import type * as THREE from 'three'
import { createLivingCitizensSystem, type CitizenCollider, type CitizenWaypoint, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { LOOP_LENGTH, MARCH, marchAt, type Spot } from './rules.ts'

interface Mind {
  x: number; z: number; yaw: number; speed: number; vx: number; vz: number
  state: 'idle' | 'walk'; stateT: number; clock: number; walked: number; attending: boolean
}
interface Figure { mind: Mind; outfit: { height: number } }
/** What we use of the system's inside; the test fails if it changes there. */
interface Inside { brain: { update: (dt: number) => void }; figures: Figure[] }

export class Patrol {
  readonly group: THREE.Group
  /** the circles others step round, one for each who marches */
  readonly rings: CitizenCollider[] = []
  private readonly system: LivingCitizensSystem
  private readonly all: readonly Figure[]
  /** the list the system draws from: only who marches is in it, so nobody else costs anything */
  private readonly shown: Figure[]
  private readonly at: Spot
  private readonly p = { x: 0, z: 0, yaw: 0 }
  private player: Spot | null = null
  private s = 0
  private v = 0
  private marched = 0

  /** `most`: how many there may ever be. */
  constructor(o: { faction: FactionId; seed: number; at: Spot; most: number; fine: boolean; shadows: boolean }) {
    this.at = o.at
    this.system = createLivingCitizensSystem({
      faction: o.faction, seed: o.seed + 6203, maxCount: o.most, quality: o.fine ? 'high' : 'low', castShadow: o.shadows, workProps: false, sparks: false,
      waypoints: Array.from({ length: o.most }, (_, i): CitizenWaypoint => ({ id: `file-${i}`, x: o.at.x + i, z: o.at.z, role: 'guard', activity: 'idle', patrol: `file-${i}` })),
    })
    this.group = this.system.group
    this.group.name = 'army-camp-patrol'
    const inside = this.system as unknown as Inside
    if (typeof inside.brain?.update !== 'function' || !Array.isArray(inside.figures) || inside.figures.length !== o.most) {
      this.system.dispose()
      throw new Error('living-citizens has changed inside')
    }
    inside.brain.update = (dt) => this.march(dt)
    this.shown = inside.figures
    this.all = [...inside.figures]
    this.muster(0)
  }

  /** This many march from now on; who joins falls in behind. */
  muster(n: number): void {
    const count = Math.max(0, Math.min(this.all.length, n))
    this.shown.length = 0
    this.rings.length = 0
    for (let i = 0; i < count; i++) {
      this.shown.push(this.all[i])
      this.rings.push({ kind: 'citizen', x: 0, z: 0, radius: 0.32 })
    }
    this.place(1e-3)
  }

  get size(): number {
    return this.shown.length
  }

  get speed(): number {
    return this.v
  }

  update(dt: number, player: Spot | null): void {
    this.player = player
    this.system.update(dt, player)
  }

  /** Is the player right before one of them? */
  private shut(): boolean {
    const { player } = this
    if (!player) return false
    for (let i = 0; i < this.shown.length; i++) {
      const m = this.shown[i].mind
      const [dx, dz] = [player.x - m.x, player.z - m.z]
      const ahead = dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)
      if (ahead > 0 && dx * dx + dz * dz < MARCH.way * MARCH.way) return true
    }
    return false
  }

  private march(whole: number): void {
    const dt = Math.min(whole, 0.25)
    if (!(dt > 0)) return
    const want = this.shut() ? 0 : MARCH.speed
    const most = MARCH.gain * dt * (want < this.v ? 4 : 1)
    this.v += Math.max(-most, Math.min(most, want - this.v))
    this.s = (this.s + this.v * dt) % LOOP_LENGTH
    this.marched += this.v * dt
    this.place(dt)
  }

  private place(dt: number): void {
    const state = this.v > 0.05 ? 'walk' : 'idle'
    for (let i = 0; i < this.shown.length; i++) {
      const { mind: m, outfit } = this.shown[i]
      marchAt(this.at, this.s - i * MARCH.gap, this.p)
      m.x = this.p.x
      m.z = this.p.z
      m.yaw = this.p.yaw
      m.speed = this.v
      m.vx = Math.sin(m.yaw) * this.v
      m.vz = Math.cos(m.yaw) * this.v
      m.clock += dt
      m.stateT = m.state === state ? m.stateT + dt : 0
      m.state = state
      // (all on the same foot, whatever their height)
      m.walked = this.marched * outfit.height
      this.rings[i].x = m.x
      this.rings[i].z = m.z
    }
  }

  /** Where they are now, for checks. */
  get places(): readonly Spot[] {
    return this.shown.map((f) => ({ x: f.mind.x, z: f.mind.z }))
  }

  info() {
    return this.system.info()
  }

  dispose(): void {
    // (the system frees what it made; its list is given back whole)
    this.system.dispose()
  }
}
