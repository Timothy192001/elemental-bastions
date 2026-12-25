// The people round the chest. Their bodies, clothes and draw calls are the townsfolk's (`living-citizens`). That system has a
// mind made for workers and strollers and knows no cheering, so ours takes its place (as in `city-npc-crowds`), and `cheer`
// is laid over every pose before the skeleton is solved. Both reach into the system; the test fails if it changes there.
import type * as THREE from 'three'
import { createLivingCitizensSystem, type Citizen, type CitizenWaypoint, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { SLOT, type Outfit } from '../../bases/city-details/living-citizens/look.ts'
import type { Cloth, Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { cheer, type Cheer } from './cheer.ts'
import type { Seat } from './site.ts'

type Mind = { -readonly [K in keyof Citizen]: Citizen[K] } & { clock: number; stateT: number }
interface Inside {
  brain?: { update?: (dt: number, player: { x: number; z: number } | null) => void }
  solver?: { solve?: (p: Pose, cloth: Cloth, speed: number, dt: number) => void }
  figures?: { mind: Mind; shown: Pose; outfit: Outfit }[]
}

/** They turn to a player who is this near (m), and this fast (rad/s). */
const SEES = 9
const TURN = 2.6
/** Nobody stands this near before the lens (m). */
const LENS = 1

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

export class CheeringCrowd {
  readonly group: THREE.Group
  /** 0..1; set by the festival */
  joy = 0
  private readonly system: LivingCitizensSystem
  private readonly people: Mind[]
  private seats: readonly Seat[] = []
  private readonly eye = { x: 0, z: 1e6 }

  constructor(o: { faction: FactionId; seed: number; people: number; quality: 'low' | 'medium' | 'high'; shadows: boolean; calm: boolean }) {
    const waypoints = Array.from({ length: Math.ceil(o.people * 1.5) }, (_, i): CitizenWaypoint => ({ id: `cheer-${i}`, x: i, z: 0, yaw: 0, role: 'villager', activity: 'idle' }))
    this.system = createLivingCitizensSystem({
      // (another seed than the townsfolk's and the strollers', or they would meet their doubles)
      faction: o.faction, seed: o.seed + 3301, waypoints, maxCount: o.people, quality: o.quality === 'high' ? 'high' : 'low', castShadow: o.shadows, workProps: false, sparks: false,
    })
    this.group = this.system.group
    this.group.name = 'festival-crowd'
    const { brain, solver, figures } = this.system as unknown as Inside
    if (typeof brain?.update !== 'function' || typeof solver?.solve !== 'function' || !figures?.length || figures.some((f) => !f.shown || !f.outfit?.shown)) {
      this.system.dispose()
      throw new Error('living-citizens has changed inside')
    }
    this.people = figures.map((f) => f.mind)
    brain.update = (dt, player) => this.think(dt, player)
    const who = new Map(figures.map((f, i) => [f.shown, { mind: f.mind, how: { clock: 0, manner: (i * 0.618034 + 0.17) % 1, joy: 0, basket: f.outfit.shown[SLOT.basket], calm: o.calm } satisfies Cheer as Cheer }]))
    const solve = solver.solve.bind(solver)
    solver.solve = (p, cloth, speed, dt) => {
      const w = who.get(p)
      if (w) {
        w.how.clock = w.mind.clock
        w.how.joy = this.joy
        cheer(p, w.how)
      }
      solve(p, cloth, speed, dt)
    }
  }

  /** Everybody to their place. */
  seat(seats: readonly Seat[]): void {
    this.seats = seats
    this.people.forEach((m, i) => {
      const s = seats[i]
      // (there was no room for this one: out of the city)
      Object.assign(m, s ? { x: s.x, z: s.z, yaw: s.yaw } : { x: 0, z: -400 }, { state: 'idle', speed: 0, attending: false, partner: -1 })
    })
  }

  private think(dt: number, player: { x: number; z: number } | null): void {
    for (let i = 0; i < this.people.length; i++) {
      const m = this.people[i]
      const s = this.seats[i]
      m.clock += dt
      m.stateT += dt
      if (!s) continue
      const near = player && Math.hypot(player.x - s.x, player.z - s.z) < SEES
      const turn = wrap((near ? Math.atan2(player.x - s.x, player.z - s.z) : s.yaw) - m.yaw)
      m.yaw = wrap(m.yaw + Math.max(-TURN * dt, Math.min(TURN * dt, turn * Math.min(1, dt * 5))))
      const dx = s.x - this.eye.x
      const dz = s.z - this.eye.z
      const d = Math.hypot(dx, dz)
      const out = d < LENS && d > 1e-3 ? (LENS - d) / d : 0
      m.x = s.x + dx * out
      m.z = s.z + dz * out
    }
  }

  update(dt: number, player: { x: number; z: number }, eye: THREE.Vector3): void {
    // (a camera high over them looks past everybody)
    this.eye.x = eye.y < 2.6 ? eye.x : 1e6
    this.eye.z = eye.z
    this.system.update(dt, player)
  }

  info() {
    return { people: Math.min(this.people.length, this.seats.length), ...this.system.info() }
  }

  dispose(): void {
    this.system.dispose()
  }
}
